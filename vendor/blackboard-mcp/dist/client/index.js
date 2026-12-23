import { Session } from '../auth/session.js';
import { loadConfigOrNull } from '../config.js';
import { HttpClient } from './http.js';
import { expand } from './endpoints.js';
import { notConfigured, BlackboardError } from '../lib/errors.js';
import { log } from '../lib/logger.js';
export * from './types.js';
export { HttpClient } from './http.js';
export class BlackboardClient {
    http;
    config;
    selfCache = null;
    courseNameCache = new Map();
    constructor(http, config) {
        this.http = http;
        this.config = config;
    }
    static async create() {
        const config = loadConfigOrNull();
        if (!config)
            throw notConfigured();
        const session = await Session.load();
        if (session.baseUrl !== config.baseUrl) {
            throw new BlackboardError('NOT_AUTHENTICATED', 'Stored session belongs to a different instance.', {
                hint: `Session is for ${session.baseUrl} but config points at ${config.baseUrl}. Run \`blackboard-mcp auth login\` again.`,
            });
        }
        return new BlackboardClient(new HttpClient(session, config), config);
    }
    // ── pagination ──────────────────────────────────────────────────────────
    /**
     * Walks the `paging.nextPage` chain until `limit` rows are collected.
     *
     * The v1 API reports no-more-pages as an *empty string* rather than a missing
     * field, and caps `limit` server-side, so we always page rather than asking
     * for everything at once.
     */
    async paginate(path, opts = {}) {
        const limit = opts.limit ?? this.config.pageSize;
        const out = [];
        let next = path;
        let query = {
            ...opts.query,
            limit: Math.min(limit, 100),
            offset: opts.offset ?? 0,
        };
        for (let guard = 0; next && out.length < limit && guard < 50; guard += 1) {
            const page = await this.http.json({ path: next, query });
            const rows = page?.results ?? [];
            out.push(...rows);
            next = page?.paging?.nextPage || undefined;
            query = undefined; // nextPage already carries its own query string.
            if (rows.length === 0)
                break;
        }
        return out.slice(0, limit);
    }
    /** Total row count for a list endpoint, without fetching the rows. */
    async count(path, query) {
        const page = await this.http.json({
            path,
            query: { ...query, limit: 1, includeCount: true },
        });
        return page?.paging?.count ?? page?.results?.length ?? 0;
    }
    /**
     * Fans out up to ~20 reads in a single round trip via `utilities/batch`.
     *
     * This is how the Ultra front end avoids N+1 storms, and it is the difference
     * between "list every deadline across 8 courses" taking one request or twenty.
     * `relativeUrl` is version-relative (`v1/...`), not absolute.
     */
    async batch(requests) {
        if (requests.length === 0)
            return [];
        const CHUNK = 20;
        const out = [];
        for (let i = 0; i < requests.length; i += CHUNK) {
            const slice = requests.slice(i, i + CHUNK);
            // The batch endpoint is a PUT but performs only the reads it is given, so
            // it must bypass the read-only write guard.
            const res = await this.http.json({
                method: 'PUT',
                path: expand('batch'),
                query: { xb: 0 },
                body: slice,
                headers: { 'Content-Type': 'application/json;charset=UTF-8' },
                forceAllowWrite: true,
            });
            const rows = Array.isArray(res) ? res : (res?.results ?? []);
            out.push(...rows);
        }
        return out;
    }
    // ── session ─────────────────────────────────────────────────────────────
    /**
     * Seconds until the session expires; 0 or negative means already gone.
     *
     * Blackboard answers with `{timeBeforeTimeout, timeBeforeTimeoutToShowWarning}`
     * in **milliseconds**. A fresh session reads about 10,800,000 (three hours).
     * Other shapes are tolerated because this is an internal endpoint.
     */
    async sessionSecondsRemaining() {
        const res = await this.http.json({ path: expand('sessionTtl'), retries: 0, allowRefresh: false });
        if (typeof res === 'number')
            return res;
        if (typeof res?.timeBeforeTimeout === 'number') {
            return Math.round(res.timeBeforeTimeout / 1000);
        }
        return res?.seconds ?? res?.value ?? 0;
    }
    /** Extends the session without doing real work. */
    async keepAlive() {
        await this.http.request({
            // CPCE's tenant serves this endpoint with POST (GET returns 405).
            // It sends no data and is only a session ping, so bypass the
            // read-only method gate explicitly.
            method: 'POST',
            path: expand('sessionKeepAlive'),
            retries: 0,
            allowNotFound: true,
            allowRefresh: false,
            forceAllowWrite: true,
        });
    }
    /**
     * Keeps the session alive for as long as the process runs.
     *
     * Two mechanisms, because they cover different failures:
     *
     *  - **Keep-alive** pings Blackboard's own endpoint, which resets the
     *    inactivity timer. A session that is merely idle never expires.
     *  - **Silent renewal** replays the institution's SSO chain, which recovers a
     *    session that expired anyway (laptop asleep, absolute-lifetime cap).
     *
     * The result is that a user signs in once and is not asked again for as long
     * as their identity-provider session lives. Typically weeks.
     *
     * Returns a stop function.
     */
    startSessionKeeper(opts = {}) {
        const interval = opts.intervalMs ?? 10 * 60_000;
        const threshold = opts.thresholdSeconds ?? 20 * 60;
        let stopped = false;
        const tick = async () => {
            if (stopped)
                return;
            try {
                const remaining = await this.sessionSecondsRemaining();
                if (remaining <= 0) {
                    log.info('Session expired; attempting silent renewal');
                    const ok = await this.http.tryRefresh();
                    log.info(ok ? 'Session renewed' : 'Silent renewal unavailable. User must sign in again');
                    return;
                }
                if (remaining < threshold) {
                    log.debug(`Session has ${Math.round(remaining / 60)} min left; pinging keep-alive`);
                    await this.keepAlive();
                }
            }
            catch (err) {
                // A failed probe is usually the session already being gone; let the
                // renewal path handle it rather than treating it as fatal.
                log.debug('Session keeper tick failed', err.message);
                await this.http.tryRefresh().catch(() => false);
            }
        };
        const timer = setInterval(() => void tick(), interval);
        // Never hold the event loop open on this alone.
        timer.unref?.();
        void tick();
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }
    // ── identity ────────────────────────────────────────────────────────────
    async whoami() {
        if (this.selfCache)
            return this.selfCache;
        const user = await this.http.json({
            path: expand('self'),
            query: { expand: 'systemRoles,insRoles' },
        });
        this.selfCache = user;
        this.http.session.user = {
            id: user.id,
            userName: user.userName,
            displayName: displayName(user),
        };
        await this.http.session.persist();
        return user;
    }
    async selfId() {
        return (await this.whoami()).id;
    }
    async getUser(userId) {
        return this.http.json({ path: expand('user', { userId }) });
    }
    // ── courses ─────────────────────────────────────────────────────────────
    /**
     * The user's course memberships, with each course expanded.
     *
     * `includeCount` plus a high limit is what the Ultra course list itself does;
     * course counts are small enough (tens) that one request is correct here.
     */
    async listCourses(opts = {}) {
        const query = {
            expand: 'course.effectiveAvailability,course.permissions,courseRole',
            includeCount: true,
            limit: 10000,
        };
        // `/users/me/memberships` is the tidier path but is not present on every
        // Learn release, so fall back to the id-scoped form, which is.
        let page;
        if (opts.userId) {
            page = await this.http.json({
                path: expand('userMemberships', { userId: opts.userId }),
                query,
            });
        }
        else {
            try {
                page = await this.http.json({
                    path: expand('selfMemberships'),
                    query,
                    retries: 0,
                });
            }
            catch (err) {
                const code = err instanceof BlackboardError ? err.code : '';
                if (code !== 'NOT_FOUND' && code !== 'FORBIDDEN')
                    throw err;
                log.debug('users/me/memberships unavailable; falling back to the id-scoped path');
                page = await this.http.json({
                    path: expand('userMemberships', { userId: await this.selfId() }),
                    query,
                });
            }
        }
        let rows = page?.results ?? [];
        for (const m of rows) {
            if (m.course?.id) {
                this.courseNameCache.set(m.course.id, courseLabel(m.course));
            }
        }
        if (!opts.includeHidden)
            rows = rows.filter((m) => !m.userHasHidden);
        if (opts.availableOnly) {
            rows = rows.filter((m) => m.isAvailable !== false && m.course?.isAvailable !== false);
        }
        const orgMode = opts.organizations ?? 'exclude';
        if (orgMode === 'exclude')
            rows = rows.filter((m) => !m.course?.isOrganization);
        if (orgMode === 'only')
            rows = rows.filter((m) => m.course?.isOrganization);
        return rows;
    }
    async getCourse(courseId) {
        const course = await this.http.json({ path: expand('course', { courseId }) });
        this.courseNameCache.set(courseId, courseLabel(course));
        return course;
    }
    /** Best-effort human label for a course id, using whatever is already cached. */
    async courseName(courseId) {
        const cached = this.courseNameCache.get(courseId);
        if (cached)
            return cached;
        try {
            return courseLabel(await this.getCourse(courseId));
        }
        catch {
            return courseId;
        }
    }
    async listTerms(opts = {}) {
        return this.paginate(expand('terms'), opts);
    }
    async listRoster(courseId, opts = {}) {
        return this.paginate(expand('courseRoster', { courseId }), {
            ...opts,
            query: { expand: 'user,courseRole' },
        });
    }
    async listCourseGroups(courseId, opts = {}) {
        return this.paginate(expand('courseGroups', { courseId }), opts);
    }
    async listCourseTools(courseId) {
        return this.paginate(expand('courseTools', { courseId }), { limit: 100 });
    }
    // ── content ─────────────────────────────────────────────────────────────
    /** Top-level items of a course outline. */
    async listTopLevelContents(courseId, opts = {}) {
        const rows = await this.paginate(expand('contentsRoot', { courseId }), {
            limit: opts.limit ?? 200,
            offset: opts.offset,
            query: {
                '@view': 'Summary',
                expand: 'assignedGroups,selfEnrollmentGroups.group,gradebookCategory',
                includeInActivityTracking: true,
            },
        });
        return rows.map((c) => ({ ...c, _courseId: courseId, _depth: 0 }));
    }
    /**
     * Items under the `INTERACTIVE` root: discussions, journals and other
     * participation activities, which Ultra deliberately keeps out of the course
     * outline. Absent on tenants with the feature disabled, hence the soft fail.
     */
    async listInteractiveContents(courseId, opts = {}) {
        try {
            const rows = await this.paginate(expand('contentsInteractive', { courseId }), {
                limit: opts.limit ?? 100,
                query: { '@view': 'Summary' },
            });
            return rows.map((c) => ({ ...c, _courseId: courseId, _depth: 0 }));
        }
        catch (err) {
            log.debug(`No INTERACTIVE content for ${courseId}`, String(err));
            return [];
        }
    }
    async getContent(courseId, contentId) {
        const c = await this.http.json({
            path: expand('content', { courseId, contentId }),
        });
        return { ...c, _courseId: courseId };
    }
    async listChildren(courseId, contentId, opts = {}) {
        const rows = await this.paginate(expand('contentChildren', { courseId, contentId }), {
            limit: opts.limit ?? 200,
            offset: opts.offset,
            query: { '@view': 'Summary', expand: 'gradebookCategory' },
        });
        return rows.map((c) => ({ ...c, _courseId: courseId }));
    }
    /**
     * Depth-first walk of a course's content tree.
     *
     * There is no reliable recursive-listing endpoint, so we walk it. Folders and
     * lessons are the only containers; `hasChildren` is absent on some tenants, so
     * we fall back to inspecting the handler's `contentDetail` for `isFolder`.
     */
    async walkContents(courseId, opts = {}) {
        const maxDepth = opts.maxDepth ?? 6;
        const maxNodes = opts.maxNodes ?? 600;
        const out = [];
        const seen = new Set();
        const visit = async (nodes, depth, prefix) => {
            for (const node of nodes) {
                if (out.length >= maxNodes)
                    return;
                if (seen.has(node.id))
                    continue; // Course links can create cycles.
                seen.add(node.id);
                const label = node.title ?? node.id;
                const path = prefix ? `${prefix} / ${label}` : label;
                out.push({ ...node, _courseId: courseId, _path: path, _depth: depth });
                if (isContainer(node) && depth < maxDepth) {
                    try {
                        const children = await this.listChildren(courseId, node.id, { limit: 200 });
                        await visit(children, depth + 1, path);
                    }
                    catch (err) {
                        // A single unreadable folder must not abort the whole walk.
                        log.debug(`Skipping children of ${node.id}`, String(err));
                    }
                }
            }
        };
        if (opts.rootId) {
            await visit(await this.listChildren(courseId, opts.rootId, { limit: 200 }), 0, '');
            return out;
        }
        await visit(await this.listTopLevelContents(courseId, { limit: 200 }), 0, '');
        // Discussions and journals hang off a separate root; include them unless
        // the caller explicitly narrowed to a subtree.
        if (opts.includeInteractive !== false) {
            const interactive = await this.listInteractiveContents(courseId, { limit: 100 });
            if (interactive.length > 0)
                await visit(interactive, 0, 'Discussions & activities');
        }
        return out;
    }
    async listAttachments(courseId, contentId) {
        return this.paginate(expand('contentAttachments', { courseId, contentId }), { limit: 100 });
    }
    /** Marks a reviewable content item as reviewed. Requires writes enabled. */
    async markReviewed(courseId, contentId, reviewed = true) {
        await this.http.request({
            method: 'PATCH',
            path: expand('contentState', { courseId, contentId }),
            body: { reviewed },
            headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        });
    }
    // ── gradebook ───────────────────────────────────────────────────────────
    async listGradeColumns(courseId, opts = {}) {
        return this.paginate(expand('gradeColumns', { courseId }), {
            limit: opts.limit ?? 200,
            offset: opts.offset,
            query: {
                isExcludedFromCourseUserActivity: true,
                expand: 'associatedRubrics,collectExternalSubmissions',
                includeInvisible: false,
            },
        });
    }
    async getGradeColumn(courseId, columnId) {
        return this.http.json({ path: expand('gradeColumn', { courseId, columnId }) });
    }
    /** The course's calculated final-grade column, when the tenant exposes one. */
    async getFinalGradeColumn(courseId) {
        const res = await this.http.request({
            path: expand('finalGrade', { courseId }),
            allowNotFound: true,
            retries: 0,
        });
        if (res.status === 404)
            return null;
        return (await res.body.json());
    }
    /**
     * Grades for one column. This is the reliable read: the course-wide
     * `gradebook/grades` list omits score fields on some tenants, whereas the
     * per-column endpoint returns `effectiveScore`/`displayGrade`/`status`.
     */
    async getColumnGrades(courseId, columnId, userId) {
        const uid = userId ?? (await this.selfId());
        try {
            return await this.paginate(expand('columnGrades', { courseId, columnId }), {
                limit: 100,
                query: { userId: uid, expand: 'lastFeedbackAuthor,lastInstructorNotesAuthor' },
            });
        }
        catch (err) {
            // CPCE answers 404 with "-grade-detail-not-loaded" when the user
            // has no grade record for this column. The course-wide grade list
            // still knows the column, so use it for the detail view.
            if (!(err instanceof BlackboardError) || err.code !== 'NOT_FOUND') throw err;
            const rows = await this.listGrades(courseId, uid, { limit: 500 });
            return rows.filter((row) => row.columnId === columnId);
        }
    }
    /** Course-wide grade list for a user, with columns expanded. */
    async listGrades(courseId, userId, opts = {}) {
        const uid = userId ?? (await this.selfId());
        return this.paginate(expand('grades', { courseId }), {
            limit: opts.limit ?? 200,
            query: {
                userId: uid,
                expand: 'lastAttempt,attemptsLeft,submissionStatus,hasAttemptOrGradeFeedback,column',
                sort: 'column.position(asc)',
            },
        });
    }
    /** All grading schemas defined in a course. */
    async listGradeSchemas(courseId) {
        return this.paginate(expand('gradeSchemas', { courseId }), { limit: 100 });
    }
    async getGradeSchema(courseId, schemaId) {
        return this.http.json({ path: expand('gradeSchema', { courseId, schemaId }) });
    }
    /**
     * Due-date / time-limit exceptions granted to a student (extensions).
     *
     * Keyed by *membership* id, not user id. Take it from the course roster or
     * the membership record in `listCourses`.
     */
    async listDueDateExceptions(courseId, membershipId) {
        try {
            return await this.paginate(expand('gradebookExceptions', { courseId, membershipId }), { limit: 100 });
        }
        catch (err) {
            log.debug(`No exceptions readable for ${courseId}/${membershipId}`, String(err));
            return [];
        }
    }
    async getAttempt(courseId, attemptId) {
        return this.http.json({ path: expand('attempt', { courseId, attemptId }) });
    }
    async listColumnAttempts(courseId, columnId, opts = {}) {
        return this.paginate(expand('columnAttempts', { courseId, columnId }), opts);
    }
    /** Files submitted with an attempt. */
    async listAttemptFiles(courseId, columnId, attemptId) {
        return this.paginate(expand('attemptFiles', { courseId, columnId, attemptId }), { limit: 100 });
    }
    attemptFileDownloadPath(courseId, columnId, attemptId, fileId) {
        return expand('attemptFileDownload', { courseId, columnId, attemptId, fileId });
    }
    attachmentDownloadPath(courseId, contentId, attachmentId) {
        return expand('contentAttachmentDownload', { courseId, contentId, attachmentId });
    }
    // ── announcements ───────────────────────────────────────────────────────
    async listCourseAnnouncements(courseId, opts = {}) {
        const rows = await this.paginate(expand('courseAnnouncements', { courseId }), {
            limit: opts.limit ?? 25,
            offset: opts.offset,
            query: { sort: 'startDateRestriction(desc)' },
        });
        const name = await this.courseName(courseId);
        return rows.map((a) => ({ ...a, courseId, _courseName: name }));
    }
    // ── calendar & deadlines ────────────────────────────────────────────────
    async listCalendarItems(opts) {
        const path = opts.courseId
            ? expand('courseCalendarItems', { courseId: opts.courseId })
            : expand('calendarItems');
        return this.paginate(path, {
            limit: opts.limit ?? 200,
            query: { since: opts.since, until: opts.until },
        });
    }
    /**
     * The Ultra to-do widget: overdue, due today, and upcoming in one call.
     * Buckets are flattened with `_bucket` set so callers can group them again.
     */
    async listTodo(opts) {
        const tag = (rows, bucket) => (rows ?? []).map((r) => ({
            ...r,
            _bucket: bucket,
            _courseId: r.column?.courseId,
        }));
        const from = Date.parse(opts.since);
        const to = Date.parse(opts.until);
        // CPCE's tenant rejects todo windows wider than 15 days with HTTP 400
        // ("The time span between since and until exceeds the maximum.").
        // Ask in 14-day slices and merge the three buckets instead. This is the
        // only tenant-specific change to the upstream client.
        const MAX_SPAN = 14 * 86_400_000;
        if (!Number.isFinite(from) || !Number.isFinite(to) || to - from <= MAX_SPAN) {
            const res = await this.http.json({
                path: expand('todoItems'),
                query: { since: opts.since, until: opts.until },
            });
            return [
                ...tag(res?.overdueItems, 'overdue'),
                ...tag(res?.dueTodayItems, 'dueToday'),
                ...tag(res?.futureDueItems, 'upcoming'),
            ];
        }
        const seen = new Set();
        const merged = [];
        for (let start = from; start < to; start += MAX_SPAN) {
            const end = Math.min(start + MAX_SPAN, to);
            const res = await this.http.json({
                path: expand('todoItems'),
                query: { since: new Date(start).toISOString(), until: new Date(end).toISOString() },
            });
            for (const item of [
                ...tag(res?.overdueItems, 'overdue'),
                ...tag(res?.dueTodayItems, 'dueToday'),
                ...tag(res?.futureDueItems, 'upcoming'),
            ]) {
                const key = [item._bucket, item.column?.id, item.dueDate, item.title].join('|');
                if (!seen.has(key)) {
                    seen.add(key);
                    merged.push(item);
                }
            }
        }
        return merged;
    }
    // ── messages ────────────────────────────────────────────────────────────
    async listConversations(courseId, opts = {}) {
        return this.paginate(expand('conversations', { courseId }), opts);
    }
    async listConversationMessages(courseId, conversationId, opts = {}) {
        return this.paginate(expand('conversationMessages', { courseId, conversationId }), opts);
    }
    /** Unread conversation counts for every course at once. */
    async conversationCounts() {
        return this.http.json({ path: expand('conversationCounts') });
    }
    async messagesSummary() {
        return this.http.json({ path: expand('messagesSummary') });
    }
    // ── discussions ─────────────────────────────────────────────────────────
    async listForumMessages(courseId, forumId, opts = {}) {
        return this.paginate(expand('forumMessages', { courseId, forumId }), opts);
    }
    async listForumReplies(courseId, forumId, messageId, opts = {}) {
        return this.paginate(expand('forumMessageReplies', { courseId, forumId, messageId }), opts);
    }
    // ── attendance ──────────────────────────────────────────────────────────
    async listAttendance(courseId, opts = {}) {
        // CPCE's attendance endpoint 500s unless userIds is present and only
        // lets a student ask for their own records.
        return this.paginate(expand('attendanceRecords', { courseId }), {
            ...opts,
            query: { ...(opts.query ?? {}), userIds: await this.selfId() },
        });
    }
    // ── activity stream ─────────────────────────────────────────────────────
    async getStream(opts = {}) {
        return this.http.json({
            method: 'POST',
            path: expand('stream'),
            body: {
                providers: {},
                forOverview: opts.forOverview ?? false,
                retrieveOnly: true,
                flushCache: opts.flushCache ?? false,
            },
            headers: { 'Content-Type': 'application/json;charset=UTF-8' },
            forceAllowWrite: true, // A POST that only reads the stream.
        });
    }
}
// ── helpers ───────────────────────────────────────────────────────────────
export function displayName(user) {
    const preferred = user.preferredDisplayName?.trim();
    // Some tenants ship the display-name *template* rather than a rendered value,
    // so this field arrives as the literal token "GIVEN_NAME". Treat an all-caps
    // underscore token as unset; a real name is never shaped like that, and the
    // given/family fields are populated in exactly these cases.
    const isUnresolvedTemplate = !!preferred && /^[A-Z][A-Z_]*$/.test(preferred);
    if (preferred && !isUnresolvedTemplate)
        return preferred;
    const parts = [user.givenName, user.familyName].filter(Boolean);
    if (parts.length)
        return parts.join(' ');
    return preferred ?? user.userName ?? user.id;
}
export function courseLabel(course) {
    if (!course)
        return 'Unknown course';
    return course.displayName ?? course.name ?? course.courseId ?? course.id;
}
/** Handlers whose `contentDetail` marks them as containers of other items. */
export function isContainer(node) {
    if (node.hasChildren === true)
        return true;
    if (node.hasChildren === false)
        return false;
    const detail = node.contentHandler ? node.contentDetail?.[node.contentHandler] : undefined;
    if (detail && (detail.isFolder === true || detail.isLesson === true))
        return true;
    return (node.contentHandler === 'resource/x-bb-folder' ||
        node.contentHandler === 'resource/x-bb-lesson');
}
/** Pulls the file record out of a `resource/x-bb-file` content item. */
export function fileDetailOf(node) {
    const detail = node.contentHandler ? node.contentDetail?.[node.contentHandler] : undefined;
    const file = detail?.file;
    return file ?? null;
}
//# sourceMappingURL=index.js.map
