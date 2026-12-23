
import re
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

SERIF = "Times New Roman"
EA = "PMingLiU"
TEXTW = 16.2   # cm usable width

doc = Document()

for s in doc.sections:
    s.page_width = Cm(21.0); s.page_height = Cm(29.7)
    s.top_margin = Cm(2.2); s.bottom_margin = Cm(1.9)
    s.left_margin = Cm(2.4); s.right_margin = Cm(2.4)

# ---- base style ----
normal = doc.styles['Normal']
normal.font.name = SERIF
normal.font.size = Pt(10.5)
rpr = normal.element.get_or_add_rPr()
rf = rpr.find(qn('w:rFonts'))
if rf is None:
    rf = rpr.makeelement(qn('w:rFonts'), {}); rpr.append(rf)
rf.set(qn('w:ascii'), SERIF); rf.set(qn('w:hAnsi'), SERIF); rf.set(qn('w:eastAsia'), EA)
normal.paragraph_format.space_after = Pt(2)
normal.paragraph_format.line_spacing = 1.0

TOKEN = re.compile(r'(\*\*.+?\*\*|_\{.+?\}|\^\{.+?\})')

def emit(par, text, italic=False, size=None, bold=False):
    for part in TOKEN.split(text):
        if not part: continue
        if part.startswith('**') and part.endswith('**'):
            r = par.add_run(part[2:-2]); r.bold = True
        elif part.startswith('_{') and part.endswith('}'):
            r = par.add_run(part[2:-1]); r.font.subscript = True
        elif part.startswith('^{') and part.endswith('}'):
            r = par.add_run(part[2:-1]); r.font.superscript = True
        else:
            r = par.add_run(part)
        if italic: r.italic = True
        if bold and not (part.startswith('**')): r.bold = True
        if size: r.font.size = Pt(size)
        r.font.name = SERIF
        r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)

def set_borders(par, sz=12, space=1, color="000000", edge="bottom"):
    pPr = par._p.get_or_add_pPr()
    pbdr = pPr.find(qn('w:pBdr'))
    if pbdr is None:
        pbdr = pPr.makeelement(qn('w:pBdr'), {}); pPr.append(pbdr)
    el = pbdr.makeelement(qn('w:' + edge), {qn('w:val'): 'single', qn('w:sz'): str(sz),
                                            qn('w:space'): str(space), qn('w:color'): color})
    pbdr.append(el)

def center(text, size=11, bold=False, after=0, before=0, italic=False):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    emit(p, text, italic=italic, size=size, bold=bold)
    return p

def hr(thick=True):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 0.6
    set_borders(p, sz=18 if thick else 6)
    return p

# ---- footer: Page X of Y ----
def add_field(par, code):
    r = par.add_run()
    b = OxmlElement('w:fldChar'); b.set(qn('w:fldCharType'), 'begin')
    i = OxmlElement('w:instrText'); i.set(qn('xml:space'), 'preserve'); i.text = code
    e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), 'end')
    r._r.append(b); r._r.append(i); r._r.append(e)
    r.font.name = SERIF; r.font.size = Pt(10)

foot = doc.sections[0].footer.paragraphs[0]
foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
foot.paragraph_format.space_before = Pt(0)
emit(foot, "Page ", size=10)
add_field(foot, " PAGE ")
emit(foot, " of ", size=10)
add_field(foot, " NUMPAGES ")

def make_box(width_cm=TEXTW):
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    tbl = t._tbl
    tblPr = tbl.tblPr
    lay = tblPr.makeelement(qn('w:tblLayout'), {}); lay.set(qn('w:type'), 'fixed'); tblPr.append(lay)
    tblW = tblPr.find(qn('w:tblW'))
    if tblW is None:
        tblW = tblPr.makeelement(qn('w:tblW'), {}); tblPr.append(tblW)
    tblW.set(qn('w:type'), 'dxa'); tblW.set(qn('w:w'), str(int(width_cm*567)))
    grid = tbl.find(qn('w:tblGrid'))
    if grid is not None:
        for gc in grid.findall(qn('w:gridCol')):
            gc.set(qn('w:w'), str(int(width_cm*567)))
    cell = t.rows[0].cells[0]
    cell.width = Cm(width_cm)
    # cell margins
    tcPr = cell._tc.get_or_add_tcPr()
    mar = OxmlElement('w:tcMar')
    for side, v in (('top','60'),('start','120'),('bottom','60'),('end','120')):
        el = OxmlElement('w:'+side); el.set(qn('w:w'), v); el.set(qn('w:type'),'dxa'); mar.append(el)
    tcPr.append(mar)
    return cell

def cp(cell, text, indent=0.0, before=0, after=2, italic=False, bold=False, size=None, align=None):
    p = cell.add_paragraph()
    if align is not None: p.alignment = align
    p.paragraph_format.left_indent = Cm(indent)
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.line_spacing = 1.0
    emit(p, text, italic=italic, size=size, bold=bold)
    return p

print("helpers ready")