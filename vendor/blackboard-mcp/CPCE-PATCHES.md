# CPCE Portal patches to vendored blackboard-mcp@0.1.2

Upstream: <https://www.npmjs.com/package/blackboard-mcp> (MIT; see `LICENSE`).
The package's `dist/`, `README.md` and `package.json` are copied verbatim from
the installed package, except for the small edits below. `zod`, `zod-to-json-schema`,
`unpdf`, `tough-cookie`, `tldts` and `tldts-core` are vendored in `node_modules/`.

`portal-integration.js` is CPCE Portal's own glue (not upstream code). It:

- adapts the portal's in-memory `lms/lib/auth.js` session to the tiny
  `HttpClient` surface (`json` / `text` / `bytes` / `request`);
- binds a `BlackboardClient` to each tool call with `AsyncLocalStorage`, so the
  upstream handlers' existing `getClient()` calls keep working without a
  browser cookie jar or `blackboard-mcp auth login`;
- converts the upstream zod raw shapes to JSON Schema and registers the 31
  tools as native DSH `bb_*` tools with optional one-shot credential params;
- replaces the upstream `bb_session_status` (which reads the old on-disk
  session) with a CPCE Portal-session version;
- builds XSRF from CPCE's `BbRouter` cookie (the upstream `extractXsrf` also
  does this on its own jar; our session jar exposes only headers).

## Patched upstream files

- `dist/tools/helpers.js` — `getClient()` returns the AsyncLocalStorage client
  bound by `portal-integration.js`; `guard()` rethrows `LoginRejectedError` so
  `lms/lib/auth.js withSession()` can sign in again once; old module-level
  client promise removed.
- `dist/client/index.js` — `listTodo()` splits CPCE's maximum 15-day window into
  14-day slices and merges/dedupes the buckets; `getColumnGrades()` falls back
  to the course-wide grade list when CPCE says `404 -grade-detail-not-loaded`;
  `listAttendance()` sends the student's own `userIds` (the endpoint 500s
  without it); `keepAlive()` uses POST (GET is 405) as a whitelisted read ping.
- `dist/tools/courses.js` — role shows `courseRole.identifier` instead of a
  `[object Object]` localized-name object; course-tool rows use `identifier`.
- `dist/tools/comms.js` — `bb_unread_counts` renders only the unread numbers
  (the upstream raw messages summary is a huge array of course objects).
- `dist/tools/raw.js` — `bb_mark_reviewed` wording points at
  `allowBlackboardWrites` in the CPCE Portal plugin config instead of the old
  `BLACKBOARD_MCP_ALLOW_WRITES` env var.

`bb_mark_reviewed` and non-GET `bb_raw_request` remain read-only by default;
enable `allowBlackboardWrites: true` in the CPCE Portal bundle config to allow
them. `bb_batch_request` (PUT) and `bb_activity_stream` (POST) are read-only
operations and are whitelisted in the adapter.

The public repository omits type-only/source-map files from `node_modules`
(`*.map`, `*.ts`, `*.d.ts`, `*.tsbuildinfo`); the runtime is plain `.js`/`.cjs`.
