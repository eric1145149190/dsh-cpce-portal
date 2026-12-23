# blackboard-mcp 0.1.2 → CPCE Portal 移植审计

- 日期：2026-12-23（Asia/Hong_Kong）；只读审计。未发起线上请求、未执行任何写操作（markReviewed / raw write 均未调），未读取或输出凭据、cookie、token。
- 对象：`blackboard-mcp@0.1.2` 的 `dist/`（`C:\Users\32201\.dsh\profiles\desktop\node_modules\@local\cpce-blackboard-mcp\node_modules\blackboard-mcp\dist`，下称 dist）。
- 对照：`portal-plugin/lms/**`（7 个 lms_*、`lib/auth.js`、`lib/http.js`）；移植草稿 `portal-plugin/vendor/blackboard-mcp/portal-integration.js` 与 `dist/tools/helpers.js`（审计时 12:17 版本，仍在变动）。
- 本地验证（无网络）：import `portal-integration.js` 后 `registerBlackboardTools` 捕获并注册 31 个工具，`parameters.type` 均为 object；`zod 3.25.76`、`zod-to-json-schema 3.25.2`、bundled Node v24.22.3。**31 = 31**。
- 注：以下 `dist/...:行号` 指原版 dist；`portal-integration.js:行号` 指 12:17 草稿。

## 1. 31 个 bb_* 工具（用途 / 主要依赖）

HTTP 路径默认是 **Ultra 内部 API `/learn/api/v1`**（`client/endpoints.js` 的端点表），不是现有 lms_* 用的 `/learn/api/public/v1`。`batch` = `PUT /learn/api/v1/utilities/batch?xb=0`。

