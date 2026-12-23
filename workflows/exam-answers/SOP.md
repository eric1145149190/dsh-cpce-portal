# 试卷 → 参考答案 流水线（SOP）

> 这套流程是 2025/26 学期做 SEHS3315 时定下来的，换成任何科目都按同样步骤走。
> 目录里的脚本已经把这套版式固化，只需要准备一份 JSON。
>
> **本文由 `library-plugin` 携带**（`tools/workflow.js` 的 `library_exam_guide` 工具返回它），
> 不再放在工作区根目录。卷子出自 `library_exam`，落在 `library-materials/exam-papers/<科目>/`，
> 成品 PDF 出在工作区 `成品/<科目>_答案/`（2026-12-05 起不再堆在根目录）—— 流程知识归插件，产物归工作区。

---

## 1. 交付形态（用户的硬性要求，不要再问）

| 项 | 要求 |
|---|---|
| 文件数 | **每套卷子一个 PDF**（正卷 / LA 各一份；同一文件里有两套卷就拆成两份） |
| 顺序 | 看 **§1B**：无作答区才「原卷在前、答案在后」；有作答区就填在卷面 / 该题下插页 |
| 格式 | **只给 PDF**；中间 docx、答案 pdf 放 `build/` |
| 声明 | **一个字都不要**：不写版权、免责、仅供本人使用、「非官方答案」、「使用说明」、「备考要点」 |
| 答案版式 | 对齐课程已发布的 suggested solution：`Question N (25 marks)` → Answer 方框 → `Step 1/2/3` + ○/• 条目 + 右对齐 `(x marks)` |
| 语言 | 跟卷子一致（英文卷 → 英文解答）。**练习题 / 多选题 / 小测也一样：题干与选项用授课语言**（SEHS 系列英文学科 → 英文出题，解析可以留中文） |
| 数值 | 一律照原卷给定值，不擅自「修正」不合理数据；单位与有效数字跟原卷 |

---

## 1B. 答案放哪儿：先判卷面有没有作答区

取到原卷、渲染之后**立刻**做这一步。**每道小题单独判**，不要按整份卷子一刀切。

### 判定口径

| 情况 | 判据 | 走哪档 |
|---|---|---|
| 卷面只有题干，答题另纸 | 题后无横线、无方框、无成块留白 | **A 附页** |
| 题后有横线 / 方框 / 表格格 / 成块留白，高度 **≥ 约 1.2 cm**（能写 3 行） | 渲染后目视确认 | **B 填空位** |
| 有作答区但明显不够（多步推导 / 要求 sketch / 要列方程） | 按 B 写会溢出 | **C 插页** |

只画了一条细横线、下方紧接下一题的，**不算**作答区。拿不准就渲染该页看实际留白高度。

### A 附页：无作答区

现行流程不变：答案排成独立文档 → 原卷在前、答案在后 → 合并成一个 PDF。见 §5。

### B 填空位：答案写进卷面

- PyMuPDF 在**原页上叠加文字**（`insert_textbox`），**不重排原卷**；原卷版式、页码、图一行不动。
- 字体 Times-Roman（`fontname="tiro"`），字号 10 pt 起，放不下逐级下调，**下限 7.5 pt**。
- 答案仍按 `Step 1/2/3` + ○/• 组织，但**不写右对齐 `(x marks)`**——题号旁已印分值，再标一遍纯占地方。
- 不抄题干，只用 `(a)(ii)` 定位。

### C 插页：该题目下紧跟一页

- 插在**该题最后一页之后**（跨页题插在结束那页后），后续原卷内容顺延。
- 新页同尺寸（A4）、白底；页眉 `Question N (continued)`，正文仍用答案框 + `Step/○/•`。
- **原卷页脚与页码一律不动**；插页**不写页码**。全文页码因此不连续是预期的，不要「修正」。
- 一份卷子里 B 档与 C 档可以共存，按题各走各的。

### 技术要点

- 坐标靠 `office_render(pdf, pages=[...], dpi=100~105)` 渲染后目视标定，记成
  `{page, rect}` 列表写进该卷的 `layout.json`（与 `answers.json` 同目录，便于复核与复用）。
- 只叠加文字层，不转图片、不重绘原卷。
- **待补**：`exam_answers_overlay.py`（读 `layout.json` + `answers.json` → 填答后 PDF，
  支持 C 档插页）。脚本到位前按本节手工执行。

### 验收（B / C 档追加）

- 逐题渲染**填答后的页面**：文字没压到题干、图、页码，没溢出框线。
- C 档：插页位置正确；原卷页码文字**逐字未变**；总页数 = 原卷页数 + 插页数。
- B 档：每个 `(a)(ii)` 都有对应答案，没有漏题。

---

## 2. 取卷

