# CPCE Portal v1.1.0 优化验证记录

日期：2026-12-23

## 做了什么

1. **把外部 MCP 桥内置进来。** 把 `blackboard-mcp@0.1.2` 的 31 个 `bb_*`
   工具 vendor 到 `portal-plugin/vendor/blackboard-mcp/`，用
   `portal-plugin/lms/lib/auth.js` 的 CPCE 学生账号自动登录 session（内存）代替
   旧桥的磁盘 browser cookie。注册为 DSH 原生工具，名字仍然是 `bb_*`，但不再有
   `mcp__blackboard__` 前缀。31 个工具全部注册（其中 `bb_session_status` 由本包
   重写，其余 30 个来自上游）。
2. **共享登录。** `bb_*` 与 `lms_*` 共用同一个 `openSession` 缓存；session
   过期时 `withSession` 会自动经 CPCE ADFS 重登一次（`LoginRejectedError`
   作为重试信号，上游 `guard()` 已改为向上抛）。
3. **只读边界。** 默认 `allowBlackboardWrites: false`。`bb_mark_reviewed` 和
   `bb_raw_request` 的非 GET 请求在发网络请求前就会拒绝；`bb_batch_request`
   （PUT）与 `bb_activity_stream`（POST）是纯读，adapter 已白名单放行。
4. **CPCE tenant 修正：**
   - XSRF 从 `BbRouter` cookie 中解得（上游的 session jar 没暴露此 cookie 字段）。
   - 403 "not associated with a valid session" 是 CSRF 失败，不再误判为登录过期
     （只有 401/登录 HTML/登录重定向触发重登）。
   - `bb_todo` 的默认 44 日窗口拆成 14 日一段再合并去重（CPCE 最多 15 日）。
   - `bb_attendance` 带自己的 `userIds`（否则学校 API 500）。
   - `bb_get_grade_detail` 在 CPCE 返回 `404 -grade-detail-not-loaded` 时回退全课
     成绩列表。
   - 课程/名册角色显示 `courseRole.identifier`（原来是 `[object Object]`）；
     课程工具列表显示 `identifier`。
   - `bb_unread_counts` 只渲染未读数字（原来倒出巨大的原始 JSON）。
   - `keepAlive` 用 POST（GET 405），且作为只读 ping 放行。
5. **路径修正。** `bb_*` 下载用 `resolveCwd(ctx, exec)` 的会话工作目录，
   写入 `<session cwd>/lms-materials/blackboard/<课程>/`，不再写进 host 的
   `process.cwd()`（`~/.dsh/profiles/desktop`）。
6. **文档。** 更新 `portal-plugin/README.md`、locale 描述、package 版本
   `1.1.0`；新增 `vendor/blackboard-mcp/CPCE-PATCHES.md` 记录对上游改了什么。
7. **停用旧桥。** `plugin_manager set_bundle @local/cpce-blackboard-mcp
   enabled:false` 已把它从 profile 的 bundles 列表移除。DSH 返回
   `restart-required`；需要重启 DSH 才能彻底卸载其运行中的 MCP 连接。
8. **凭据 ref 更名。** 默认 `usernameRef` / `passwordRef` 从
   `CPCE_LIBRARY_USERNAME` / `CPCE_LIBRARY_PASSWORD` 改为
   `CPCE_USERNAME` / `CPCE_PASSWORD`（`index.js`、`lms/lib/settings.js`、
   `lms/lib/credentials.js` 的提示一并改）。本机
   `$DSH_HOME/.credentials.yaml` 的两个 ref 键已原地改名；值未变、未打印。
   用新 ref 直接跑 `bb_todo` 成功，确认新凭据可登录。

## 验证

- 单元测试：`portal-plugin/test/unit.mjs` 7/7；新增
  `portal-plugin/test/blackboard-bridge.mjs` 8/8（注册 31 工具、XSRF、只读门、
  403/401 判定、404、AsyncLocalStorage、todo 分片、成绩回退）。
- 真机（CPCE 学生账号；DSH 宿主内或同模块 standalone）成功调用：
  `bb_session_status`（含 `keepAlive:true` → ping sent）、`bb_whoami`、
  `bb_list_courses`、`bb_get_course`、`bb_list_terms`、`bb_list_roster`、
  `bb_browse_course`、`bb_list_content`、`bb_get_content`、`bb_search_content`、
  `bb_list_files`、`bb_read_file`（SEHS3315 的 Introduction.pdf，第 1 页，36 页）、
  `bb_download_course_files`（写入会话 `lms-materials/blackboard/...`，1.7 MB）、
  `bb_list_grades`、`bb_get_grade_detail`（有成绩记录和无记录两种）、
  `bb_grade_summary`、`bb_todo`（44 日拆 4 段，列出逾期项）、`bb_calendar`、
  `bb_course_schedule`、`bb_announcements`、`bb_activity_stream`、
  `bb_list_conversations`、`bb_unread_counts`、`bb_attendance`、
  `bb_raw_request`、`bb_batch_request`、`bb_list_endpoints`。
- `bb_mark_reviewed` 未开写权限时被 FORBIDDEN 拒绝（0 网络请求）。
- 未做端到端实测：`bb_list_discussions`、`bb_download_submission`（没有可用
  的真实 forum / submission 数据）；走的是同一条已验证的 client 路径。

## 重启提醒与遗留

- DSH 提示需重启才能应用「停用旧 MCP 桥」的变更；重启后旧
  `mcp__blackboard__bb_*` 才会消失，只剩原生 `bb_*`。
- 修 cwd 前，`bb_download_course_files` 的第一次测试把
  `9. Elect.Eng.Materials.pdf`（1.7 MB）误写到了
  `~/.dsh/profiles/desktop/lms-materials/blackboard/...`。根因已修；
  这份测试产物未擅自删除（工作区已有同名正确路径的副本）。