| # | 工具 | 用途（一句话） | 关键 client 调用 → HTTP |
|---|------|----------------|--------------------------|
| 1 | bb_whoami | 当前登录身份 + 实例 | `whoami` → GET `users/me?expand=systemRoles,insRoles`；读 `client.config.label` |
| 2 | bb_session_status | 旧桥会话/配置状态 | `loadConfigOrNull()` + `Session.tryLoad()`（旧磁盘会话）；`keepAlive`/`sessionSecondsRemaining` → `utilities/keepBbSessionActive`、`timeUntilBbSessionInactive` |
| 3 | bb_list_courses | 我的课程（学期/隐藏/组织/关键词过滤） | `listCourses` → GET `users/me/memberships`（404/403 回退 `users/{selfId}/memberships`→`whoami`） |
| 4 | bb_get_course | 单课详情（可选课程工具） | `getCourse` → GET `courses/{id}`；`listCourseTools` → paginate `courses/{id}/tools` |
| 5 | bb_list_terms | 学期列表 | `listTerms` → paginate `terms` |
| 6 | bb_list_roster | 课程花名册（角色过滤） | `listRoster` → paginate `courses/{id}/memberships?expand=user,courseRole` |
| 7 | bb_browse_course | 递归课程目录树（含讨论区） | `courseName`；`walkContents` → `contents/ROOT/children`、`contents/INTERACTIVE/children`、`contentChildren` 逐层 |
| 8 | bb_list_content | 某一层目录 | `listTopLevelContents` / `listChildren` → `…/children` |
| 9 | bb_get_content | 单项详情：正文 HTML→文本、附件、嵌入文件、子项 | `getContent` → GET `contents/{id}`；有 gradeColumnId 时 `getGradeColumn`；容器时 `listChildren` |
| 10 | bb_search_content | 标题/正文/文件名搜索（可跨课，最多 30 门） | `courseName` + `listCourses` + 逐课 `walkContents`（串行；单课失败只记不中断） |
| 11 | bb_list_files | 列出可下载文件（`deep` 逐项探 attachments） | `courseName` + `walkContents`；`deep` → `listAttachments` / node |
| 12 | bb_read_file | 下载并抽取文本（PDF 分页、HTML、文本；Google 链接导出） | `getContent`/`listAttachments`/`attachmentDownloadPath`/`downloadToDisk(client.http)`；`extractText`（unpdf）；Google 直连无 cookie fetch |
| 13 | bb_download_file | 下载原文件（可 all、Google 格式） | 同 12 的 `downloadToDisk`；读 `config.downloadDir` / `maxDownloadBytes` |
| 14 | bb_download_course_files | 整课批量下载（顺序，≤300 个） | `walkContents` → `rawFileUrl` → `downloadToDisk` 逐个 |
| 15 | bb_download_submission | 某次 attempt 的提交文件 | `courseName`；`listAttemptFiles`（paginate）；`attemptFileDownloadPath`；`downloadToDisk` |
| 16 | bb_list_grades | 单课或跨课成绩 | 单课：`selfId`→`whoami`、`listGradeColumns`、`listGrades`、`getFinalGradeColumn`；跨课：`listCourses` + `batch` |
| 17 | bb_get_grade_detail | 一项作业全量反馈 / attempt / 提交文本 | `getGradeColumn`、`getColumnGrades`、`getGradeSchema`、`getAttempt`（≤5 个 id）、`listColumnAttempts` 兜底 |
| 18 | bb_grade_summary | 每门课总分 / 平均分 | `selfId` + `listCourses` + `batch`（grades expand=column） |
| 19 | bb_todo | 逾期 / 今天 / 未来待办 | `listTodo` → GET `calendars/todo/studentItems?since&until`；`listCourses`+`courseName` 补课名 |
| 20 | bb_calendar | 日历事件 | `listCalendarItems` → paginate `calendars/calendarItems` 或课程版 |
| 21 | bb_course_schedule | 课程日程（描述称 meeting schedule，实际读日历事件） | `courseName` + `listCalendarItems(courseId, now−7d..+120d)` |
| 22 | bb_announcements | 公告（单课/全课，可 unread） | 单课 `listCourseAnnouncements`；全课 `listCourses` + `batch`；`htmlToText` |
| 23 | bb_activity_stream | Ultra 活动流 | `getStream` → POST `streams/ultra`（`forceAllowWrite:true`）；`flushCache` 时带副作用 |
| 24 | bb_list_conversations | 站内消息线程 / 单线程消息 | `courseName`；`listConversations` / `listConversationMessages`（paginate） |
| 25 | bb_list_discussions | 讨论区帖子 / 回复 | `listForumMessages` / `listForumReplies`（paginate） |
| 26 | bb_attendance | 出勤记录（按状态汇总） | `courseName` + `listAttendance` → paginate `attendanceRecords` |
| 27 | bb_unread_counts | 未读消息汇总 | `conversationCounts` GET `courses/conversations/counts`；`messagesSummary` GET；各自 `catch` 返回 `{error}` |
| 28 | bb_raw_request | 任意 allowlist API 路径原始调用 | `client.http.request`（method 任意；`allowNotFound:true`；前缀/`..`校验） |
| 29 | bb_batch_request | 最多 20 个 GET 走 batch | `client.batch` → PUT `utilities/batch?xb=0`（`forceAllowWrite`） |
| 30 | bb_list_endpoints | 列已知端点模板 | 无 HTTP；`loadEndpoints()` 读 `stateDir/endpoints.json` 覆盖（若存在） |
| 31 | bb_mark_reviewed | 「标记已读」（真实写） | 先查 `client.config.allowWrites`；`markReviewed` → PATCH `contents/{id}/states/me` 体 `{reviewed}` |

依赖统计：31 个中 30 个调 `getClient()`；唯一不调的是 `bb_list_endpoints`（`bb_session_status` 仅在 try 里调）。
调 `client.batch` 的 4 个：bb_list_grades（跨课）、bb_grade_summary、bb_announcements（全课）、bb_batch_request。`forceAllowWrite` 只出现在 2 个客户端方法里：`batch()`（PUT）与 `getStream()`（POST，即 bb_activity_stream）。

## 2. 必须和旧桥解耦的依赖（原行为 → 移植要求）

