
# -*- coding: utf-8 -*-
import sys, re
from docx_style_cpce import *

PAPER = sys.argv[1]
OUT   = sys.argv[2]

def H(text, size=12.5, before=0, after=2):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(size)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)

def QHEAD(n):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(3)
    r = p.add_run("Question %d (25 marks)" % n)
    r.bold = True; r.underline = True; r.font.size = Pt(11)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)
    p.paragraph_format.keep_with_next = True

def nb(m): return "(" + m.replace(" ", u"\u00a0") + ")"

RCOL = Cm(15.3)

def addmark(p, m):
    p.paragraph_format.tab_stops.add_tab_stop(RCOL, WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run("\t" + nb(m))
    r.italic = True; r.bold = True; r.font.size = Pt(10)

def BL(cell, kind, a, b=None, c=None):
    """kind: lbl | s | b | bd | eq | res | pic"""
    if kind == "lbl":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(6); p.paragraph_format.space_after = Pt(2)
        emit(p, a, size=10, bold=True)
    elif kind == "s":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        r = p.add_run("Step %d: " % a); r.bold = True; r.font.size = Pt(10)
        emit(p, b, size=10)
        if c:
            addmark(p, c)
    elif kind == "b":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35); p.paragraph_format.space_after = Pt(1)
        r = p.add_run(u"\u25cb  "); r.font.size = Pt(10)
        emit(p, a, size=10)
        if b:
            addmark(p, b)
    elif kind == "bd":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.0); p.paragraph_format.space_after = Pt(1)
        r = p.add_run(u"\u2022  "); r.font.size = Pt(10)
        emit(p, a, size=10)
        if b:
            addmark(p, b)
    elif kind == "eq":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35)
        p.paragraph_format.space_before = Pt(2); p.paragraph_format.space_after = Pt(2)
        emit(p, a, italic=True, size=10)
        if b:
            addmark(p, b)
    elif kind == "res":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.0)
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        emit(p, a, bold=True, size=10)
    elif kind == "pic":
        p = cell.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(4)
        p.add_run().add_picture(a, width=Cm(8.2))

# ---------------- 2025/26 ----------------
FIG = r"C:\Users\32201\Documents\deepseek-harness\default-workspace\insulator_string.png"

