# -*- coding: utf-8 -*-
"""Build a CPCE-style "suggested solution" DOCX from a JSON spec.

Usage:  python exam_answers.py spec.json out.docx

The spec (see answers.example.json):
{
  "title":    "Suggested Solution",
  "subtitle": "SEHS3315  Material Science of Electrical Engineering     Semester One 2025/26",
  "questions": [
    {"n": 1, "blocks": [ ... ]},
    ...
  ]
}

Block forms:
  ["lbl", text]                 part label, bold, e.g. "(a)  (ii)    (5 marks)"
  ["s",   n, text, marks]       "Step n: text" with an optional right-aligned "(x marks)"
  ["b",   text, marks]          hollow-bullet sub item
  ["bd",  text, marks]          solid-bullet item
  ["eq",  text, marks]          italic formula line
  ["res", text, marks]          bold result line
  ["pic", path, width_cm]       picture, centred (path relative to the spec file)

Inline markup: **bold**, _{subscript}, ^{superscript}.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from docx_style_cpce import *          # doc, emit, make_box, center, hr, Pt, Cm, SERIF, EA, qn
from docx.enum.text import WD_TAB_ALIGNMENT

MARKS_TAB = Cm(15.3)                   # right tab stop for the "(x marks)" column


def title_line(text, size=14):
    p = doc.add_paragraph(); p.paragraph_format.space_after = Pt(1)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(size)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)


def question_head(n):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run("Question %d (25 marks)" % n)
    r.bold = True; r.underline = True; r.font.size = Pt(11)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)


def _mark(p, marks):
    if not marks:
        return
    p.paragraph_format.tab_stops.add_tab_stop(MARKS_TAB, WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run("\t(" + str(marks).replace(" ", u"\u00a0") + ")")
    r.italic = True; r.bold = True; r.font.size = Pt(10)


def add_table(cell, data, widths=None, pt=9, header=True):
    """Nested bordered table inside the answer box (for truth tables / state tables)."""
    rows, cols = len(data), len(data[0])
    t = cell.add_table(rows=rows, cols=cols)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    tbl = t._tbl
    tblPr = tbl.tblPr
    borders = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        el = OxmlElement('w:' + edge)
        el.set(qn('w:val'), 'single'); el.set(qn('w:sz'), '6')
        el.set(qn('w:space'), '0'); el.set(qn('w:color'), '000000')
        borders.append(el)
    tblPr.append(borders)
    for i, row in enumerate(data):
        t.rows[i].height = Cm(0.52)
        trPr = t.rows[i]._tr.get_or_add_trPr()
        cs = OxmlElement('w:cantSplit')
        trPr.append(cs)
        for j, val in enumerate(row):
            c = t.cell(i, j)
            if widths:
                c.width = Cm(widths[j])
            p = c.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            p.paragraph_format.keep_with_next = (i < rows - 1)
            emit(p, str(val), size=pt, bold=(header and i == 0))
    return t


def render(cell, block, keep=False):
    kind = block[0]
    if kind == "lbl":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(6); p.paragraph_format.space_after = Pt(2)
        if keep:
            p.paragraph_format.keep_with_next = True
        emit(p, block[1], size=10, bold=True)
    elif kind == "s":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        r = p.add_run("Step %d: " % block[1]); r.bold = True; r.font.size = Pt(10)
        emit(p, block[2], size=10)
        _mark(p, block[3] if len(block) > 3 else None)
    elif kind in ("b", "bd"):
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35 if kind == "b" else 1.0)
        p.paragraph_format.space_after = Pt(1)
        r = p.add_run(u"\u25cb  " if kind == "b" else u"\u2022  "); r.font.size = Pt(10)
        emit(p, block[1], size=10)
        _mark(p, block[2] if len(block) > 2 else None)
    elif kind == "eq":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35)
        p.paragraph_format.space_before = Pt(2); p.paragraph_format.space_after = Pt(2)
        emit(p, block[1], italic=True, size=10)
        _mark(p, block[2] if len(block) > 2 else None)
    elif kind == "res":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.0)
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        emit(p, block[1], bold=True, size=10)
        _mark(p, block[2] if len(block) > 2 else None)
    elif kind == "pic":
        p = cell.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(4)
        p.add_run().add_picture(block[1], width=Cm(block[2] if len(block) > 2 else 9.0))
    elif kind == "tbl":
        add_table(cell, block[1], block[2] if len(block) > 2 else None)
    else:
        raise ValueError("unknown block kind: %r" % (kind,))


def main(spec_path, out_path):
    spec = json.load(open(spec_path, encoding="utf-8"))
    base = os.path.dirname(os.path.abspath(spec_path))

    title_line(spec.get("title", "Suggested Solution"))
    center(spec.get("subtitle", ""), size=10, after=2)
    hr(True)

    for q in spec["questions"]:
        question_head(q["n"])
        cell = make_box()
        blocks = q["blocks"]
        for idx, block in enumerate(blocks):
            b = list(block)
            if b[0] == "pic" and not os.path.isabs(b[1]):
                b[1] = os.path.join(base, b[1])
            nxt = blocks[idx + 1][0] if idx + 1 < len(blocks) else None
            render(cell, b, keep=(nxt == "pic"))
        first = cell.paragraphs[0]
        if not first.text.strip() and len(cell.paragraphs) > 1:
            first._element.getparent().remove(first._element)

    doc.save(out_path)
    print("wrote", out_path)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