| 旧依赖 | 位置 | 原行为 → 移植要求 |
|---|---|---|
| `getClient()` | 7 个 tool 模块每个 handler；helpers.js:38-44 | 进程级 `clientPromise` 单例，首次 `BlackboardClient.create()` 会读磁盘 config/session。**不能直接复用**；必须换成 per-call 的 client（本次用 AsyncLocalStorage + patch helpers 是单点切入，须包住 handler 整条 await 链） |
| `BlackboardClient.create()` | client/index.js:18-29 | `loadConfigOrNull()` + `Session.load()`，还会校验 baseUrl。新路径直接 `new BlackboardClient(http, config)`，**不要调用 create()** |
| `Session` / `loadConfigOrNull` | 仅 courses.js:4-5, 42-51（bb_session_status） | 读 `~/.blackboard-mcp/config.json`、`session.enc`（OS keychain 或 key 文件）、cookie 名、capturedAt/ageHours、xsrfToken、allowWrites。不改就永远显示 "No Blackboard session stored / blackboard-mcp auth login"。草稿已重写此工具 |
| `client.config.label` | courses.js:17 | bb_whoami 标题用；bridge config 需给 label（草稿给 hostname） |
| `client.config.pageSize` | client/index.js:39 | paginate 默认 limit（上游 config 默认 50） |
| `client.config.downloadDir` / `maxDownloadBytes` | files.js:218,255,316,374,435 / 221,257,324,344,394,453 | **必须有值**：downloadDir 缺省时 `courseSubdir(undefined,…)`→`path.join` 直接 TypeError。草稿有给 |
| `client.config.allowWrites` | raw.js:174；client/http.js:157-161 | 双层守卫（工具层 + 传输层）；详见 §4 写门 |
| `client.config.extraHosts` | client/http.js:89 | 上游 host 白名单追加项；自写 adapter 要保留等价 host 校验 |
| `client.http.request` | raw.js:71；lib/files.js:76（downloadToDisk） | 返回 `{status, headers(Headers), url, body}`；body 要 `.text()`/`.json()`/`.arrayBuffer()` 及 `.body.cancel()`（超 Content-Length 时） |
| `client.http.json` | client/index.js 内约 30 处 | 取 body 文本后 JSON.parse；旧实现遇 `<html` 抛 SESSION_EXPIRED → 新层须转成 LoginRejectedError |
| `client.http.session.{baseUrl,user,userAgent,persist}` | client/index.js:181-186（whoami 写 user 并 persist）；http.resolve | 自写 adapter 要造兼容的伪 session。portal `createSession` 返回的对象**没有** cookieHeader/xsrfToken/persist（只有 jar/request），不能直接塞给上游 HttpClient |
| `http.throttle/inFlight/minIntervalMs/…` | client/http.js:19-21,106-122 | 上游 client 是进程单例 → 节流全局；每调用 new client 后变为 per-call 4 并发（见 §4） |
| `tryRefresh` / `refreshSession` / `startSessionKeeper` | client/http.js:46-77,140-145；server.js:70-81 | 上游自带 SAML 静默续期 + 15 分钟级 keeper；新体系由 `withSession` 负责（adapter `tryRefresh` 返回 false 即可，但不能少 withSession 重试） |
| `loadEndpoints` / `stateDir` | endpoints.js:134-155；paths.js:8-16 | 所有 `expand()` 和 `bb_list_endpoints` 都走它；旧 `BLACKBOARD_MCP_HOME`/`XDG_STATE_HOME`/`~/.blackboard-mcp/endpoints.json` 若在会静默覆盖端点，且进程内首次读取后缓存不再刷新。（本机 `~/.blackboard-mcp/` 有旧 config/key/session.enc，无 endpoints.json） |
| `Session.xsrfToken` | auth/session.js:203-213 | 旧值为 `xsrf` cookie 或 **BbRouter 里的 `xsrf:` 字段**；portal session 对象没有此属性，adapter 必须自己从 jar 里取（草稿 12:17 已补 BbRouter 解析） |

## 3. 与现有 lms_* 7 个工具的重叠