1. `lms_courses(query="课程代码")` 先确认用户**实际在读**的科目代码 —— 试卷库里 `3315` 会同时命中 `CC3315` 与 `SEHS3315`，别张冠李戴。
2. `library_exam(keyword="SEHS3315", years=["2025/26","2024/25"], download=true)` 下载原卷到
   `library-materials/exam-papers/<科目>/`。
3. 找课程已发布的参考答案做**版式范本**：
   `lms_notes(course="<id>", mode="text", query="suggested solution", download=true)`
   典型路径 `lms-materials/<课程>/…suggested solution.pdf`。
4. **答题前先把课件过一遍**：`lms_notes(course="<id>", mode="text", query="<考点关键词>", download=true)`，
   读该章讲义再动笔。**优先用课件里出现过的方法、记号、画图惯例**。原卷的图画法与课件不一致时，
   按课件去理解题意，答案也按课件的讲法写（不是按原卷的怪画法、也不是按别处教材）。

---

## 3. 读题（最容易翻车的地方）

**读任何 PDF 先跑 `pdf_index.py`**，别直接把全文抽出来丢进上下文：

    python library-plugin\workflows\exam-answers\pdf_index.py <pdf>                  # 索引：页数 / 字符 / 串码页 / 建议
    python library-plugin\workflows\exam-answers\pdf_index.py <pdf> --page 3         # 按真页码取正文（不是数组下标）
    python library-plugin\workflows\exam-answers\pdf_index.py <pdf> --pages 9-15     # 取一段
    python library-plugin\workflows\exam-answers\pdf_index.py <pdf> --heads          # 每页首行，顺便报多套卷分界
    python library-plugin\workflows\exam-answers\pdf_index.py <pdf> --grep "grain size"   # 只回命中的页码

索引只回一个判定块，正文落在 `build/.pdfcache/<sha>/content.md`，同一份文件第二次取页
不再解析（几十页的论文省 400ms 级，页数越多越明显）。判定块给三样东西：

| 判定 | 含义 | 下一步 |
|---|---|---|
| `ok` | 有文字层、没串码 | 可整读；数字与图仍按下面两条核对 |
| `dirty` + `串码页 [2,5]` | 字体缺字，数值/公式错位 | **那几页必须渲染**，判定块已给出 `office_render(pdf, pages=[2,5], dpi=105)` |
| `scan` | 整份没有文字层（只有页眉页脚） | 别抽文本，走 `pdf2png.py` / `office_render` + `read_image` |

**`ok` 不等于数字可信。** 串码检测抓的是「英数卷里混进泰米尔 / 马拉雅拉姆 / 僧伽罗 / 私用区字符」
这类硬失败；字体做了正确子集映射、只是字形画歪的，检测不到，仍然要渲染核对。

- **不要相信纯文本提取的数字。** 这些卷子的数值常被设成数学粗体字体，pdfminer 抽出来会
  「重影 + 错字」（1.00 变成 1.55、0 被映射成 5），上下标还会散成独立行。
  → 一律 `office_render(pdf, pages=[...], dpi=100~105)` 渲染该页，**用眼睛核对每个数字**。
- **相图 / 曲线取数**：渲染 200 dpi → PIL 找图框与网格线做「像素 → 数值」标定 → 按列读曲线。
  例：Sn–Pb 图的 18.3 / 61.9 / 97.8 / 183 ℃、40 wt% Sn 的液相线 ≈235 ℃，都是这样量出来的；
  `%CW ↔ %EL`、`%CW ↔ σy` 同理。比目测准，答案里可以写「读图 ≈」。
- **一个 PDF 里可能装了多套卷**（例如 2425_1_LA_SEHS3315.pdf 实际含 2025-03-04 与 2025-04-05 两套，
  共 15 页）。`pdf_index.py` 会从页脚 `Page 1 of N` 重新开始的位置直接报 `SPLIT p9 起`，
  按它给的页码用 `--pages 1-8` / `--pages 9-15` 拆；页脚格式不规范导致没报出来的，用 `--heads` 人工看。

---

## 4. 写答案 JSON

模板见 `answers.example.json`。blocks 语法：

| block | 作用 |
|---|---|
| `["lbl", "(a)  (ii)    (5 marks)"]` | 小题标签（加粗） |
| `["s", 1, "说明文字", "2 marks"]` | `Step 1: …` + 右侧分值 |
| `["b", "…", "1 mark"]` | ○ 子条目 |
| `["bd", "…", "2 marks"]` | • 要点 |
| `["eq", "F_{A} = …", "2 marks"]` | 斜体公式行（支持 _{} ^{} ） |
| `["res", "结论"]` | 加粗结论行 |
| `["pic", "fig.png", 11.0]` | 居中插图，宽度 cm，路径相对 JSON |
| `["tbl", [[...表头...], [...行...]], [各列宽 cm]]` | 真值表 / 状态表（单线边框，行不跨页） |

