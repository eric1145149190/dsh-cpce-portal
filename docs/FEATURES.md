# CPCE Portal · 原图书馆工具能力清单

> 这是从 `@local/cpce-library` 迁入的旧工具归档说明；Webmail、My.SPEED、Blackboard 和安装方法请看根目录的 [README](../README.md)。

> 2026-12-04：v0.4.0 合并了论文工具，v0.5.0 补齐了 G15 / G4 / G6 / G7 / G9 / G13 / G14-A，并探明 G11 / G12 在本校不可行。
> 这份文档给使用者核对「现在有什么、哪些还没有」；带状态的那张表就是结论。

---

## 一、16 个工具

| 工具 | 做什么 | 要登录 |
| --- | --- | --- |
| `library_search` | 馆藏检索：书/电子书/期刊/文章/音像；题名、作者、主题、ISBN、ISSN；纸本或在线；翻页 | 否 |
| `library_record` | 单条记录详情：完整书目、ISBN、全部馆藏地+索书号+可借状态、目录链接 | 否 |
| `library_databases` | 数据库 A-Z，含馆方代理链接 | 否 |
| `library_cite` | 记录 **或 DOI** → APA7 / IEEE / Chicago / BibTeX / RIS | 否 |
| `library_exam` | 历年试卷：课程代码/科目名检索，学年筛选，可下载 PDF | 是 |
| `library_exam_guide` | 试卷 → 答案 PDF 的 SOP 与脚本路径 | 否 |
| `library_login` | 登录探针：是否成功、落点、耗时、缓存时长 | 是 |
| `library_materials` | 盘点 `library-materials/`：试卷、论文、参考文献 | 否 |
| `library_save_references` | 按写作主题累积书目；**docIds 与 DOIs 可混用，同一篇只存一次** | 否 |
| `library_read` | 读 PDF 正文，按页窗口返回；JS 抽不出时自动用 PyMuPDF 重试 | 否 |
| `library_pages` | 把 PDF 指定页渲染成 PNG，交给视觉模型看（扫描件、公式、图表） | 否 |
| `paper_search` | Crossref 检索：关键词、作者、刊名、ISSN、年份区间、文献类型；标平台与是否被拦 | 否 |
| `paper_download` | 按 DOI 走代理下载 PDF，校验、落盘、写 manifest，并报告文本层字数 | 是 |
| `paper_list` | 读 manifest 并**校验文件是否还在**（missing / 大小不符），可 `fix: true` 清理 | 否 |
| `paper_platforms` | 平台与访问方式一览 | 否 |
| `library_cnki` | 拼好 CNKI 检索 URL（走代理登录），可打开浏览器 | 否 |

---

## 二、这一轮补上的能力

### G15 清单与磁盘对账

- `paper_list` 逐行 `stat`：文件不在 → 标 `missing`；大小与记录差 >1 KB → 标 `size now … KB`。
- 同时兼容两种历史路径写法（`library-materials/papers/acm/x.pdf` 与 `acm/x.pdf`），旧 manifest 不再误报。
- `fix: true` 把失效行从 manifest 删掉。

### G6 论文/试卷正文

- `library_read`：`doi` 或 `path`，`fromPage` / `maxPages` / `maxChars` 控制窗口。
- 两级抽取：内置纯 JS 抽取器先行；若每页不足 40 字符（期刊 PDF 常见的 CID 字体），自动切 PyMuPDF 重读 —— 实测 ACM 那篇从 32 字符变成 7708 字符。
- `paper_download` 落盘后报告「文本层 N 字符 / 无文本层」，manifest 记 `text_chars`。

### G4 Crossref 过滤

`paper_search` 新增 `author`、`journal`、`yearFrom`、`yearTo`、`type`（journal-article / proceedings-article / book-chapter / book / posted-content / dissertation / report），`query` 变为可选；结果显示生效的过滤条件与命中总数。

### G7 跨源去重