| lms_* | 现有职责 | 重叠 / 可被覆盖的 bb_* | 备注 |
|---|---|---|---|
| lms_login | 强制 ADFS 登录并验证 `/users/me` | bb_whoami、bb_session_status | 新 bb_* 不再需要单独登录，但 lms_login 仍可留作“检查账号” |
| lms_courses | 课程 + 学期列表（public API，按 code/title 过滤） | bb_list_courses、bb_list_terms、bb_get_course、bb_list_roster | bb_* 要求内部 courseId（先 bb_list_courses）；lms_* 接受课程代码。两套查询结果/字段可能不同 |
| lms_grades | 课程全部成绩列 + 本人分数（public API） | bb_list_grades（单课/跨课）、bb_grade_summary | lms 用 public `gradebook/columns`+`gradebook/users/{id}`；bb 用内部 `gradebook/columns`+`gradebook/grades`（字段名 effectiveScore/columnName 等）。评分口径以哪一边为准需定 |
| lms_assignment | 一项作业的 attempt/反馈/提交文件（内部 API，优先 cookie 文件） | bb_get_grade_detail、bb_download_submission（+ bb_get_content 看 brief） | lms_assignment 仍优先读 `~/.dsh/lms-cookies.json`，bb_* 全走 CPCE 会话；两种鉴权并存 |
| lms_notes | 课程大纲 / 资料下载 / 提取文本 / 公告（public outline） | bb_browse_course、bb_list_content、bb_get_content、bb_search_content、bb_list_files、bb_read_file、bb_download_file、bb_download_course_files、bb_announcements | 最大重叠区：lms_notes 是自己一套 outline+documents；bb_* 是 Ultra 内部树+files/extract。**目录/文件名约定不同**（见 §4） |
| lms_materials | 列出 `lms-materials/` 下已收集文件与文本索引 | （无对应 bb_*） | 若 bb_* 下载不落到同一 `lms-materials` 树，lms_materials 看不到新下载 |
| lms_ui | 讨论/活动流/消息/公告/作业页的只读 CUA 交接 | bb_list_discussions、bb_list_conversations、bb_activity_stream、bb_announcements | bb_* 以 API 覆盖大部分；lms_ui 保留给 API 覆盖不到的页面 / 浏览器兜底 |

**没有 lms_* 对应、纯新增**：bb_todo、bb_calendar、bb_course_schedule、bb_attendance、bb_unread_counts、bb_grade_summary、bb_search_content、bb_list_roster、bb_list_endpoints、bb_raw_request、bb_batch_request、bb_mark_reviewed、bb_session_status。
命名不冲突（lms_* vs bb_*），但**旧外部 MCP 的 `mcp__blackboard__bb_*` 仍在当前 profile 里**，见 §4 最后一条。

## 4. 移植坑（按踩中概率 × 影响排序）

### 4.1 错误类型：withSession 只接 `LoginRejectedError`（最高危）
`lms/lib/auth.js:106-116`：`catch(error){ if (!(error instanceof LoginRejectedError)) throw error; sessionCache.clear(); 强制重新 openSession(); return run(session) }`。
- **HTTP adapter 必须抛 `portal-plugin/lms/lib/http.js:11-16` 的那个 `LoginRejectedError`**（同一 ESM 模块实例，`instanceof` 才成立），不能抛上游 `BlackboardError('SESSION_EXPIRED')`、也不能抛 `BudgetError`。
- 应抛的触发条件：401（一律）；403 且正文含 login/authenticat（注意不要含裸 "session"：Blackboard 的 CSRF 403 是 "not associated with a valid session"，误判会做无谓 ADFS 重登，草稿 12:17 已收紧）；最终落点 URL 命中 `/webapps/login`、`/auth-saml/saml/login`、`/adfs/ls`、`/login.jsp`、`/oidcAuth`；期望 JSON 却拿到 `<html>`。
- **上游 `guard()` 会把所有异常变成 `{isError:true}` 文本**（上游 helpers.js:16-34）→ withSession 就看不到 LoginRejectedError。必须让 guard 对它 rethrow（草稿 patch 了 `err.name === 'LoginRejectedError'`；可接受，`instanceof` 更稳）。
- **多个软 catch 会吞掉 LoginRejectedError**，造成“半截结果 + 不重试”：`courseName` 的 catch→返回 courseId（client/index.js:260-270）；`walkContents` 子目录 catch（:354-363）；`bb_get_course` 的 listCourseTools catch（courses.js:145-154）；`getGradeSchema` catch、`listColumnAttempts` catch、`getFinalGradeColumn.catch`（grades.js:101,176-179,251-270）；`listAttachments` 的 try/catch（files.js:36-49）；`bb_unread_counts` 的 catch（comms.js:234-237）；attempt catch（grades.js:244-247）。要么在 catch 里对 `LoginRejectedError` rethrow，要么接受“静默部分失败”。
- withSession 重试 = **整只 handler 从头重跑**（下载/翻页重来；写工具 PATCH 会再发一次，markReviewed 幂等尚可）。首次登录就抛 LoginRejectedError（如密码错）也会被 catch → 用同一凭据再试一次才失败。
- 重试复用同一个 `signal` 和 `credentials`；重登耗时计入同一个总预算。