A25 = [
(1, [
 ("lbl", "(a)  (i)    (3 marks)"),
 ("res", "F : 1s^{2} 2s^{2} 2p^{5}   (9 electrons; 7 valence electrons)"),
 ("lbl", "(a)  (ii)    (5 marks)"),
 ("s", 1, "Identify the valences (charges) of the ions.", None),
 ("b", "Z_{1} = +1  (for Li^{+})", "1 mark"),
 ("b", "Z_{2} = -1  (for F^{-})", "1 mark"),
 ("s", 2, "Use the attractive energy formula.", None),
 ("eq", "E_{A} = - |Z_{1}||Z_{2}|e^{2} / (4\u03c0\u03b5_{0}r)", None),
 ("s", 3, "Substitute the given values.", None),
 ("b", "e = 1.6 x 10^{-19} C,  \u03b5_{0} = 8.85 x 10^{-12} F/m,  r = 1.46 \u00c5 = 1.46 x 10^{-10} m", None),
 ("eq", "E_{A} = - (1)(1)(1.6 x 10^{-19})^{2} / [4\u03c0(8.85 x 10^{-12})(1.46 x 10^{-10})]", None),
 ("s", 4, "Calculation.", None),
 ("eq", "E_{A} = - 1.58 x 10^{-18} J = - 9.85 eV", "2 marks"),
 ("lbl", "(a)  (iii)    (6 marks)"),
 ("s", 1, "Number density of Li atoms.", None),
 ("eq", "n = N_{A}\u03c1 / A = (6.02 x 10^{23} x 0.534) / 6.94 = 4.632 x 10^{22} atoms/cm^{3}", "2 marks"),
 ("s", 2, "Number of atoms in 5 cm^{3}.", None),
 ("eq", "N = n x V = 4.632 x 10^{22} x 5 = 2.316 x 10^{23} atoms", "2 marks"),
 ("s", 3, "Valence electrons per Li atom : 1s^{2}2s^{1} gives one.", None),
 ("eq", "Total = 2.316 x 10^{23} x 1 = 2.32 x 10^{23} electrons", "2 marks"),
 ("lbl", "(b)  (i)    (6 marks)"),
 ("s", 1, "BCC : n = 2, 4r = \u221a3 a", None),
 ("eq", "APF = 2(4/3 \u03c0r^{3}) / a^{3} = \u221a3\u03c0/8 = 0.68", "2 marks"),
 ("s", 2, "FCC : n = 4, 4r = \u221a2 a", None),
 ("eq", "APF = 4(4/3 \u03c0r^{3}) / a^{3} = \u03c0/(3\u221a2) = 0.74", "2 marks"),
 ("s", 3, "HCP : n = 6, c/a = 1.633", None),
 ("eq", "APF = 0.74", "2 marks"),
 ("lbl", "(b)  (ii)    (5 marks)"),
 ("s", 1, "Volume of the unit cell (a = 4.09 \u00c5 = 4.09 x 10^{-8} cm).", None),
 ("eq", "V_{cell} = a^{3} = 6.842 x 10^{-23} cm^{3}", "1 mark"),
 ("s", 2, "Mass of one cell (FCC, n = 4, A = 107.87 g/mol).", None),
 ("eq", "m = nA/N_{A} = (4 x 107.87)/(6.02 x 10^{23}) = 7.167 x 10^{-22} g", "2 marks"),
 ("s", 3, "Density and volume.", None),
 ("eq", "\u03c1 = m/V_{cell} = 10.48 g/cm^{3}   \u2192   V = 25/10.48 = 2.39 cm^{3}", "2 marks"),
]),
(2, [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("b", "80 wt% Sn lies between 61.9 and 97.8 wt% Sn, i.e. on the right of the eutectic point.", None),
 ("b", "Below 183 \u00b0C the alloy is \u03b1 + \u03b2 (no liquid); at 183 \u00b0C the first liquid (61.9 wt% Sn) appears.", "2 marks"),
 ("b", "Above 183 \u00b0C the alloy enters \u03b2 + L; the last solid disappears at the liquidus, about 207 \u00b0C.", "2 marks"),
 ("res", "First liquid at 183 \u00b0C ; the last solid remains up to about 207 \u00b0C."),
 ("lbl", "(a)  (ii)    (4 marks)"),
 ("b", "L : 61.9 wt% Sn - 38.1 wt% Pb", "2 marks"),
 ("b", "\u03b2 : 97.8 wt% Sn - 2.2 wt% Pb", "2 marks"),
 ("lbl", "(a)  (iii)    (4 marks)"),
 ("s", 1, "Tie line at 200 \u00b0C.", None),
 ("b", "C_{L} \u2248 74.6 wt% Sn ;  C_{\u03b2} \u2248 97.8 wt% Sn", "2 marks"),
 ("s", 2, "Lever rule with C_{0} = 80 wt% Sn.", None),
 ("eq", "W_{\u03b2} = (80 - 74.6)/(97.8 - 74.6) = 0.23", None),
 ("eq", "W_{L} = 1 - 0.23 = 0.77", "2 marks"),
 ("lbl", "(a)  (iv)    (4 marks)"),
 ("s", 1, "Mass balance : Sn = 40 g, Pb = 10 g in the original 50 g.", None),
 ("eq", "(40 + x)/(50 + x) = 0.85   \u2192   0.15x = 2.5", "2 marks"),
 ("eq", "x = 16.7 g", "2 marks"),
 ("lbl", "(b)  (i)    (4 marks)"),
 ("eq", "\u03c3 = 1/\u03c1 = 1/500 = 2.0 x 10^{-3} (\u03a9\u00b7m)^{-1}", "1 mark"),
 ("eq", "n = \u03c3/[e(\u03bc_{e} + \u03bc_{h})] = 2.0 x 10^{-3}/[1.6 x 10^{-19}(0.14 + 0.05)]", None),
 ("eq", "n = p = 6.58 x 10^{16} m^{-3}", "3 marks"),
 ("lbl", "(b)  (ii)    (5 marks)"),
 ("b", "Ga is a group III element, so it is a trivalent acceptor : the material is p-type.", "2 marks"),
 ("eq", "\u03c3 \u2248 p e \u03bc_{h}   \u2192   p = 100/(1.6 x 10^{-19} x 0.05) = 1.25 x 10^{22} m^{-3}", "3 marks"),
]),
(3, [
 ("lbl", "(a)  (i)    (5 marks)"),
 ("eq", "NA = n_{0} sin \u03b1 = 1.00 x sin 60\u00b0 = 0.8660", "2 marks"),
 ("eq", "n_{2}^{2} = 1.52^{2} - 0.8660^{2} = 1.5604   \u2192   n_{2} = 1.25", "3 marks"),
 ("lbl", "(a)  (ii)    (7 marks)"),
 ("s", 1, "Refraction at the air/core end face.", None),
 ("eq", "sin \u03b8_{1} = sin 18.0\u00b0/1.52 = 0.2033   \u2192   \u03b8_{1} = 11.7\u00b0", "2 marks"),
 ("s", 2, "Angle of incidence at the core/cladding interface (from the normal).", None),
 ("eq", "\u03b8_{i} = 90\u00b0 - 11.7\u00b0 = 78.3\u00b0", "2 marks"),
 ("s", 3, "Critical angle.", None),
 ("eq", "\u03b8_{c} = sin^{-1}(1.2492/1.52) = 55.3\u00b0", "2 marks"),
 ("s", 4, "Since 78.3\u00b0 > 55.3\u00b0, total internal reflection occurs : sin \u03b8_{2} = 1.19 > 1, no refracted ray.", None),
 ("res", "The beam is totally internally reflected; there is no refraction into the cladding."),
 ("lbl", "(a)  (iii)    (3 marks)"),
 ("b", "Any one : very large bandwidth; low attenuation over long distances; immune to electromagnetic interference and crosstalk; light, small and corrosion resistant; hard to tap, hence secure.", None),
 ("lbl", "(b)    (10 marks)"),
 ("s", 1, "Cross-sectional area.", None),
 ("eq", "A_{0} = \u03c0d^{2}/4 = \u03c0(0.0162)^{2}/4 = 2.061 x 10^{-4} m^{2}", "2 marks"),
 ("s", 2, "Tensile stress.", None),
 ("eq", "\u03c3 = F/A_{0} = 48 800/2.061 x 10^{-4} = 2.368 x 10^{8} Pa = 236.8 MPa", "3 marks"),
 ("s", 3, "Elastic strain.", None),
 ("eq", "\u03b5 = \u03c3/E = 2.368 x 10^{8}/207 x 10^{9} = 1.144 x 10^{-3}", "3 marks"),
 ("s", 4, "Elongation.", None),
 ("eq", "\u0394l = \u03b5 l_{0} = 1.144 x 10^{-3} x 280 = 0.320 mm", "2 marks"),
 ("b", "Poisson effect : \u03b5_{x} = -0.3 x 1.144 x 10^{-3} = -3.43 x 10^{-4}, \u0394d = -0.0056 mm.", None),
]),
(4, [
 ("lbl", "(a)    (8 marks)"),
 ("s", 1, "Radii of the coaxial insulation.", None),
 ("b", "r = 2.5/2 = 1.25 cm ;  R = 1.25 + 0.5 = 1.75 cm", "2 marks"),
 ("s", 2, "Consistent units.", None),
 ("b", "\u03c1 = 4 x 10^{15} \u03a9\u00b7cm ;  L = 3 km = 3 x 10^{5} cm", "2 marks"),
 ("s", 3, "Insulation resistance of a coaxial layer.", None),
 ("eq", "R_{ins} = [\u03c1/(2\u03c0L)] ln(R/r)", None),
 ("eq", "= [4 x 10^{15}/(2\u03c0 x 3 x 10^{5})] x ln(1.4) = 7.14 x 10^{8} \u03a9 \u2248 714 M\u03a9", "4 marks"),
 ("lbl", "(b)  (i)    (5 marks)"),
 ("b", "Three units in series between the earthed cross-arm and the line conductor; each unit has self-capacitance C and each pin is linked to earth by C_{e}.", None),
 ("pic", FIG, None),
 ("lbl", "(b)  (ii)    (5 marks)"),
 ("s", 1, "Kirchhoff's current law at the pin between the top and middle units, with x = C_{e}/C.", None),
 ("eq", "\u03c9C V_{2} = \u03c9C V_{1} + \u03c9C_{e} V_{1}   \u2192   V_{2} = V_{1}(1 + x)", "2 marks"),
 ("eq", "13 = 7(1 + x)   \u2192   x = 0.857", "3 marks"),
 ("lbl", "(b)  (iii)    (3 marks)"),
 ("eq", "V_{3} = V_{2} + x(V_{1} + V_{2}) = 13 + 0.857(20) = 30.14 kV", "3 marks"),
 ("b", "Equivalent form : V_{1} : V_{2} : V_{3} = 1 : (1+x) : (1 + 3x + x^{2}) = 1 : 1.857 : 4.306.", None),
 ("lbl", "(b)  (iv)    (4 marks)"),
 ("eq", "V_{string} = 7 + 13 + 30.14 = 50.14 kV", None),
 ("eq", "\u03b7 = 50.14/(3 x 30.14) = 55.5 %", "4 marks"),
]),
]

