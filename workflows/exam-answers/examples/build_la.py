
# -*- coding: utf-8 -*-
import sys
from docx_style_cpce import *
from docx.enum.text import WD_TAB_ALIGNMENT

KEY = sys.argv[1]; OUT = sys.argv[2]
BASE = r"C:\Users\32201\Documents\deepseek-harness\default-workspace"
REFR = BASE + r"\refraction_block.png"
INS  = BASE + r"\insulator_string.png"

def H(t, size=12.5, after=2):
    p = doc.add_paragraph(); p.paragraph_format.space_after = Pt(after)
    r = p.add_run(t); r.bold = True; r.font.size = Pt(size)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)

def QHEAD(n):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run("Question %d (25 marks)" % n)
    r.bold = True; r.underline = True; r.font.size = Pt(11)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)

def nb(m): return "(" + m.replace(" ", u"\u00a0") + ")"
RCOL = Cm(15.3)
def addmark(p, m):
    p.paragraph_format.tab_stops.add_tab_stop(RCOL, WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run("\t" + nb(m)); r.italic = True; r.bold = True; r.font.size = Pt(10)

def BL(cell, kind, a=None, b=None, c=None):
    if kind == "lbl":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(6); p.paragraph_format.space_after = Pt(2)
        emit(p, a, size=10, bold=True)
    elif kind == "s":
        p = cell.add_paragraph()
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        r = p.add_run("Step %d: " % a); r.bold = True; r.font.size = Pt(10)
        emit(p, b, size=10)
        if c: addmark(p, c)
    elif kind in ("b", "bd"):
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35 if kind == "b" else 1.0)
        p.paragraph_format.space_after = Pt(1)
        r = p.add_run(u"\u25cb  " if kind == "b" else u"\u2022  "); r.font.size = Pt(10)
        emit(p, a, size=10)
        if b: addmark(p, b)
    elif kind == "eq":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.35)
        p.paragraph_format.space_before = Pt(2); p.paragraph_format.space_after = Pt(2)
        emit(p, a, italic=True, size=10)
        if b: addmark(p, b)
    elif kind == "res":
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Cm(1.0)
        p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(1)
        emit(p, a, bold=True, size=10)
        if b: addmark(p, b)
    elif kind == "pic":
        p = cell.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(4)
        p.add_run().add_picture(a, width=Cm(b))

ACC = [
 ("bd", "The acceptance cone is the cone of half-angle \u03b1 (the acceptance angle) at the entrance face; only light arriving inside it enters the core at an angle small enough to satisfy total internal reflection, so only it is guided.", "2 marks"),
 ("bd", "A larger cone collects more light from the source, so coupling is more efficient and connector alignment tolerances are relaxed.", "1 mark"),
 ("bd", "The trade-off is a larger NA, i.e. a larger index difference, which increases modal dispersion and lowers the bandwidth.", "1 mark"),
]