### 4.2 HTTP 语义差异（自写 adapter 必须补的）
- **重定向**：portal `createSession.request` 自动跟最多 20 跳（跨主机、逐主机 cookie）；上游 `HttpClient.attempt` 是逐跳 `looksLikeLogin` 检查后立即抛 SESSION_EXPIRED（client/http.js:217-236）。所以失效会话可能被 portal 一路跟到登页（200）后才停：`json()` 的 HTML 判断能兜住 JSON 接口，但 **`bb_raw_request` 的 `text()` 和二进制下载不解析 JSON**，可能把登录 HTML 当文本/文件返回或写盘。adapter 应对 `text/html` 或疑似登页正文再判一次 LoginRejectedError（草稿目前只查最终 URL）。超 20 跳是 `BudgetError`，不属于 LoginRejectedError。
- **重试与 429**：上游 `request()` 默认 `retries=2`，对 `RATE_LIMITED`/`UPSTREAM`/`NETWORK` 退避重试，429 会读 `Retry-After` 调 `minIntervalMs`（client/http.js:123-153,253-261）。草稿 adapter 的 `json()` 直接调 `request()` → **无重试、无 Retry-After、429 立即抛**。所有“批量/翻页/跨课”工具都受影响；至少对 GET 应补退避重试。
- **状态码语义**：上游 404→NOT_FOUND（除非 `allowNotFound`，raw 用 true）、403→FORBIDDEN、≥500→UPSTREAM。不要沿用 `lms/lib/bb.js` 那种“非 200 就当空数组”的写法，否则 handler 的 try/catch 语义会变。草稿已按上游分类。
- **XSRF**：上游非 GET 加 `X-Blackboard-XSRF: session.xsrfToken` + `Origin` + `Referer: …/ultra`（client/http.js:169-176）。旧 session 的 xsrf 在 `xsrf` cookie 或 BbRouter payload 的 `xsrf:`；portal `createSession` 无此字段，必须自己解（草稿 12:17 已补）。**没取到 xsrf 时仅靠同源 Origin/Referer 是否足够未验证**——建议用“读语义写请求”验证：`bb_activity_stream`（POST）与 `bb_list_grades` 跨课 / `bb_grade_summary`（PUT batch），**不要用 bb_mark_reviewed 做验证**。
- **单个请求超时**：上游默认 30s，`downloadToDisk` 传 `timeoutMs:120000`；adapter 必须尊重 `opts.timeoutMs`，并把外部 signal 与单请求超时 `AbortSignal.any` 合并（草稿做了）。但草稿在 `resolveCredentials(...)` 之前就 `requestSignal(exec, settings.timeoutMs+240000)`（:458-462）；若用户输入账号可等到 300s，signal 会在拿到凭据前/请求开始前就超时。建议凭据 resolve 之后再起总 timeout（lms 工具同样有这个模式，可顺手一起改）。
- 总预算：草稿工具 `timeoutMs=320s`、内部 signal 260s；而 `bb_download_course_files` 最多 300 个串行、`bb_search_content` 最多 30 门课串行、`bb_browse_course` 默认 600 节点递归，都可能先撞 signal 被标成 NETWORK timed out。要么调高、要么缩小默认上限/加“已做部分”的提示。
- 上游 `HttpClient.resolve()` 做 host allowlist（base host + `.blackboard.com` + `.bbcdn.io` + `.cloudfront.net` + `extraHosts`）。草稿另外允许整个 `.cpce-polyu.edu.hk`——配合 portal 逐主机 jar 不会把 lms cookie 发出去，但白名单更宽，建议只留真实文件宿主。`extraHosts` 要保留。
- `createSession.request` 的 cookie 只按“响应主机”入 jar（忽略 Domain 属性）；若 Blackboard 用 Domain=.cpce-polyu.edu.hk 给另一个子域发 cookie，可能不会带过去。现有 lms_* 也用它，能跑通，暂不算新坑。

