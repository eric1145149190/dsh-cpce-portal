# CPCE Portal · 開發者文件

> 開發者版（維護者自用）：保留完整實作說明、工具清單、測試紀錄與版本歷史。
> 使用者版說明見 [README.md](README.md)；版本歷史見 [CHANGELOG.md](CHANGELOG.md)。
>
> **版本**：現版本 **v1.1.0**（2026-12-23）← 上一版本 **v1.0.1**（2026-12-19 復原版）← 前身 `@local/cpce-library` v0.6 / `@local/cpce-lms` v0.2。

# CPCE Portal · CPCE 學生門戶插件（開發者版）

把 CPCE 的 Webmail、My.SPEED、Blackboard Learn 和圖書館，接進 DeepSeek Harness 的同一個對話。

> **English overview:** Give CPCE students one place in DeepSeek Harness: read Webmail, check My.SPEED timetable, exams and grades, browse Blackboard course materials and grades, and search the CPCE library and past papers — with one CPCE student account. This is a community project, not an official CPCE or PolyU product.

## 你可以得到什麼

- **知道要交什麼**：問「這週有什麼要交？」，直接拿到跨課程的 Blackboard 待辦、截止日期與日曆。
- **看課表與考試**：查下一堂課、考試日期／場地／座位、修讀科目與成績。
- **找課件與回饋**：瀏覽 Blackboard 課程內容、讀課件 PDF、看公告、成績與老師回饋。
- **處理學校郵件**：搜尋、閱讀 Webmail、下載附件、寫草稿；寄出前會先請你確認。
- **查圖書館**：館藏、資料庫、歷年試卷、論文與參考文獻。

一份 CPCE 學生帳號就能使用以上全部服務；登入會自動處理，不用逐個網站登入，也不用自己複製 cookie。預設只讀，不會擅自改動你的 Blackboard 資料。

> CPCE Portal 是社群製作的 DeepSeek Harness 插件，不是 CPCE／PolyU 的官方產品。

## 安裝

```sh
dsh plugin add github:eric1145149190/dsh-cpce-portal
```