Q1_A = [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("res", "Ti : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2} 3d^{2}   \u2261 [Ar] 3d^{2} 4s^{2}"),
 ("lbl", "(a)  (ii)    (5 marks)"),
 ("s", 1, "Identify the valences (charges) of the ions.", None),
 ("b", "Z_{1} = +4  (for Ti^{4+})", "1 mark"),
 ("b", "Z_{2} = -2  (for O^{2-})", "1 mark"),
 ("s", 2, "Use the force between two charges (Coulomb's law).", None),
 ("eq", "F_{A} = |Z_{1}||Z_{2}|e^{2} / (4\u03c0\u03b5_{0}r^{2})"),
 ("s", 3, "Substitute the given values.", None),
 ("b", "e = 1.6 x 10^{-19} C,  \u03b5_{0} = 8.85 x 10^{-12} F/m,  r = 2.07 \u00c5 = 2.07 x 10^{-10} m", None),
 ("eq", "F_{A} = (4)(2)(1.6x10^{-19})^{2} / [4\u03c0(8.85x10^{-12})(2.07x10^{-10})^{2}]", "2 marks"),
 ("s", 4, "Calculation.", None),
 ("eq", "F_{A} = 2.048x10^{-37} / 4.768x10^{-30} = 4.30 x 10^{-8} N", "1 mark"),
 ("lbl", "(b)  (i)    (6 marks)"),
 ("eq", "BCC : 8   ;   FCC : 12   ;   HCP : 12", "6 marks"),
 ("lbl", "(b)  (ii)    (3 marks)"),
 ("eq", "N = (12.58/55.85) x 6.02x10^{23} = 1.36 x 10^{23} atoms", "3 marks"),
 ("lbl", "(b)  (iii)    (3 marks)"),
 ("eq", "FCC : 4r = \u221a2 a   \u2192   r = 1.4142 x 3.11/4 = 1.10 \u00c5", "3 marks"),
 ("lbl", "(b)  (iv)    (4 marks)"),
 ("eq", "a^{3} = (3.11x10^{-8})^{3} = 3.008 x 10^{-23} cm^{3}", "1 mark"),
 ("eq", "\u03c1 = (4 x 55.85)/(3.008x10^{-23} x 6.02x10^{23}) = 12.34 g/cm^{3}", "3 marks"),
 ("b", "The value is high for iron because the quoted a = 3.11 \u00c5 is small for FCC \u03b3-Fe; it follows the data given in the paper.", None),
]

Q2_GE = [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("b", "Si : 1414 \u00b0C (about 1410 \u00b0C on the graph)", "2 marks"),
 ("b", "Ge : 938 \u00b0C (about 940 \u00b0C on the graph)", "2 marks"),
 ("lbl", "(a)  (ii)    (2 marks)"),
 ("b", "\u201cComplete liquid\u201d means the liquidus is crossed : at 70 wt% Si, T \u2248 1317 \u00b0C (accept 1290 - 1330 \u00b0C).", "2 marks"),
 ("lbl", "(a)  (iii)    (4 marks)"),
 ("b", "C_{L} \u2248 43 wt% Si  ;  C_{\u03b1} \u2248 74 wt% Si", "4 marks"),
 ("lbl", "(a)  (iv)    (4 marks)"),
 ("eq", "W_{\u03b1} = (43 - 70)/(43 - 74) = 0.87", None),
 ("eq", "W_{L} = (70 - 74)/(43 - 74) = 0.13", "4 marks"),
 ("lbl", "(a)  (v)    (5 marks)"),
 ("eq", "Si = 100 x 0.70 = 70 g ;  (70 + x)/(100 + x) = 0.80", "3 marks"),
 ("eq", "0.2x = 10   \u2192   x = 50 g", "2 marks"),
 ("lbl", "(b)    (6 marks)"),
 ("b", "P is a group V donor, so the material is n-type ; \u03c3 = 1/0.01 = 100 (\u03a9\u00b7m)^{-1}.", "1 mark"),
 ("eq", "n = \u03c3/(e\u03bc_{e}) = 100/(1.6x10^{-19} x 0.12) = 5.21 x 10^{21} m^{-3}", "3 marks"),
 ("eq", "N_{P} = 5.21x10^{21} x 5 = 2.60 x 10^{22} atoms", "2 marks"),
]

QT_FIBRE = [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("eq", "\u03b8_{c} = sin^{-1}(1.48/1.5) = 80.6\u00b0", "4 marks"),
 ("lbl", "(a)  (ii)    (7 marks)"),
 ("eq", "sin \u03b8_{1} = sin 25\u00b0/1.5 = 0.28175   \u2192   \u03b8_{1} = 16.36\u00b0", "2 marks"),
 ("eq", "\u03b8_{i} = 90\u00b0 - 16.36\u00b0 = 73.64\u00b0  (< \u03b8_{c}, so the ray is refracted out)", "2 marks"),
 ("eq", "sin \u03b8_{2} = 1.5 x 0.9598/1.48 = 0.9727   \u2192   \u03b8_{2} = 76.5\u00b0", "3 marks"),
 ("lbl", "(a)  (iii)    (4 marks)"),
] + ACC