### 4.3 并发 / 缓存塌缩
- 上游 getClient 是**进程级单例**：`maxConcurrent=4`、`minIntervalMs=120` 是全进程节流，还有 `selfCache`、`courseNameCache` 永久复用（client/index.js:12-13）。草稿每调用 `new BlackboardClient` → 每个 HTTP 对象各 4 并发 + 40ms 间隔：N 个并行工具调用 = N×4、更密。应把 limiter 提到模块级共享（或回到 120ms）。`throttle()` 的“等空位→算 gap”在并发下也有竞态，上游同款，不必苛求。
- 每调用新 client 丢缓存：`bb_list_grades`/`bb_grade_summary` 每次都会 `whoami` 一次（selfId）；`bb_get_grade_detail` 的 `courseName`、`courseNameCache` 等不跨调用复用。`bb_todo` 内部先用 `listCourses` 预热了名字缓存，同调用内不受影响。可以接受，但要知道请求数会上升。
- portal `openSession` 每次调用都会 `probeUser`（GET `/learn/api/public/v1/users/me`）；缓存 10 分钟，失败再登录。重试时又一次。预算里要算上。
- 登录后的 session 对象在 withSession 重试时会换新的 session（强制 re-login）；跨调用不要缓存旧 session 驱动的 client（草稿是 per-call，正好）。

### 4.4 写门：forceAllowWrite 例外 & 默认只读
- 上游 `HttpClient.attempt`：`method !== GET/HEAD && !config.allowWrites && !opts.forceAllowWrite` → FORBIDDEN（client/http.js:157-161）。**`batch()` 用 PUT、`getStream()` 用 POST，都带 `forceAllowWrite:true`**，因为它们是纯读（client/index.js:82-89,547-558）。adapter 若写成“非 GET 一律拒绝”，会让 `bb_list_grades` 跨课、`bb_grade_summary`、`bb_announcements` 全课、`bb_batch_request`、`bb_activity_stream` 在默认只读下全部失败；只认 `method` 不看 `forceAllowWrite` 是最容易踩的坑。草稿已放行。
- 真正的写：`bb_mark_reviewed`（先查 `client.config.allowWrites`，raw.js:174 后发 PATCH）和 `bb_raw_request` 的非 GET。默认 `allowBlackboardWrites` 必须为 false。草稿 `bridgeConfig.allowWrites = settings.allowBlackboardWrites===true || process.env.BLACKBOARD_MCP_ALLOW_WRITES==='1'`，**建议去掉 env 兜底**：旧桥的环境变量一旦还在（profile/launch env）会静默打开新插件写权限，且 `bb_session_status` 的显示也会随之变。
- `bb_activity_stream` 的 `flushCache:true` 即便在只读模式也是 POST 且改变服务端缓存——属于只读承诺的边角，保留但应在描述里说清。
- DSH 注册时 **`annotations`（readOnlyHint/destructiveHint/idempotentHint）被丢掉了**（草稿 register 只传 name/description/parameters/output/timeoutMs）。若 DSH 的权限/审阅依赖这些提示，要把它们补回。