第一次使用前，把 CPCE 學生帳號加入 DSH 憑據庫；詳見下面的「[帳號](#帳號)」。

> Package: `@local/cpce-portal` · bundle id: `cpce-portal` · v1.1.0 · 更新記錄與相容性備註見 [CHANGELOG.md](CHANGELOG.md)

## 功能與工具一覽（技術參考）

| 範疇 | 做法 | 工具 |
| --- | --- | --- |
| **CPCE Portal SSO** | `ssoportal4.cpce-polyu.edu.hk` → ADFS → 學生域，讀回門戶頁面上實際刊登的 Webmail / My.SPEED / Blackboard 連結 | `portal_status`, `portal_apps` |
| **Webmail** | `webmail.cpce-polyu.edu.hk` 背後的 Microsoft 365 Outlook。以同一個 CPCE 帳號換取短效 Outlook token，走 Outlook REST API v2.0，不是爬 HTML | `webmail_folders`, `webmail_list`, `webmail_search`, `webmail_read`, `webmail_attachment`, `webmail_draft`, `webmail_send` |
| **My.SPEED** | CPCE SAML → PolyU Shibboleth → `www48.polyu.edu.hk/myspeed_new`，用門戶自己的 JSON API + `X-XSRF-TOKEN`。**全部只讀** | `my_speed` |
| **Blackboard Learn Ultra** | `lms.cpce-polyu.edu.hk` SAML 登入 + Blackboard REST API；`lms_*` 與 31 個原生 `bb_*` 工具（見下） | `lms_login`, `lms_courses`, `lms_notes`, `lms_grades`, `lms_assignment`, `lms_materials`, `lms_ui` + `bb_*` |
| **圖書館** | Primo 館藏、LibGuides 數據庫、圖書館代理試卷、Crossref / 出版商 PDF、PDF 閱讀／渲染、CNKI 入口、參考文獻和試卷答案流程 | `library_*`, `paper_*` 等 18 個工具 |

其他門戶範疇（Gemini、Poll Everywhere、Wi-Fi、IT Training 等）這階段沒有包進來；`portal_apps({all:true})` 只會把門戶頁面上的其他連結列出來。

## 帳號

所有服務共用 DSH 憑據庫裡的同一個 CPCE 學生帳號（憑據 key 不再帶 `LIBRARY` 字樣）：

```yaml
# $DSH_HOME/.credentials.yaml
refs:
  CPCE_USERNAME: 26000000s
  CPCE_PASSWORD: <CPCE Portal 密碼>
```

- ADFS 學生域帳號：`student\<學生編號>`（bundle 的 `usernamePrefix` 已設為 `student\`）。
- **Webmail 地址：`<學生編號>@common.cpce-polyu.edu.hk`**。例如 `26000000s@common.cpce-polyu.edu.hk`，不是 Gmail 或 @connect 地址。
- 未存憑據時，工具會請使用者即場輸入一次，只用於該次呼叫，不寫入任何檔案。
- 密碼只用於換取記憶體中的短效 session / token；插件不把密碼或 Webmail token 寫到磁碟。`library_login` 的代理 session 仍沿用舊有可選的 `~/.dsh/library-session.json`。

## 工具怎麼用

### Portal

```text
portal_status()
portal_apps()
portal_apps({ all: true })     # 看其餘門戶連結
```

### My.SPEED（只讀）

```text
my_speed({ action: "overview" })     # 學生／課程／最新註冊學期科目／下一堂／下一場考試
my_speed({ action: "timetable" })    # 每週課表（星期、時間、地點、週數、日期範圍）
my_speed({ action: "timetable", from: "2026-09-07", to: "2026-09-20", limit: 50 })
my_speed({ action: "exams" })        # 考試日期時間、場地、座位
my_speed({ action: "subjects" })     # 所有修讀紀錄（學期、學分、成績／狀態、必修／選修）
my_speed({ action: "programmes" })
my_speed({ action: "profile" })      # 自己的 My.SPEED 個人資料
my_speed({ action: "results" })      # 目前成績；full: true 才嘗試全期成績
```

- 時間一律香港時間。日期範圍課表會展開重複課堂（包括只上一週的特別堂、隔週堂）。
- `overview` 的「Latest enrolment」取自科目註冊清單；`timetable` 的學期標題取自 My.SPEED 課表 API。若註冊清單已更新到下學期而課表尚未發布，兩者可以不同。
- `results` 遇到 `403` 表示**學校尚未向學生開放成績查詢**，插件會直接這樣說明，不會假造分數。2026-12-15 實測時學校尚未開放，三個結果端點均回 `403`；Blackboard 已公布作業分數仍可用 `lms_grades`。
- **沒有任何寫入 action**：不加科、不退科、不註冊、不繳費、不改個人資料。

### Webmail

```text
webmail_folders()
webmail_list({ folder: "inbox", limit: 10, unread: true })
webmail_list({ folder: "inbox", since: "2026-12-01" })
webmail_search({ query: "exam", limit: 10 })
webmail_search({ query: "exam", folder: "inbox" })
webmail_read({ id: "<message id>" })              # 預設不改已讀狀態
webmail_read({ id: "<message id>", markRead: true, maxChars: 20000 })
webmail_attachment({ messageId, attachmentId })   # 存到 portal-materials/webmail-attachments/
webmail_draft({ to: ["...@common.cpce-polyu.edu.hk"], subject: "...", text: "..." })
webmail_send({ to: ["..."], subject: "...", text: "...", confirmed: true })
```

- `folder` 接受 Outlook 的 well-known alias：`inbox`, `drafts`, `sentitems`, `deleteditems`, `junkemail`, `archive`, `outbox`（也可用 `conversationhistory`）；或 `webmail_folders()` 返回的顯示名稱或 id。Outlook 的顯示名稱可能是繁體中文，alias 不會受介面語言影響。
- `webmail_send` **必須** `confirmed: true`，而且只有使用者已明確批准同一組收件人、主題和內容才可設。未確認時工具在任何網絡請求之前就拒絕。要給使用者過目，先用 `webmail_draft`：它只建立 Outlook 草稿，永不發送，並回傳草稿 id 和 Outlook 網頁連結。
- 訊息正文若是 HTML 會轉成可讀文字；長正文按 `maxChars` 截斷並提示。附件可由 `webmail_read` 取得 metadata，再用 `webmail_attachment` 下載。
- Webmail token 使用 Outlook 網頁版自己的 first-party public client（`9199bf20-a13f-4107-85dc-02114787ef48`），scope 為 `https://outlook.office.com/.default offline_access`，經 `/organizations/oauth2/v2.0/token` 的 password grant 取得。這是 2026-12-15 在本校帳號實測可用的 delegated token；若學校或 Microsoft 日後關閉此 grant、改 MFA，插件會清楚報錯，不會假裝登入成功。
- 附件預設顯示大小和 id；下載會校驗檔案大小，寫入工作區內，默認目錄 `portal-materials/webmail-attachments/`。

### Blackboard

原本的 `lms_*` 工具不變：`lms_login`、`lms_courses`、`lms_notes`、`lms_grades`、`lms_assignment`、`lms_materials`、`lms_ui`。已在新包中實測 `lms_login` 和 `lms_courses` 可登入並取回課程。

### Blackboard 完整工具集（`bb_*`）

外部 MCP 橋所用的 `blackboard-mcp@0.1.2` 已 vendor 到 `vendor/blackboard-mcp/`（MIT；原 LICENSE 保留）。31 個 `bb_*` 工具全部以原生 DSH 工具註冊，與 `lms_*` 共用同一份 CPCE 學生帳號、同一個自動登入及記憶體 session。**不需要 `blackboard-mcp auth login`，也不使用它的瀏覽器 cookie 或舊 session 檔。**

| 範疇 | 工具 |
| --- | --- |
| 身份／課程 | `bb_whoami`, `bb_session_status`, `bb_list_courses`, `bb_get_course`, `bb_list_terms`, `bb_list_roster` |
| 課程內容 | `bb_browse_course`, `bb_list_content`, `bb_get_content`, `bb_search_content` |
| 檔案 | `bb_read_file`, `bb_download_file`, `bb_list_files`, `bb_download_course_files`, `bb_download_submission` |
| 成績 | `bb_list_grades`, `bb_get_grade_detail`, `bb_grade_summary` |
| 限期／日曆 | `bb_todo`, `bb_calendar`, `bb_course_schedule` |
| 通知／互動 | `bb_announcements`, `bb_activity_stream`, `bb_list_conversations`, `bb_list_discussions`, `bb_unread_counts`, `bb_attendance` |
| 進階 | `bb_raw_request`, `bb_batch_request`, `bb_list_endpoints`, `bb_mark_reviewed` |

- `bb_session_status` 由本包重寫（原本讀舊 bridge 的磁碟 session）。傳 `keepAlive: true` 會 POST 學校的 keep-alive endpoint；session 到期時，下一個工具會再經 CPCE ADFS 自動登入。
- **只讀是預設。** `bb_mark_reviewed` 及 `bb_raw_request` 的非 GET 請求，要在 config 設 `allowBlackboardWrites: true` 才會放行；`bb_batch_request`（PUT）和 `bb_activity_stream`（POST）本身是純讀，內部已放行。
- 下載／抽取的教材寫入 `lms-materials/blackboard/<課程>/`（按課程分資料夾、檔名自動去重）。舊 `lms_notes` 仍用原來的 `lms-materials/` 約定。
- CPCE tenant 修正：XSRF 由 `BbRouter` cookie 拆出；`bb_todo` 會把 44 日查詢拆成 14 日一段（CPCE 上限 15 日），自動合併去重；`bb_attendance` 會帶自己的 `userIds`（否則學校端 500）；`bb_get_grade_detail` 遇到 CPCE 的 `-grade-detail-not-loaded` 404 時改用全課成績列表；課程／名冊角色顯示 `courseRole.identifier`；`bb_unread_counts` 只列未讀數量，不再倒出整份 JSON。
- `bb_list_discussions` 仍要由 `bb_browse_course` 的 discussion item 找 `forumId`（其 `contentDetail` 的 conference id）。沒有 forum item 的課程就不會有論壇。

### 圖書館

原 `library_*`、`paper_*` 和 `library_exam_guide` 全部保留，設定 key 和 `library-materials/` 資料夾不變。詳細列表見 [`docs/FEATURES.md`](docs/FEATURES.md)。

## 設定

所有 key 可省略。新門戶欄位預設值如下；舊圖書館／LMS 欄位見原文件與 `index.js`。

| Key | Default | 說明 |
| --- | --- | --- |
| `portalBaseUrl` | `https://ssoportal4.cpce-polyu.edu.hk` | CPCE Portal SSO 入口 |
| `mySpeedUrl` | `https://www48.polyu.edu.hk/myspeed_new` | My.SPEED 前端／API base |
| `webmailUrl` | `https://webmail.cpce-polyu.edu.hk` | Webmail 入口（供顯示／核對） |
| `webmailApiBase` | `https://outlook.office.com/api/v2.0` | Outlook REST API |
| `webmailTokenUrl` | `https://login.microsoftonline.com/organizations/oauth2/v2.0/token` | Microsoft token endpoint |
| `webmailClientId` | Outlook Web first-party client id | 可覆寫 |
| `webmailScope` | `https://outlook.office.com/.default offline_access` | OAuth scope |
| `emailDomain` | `common.cpce-polyu.edu.hk` | Webmail 地址的 @ 後半部 |
| `portalDir` | `portal-materials` | 新門戶資料根目錄（附件等） |
| `webmailMaxBytes` | `26214400` | 單封附件／附件總大小上限（25 MiB） |
| `usernamePrefix` | `student\`（bundle patch 設定） | ADFS 學生域前綴 |
| `usernameRef` / `passwordRef` | `CPCE_USERNAME` / `CPCE_PASSWORD` | CPCE 學生帳號與密碼的憑據 ref |
| `sessionTtlMs` | `600000` | 記憶體 session 有效期 |
| `allowBlackboardWrites` | `false` | 容許 `bb_mark_reviewed`／`bb_raw_request` 寫入；預設只讀 |

## 資料夾

```text
portal-materials/
  webmail-attachments/     # webmail_attachment 的默認下載位置
library-materials/         # 舊 library_* 工具，完全不變
lms-materials/             # Blackboard 教材／文字索引，完全不變
  blackboard/               # bb_download_* / bb_read_file 的教材與提交檔（按課程分）
```

## 安全邊界

- My.SPEED 只讀；所有端點限制在門戶自身已使用的讀取 API。
- Webmail 讀取默認不改 `IsRead`；`webmail_draft` 只建立草稿；只有 `webmail_send` 會對外發送，且必須先有使用者明確批准並傳 `confirmed: true`。
- 不回傳密碼、OAuth token 或 ADFS/SAML 表單內容到工具結果；錯誤訊息會遮掉密碼和學生電郵。
- 除密碼外，不保存 Webmail refresh token；access token 只存在於 DSH Host 進程記憶體。
- 這不是繞過學校存取控制：登入用的仍是使用者自己存在 DSH 憑據庫的帳號，權限與在瀏覽器登入同一帳號相同。
- `bb_*` 工具預設只讀；`bb_mark_reviewed`、`bb_raw_request` 的非 GET 方法在 `allowBlackboardWrites` 未開時會在任何網絡請求前被拒。`bb_raw_request` 只接受 `/learn/api/` 路徑前綴；下載只准 Blackboard／CPCE 網域。

## 檔案結構

```text
index.js                    入口：圖書館 + LMS + Portal/My.SPEED/Webmail 工具註冊
cordis.patch.yml            bundle row，id=cpce-portal
lib/portal-forms.js         PolyU Shibboleth 的寬鬆表單解析（unquoted attributes / myForm）
lib/portal-auth.js          Portal ADFS session、My.SPEED Shibboleth/myForm 登入、XSRF API
lib/portal-apps.js          從門戶 HTML 取回核心服務連結
lib/portal-credentials.js   共用憑據解析（`CPCE_USERNAME` / `CPCE_PASSWORD`）
lib/myspeed.js              My.SPEED 讀取 API、課表展開、各 view renderer
lib/webmail.js              Outlook token / REST fetch、資料夾、訊息、附件、草稿／發送
tools/portal.js             portal_status, portal_apps
tools/myspeed.js            my_speed
tools/webmail.js            webmail_* 七個工具
tools/                      原圖書館工具（不變）
lms/lib, lms/tools          原 cpce-lms 工具（import 路徑已調整；HTTP 層允許自訂 content-type）
vendor/blackboard-mcp/      vendored blackboard-mcp@0.1.2 dist + zod/unpdf 等依賴；portal-integration.js 是 CPCE Portal 接線層（session adapter、AsyncLocalStorage、zod→JSON Schema、bb_session_status、tenant 修正）
test/unit.mjs               原有單元測試（node portal-plugin/test/unit.mjs）
test/blackboard-bridge.mjs  8 個 bridge 單元測試（node portal-plugin/test/blackboard-bridge.mjs）
docs/FEATURES.md            原圖書館功能長文
```

## 驗證記錄與限制

2026-12-15 在本機 DSH profile 以真實 CPCE 學生帳號驗證：

- `portal_status` / `portal_apps` 成功經 ADFS 登入，並讀到 Webmail、My.SPEED、Blackboard 三個門戶連結。
- `my_speed` 的 overview / timetable（週視圖和 date-range 展開）/ exams / subjects / programmes / profile 全部實測成功；`results` 被 403 拒絕時直接回報「學校尚未開放成績查詢」。
- Webmail：folder list、inbox list、search、read、attachment download、create draft + delete draft 全部成功；`webmail_send` 未確認時在零網絡請求下被拒；Outlook sendmail 請求格式由單元測試覆蓋。**沒有實際寄出一封真實郵件**（避免未經收件人同意的測試信）。
- `lms_login`、`lms_courses` 在新插件中實測成功；原本 library_* 已執行 `library_login` 驗證，其餘工具是原源碼原樣搬入。
- 單元測試 6/6 通過（以 `node portal-plugin/test/unit.mjs` 直接跑；本機沙盒的 `node --test` 子進程會被 EPERM 擋住，直接執行避開 runner 的 spawn）。

2026-12-23 在本機 DSH profile（v1.1.0）實測：

- 31 個 `bb_*` 工具全部註冊；`bb_whoami`、`bb_session_status`、`bb_list_courses`、`bb_get_course`、`bb_list_terms`、`bb_list_roster`、`bb_browse_course`、`bb_list_content`、`bb_get_content`、`bb_search_content`、`bb_list_files`、`bb_read_file`（SEHS3315 課件 PDF，第 1–1 頁）、`bb_list_grades`、`bb_get_grade_detail`、`bb_grade_summary`、`bb_todo`、`bb_calendar`、`bb_course_schedule`、`bb_announcements`、`bb_activity_stream`、`bb_list_conversations`、`bb_unread_counts`、`bb_attendance`、`bb_raw_request`、`bb_batch_request`、`bb_list_endpoints` 都有真實回應。
- `bb_todo` 預設 44 日窗已改成分 14 日查詢，實測成功列出逾期項目；`bb_get_grade_detail` 對沒有成績記錄的欄位不再 404；`bb_attendance` 不再 500；`bb_unread_counts` 輸出精簡。
- 未開 `allowBlackboardWrites` 時 `bb_mark_reviewed` 在任何網絡請求前被 `FORBIDDEN` 拒絕；批次（PUT）和 activity stream（POST）的純讀路徑可用。
- `bb_list_discussions`、`bb_download_course_files`、`bb_download_submission` 未有可用的真實 forum／提交檔做端對端驗證；分別走與已驗證路徑相同的 client 方法與下載 adapter。
- 單元測試：原有 7 項 + bridge 8 項全部通過（`node portal-plugin/test/unit.mjs`、`node portal-plugin/test/blackboard-bridge.mjs`）。

## 製作紀錄

- [docs/development/verification.md](docs/development/verification.md) — 2026-12-23 優化與實機驗證記錄
- [docs/development/bb-port-audit.md](docs/development/bb-port-audit.md) — 外部 blackboard-mcp 31 個工具的整合審計
- [vendor/blackboard-mcp/CPCE-PATCHES.md](vendor/blackboard-mcp/CPCE-PATCHES.md) — vendor 修補清單
- [CHANGELOG.md](CHANGELOG.md) — 版本沿革（v1.1.0 / v1.0.1 / 前身）
- [docs/DETAIL.md](docs/DETAIL.md) — 原圖書館工具的詳細說明