QT_INS8 = [
 ("lbl", "(b)  (i)    (5 marks)"),
 ("eq", "V_{2} = V_{1}(1 + x)   \u2192   12 = 8(1 + x)", "3 marks"),
 ("eq", "C_{e}/C = 0.5", "2 marks"),
 ("lbl", "(b)  (ii)    (5 marks)"),
 ("eq", "V_{3} = V_{2} + x(V_{1} + V_{2}) = 12 + 0.5(20) = 22 kV", "5 marks"),
 ("lbl", "(b)  (iii)    (4 marks)"),
 ("eq", "\u03b7 = (8 + 12 + 22)/(3 x 22) = 42/66 = 63.6 %", "4 marks"),
 ("lbl", "(b)  (iv)    (4 marks)"),
 ("bd", "It equalises the voltage distribution : the added capacitance to earth compensates the stray capacitance C_{e} of the pins.", "2 marks"),
 ("bd", "It raises the string efficiency and shields the line end, suppressing corona and radio interference and reducing flashover risk.", "2 marks"),
]

PAPERS = {}

# ---------------- 2025/26 LA ----------------
PAPERS["LA26"] = ("SEHS3315  Material Science of Electrical Engineering        Semester One 2025/26  (Late Assessment)", [
 (1, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("res", "Mg : 1s^{2} 2s^{2} 2p^{6} 3s^{2}   (12 electrons ; 2 valence electrons)"),
  ("lbl", "(a)  (ii)    (5 marks)"),
  ("s", 1, "Identify the valences (charges) of the ions.", None),
  ("b", "Z_{1} = +1  (for Na^{+})", "1 mark"),
  ("b", "Z_{2} = -1  (for Cl^{-})", "1 mark"),
  ("s", 2, "Use the force between two charges (Coulomb's law).", None),
  ("eq", "F_{A} = |Z_{1}||Z_{2}|e^{2} / (4\u03c0\u03b5_{0}r^{2})"),
  ("s", 3, "Substitute the given values.", None),
  ("b", "e = 1.6x10^{-19} C,  \u03b5_{0} = 8.85x10^{-12} F/m,  r = 2.82 \u00c5 = 2.82x10^{-10} m", None),
  ("eq", "F_{A} = (1)(1)(1.6x10^{-19})^{2} / [4\u03c0(8.85x10^{-12})(2.82x10^{-10})^{2}]", "1 mark"),
  ("s", 4, "Calculation.", None),
  ("eq", "F_{A} = 2.56x10^{-38} / 8.848x10^{-30} = 2.89 x 10^{-9} N", "2 marks"),
  ("lbl", "(a)  (iii)    (6 marks)"),
  ("s", 1, "Number density of Al atoms (A = 26.98 g/mol).", None),
  ("eq", "n = N_{A}\u03c1/A = (6.02x10^{23} x 2.70)/26.98 = 6.024 x 10^{22} atoms/cm^{3}", "2 marks"),
  ("s", 2, "Number of atoms in 10 cm^{3}.", None),
  ("eq", "N = 6.024x10^{22} x 10 = 6.024 x 10^{23} atoms", "2 marks"),
  ("s", 3, "Al : 1s^{2}2s^{2}2p^{6}3s^{2}3p^{1} gives 3 valence electrons per atom.", None),
  ("eq", "Total = 6.024x10^{23} x 3 = 1.81 x 10^{24} electrons", "2 marks"),
  ("lbl", "(b)  (i)    (6 marks)"),
  ("eq", "BCC : 8   ;   FCC : 12   ;   HCP : 12", "6 marks"),
  ("lbl", "(b)  (ii)    (5 marks)"),
  ("s", 1, "Unit-cell volume of W (BCC, n = 2, A = 183.84 g/mol, a = 3.16 \u00c5).", None),
  ("eq", "a^{3} = (3.16x10^{-8})^{3} = 3.156 x 10^{-23} cm^{3}", "1 mark"),
  ("eq", "\u03c1 = nA/(a^{3}N_{A}) = (2 x 183.84)/(3.156x10^{-23} x 6.02x10^{23}) = 19.36 g/cm^{3}", "2 marks"),
  ("s", 2, "Volume occupied by 1 kg.", None),
  ("eq", "V = m/\u03c1 = 1000/19.36 = 51.7 cm^{3}", "2 marks"),
 ]),
 (2, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("s", 1, "The first solid forms when the liquidus is crossed. At 40 wt% Sn :", None),
  ("eq", "T \u2248 235 \u00b0C", "2 marks"),
  ("s", 2, "Since 40 wt% Sn lies between 18.3 and 61.9 wt% Sn, solidification finishes at the eutectic isotherm :", None),
  ("eq", "T = 183 \u00b0C", "2 marks"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("b", "The liquidus at 40 wt% Sn is about 235 \u00b0C, so at 240 \u00b0C the alloy lies **above** the liquidus and is wholly liquid.", "3 marks"),
  ("b", "One phase only : liquid of composition 40 wt% Sn - 60 wt% Pb.", "1 mark"),
  ("b", "\u03b1 appears only below 235 \u00b0C (then \u03b1 \u2248 10 wt% Sn in equilibrium with liquid \u2248 38 wt% Sn).", None),
  ("lbl", "(a)  (iii)    (4 marks)"),
  ("b", "\u03b1 : 18.3 wt% Sn   ;   L : 61.9 wt% Sn", "2 marks"),
  ("eq", "W_{\u03b1} = (61.9 - 40)/(61.9 - 18.3) = 21.9/43.6 = 0.50", None),
  ("eq", "W_{L} = (40 - 18.3)/43.6 = 0.50", "2 marks"),
  ("lbl", "(a)  (iv)    (4 marks)"),
  ("s", 1, "Sn = 200 x 0.40 = 80 g ; Pb = 120 g (unchanged). Let x be the mass of Sn added.", None),
  ("eq", "(80 + x)/(200 + x) = 0.619   \u2192   0.381x = 43.8", "2 marks"),
  ("eq", "x = 115 g", "2 marks"),
  ("lbl", "(b)  (i)    (4 marks)"),
  ("eq", "\u03c3 = n_{i}e(\u03bc_{e} + \u03bc_{h}) = 2.4x10^{19} x 1.6x10^{-19}(0.39 + 0.19)", "2 marks"),
  ("eq", "\u03c3 = 2.23 S/m   ;   \u03c1 = 1/\u03c3 = 0.45 \u03a9\u00b7m", "2 marks"),
  ("lbl", "(b)  (ii)    (5 marks)"),
  ("b", "P is a group V donor, so the result is an **n-type** semiconductor.", "2 marks"),
  ("eq", "\u03c3 = 1/0.1 = 10 (\u03a9\u00b7m)^{-1} ;  n = \u03c3/(e\u03bc_{e}) = 10/(1.6x10^{-19} x 0.14) = 4.46 x 10^{20} m^{-3}", "3 marks"),
 ]),
 (3, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("eq", "sin \u03b8_{2} = sin 18.0\u00b0/1.52 = 0.2033   \u2192   \u03b8_{2} = 11.7\u00b0", "3 marks"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("eq", "d = t sin(\u03b8_{1} - \u03b8_{2}) / cos \u03b8_{2}", "1 mark"),
  ("eq", "d = 8.0 x sin(6.27\u00b0)/cos(11.73\u00b0) = 8.0 x 0.1092/0.9791", "2 marks"),
  ("eq", "d = 0.89 cm", "1 mark"),
  ("lbl", "(a)  (iii)    (3 marks)"),
  ("b", "Sketch : incident ray, refracted ray inside the block, emergent ray parallel to the incident ray, the surface normals, \u03b8_{1}, \u03b8_{2}, t and d.", "3 marks"),
  ("pic", REFR, 11.0),
  ("lbl", "(b)  (i)    (8 marks)"),
  ("eq", "A_{0} = \u03c0(0.0162)^{2}/4 = 2.061 x 10^{-4} m^{2}", "2 marks"),
  ("eq", "\u03c3 = 48 800/2.061x10^{-4} = 2.368 x 10^{8} Pa ;  \u03b5 = \u03c3/E = 1.144 x 10^{-3}", "4 marks"),
  ("eq", "\u0394l = \u03b5l_{0} = 1.144x10^{-3} x 280 = 0.320 mm", "2 marks"),
  ("lbl", "(b)  (ii)    (7 marks)"),
  ("eq", "\u03bd = -\u03b5_{x}/\u03b5_{z}   \u2192   \u03b5_{x} = -0.3 x 1.144x10^{-3} = -3.43 x 10^{-4}", "4 marks"),
  ("eq", "\u0394d = \u03b5_{x}d = -3.43x10^{-4} x 16.2 = -5.56 x 10^{-3} mm", "2 marks"),
  ("res", "The diameter **decreases** by 0.0056 mm.", "1 mark"),
 ]),
 (4, [
  ("lbl", "(a)    (8 marks)"),
  ("s", 1, "Cylindrical specimen.", None),
  ("eq", "%CW = [1 - (16.2/20.0)^{2}] x 100 = 34.4 %", "3 marks"),
  ("s", 2, "Rectangular specimen.", None),
  ("eq", "A_{0} = 18 x 45 = 810 mm^{2} ;  A_{d} = 13.5 x 56.3 = 760.1 mm^{2}", None),
  ("eq", "%CW = (810 - 760.1)/810 x 100 = 6.2 %", "3 marks"),
  ("s", 3, "Which is hardest, and why.", None),
  ("res", "The cylindrical one : it has the higher %CW (34.4 %), hence a higher dislocation density and more strain hardening.", "2 marks"),
  ("lbl", "(b)    (7 marks)"),
  ("b", "r = 1.25 cm ;  R = 1.75 cm ;  \u03c1 = 4x10^{15} \u03a9\u00b7cm ;  L = 3x10^{5} cm", "2 marks"),
  ("eq", "R_{ins} = [\u03c1/(2\u03c0L)] ln(R/r)", "2 marks"),
  ("eq", "= [4x10^{15}/(2\u03c0 x 3x10^{5})] ln(1.4) = 7.14 x 10^{8} \u03a9 \u2248 714 M\u03a9", "3 marks"),
  ("lbl", "(c)  (i)    (5 marks)"),
  ("b", "Sketch : three units in series between the earthed cross-arm and the line conductor, each with self-capacitance C, and each pin linked to earth by C_{e}.", None),
  ("pic", INS, 8.2),
  ("eq", "V_{2} = V_{1}(1 + x)   \u2192   13 = 7(1 + x)   \u2192   C_{e}/C = 0.857", "5 marks"),
  ("lbl", "(c)  (ii)    (3 marks)"),
  ("eq", "V_{3} = V_{2} + x(V_{1} + V_{2}) = 13 + 0.857(20) = 30.14 kV", "3 marks"),
  ("lbl", "(c)  (iii)    (2 marks)"),
  ("eq", "\u03b7 = (7 + 13 + 30.14)/(3 x 30.14) = 50.14/90.43 = 55.5 %", "2 marks"),
 ]),
])

