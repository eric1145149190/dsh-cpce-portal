
import re
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn

ASCII_FONT = "Calibri"
EA_FONT = "Microsoft YaHei"
MATH_FONT = "Cambria Math"

doc = Document()

# page setup
for s in doc.sections:
    s.page_width = Cm(21.0); s.page_height = Cm(29.7)
    s.top_margin = Cm(2.0); s.bottom_margin = Cm(2.0)
    s.left_margin = Cm(2.2); s.right_margin = Cm(2.2)

def style_font(style, size=None, bold=None, color=None, ascii_f=ASCII_FONT, ea_f=EA_FONT):
    f = style.font
    f.name = ascii_f
    if size: f.size = Pt(size)
    if bold is not None: f.bold = bold
    if color: f.color.rgb = color
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = rpr.makeelement(qn('w:rFonts'), {}); rpr.append(rfonts)
    rfonts.set(qn('w:ascii'), ascii_f); rfonts.set(qn('w:hAnsi'), ascii_f)
    rfonts.set(qn('w:eastAsia'), ea_f)

normal = doc.styles['Normal']
style_font(normal, 10.5)
normal.paragraph_format.space_after = Pt(3)
normal.paragraph_format.line_spacing = 1.15

for name, sz, col in [('Heading 1', 17, RGBColor(0x1F,0x3B,0x64)),
                      ('Heading 2', 13.5, RGBColor(0x1F,0x3B,0x64)),
                      ('Heading 3', 11.5, RGBColor(0x33,0x33,0x33)),
                      ('Title', 24, RGBColor(0x1F,0x3B,0x64))]:
    st = doc.styles[name]
    style_font(st, sz, True, col)
    st.paragraph_format.space_before = Pt(10 if name!='Title' else 0)
    st.paragraph_format.space_after = Pt(4)
    st.paragraph_format.keep_with_next = True

TOKEN = re.compile(r'(\*\*.+?\*\*|_\{.+?\}|\^\{.+?\})')

def emit(paragraph, text, base_italic=False, size=None):
    for part in TOKEN.split(text):
        if not part: continue
        if part.startswith('**') and part.endswith('**'):
            r = paragraph.add_run(part[2:-2]); r.bold = True
        elif part.startswith('_{') and part.endswith('}'):
            r = paragraph.add_run(part[2:-1]); r.font.subscript = True
        elif part.startswith('^{') and part.endswith('}'):
            r = paragraph.add_run(part[2:-1]); r.font.superscript = True
        else:
            r = paragraph.add_run(part)
        if base_italic: r.italic = True
        if size: r.font.size = Pt(size)
        r.font.name = ASCII_FONT
        r._element.rPr.rFonts.set(qn('w:eastAsia'), EA_FONT)

def P(text, style=None, indent=0.0, before=0, after=3, italic=False, size=None):
    p = doc.add_paragraph(style=style)
    p.paragraph_format.left_indent = Cm(indent)
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    emit(p, text, italic, size)
    return p

def H1(t): 
    p = doc.add_heading(level=1); emit(p, t); return p
def H2(t):
    p = doc.add_heading(level=2); emit(p, t); return p
def H3(t):
    p = doc.add_heading(level=3); emit(p, t); return p

def F(text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(1.0)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    for part in TOKEN.split(text):
        if not part: continue
        if part.startswith('_{') and part.endswith('}'):
            r = p.add_run(part[2:-1]); r.font.subscript = True
        elif part.startswith('^{') and part.endswith('}'):
            r = p.add_run(part[2:-1]); r.font.superscript = True
        elif part.startswith('**') and part.endswith('**'):
            r = p.add_run(part[2:-2]); r.bold = True
        else:
            r = p.add_run(part)
        r.font.name = MATH_FONT; r.font.size = Pt(10.5); r.italic = True
        r._element.rPr.rFonts.set(qn('w:eastAsia'), EA_FONT)
    return p

def ANS(text, indent=0.0):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(indent)
    p.paragraph_format.space_before = Pt(1)
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run("答 ")
    r.bold = True; r.font.color.rgb = RGBColor(0x9C,0x27,0x2B)
    r.font.name = ASCII_FONT
    r._element.rPr.rFonts.set(qn('w:eastAsia'), EA_FONT)
    emit(p, text)
    for run in p.runs[1:]:
        run.font.color.rgb = RGBColor(0x7A,0x1F,0x22)
    return p

def NOTE(text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.6)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(5)
    emit(p, text, base_italic=True, size=9)
    for r in p.runs: r.font.color.rgb = RGBColor(0x66,0x66,0x66)
    return p

def BUL(text, indent=0.6):
    p = doc.add_paragraph(style='List Bullet')
    p.paragraph_format.left_indent = Cm(indent)
    p.paragraph_format.space_after = Pt(2)
    emit(p, text)
    return p

def rule():
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(2); p.paragraph_format.space_after = Pt(6)
    pPr = p._p.get_or_add_pPr()
    pbdr = pPr.makeelement(qn('w:pBdr'), {})
    bottom = pbdr.makeelement(qn('w:bottom'), {qn('w:val'):'single', qn('w:sz'):'6', qn('w:space'):'1', qn('w:color'):'BFBFBF'})
    pbdr.append(bottom); pPr.append(pbdr)


def set_widths(table, widths_cm):
    table.autofit = False
    tbl = table._tbl
    tblPr = tbl.tblPr
    layout = tblPr.find(qn('w:tblLayout'))
    if layout is None:
        layout = tblPr.makeelement(qn('w:tblLayout'), {}); tblPr.append(layout)
    layout.set(qn('w:type'), 'fixed')
    total = int(sum(widths_cm) * 567)
    tblW = tblPr.find(qn('w:tblW'))
    if tblW is None:
        tblW = tblPr.makeelement(qn('w:tblW'), {}); tblPr.append(tblW)
    tblW.set(qn('w:type'), 'dxa'); tblW.set(qn('w:w'), str(total))
    grid = tbl.find(qn('w:tblGrid'))
    if grid is not None:
        cols = grid.findall(qn('w:gridCol'))
        for i, w in enumerate(widths_cm):
            if i < len(cols):
                cols[i].set(qn('w:w'), str(int(w * 567)))
    for row in table.rows:
        for idx, c in enumerate(row.cells):
            if idx < len(widths_cm):
                c.width = Cm(widths_cm[idx])

print("helpers ready")