规矩：
- 每个 `(x marks)` 之和**必须等于**该小题分值（25 分/题）。
- 题干要求 sketch 的，必须真画图（PIL 画，粗线、Times New Roman、标全 θ₁/θ₂/t/d）。
- 答案区**不重复抄题干**（原卷就在前面几页），只写 `(a)(ii)` 这种定位标签。

---

## 4B. 每个 Step 带课件出处（2026-12 起）

每条 `["s", n, ...]` 的说明末尾附课件出处，形如 `（课件 Ch.3 p.12）`：

- 出处**必须是真翻过的那一页**（`lms_notes` 读到的讲义页 / 章节号），不能凭印象编；
  一整题同类推导只在第一条 Step 标一次，别每行都标。
- 方法、记号、画图惯例来自课件时**尤其要标**——这是回头复核「讲的对不对」的唯一落点。
- 卷子本身给了公式表或数据表的，标成 `（原卷公式表 p.3）`。
- B 档（填空位）同样标，写短：`（Ch.3 p.12）`。

做完一套卷子还要**回收错题**：把学生答错 / 卡住的题记进 `study_record` 的 `mistake`
（`origin` 写「SEHS3315 2024-25 Q2(b)」这种，`cause` / `fix` 写清），
再给对应知识点记一条 `kind=quiz` 的掌握度证据。没有学习档案就先 `study_library create`。

---

## 5. 三步出货（A 档：附页）

    1) JSON → 答案 DOCX
       python library-plugin\workflows\exam-answers\exam_answers.py  spec.json  build\ans.docx

    2) DOCX → PDF
       用 office_convert 工具：office_convert(input="build/ans.docx", format="pdf")
       （本机没有 soffice，别再想命令行调用；返回的临时路径记下来）

    3) 原卷 + 答案 → 最终 PDF
       python library-plugin\workflows\exam-answers\exam_merge.py ^
           --paper   library-materials\exam-papers\SEHS3315_SPD3315\2526_1_SEHS3315.pdf ^
           --pages   1-7 ^
           --answers <第 2 步的临时 pdf> ^
           --out     SEHS3315_2025-26_试卷+答案.pdf ^
           --title   "SEHS3315 2025/26 Paper and Suggested Solution"

`--pages all` 表示整份；`--pages 9-15` 表示只取这段原卷页。

---

## 6. 验收

- `office_render` 抽查三处：**原卷最后一页**（确认没丢页）、**答案第一页**（版式）、
  **答案最后一页**（确认 Q4 完整）。
- 用 PyMuPDF 断言：答案区能匹配到 `Question 1..4` 四个标题。
- 每个 PDF 开头是原卷、页码 `Page X of N` 连续；答案区自带 1..M 页码，属正常。
- **出处抽查**：随机挑 2 条 `（课件 Ch.x p.y）`，翻回课件确认那一页真讲这个（§4B）。
- `present()` 只给最终 PDF。

---

## 7. 版式常量（已固化在 docx_style_cpce.py）

| 项 | 值 |
|---|---|
| 字体 | Times New Roman（东亚 PMingLiU），正文 10.5 pt / 框内 10 pt |
| 页面 | A4，上 2.2 / 下 1.9 / 左右 2.4 cm |
| 答案框 | 1×1 表格，宽 16.2 cm，单线边框，cell 边距 120 twips |
| 分值列 | 右制表位 15.3 cm，斜体加粗 |
| 页脚 | `Page X of Y`（PAGE / NUMPAGES 域） |
| 题头 | `Question N (25 marks)` 加粗下划线 11 pt，keep_with_next |

要改风格只动这一个文件，两个脚本都会跟着变。

---

## 8. 目录与现成实例

    library-plugin\workflows\exam-answers\
      SOP.md                 ← 本文件
      docx_style_cpce.py     ← 版式常量 + make_box / emit（唯一改风格的地方）
      exam_answers.py        ← JSON → 答案 DOCX
      exam_merge.py          ← 原卷 + 答案 → 最终 PDF
      pdf_index.py           ← 读任何 PDF 先跑它：索引 / 串码页 / 多套卷分界 / 按页取正文
      answers.example.json   ← 最小可用样例
      build_split.py         ← 实例：正卷（2026 年用过的实际生成脚本，可直接抄结构）
      build_la.py            ← 实例：LA
      build_cpce.py          ← 实例：整份 suggested solution 的长脚本
      build_new.py / build_solutions.py / build_combined*.py / build_docx_helpers.py
                             ← 实例：历史批次与合卷，作参考，不必照抄

`build_split.py` / `build_la.py` 里是一整套 `lbl / s / eq / res / pic` 实例；
它们与 `docx_style_cpce.py` 同目录，所以 import 还能直接跑。成品对照见工作区
`成品/SEHS3315_答案/` 与 `成品/SEHS3313_答案/` 下的 `*_试卷+答案.pdf`。