# ---------------- 2024/25 LA, 4 March 2025 ----------------
PAPERS["LA24a"] = ("SEHS3315  Material Science of Electrical Engineering        Semester One 2024/25  (Late Assessment, 4 March 2025)", [
 (1, Q1_A),
 (2, Q2_GE),
 (3, QT_FIBRE + [
   ("lbl", "(b)  (i)    (7 marks)"),
   ("eq", "A_{0} = \u03c0(0.0107)^{2}/4 = 8.992 x 10^{-5} m^{2}", "2 marks"),
   ("eq", "\u03c3 = 6300/8.992x10^{-5} = 7.006 x 10^{7} Pa ;  \u03b5 = 0.04/95 = 4.211 x 10^{-4}", "3 marks"),
   ("eq", "E = \u03c3/\u03b5 = 1.664 x 10^{11} Pa = 166.4 GPa", "2 marks"),
   ("lbl", "(b)  (ii)    (3 marks)"),
   ("b", "The final length must be **larger** than 95.04 mm, i.e. \u0394l > 0.04 mm, so E must be **smaller** than 166.4 GPa :", None),
   ("bd", "Titanium 107 GPa : \u0394l = 0.062 mm  \u2713 ;   Copper 110 GPa : \u0394l = 0.061 mm  \u2713", None),
   ("bd", "Tungsten 407, steel 207, nickel 207 : \u0394l = 0.016 / 0.032 / 0.032 mm  \u2717", None),
   ("res", "Suitable candidates : titanium and copper."),
 ]),
 (4, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("eq", "Read the copper curve : %EL = 20 % corresponds to %CW \u2248 4 %", "2 marks"),
  ("eq", "0.04 = 1 - (6.4/r_{0})^{2}   \u2192   r_{0} = 6.4/\u221a0.96 = 6.53 mm", "2 marks"),
  ("lbl", "(a)  (ii)    (3 marks)"),
  ("bd", "Yield and tensile strength increase (strain hardening : the dislocation density rises).", "2 marks"),
  ("bd", "Ductility falls : both %EL and %RA decrease.", "1 mark"),
 ] + QT_INS8),
])