### 4.5 下载路径 / 磁盘
- `downloadDir` 必须传且应在**会话工作区**：lms_* 统一用 `resolveCwd(ctx, exec)`（`vendor/cpce-core/paths.js:27-33`，`workingDirectory.ensure(exec.agent, …)`，fallback `process.cwd()`）。草稿用 `path.resolve(settings.materialsDir, 'blackboard')`（portal-integration.js:339）= **相对 DSH 进程 cwd**，不是会话 cwd——可能落在安装目录，且 `lms_materials` 看不到。建议在 `execute` 里 `await resolveCwd(ctx, exec)` 后把绝对路径传进 `bridgeConfig`。
- 目录命名不一致：上游 `courseSubdir()` 用 `safeFileName(courseLabel)`（保留大小写/空格，仅替换非法字符）；现有 lms `courseFolder()` 用 `slugify`（小写、连字符、截断 80）。同一 `lms-materials` 树下会出现两套课名目录，可能重复下载。
- `downloadToDisk`（lib/files.js:69-118）：先 `ensureDir(opts.dir)`（`paths.js:31-34`，mkdirSync recursive 0o700；Windows 忽略 mode）→ GET → 查 Content-Length → `arrayBuffer`（portal `readResponse(binary)` **先把整个 body 读进内存再比 maxBytes**，内存峰值更大）→ `safeFileName`（去控制字符/路径分隔符/保留名/200 字节上限）→ 同名同**大小**即判 `cached:true` 跳过（不比 hash：内容变了但大小相同会被误跳过）→ 否则 `uniquePath` 加 " (1)" → 写文件 0o600。`bb_download_file` 逐文件 catch，失败只进表不中断。
- 下载的 `http.request({path: 绝对URL, timeoutMs:120000})` 会走 adapter 的 `resolve()` + `allowedHost`；真实附件宿主（如 alt-*.blackboard.com、CloudFront、或 cpce 自己的 CDN）必须在白名单里，否则报 BAD_INPUT。
- 读大文件内存占用：adapter `maxBytes = Math.max(settings.maxFileBytes, 25MB)`，若把 `maxFileBytes` 调高（可到 200MB），单次请求就可能缓冲 200MB。上游是先用 Content-Length 拒。可接受但要知道。

### 4.6 HTML 抽取
- `htmlToText`（lib/extract.js:156-186）是正则实现：保留 `<a>` 的 `文本 (href)`、把 iframe/img/source/embed 的 src 变成 `[embedded: url]`、<li> 变 `- `、td 变 tab、实体用带范围保护的 `safeChar` 解码。`lms/lib/shared.js` 的 `htmlToText` 不做链接/嵌入处理——**不要图省事换成 lms 的**，会丢正文内链接/文件线索。
- `extractEmbeddedFiles`（:220-239）**只收相对路径 `/bbcswebdav/…`，绝对 URL（`https://lms.cpce-polyu.edu.hk/bbcswebdav/…`）直接跳过**——若讲师的正文里是绝对链接，会被漏掉（只影响 body 内嵌附件，不影响 contentDetail/attachments 两条主路径）。
- `bb_get_content` 取 `displayText ?? rawText ?? ''`：displayText 若为空串（不是 null）不会回退 rawText；rawText 可能是 HTML 源码，直接当正文会难看。`extractText` 对 Office 文件返回 “不支持抽取，已下载” 的 note（需本地打开）——与 lms_notes 的提取能力可能互补。
- Google Docs 外链：`lib/external.js` 的 `fetch` 显式 `credentials:'omit'`、60s 超时、不经过 adapter 的节流/allowlist（去 docs.google.com / drive.google.com）；私有文档会拿到 HTML→FORBIDDEN。别把它改成带 cookie。

### 4.7 zod → JSON Schema / 注册
- 上游 `inputSchema` 是 **zod 原始 shape**（`{courseId: z.string(), …}`，不是 `z.object`）；DSH 的 `ctx.tools.register` 要 JSON Schema 的 `parameters`。必须转换（草稿用 zod-to-json-schema：`z.object(shape)` + `$refStrategy:'none'` + `target:'openApi3'` + 去掉 `$schema`）。本地检查 31 个 `type:'object'` 通过。
- 细节：`z.record(z.string())` → `{type:'object', additionalProperties:{type:'string'}}`；`z.unknown().optional()`（bb_raw_request 的 body）生成的属性**只有 description 没有 type**；`additionalProperties:false` 会被产出（若 DSH 传额外字段会拒绝）。请确认 DSH 的校验器接受无 type 的 body 字段。`z.unknown` / `z.record(z.string())` 是 zod v3 API（vendored 3.25.76；别升 v4）。
- 运行时再 `z.object(shape).safeParse(args)`：zod 默认 strip，`username`/`password` 不在 shape → 不会进 handler；正常。校验失败抛 Error 文本即可。
- 依赖只在 `portal-plugin/vendor/blackboard-mcp/node_modules`（zod、zod-to-json-schema、unpdf、tough-cookie、tldts…），**不在 portal-plugin/package.json 的 dependencies**；`package.json files` 虽含 vendor 但 npm 打包默认排除 node_modules → 目前 link 安装可用，一旦打包分发就会缺依赖。要么声明 deps，要么明确只支持本地 link。
- `registerAllTools` 只调 `registerTool(name, config, handler)`，假 server 捕获可行；`prompts/index.js`、`resources/index.js` 未搬（不属于 31 工具，但曾提供的 prompt 指引会丢）。`auth/session.js` 经 client/index.js 间接 import `tough-cookie`/store.js——不调用 Session.load 也不应缺包。
- `setLogLevel('silent')` 在 import 时执行，日志走 stderr（从不 stdout）。可保留。