# ---------------- 2024/25 ----------------
A24 = [
(1, [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("res", "Ti : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2} 3d^{2}  \u2261 [Ar] 3d^{2} 4s^{2}"),
 ("lbl", "(a)  (ii)    (5 marks)"),
 ("s", 1, "Identify the valences of the ions.", None),
 ("b", "Z_{1} = +4 (for Ti^{4+})", "1 mark"),
 ("b", "Z_{2} = -2 (for O^{2-})", "1 mark"),
 ("s", 2, "Attractive energy formula and substitution.", None),
 ("eq", "E_{A} = - (4)(2)(1.6 x 10^{-19})^{2} / [4\u03c0(8.85 x 10^{-12})(2.07 x 10^{-10})]", "2 marks"),
 ("s", 3, "Calculation.", None),
 ("eq", "E_{A} = - 8.90 x 10^{-18} J = - 55.6 eV", "1 mark"),
 ("lbl", "(b)  (i)    (6 marks)"),
 ("eq", "BCC : 8 x (1/8) + 1 = 2", "2 marks"),
 ("eq", "FCC : 8 x (1/8) + 6 x (1/2) = 4", "2 marks"),
 ("eq", "HCP : 12 x (1/6) + 2 x (1/2) + 3 = 6", "2 marks"),
 ("lbl", "(b)  (ii)    (3 marks)"),
 ("eq", "N = (4.62/55.85) x 6.02 x 10^{23} = 4.98 x 10^{22} atoms", "3 marks"),
 ("lbl", "(b)  (iii)    (3 marks)"),
 ("eq", "4r = \u221a3 a   \u2192   r = 1.7321 x 2.87/4 = 1.243 \u00c5", "3 marks"),
 ("lbl", "(b)  (iv)    (4 marks)"),
 ("eq", "a^{3} = (2.87 x 10^{-8})^{3} = 2.364 x 10^{-23} cm^{3}", "1 mark"),
 ("eq", "\u03c1 = (2 x 55.85)/(2.364 x 10^{-23} x 6.02 x 10^{23}) = 7.85 g/cm^{3}", "3 marks"),
]),
(2, [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("b", "Si : 1414 \u00b0C (about 1410 \u00b0C on the graph)", "2 marks"),
 ("b", "Ge : 938 \u00b0C (about 940 \u00b0C on the graph)", "2 marks"),
 ("lbl", "(a)  (ii)    (2 marks)"),
 ("b", "Solidus at 70 wt% Si : T \u2248 1170 \u00b0C (accept 1150 - 1200 \u00b0C)", None),
 ("lbl", "(a)  (iii)    (4 marks)"),
 ("b", "C_{L} \u2248 43 wt% Si ;  C_{\u03b1} \u2248 74 wt% Si", "4 marks"),
 ("lbl", "(a)  (iv)    (4 marks)"),
 ("eq", "W_{\u03b1} = (43 - 70)/(43 - 74) = 0.87", None),
 ("eq", "W_{L} = (70 - 74)/(43 - 74) = 0.13", "4 marks"),
 ("lbl", "(a)  (v)    (5 marks)"),
 ("eq", "Si = 200 x 0.70 = 140 g ;  (140 + x)/(200 + x) = 0.80", "2 marks"),
 ("eq", "0.2x = 20   \u2192   x = 100 g", "3 marks"),
 ("lbl", "(b)    (6 marks)"),
 ("b", "P is a group V donor, so the material is n-type ; \u03c3 = 1/0.01 = 100 (\u03a9\u00b7m)^{-1}.", "1 mark"),
 ("eq", "n = \u03c3/(e\u03bc_{e}) = 100/(1.6 x 10^{-19} x 0.12) = 5.21 x 10^{21} m^{-3}", "3 marks"),
 ("eq", "N_{P} = n x V = 5.21 x 10^{21} x 2 = 1.04 x 10^{22} atoms", "2 marks"),
]),
(3, [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("eq", "\u03b8_{c} = sin^{-1}(1.48/1.5) = 80.6\u00b0", "4 marks"),
 ("lbl", "(a)  (ii)    (7 marks)"),
 ("s", 1, "Refraction at the air/core end face.", None),
 ("eq", "sin \u03b8_{1} = sin 25\u00b0/1.5 = 0.28175   \u2192   \u03b8_{1} = 16.36\u00b0", "2 marks"),
 ("s", 2, "Angle of incidence at the core/cladding interface.", None),
 ("eq", "\u03b8_{i} = 90\u00b0 - 16.36\u00b0 = 73.64\u00b0   (< \u03b8_{c}, so the ray is refracted out)", "2 marks"),
 ("s", 3, "Snell's law at the interface.", None),
 ("eq", "sin \u03b8_{2} = 1.5 x 0.9598/1.48 = 0.9727   \u2192   \u03b8_{2} = 76.5\u00b0", "3 marks"),
 ("lbl", "(a)  (iii)    (4 marks)"),
 ("bd", "The acceptance cone is the cone of half-angle \u03b1 at the entrance face; only light inside it satisfies total internal reflection and is guided.", "2 marks"),
 ("bd", "A larger cone collects more light, eases coupling and relaxes connector alignment tolerance.", "1 mark"),
 ("bd", "The trade-off : a larger cone needs a larger NA, which increases modal dispersion and lowers the bandwidth.", "1 mark"),
 ("lbl", "(b)  (i)    (7 marks)"),
 ("eq", "A_{0} = \u03c0(0.0107)^{2}/4 = 8.992 x 10^{-5} m^{2}", "2 marks"),
 ("eq", "\u03c3 = 6300/8.992 x 10^{-5} = 7.006 x 10^{7} Pa", "2 marks"),
 ("eq", "\u03b5 = (95.04 - 95)/95 = 4.211 x 10^{-4}", "1 mark"),
 ("eq", "E = \u03c3/\u03b5 = 1.664 x 10^{11} Pa = 166.4 GPa", "2 marks"),
 ("lbl", "(b)  (ii)    (3 marks)"),
 ("b", "Need E > 166.4 GPa to keep \u0394l < 0.04 mm : tungsten (407), steel (207), nickel (207) are suitable ; titanium (107) and copper (110) are not.", None),
 ("res", "Suitable : tungsten, steel and nickel."),
]),
(4, [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("s", 1, "Read the copper curve at 15 % EL.", None),
 ("eq", "% CW \u2248 12 %   (accept 11 - 13 %)", "2 marks"),
 ("s", 2, "Relate cold work to the radii.", None),
 ("eq", "0.12 = 1 - (6.4/r_{0})^{2}   \u2192   r_{0} = 6.4/\u221a0.88 = 6.82 mm", "2 marks"),
 ("lbl", "(a)  (ii)    (3 marks)"),
 ("bd", "Yield strength and tensile strength increase (strain hardening from a higher dislocation density).", "2 marks"),
 ("bd", "Ductility falls : both %EL and %RA decrease, so the metal becomes harder and more brittle.", "1 mark"),
 ("lbl", "(b)  (i)    (5 marks)"),
 ("eq", "\u03c9C V_{2} = \u03c9C V_{1} + \u03c9C_{e} V_{1}   \u2192   V_{2} = V_{1}(1 + x)", "2 marks"),
 ("eq", "12 = 8(1 + x)   \u2192   x = 0.5", "3 marks"),
 ("lbl", "(b)  (ii)    (5 marks)"),
 ("eq", "V_{3} = V_{2} + x(V_{1} + V_{2}) = 12 + 0.5(20) = 22 kV", "5 marks"),
 ("lbl", "(b)  (iii)    (4 marks)"),
 ("eq", "V_{string} = 8 + 12 + 22 = 42 kV", None),
 ("eq", "\u03b7 = 42/(3 x 22) = 63.6 %", "4 marks"),
 ("lbl", "(b)  (iv)    (4 marks)"),
 ("bd", "It equalises the voltage distribution : the added capacitance to earth compensates the stray capacitance C_{e} of the pins.", "2 marks"),
 ("bd", "It raises the string efficiency and shields the line end, suppressing corona and radio interference and reducing the flashover risk.", "2 marks"),
]),
]

ANSWERS = A25 if PAPER == "A" else A24
SUB = ("SEHS3315  Material Science of Electrical Engineering        Semester One 2025/26" if PAPER == "A"
       else "SEHS3315  Material Science of Electrical Engineering        Semester One 2024/25")

center("Suggested Solution", size=14, bold=True, before=0, after=1)
center(SUB, size=10, after=2)
hr(True)

for n, blocks in ANSWERS:
    QHEAD(n)
    cell = make_box()
    for item in blocks:
        k = item[0]
        if k == "pic":
            BL(cell, "pic", item[1])
        elif k == "s":
            BL(cell, "s", item[1], item[2], item[3] if len(item) > 3 else None)
        elif k == "eq":
            BL(cell, "eq", item[1], item[2] if len(item) > 2 else None)
        elif k in ("b", "bd"):
            BL(cell, k, item[1], item[2] if len(item) > 2 else None)
        else:
            BL(cell, k, item[1])
    # drop the empty first paragraph of the cell
    first = cell.paragraphs[0]
    if not first.text.strip() and len(cell.paragraphs) > 1:
        first._element.getparent().remove(first._element)

doc.save(OUT)
print("saved", OUT)