# ---------------- 2024/25 LA, 5 April 2025 ----------------
Q1_B = [
 ("lbl", "(a)  (i)    (4 marks)"),
 ("res", "Ti^{4+} : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6}   \u2261 [Ar]   (the 4s and 3d electrons are lost)"),
] + Q1_A[1:]

PAPERS["LA24b"] = ("SEHS3315  Material Science of Electrical Engineering        Semester One 2024/25  (Late Assessment, 5 April 2025)", [
 (1, Q1_B),
 (2, Q2_GE),
 (3, [
  ("lbl", "(a)  (i)    (5 marks)"),
  ("s", 1, "Apply Snell's law to each candidate : sin \u03b8_{2} = sin 25\u00b0/n.", None),
  ("bd", "Ice (1.309) : \u03b8_{2} = 18.8\u00b0  \u2713", "1 mark"),
  ("bd", "Water (1.33) : \u03b8_{2} = 18.5\u00b0  \u2713", "1 mark"),
  ("bd", "Teflon (1.35) : \u03b8_{2} = 18.2\u00b0  \u2713", "1 mark"),
  ("bd", "Polystyrene (1.60) : \u03b8_{2} = 15.3\u00b0  \u2717 ;   Air (1.0) : \u03b8_{2} = 25\u00b0  \u2717", None),
  ("res", "Ice, water and Teflon give a refracted angle between 18\u00b0 and 19\u00b0.", "2 marks"),
  ("lbl", "(a)  (ii)    (6 marks)"),
  ("eq", "sin \u03b8_{2} = sin 20\u00b0/1.60 = 0.2138   \u2192   \u03b8_{2} = 12.3\u00b0", "3 marks"),
  ("eq", "d = t sin(\u03b8_{1} - \u03b8_{2})/cos \u03b8_{2} = 5 x sin(7.66\u00b0)/cos(12.34\u00b0)", "2 marks"),
  ("eq", "d = 5 x 0.1333/0.9768 = 0.68 cm", "1 mark"),
  ("lbl", "(a)  (iii)    (4 marks)"),
 ] + ACC + [
  ("lbl", "(b)  (i)    (5 marks)"),
  ("b", "\u0394l = \u03c3l_{0}/E must be less than 0.04 mm, so E must exceed 166.4 GPa :", "2 marks"),
  ("bd", "Tungsten 407 GPa  \u2713 ;   steel 207 GPa  \u2713 ;   nickel 207 GPa  \u2713", "2 marks"),
  ("bd", "Titanium 107 GPa  \u2717 ;   copper 110 GPa  \u2717", None),
  ("res", "Suitable : tungsten, steel and nickel.", "1 mark"),
  ("lbl", "(b)  (ii)    (5 marks)"),
  ("b", "The diameter must not exceed 10.698 mm, so \u0394d \u2265 10.7 - 10.698 = 0.002 mm.", None),
  ("eq", "\u0394d = \u03bd\u03b5d   \u2192   \u03bd \u2265 (0.002/10.7)/4.211x10^{-4} = 0.44", "3 marks"),
  ("res", "No metal in the table reaches \u03bd = 0.44 (the largest is 0.34), so **none** of them satisfies both criteria.", "2 marks"),
 ]),
 (4, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("eq", "%EL = 15 % corresponds to %CW \u2248 12 % (copper curve)", "2 marks"),
  ("eq", "0.12 = 1 - (6.4/r_{0})^{2}   \u2192   r_{0} = 6.4/\u221a0.88 = 6.82 mm", "2 marks"),
  ("lbl", "(a)  (ii)    (3 marks)"),
  ("b", "From the yield-strength curve, copper at 12 % CW has \u03c3_{y} \u2248 214 MPa.", "1 mark"),
  ("eq", "A_{d} = \u03c0(6.4)^{2} = 128.7 mm^{2} = 1.287x10^{-4} m^{2}", None),
  ("eq", "F = \u03c3_{y}A_{d} = 214x10^{6} x 1.287x10^{-4} \u2248 27.5 kN", "2 marks"),
  ("lbl", "(a)  (iii)    (3 marks)"),
  ("bd", "Yield strength and tensile strength increase (strain hardening).", "2 marks"),
  ("bd", "Ductility falls : %EL and %RA both decrease.", "1 mark"),
  ("lbl", "(b)  (i)    (4 marks)"),
  ("eq", "V_{2} = V_{1}(1 + x)   \u2192   12 = 8(1 + x)   \u2192   C_{e}/C = 0.5", "4 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "V_{string} = 8 + 12 + 22 = 42 kV   (phase-to-earth voltage)", "2 marks"),
  ("eq", "V_{line} = \u221a3 x 42 = 72.7 kV", "2 marks"),
  ("lbl", "(b)  (iii)    (4 marks)"),
  ("eq", "\u03b7 = 42/(3 x 22) = 63.6 %", "4 marks"),
  ("lbl", "(b)  (iv)    (3 marks)"),
  ("bd", "Equalises the voltage distribution by compensating the stray capacitance C_{e}.", "2 marks"),
  ("bd", "Raises the string efficiency and suppresses corona / radio interference.", "1 mark"),
 ]),
])

SUB, DATA = PAPERS[KEY]
center("Suggested Solution", size=14, bold=True, before=0, after=1)
center(SUB, size=10, after=2)
hr(True)

for n, blocks in DATA:
    QHEAD(n)
    cell = make_box()
    for it in blocks:
        k = it[0]
        if k == "pic":  BL(cell, "pic", it[1], it[2])
        elif k == "s":  BL(cell, "s", it[1], it[2], it[3] if len(it) > 3 else None)
        elif k == "eq": BL(cell, "eq", it[1], it[2] if len(it) > 2 else None)
        elif k in ("b", "bd"): BL(cell, k, it[1], it[2] if len(it) > 2 else None)
        elif k == "res": BL(cell, "res", it[1], it[2] if len(it) > 2 else None)
        else: BL(cell, k, it[1])
    first = cell.paragraphs[0]
    if not first.text.strip() and len(cell.paragraphs) > 1:
        first._element.getparent().remove(first._element)

doc.save(OUT)
print("saved", OUT)