### 4.8 旧描述 / 旧提示残留 & 部署重复
- 上游工具描述仍写着“stored session”“需要 BLACKBOARD_MCP_ALLOW_WRITES=1”（bb_mark_reviewed、bb_session_status 等）；`lib/errors.js` 的 hints 仍让用户 `blackboard-mcp auth login`。新 adapter 自己抛的错没这问题，但描述最好改口为 CPCE Portal 会话/`allowBlackboardWrites`，否则模型会教用户跑旧 CLI。`bb_course_schedule` 的描述“recurring class meetings (day/time/room)”与实现（读 course calendar items）不符，模型可能据描述误判。
- **当前 profile 仍启用旧外部桥**：`C:\Users\32201\.dsh\profiles\desktop\package.json` 的 `dsh.profile.bundles` 含 `@local/cpce-blackboard-mcp`，其 `cordis.patch.yml` 以 dsh-mcp-client 启动 blackboard-mcp（当前会话工具表里能看到 `mcp__blackboard__bb_*`）。原生 `bb_*` 注册后会有两套：旧套用磁盘旧 session（过期就报 auth login）。**上线前要从 profile bundles 去掉旧 bundle（或禁用其 MCP client）**，并注意别把两套混着测。
- 会话寿命：portal `openSession` 有 10 分钟内存缓存 + 每次 probe + 失败自动重登；但没有上游的 15 分钟 keeper。对偶尔使用没问题；`bb_session_status keepAlive` 可手 ping `keepBbSessionActive`。上游 `server.js` 的 keeper 不搬。

## 5. 对 12:17 portal-integration 草稿仍需留意的点（供 lead 参考）

已确认做对的：31 个注册、ALS 隔离 getClient、guard rethrow LoginRejectedError、forceAllowWrite 放行 batch/stream、非 GET 的 xsrf（含 BbRouter）、LoginRejectedError 的 HTML 检测、默认只读 + `allowBlackboardWrites` opt-in、bb_session_status 重写。尚可改进（按优先级）：
1. `resolveCredentials` 之后才建总 signal；当前 260s 从凭据询问前开始计时（:458-462）。
2. `downloadDir` 用会话工作区（resolveCwd(ctx, exec)），而不是 `path.resolve(settings.materialsDir, 'blackboard')`（:339）。
3. 去掉 `process.env.BLACKBOARD_MCP_ALLOW_WRITES` 的写权限兜底（:340）。
4. 给 GET/读取加 429/5xx/网络退避重试（或至少在 429 读 Retry-After 并限速）；把并发 limiter 提到模块级共享；考虑统一 minInterval 到上游的 120ms。
5. 对 text()/binary 的 200 登录 HTML 加判定；403 里“不含 login/authenticat 的 session”现在归 FORBIDDEN，做法合理，但最好确认 expired 会话在 CPCE 上确实是 302/401 而非这种 403。
6. 补 `annotations`（readOnlyHint 等）；修 bb_course_schedule 描述；把旧 `blackboard-mcp auth login`/env 字样改掉。
7. `jsonSchemaFor` 的 `z.unknown().optional()` 属性无 type，请用 DSH 的 validator 实测；`additionalProperties:false` 也实测一下。
8. 上线前移除旧 `@local/cpce-blackboard-mcp` bundle；bb_session_status 等 31 个名字与旧 mcp__blackboard__bb_* 不冲突但会混淆。

---
范围说明：以上为静态审计 + 无网络注册检查；未验证任何真实课程数据、实际 xsrf 行为或 429 行为。所有写操作（bb_mark_reviewed、bb_raw_request 的写方法）未执行。