- 每条书目有三个身份键：`doc:<docId>`、`doi:<DOI>`、`title:<规范化题名>@<年>`。
- `library_save_references` 接受 `dois`（Crossref 取元数据转成同一种书目结构），与 `docIds` 混用；命中任一身份键即视为同一篇，不重复写入。
- `library_cite` 同样接受 `dois`，混合也行。
- 旧主题目录里已有的条目按三种键逐一比对，升级后再次保存不会产生副本。

### G9 会话落盘

- 代理登录成功后，把 **libproxy 域**的 cookie（不含 ADFS 的）写到 `~/.dsh/library-session.json`，权限 600，带 `expiresAt`（默认 8 小时）。
- 下次 DSH 启动、第一次需要登录时先读它：实测重启进程后 `restored=true`，免重登。
- 仍然每 10 分钟走一次内存缓存；落盘只是跨进程。
- 敏感提示：文件里是明文的 libproxy 会话 cookie，不含账号密码；不想要就设 `persistSession: false`。

### G13 中文库

- 实测学校订了 CNKI 三套：中國期刊全文數據庫（~8,700 刊）、CNKI eBooks（~7,300 本）、工具書庫。
- `library_cnki` 拼 `kns8s` 检索 URL（主题/篇名/关键词/作者/文献来源五种字段），外面套 `libproxy` 登录入口，可选直接开浏览器。
- 不做自动检索/下载：oversea 站是 JS SPA + 加密参数，爬它不划算；全文在浏览器里手动下。

### G14-A 扫描件看图

- `library_pages`：PyMuPDF 渲染指定页（最多 20 页/次，60–220 dpi）到 `build/pages/<hash>/pNNN.png`，返回路径。
- 用途：试卷扫描件、公式与相图；比 OCR 准，也不需要装 tesseract（本机没有）。
- 已验证：ACM 论文第 1 页渲染成功。

---

## 三、探明后判定不可行的两项

### G11 课程书单 / course reserve —— 不可行

- Primo 的 `CourseReserves` 检索域对任何关键词都返回 0 条（`MyInstitution` 同关键词有 24,344 条，说明不是参数错）。
- 本机 Blackboard 材料里也没有书单：只有试卷与讲义（`lms-materials/` 下 7 门课的文件名逐个看过）。
- 结论：**没有数据源**。除非学校启用 Alma 的 Course Reserves，否则做不出来。

### G12 借阅 / 到期 / 罚款 —— 接口拒绝

- SAML 登录 Primo **成功**（`suprimaExtLogin` → ADFS → ACS，拿到登录态与 patron id）。
- 但 `myaccount/loans`、`fines`、`requests`、`counters` 全部返回 `{"reply-code":"0002","reply-text":"The patron ID is invalid"}`；`myaccount` 的服务目录本身能读到，说明会话有效但读者映射不过。
- 试过：`patronId` / `patron` / `userId` / 完整 loginId / 路径段 / `x-patron-id` 头 / Bearer 头，均同一错误。
- 判断：要么 SSO 的 NameID 没映射到 Alma 读者，要么前端还需要一次 JWT 交换（SPA 里没找到公开入口）。
- 替代：你在**agent 浏览器里自己登录** Primo 后，我可以直接读页面（不碰你的密码）；这不算插件能力。

---

## 四、实测记录（2026-12-04）

| 项目 | 结果 |
| --- | --- |
| 工具注册 | 16 个，参数/输出契约校验通过 |
| `paper_list` | 9 篇，0 missing（修好路径兼容后） |
| `library_read`（ACM DOI） | 34 页，前 2 页 7,708 字符，走 PyMuPDF |
| `library_read`（SEHS3315 试卷） | 7 页，第 1 页 283 字符，走 JS |
| `library_pages` | 试卷第 1 页 → `<cwd>/build/pages/ca04b0339b/p001.png`，肉眼看得到题头与常数表 |
| `library_cite`（DOI） | APA 7 生成成功（含 429 退避重试） |
| `library_save_references`（DOI） | 首次 added 1，同 DOI 再来 added 0 |
| `library_cnki` | 生成代理检索 URL（主题＝供应链金融） |
| 会话落盘 | 文件 1,445 字节、5 个 libproxy cookie；新进程 `restored=true` |
| `library_search` | 568 条命中（"supply chain finance"） |
| `paper_search` | 3 条（含被拦平台标注），过滤条件生效 |
| Primo SAML 登录 | 成功，落到带 `loginId` 的搜索页 |
| Primo 借阅接口 | 0002 patron ID invalid |
| 真实下载 | 未重下；`paper_download` 对已存在 DOI 正确返回路径 |

