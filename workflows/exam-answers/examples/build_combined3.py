# -*- coding: utf-8 -*-
"""Rebuild the combined SEHS3315 file: one appendix (formula sheet + periodic table) kept at the front."""
import os
import pymupdf
from PIL import Image, ImageDraw, ImageFont

BASE = r"C:\Users\32201\Documents\deepseek-harness\default-workspace"
B = os.path.join(BASE, "build")
SRC = os.path.join(BASE, "library-materials", "exam-papers", "SEHS3315_SPD3315")

PARTS = [
    ("2021/22  First Assessment", "2021-12",  os.path.join(B, "m_P2122.pdf"), [(1, 4), (7, 9)]),
    ("2022/23  First Assessment", "2022-12",  os.path.join(B, "m_P2223.pdf"), [(1, 4), (6, 7)]),
    ("2022/23  Late Assessment",  "2023-03",  os.path.join(B, "m_P2223L.pdf"), [(1, 4), (6, 7)]),
    ("2023/24  First Assessment", "2023-12",  os.path.join(B, "m_P2324.pdf"), [(1, 5), (7, 9)]),
    ("2023/24  Late Assessment",  "2024-03",  os.path.join(B, "m_P2324L.pdf"), [(1, 5), (7, 8)]),
    ("2024/25  First Assessment", "2024-12",  os.path.join(BASE, "SEHS3315_2024-25_试卷+答案.pdf"), [(1, 6), (9, 10)]),
    ("2024/25  Late Assessment",  "2025-03",  os.path.join(BASE, "SEHS3315_2024-25_LA_3月_试卷+答案.pdf"), [(1, 6), (9, 10)]),
    ("2024/25  Late Assessment",  "2025-04",  os.path.join(BASE, "SEHS3315_2024-25_LA_4月_试卷+答案.pdf"), [(1, 5), (8, 10)]),
    ("2025/26  First Assessment", "2025-12",  os.path.join(BASE, "SEHS3315_2025-26_试卷+答案.pdf"), [(1, 5), (8, 10)]),
    ("2025/26  Late Assessment",  "2026-08",  os.path.join(BASE, "SEHS3315_2025-26_LA_试卷+答案.pdf"), [(1, 5), (8, 10)]),
]

# ---- content (papers) ----
out = pymupdf.open()
starts = []
for title, tag, path, ranges in PARTS:
    src = pymupdf.open(path)
    starts.append((title, tag, out.page_count + 4))   # +1 cover, +2 appendix, +1 0->1 based
    for a, b in ranges:
        out.insert_pdf(src, from_page=a - 1, to_page=b - 1)
    src.close()
print("content pages:", out.page_count)

# ---- cover ----
W, H = 1240, 1754
im = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(im)
YA = r"C:\Windows\Fonts\msyh.ttc"
YB = r"C:\Windows\Fonts\msyhbd.ttc"
AR = r"C:\Windows\Fonts\arial.ttf"
ARB = r"C:\Windows\Fonts\arialbd.ttf"

def f(p, s):
    return ImageFont.truetype(p, s)

d.text((90, 120), "SEHS3315  Material Science of", font=f(ARB, 34), fill="#111111")
d.text((90, 165), "Electrical Engineering", font=f(ARB, 34), fill="#111111")
d.text((90, 235), "近五年试卷与参考答案  (2021/22 – 2025/26)", font=f(YA, 34), fill="#111111")
d.line([90, 300, W - 90, 300], fill="#111111", width=4)

d.text((90, 340), "目 录", font=f(YB, 26), fill="#111111")
y = 400
d.text((110, y), " 0.  附录：公式表 · 元素周期表", font=f(YA, 24), fill="#111111")
d.text((820, y), "Appendix", font=f(AR, 22), fill="#333333")
d.text((1010, y), "p.2", font=f(AR, 22), fill="#333333")
y += 52
for i, (title, tag, page) in enumerate(starts, 1):
    d.text((110, y), "%2d.  %s" % (i, title), font=f(AR, 24), fill="#111111")
    d.text((820, y), tag, font=f(AR, 22), fill="#333333")
    d.text((1010, y), "p.%d" % page, font=f(AR, 22), fill="#333333")
    y += 52

y += 30
d.text((90, y), "说明", font=f(YB, 24), fill="#111111")
y += 40
for line in [
    "各卷重复的附录已抽出，只在开头保留一份公式表与元素周期表（p.2–3）。",
    "每套卷子按 \u201c原卷题目在前、参考答案在后\u201d 合并；页脚保留原卷页码，答案部分另编 1..N 页。",
    "相图与曲线读数按卷面图标注；答案中的 \u201c读图 \u2248\u201d 表示从图上量取，允许合理误差。",
    "答案版式与课程 suggested solution 一致：Question N \u2192 Answer 框 \u2192 Step 1/2/3 + \u25cb/\u2022 条目 + 右侧分值。",
]:
    d.text((110, y), line, font=f(YA, 19), fill="#222222")
    y += 38

im.save(os.path.join(B, "cover3.png"))
cover = pymupdf.open()
pg = cover.new_page(width=595.28, height=841.89)
pg.insert_image(pg.rect, filename=os.path.join(B, "cover3.png"))

# ---- appendix pages (from 2025/26 paper: Appendix I formulas + Appendix II periodic table) ----
appendix = pymupdf.open(os.path.join(SRC, "2526_1_SEHS3315.pdf"))

final = pymupdf.open()
final.insert_pdf(cover)
final.insert_pdf(appendix, from_page=5, to_page=6)   # pages 6-7 of that paper
final.insert_pdf(out)

toc = [[1, "Cover", 1], [1, "Appendix - Formula Sheet and Periodic Table", 2]]
for title, tag, page in starts:
    toc.append([1, "%s  (%s)" % (title.replace("  ", " "), tag), page])
final.set_toc(toc)
final.set_metadata({"title": "SEHS3315 Material Science of Electrical Engineering - Past Papers and Suggested Solutions 2021/22-2025/26",
                    "author": "", "subject": "", "keywords": ""})

dest = os.path.join(BASE, "SEHS3315_近五年试卷+参考答案_2021-2026.pdf")
final.save(dest, garbage=4, deflate=True)
print("wrote", dest, final.page_count, "pages")
for t in starts:
    print(t)
final.close()