---

## 五、明确不做

1. 账号写操作：预约、续借、催还、缴费。
2. 单册级状态（某册被谁借走、到期日、队列）。
3. 订阅判断：下载失败不等于学校没订。
4. ScienceDirect / Wiley 程序化自动 PDF（403）——失败时给出 Computer Use 接手提示，下载后用 `library_import_pdf` 归档。
5. CNKI 程序化自动检索/下载（JS SPA + 加密参数）——给出 Computer Use 接手提示，下载后用 `library_import_file` 归档。
6. 扫描件 OCR 出纯文字（本机无 tesseract；用 `library_pages` 看图代替）。
7. 绕过登录：所有受限内容都要你的账号。

---

## 六、缺口状态总表

| # | 缺口 | 状态 |
| --- | --- | --- |
| G1 | Crossref 邮箱 `test@example.com` | 未改（1 行，等你的邮箱） |
| G2 | DOI ↔ 馆藏纸本联动 | 未做 |
| G3 | 批量下载 DOI | 未做 |
| G4 | Crossref 年份/类型/刊名/作者过滤 | **已解决** |
| G5 | 事前判断是否在订阅内 | 未做（需 SFX/Link Resolver） |
| G6 | 论文 PDF 抽正文 | **已解决**（JS + PyMuPDF 双级） |
| G7 | 跨源去重 | **已解决**（三键身份 + DOIs 入参） |
| G8 | 论文整批导出 .ris/.bib | 未做 |
| G9 | 会话落盘 | **已解决**（libproxy cookie，8 小时，600 权限） |
| G10 | MFA/2FA | 未做（若触发需人工接管） |
| G11 | 课程书单 / course reserve | **不可行**（无数据源，已探明） |
| G12 | 借阅到期 / 罚款 | **不可行**（接口 0002，已探明） |
| G13 | 中文库 | **部分解决**（检索页跳转 + Computer Use 接手；不程序化下全文） |
| G14 | 扫描件 OCR | **部分解决**（渲染看图；无自动 OCR） |
| G15 | manifest 与磁盘对账 | **已解决**（missing/size + fix） |

---

## 七、文件与配置

新增/改动：

```
lib/pdf.js           纯 JS 抽文本（从 lms 插件搬入，返回逐页文本）
lib/pdf-text.js      两级抽取：JS → PyMuPDF
lib/pdf-file.js      路径解析 + 页面渲染
lib/pdf_pages.py     PyMuPDF 渲染脚本
lib/pdf_text.py      PyMuPDF 文本脚本
lib/python.js        定位 bundled python + 运行脚本
lib/crossref.js      Crossref 检索/单条/转书目
lib/identity.js      三键身份与跨源合并
lib/papers.js        清单路径兼容 paperPath() + writeManifest()
lib/session.js       cookie 主机跟踪 + 落盘/恢复
tools/read.js        library_read
tools/pages.js       library_pages
tools/cnki.js        library_cnki
tools/papers.js      过滤、文本层、文件对账
tools/catalogue.js   library_cite 支持 DOIs
tools/references.js  library_save_references 支持 DOIs
```

新增配置项：`paperTimeoutMs`（60000）、`persistSession`（true）、`persistTtlMs`（28800000）、`openOnFailure`（true）、`pythonPath`（空＝自动找 bundled python）。
