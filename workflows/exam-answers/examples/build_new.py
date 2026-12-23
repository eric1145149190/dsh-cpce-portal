# -*- coding: utf-8 -*-
"""Build suggested-solution DOCX for the 2021/22, 2022/23 and 2023/24 SEHS3315 papers."""
import sys
from docx_style_cpce import *
from docx.enum.text import WD_TAB_ALIGNMENT

KEY = sys.argv[1]
OUT = sys.argv[2]
BASE = r"C:\Users\32201\Documents\deepseek-harness\default-workspace"
MICRO = BASE + r"\work\figs\mgpb_micro.png"
FIBRE = BASE + r"\work\figs\fibre_tir.png"


def H(text, size=12.5, before=0, after=2):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(size)
    r.font.name = SERIF; r._element.rPr.rFonts.set(qn('w:eastAsia'), EA)


def QHEAD(n, total=25):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run("Question %d (%d marks)" % (n, total))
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


# =====================================================================
# 2021/22 First
# =====================================================================
P2122 = [
 (1, [
  ("lbl", "(a)    (3 marks)"),
  ("res", "Co : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2} 3d^{7}   \u2261 [Ar] 3d^{7} 4s^{2}   (27 electrons)"),
  ("lbl", "(b)    (4 marks)"),
  ("eq", "N = (10 / 58.933) x 6.022 x 10^{23} = 1.02 x 10^{23} atoms", "4 marks"),
  ("lbl", "(c)  (i)    (2 marks)"),
  ("b", "Covalent bonding \u2014 a polar covalent (shared electron pair) bond.", "2 marks"),
  ("lbl", "(c)  (ii)    (3 marks)"),
  ("b", "A covalent bond is made by the overlap of one specific orbital in one specific direction, so the bond has a fixed orientation in space.", "2 marks"),
  ("b", "In H_{2}O the O atom is sp^{3} hybridised; the two O\u2013H bonds point along two tetrahedral directions, giving the bond angle of about 104.5\u00b0.", "1 mark"),
  ("lbl", "(c)  (iii)    (8 marks)"),
  ("s", 1, "Valence electrons available.", None),
  ("b", "O : 1s^{2}2s^{2}2p^{4} \u2192 6 valence electrons, needs 2 more to complete the octet.", "1 mark"),
  ("b", "H : 1s^{1} \u2192 1 valence electron, needs 1 more to complete the duet.", "1 mark"),
  ("s", 2, "Electron sharing.", None),
  ("b", "Each H atom overlaps its 1s orbital with one half-filled O 2p orbital, and the two atoms share one electron pair.", "2 marks"),
  ("b", "Two such O\u2013H single bonds form, so O now has 8 electrons and each H has 2 electrons (H\u2013O\u2013H).", "2 marks"),
  ("s", 3, "Result.", None),
  ("b", "The shared pairs are attracted by both nuclei, so the molecule is held by two covalent bonds (V-shaped, bond angle \u2248 104.5\u00b0).", "2 marks"),
 ]),
 (2, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("s", 1, "\u03b1-Fe is BCC : 4r = \u221a3 a, with r = 126 pm.", None),
  ("eq", "a = 4 x 126 / \u221a3 = 291.0 pm = 2.910 x 10^{-8} cm", "1 mark"),
  ("eq", "V = a^{3} = 2.464 x 10^{-23} cm^{3}", "1 mark"),
  ("eq", "\u03c1 = nA / (V N_{A}) = 2 x 55.845 / (2.464 x 10^{-23} x 6.022 x 10^{23}) = 7.53 g/cm^{3}", "2 marks"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("eq", "\u03b3-Fe is FCC : 4r = \u221a2 a \u2192 a = 4 x 126 / \u221a2 = 356.4 pm", "2 marks"),
  ("eq", "\u03c1 = 4 x 55.845 / ((3.564 x 10^{-8})^{3} x 6.022 x 10^{23}) = 8.20 g/cm^{3}", "2 marks"),
  ("lbl", "(b)  (i)    (5 marks)"),
  ("eq", "Si is diamond cubic (8 atoms/cell) : a = 8r / \u221a3 = 8 x 0.1176 / \u221a3 = 0.5432 nm", "2 marks"),
  ("eq", "\u03c1 = 8 x 28.085 / ((5.432 x 10^{-8})^{3} x 6.022 x 10^{23}) = 2.33 g/cm^{3}", "3 marks"),
  ("lbl", "(b)  (ii)    (3 marks)"),
  ("eq", "V_{cell} = a^{3} = (0.5432 nm)^{3} = 0.160 nm^{3} = 1.60 x 10^{-28} m^{3}", "3 marks"),
  ("lbl", "(c)    (4 marks)"),
  ("bd", "Allotropy : an element existing in more than one crystal structure in the solid state.", "2 marks"),
  ("bd", "Example : carbon (diamond / graphite), iron (\u03b1-BCC / \u03b3-FCC), tin (white / grey).", "2 marks"),
 ]),
 (3, [
  ("lbl", "(a)    (4 marks)"),
  ("eq", "M(Mg_{2}Pb) = 2 x 24.305 + 207.2 = 255.81 g/mol", "2 marks"),
  ("eq", "wt% Pb = 207.2 / 255.81 x 100 = 81.0 %", "2 marks"),
  ("lbl", "(b)  (i)    (3 marks)"),
  ("b", "75 wt% Pb is to the right of the eutectic (\u224867 wt% Pb), i.e. in the L + Mg_{2}Pb field.", "1 mark"),
  ("b", "From Figure Q3 the liquidus at 75 wt% Pb is", "1 mark"),
  ("eq", "T \u2248 510 \u00b0C   (accept 500\u2013520 \u00b0C)", "1 mark"),
  ("lbl", "(b)  (ii)    (3 marks)"),
  ("b", "Just above the eutectic temperature (465 \u00b0C) :", "1 mark"),
  ("b", "L : 67 wt% Pb  (eutectic composition)", "1 mark"),
  ("b", "Mg_{2}Pb : 81 wt% Pb", "1 mark"),
  ("lbl", "(b)  (iii)    (4 marks)"),
  ("eq", "W_{L} = (81 \u2212 75) / (81 \u2212 67) = 0.43", "2 marks"),
  ("eq", "W_{Mg2Pb} = (75 \u2212 67) / (81 \u2212 67) = 0.57   (ratio L : Mg_{2}Pb \u2248 3 : 4)", "2 marks"),
  ("lbl", "(b)  (iv)    (6 marks)"),
  ("b", "Between \u2248510 \u00b0C and 465 \u00b0C primary (proeutectic) Mg_{2}Pb separates.", "2 marks"),
  ("b", "At 465 \u00b0C the remaining liquid (67 wt% Pb) solidifies as the eutectic \u03b1 + Mg_{2}Pb.", "2 marks"),
  ("pic", MICRO, 9.2),
  ("b", "Room-temperature microstructure : coarse primary Mg_{2}Pb grains in a eutectic matrix of \u03b1 + Mg_{2}Pb.", "2 marks"),
 ]),
 (4, [
  ("lbl", "(a)    (10 marks)"),
  ("s", 1, "Conductivity is carried by the majority holes.", None),
  ("b", "Al is group III, i.e. a trivalent acceptor \u2192 p-type.", "1 mark"),
  ("eq", "\u03c3 = p e \u03bc_{h} + n e \u03bc_{e} \u2248 p e \u03bc_{h}", "1 mark"),
  ("s", 2, "Hole concentration.", None),
  ("eq", "p = 10 / (1.602 x 10^{-19} x 0.048) = 1.30 x 10^{21} m^{-3}", "3 marks"),
  ("s", 3, "Atomic density of silicon.", None),
  ("eq", "n_{Si} = \u03c1 N_{A} / M = 2330 x 6.022 x 10^{23} / 0.028085 = 5.00 x 10^{28} m^{-3}", "3 marks"),
  ("s", 4, "Atom percentage.", None),
  ("eq", "atom% = (1.30 x 10^{21} / 5.00 x 10^{28}) x 100 = 2.6 x 10^{-6} %", "2 marks"),
  ("lbl", "(b)    (10 marks)"),
  ("s", 1, "Numerical aperture.", None),
  ("eq", "NA = \u221a(n_{1}^{2} \u2212 n_{2}^{2}) = \u221a(1.522^{2} \u2212 1.343^{2}) = 0.716", "4 marks"),
  ("s", 2, "Acceptance angle.", None),
  ("eq", "\u03b1_{max} = sin^{-1}(0.716) = 45.7\u00b0", "3 marks"),
  ("s", 3, "Total internal reflection condition.", None),
  ("b", "Rays entering within a cone of half-angle 45.7\u00b0 about the axis are guided; rays outside it are refracted out at the core/cladding interface.", "3 marks"),
  ("res", "0\u00b0 \u2264 \u03b8_{a} \u2264 45.7\u00b0"),
 ]),
 (5, [
  ("lbl", "(a)  (i)    (6 marks)"),
  ("eq", "A_{0} = \u03c0(0.025)^{2} / 4 = 4.909 x 10^{-4} m^{2}", "1 mark"),
  ("eq", "\u03c3 = E\u03b5 = 190 x 10^{9} x 0.001 = 190 MPa   (< \u03c3_{y} = 206 MPa, elastic)", "2 marks"),
  ("eq", "F = \u03c3 A_{0} = 190 x 10^{6} x 4.909 x 10^{-4} = 93.3 kN", "2 marks"),
  ("eq", "\u03b5_{x} = \u2212\u03bd\u03b5_{z} = \u22120.265 x 0.001   \u2192   \u0394d/d = \u22120.0265 %  (diameter shrinks)", "1 mark"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("eq", "F = \u03c3_{TS} A_{0} = 517 x 10^{6} x 4.909 x 10^{-4} = 254 kN", "4 marks"),
  ("lbl", "(b)  (i)    (6 marks)"),
  ("eq", "x = C_{e}/C = 1/4 = 0.25 ;   V_{n+1} = V_{n} + x \u03a3V", "1 mark"),
  ("eq", "V_{1} : V_{2} : V_{3} : V_{4} = 1 : 1.25 : 1.8125 : 2.828", "3 marks"),
  ("eq", "\u03a3V = 6.891  \u2192  V_{4} = 25 x 2.828 / 6.891 = 10.3 kV", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "\u03b7 = V_{string} / (n V_{max}) = 25 / (4 x 10.26) = 60.9 %", "4 marks"),
 ]),
]

# =====================================================================
# 2022/23 First (15 Dec 2022)
# =====================================================================
P2223 = [
 (1, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("res", "Mn : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2} 3d^{5}   \u2261 [Ar] 3d^{5} 4s^{2}   (25 electrons)"),
  ("lbl", "(a)  (ii)    (2 marks)"),
  ("eq", "N = (1000 / 54.938) x 6.0221 x 10^{23} = 1.10 x 10^{25} atoms", "2 marks"),
  ("lbl", "(b)  (i)    (6 marks)"),
  ("s", 1, "Zinc nitride Zn_{3}N_{2} is built from Zn^{2+} and N^{3-}.", None),
  ("b", "Z_{1} = +2,  Z_{2} = \u22123,  r = 0.201 nm = 2.01 x 10^{-10} m", "2 marks"),
  ("s", 2, "Coulomb attraction between one Zn^{2+} and one N^{3-}.", None),
  ("eq", "F_{A} = |Z_{1}||Z_{2}| e^{2} / (4\u03c0\u03b5_{0} r^{2}) = 6 x (1.6022 x 10^{-19})^{2} / [4\u03c0(8.8542 x 10^{-12})(2.01 x 10^{-10})^{2}]", "2 marks"),
  ("eq", "F_{A} = 1.540 x 10^{-37} / 4.495 x 10^{-30} = 3.43 x 10^{-8} N", "2 marks"),
  ("lbl", "(b)  (ii)    (6 marks)"),
  ("eq", "E_{A} = \u222b_{\u221e}^{r} F_{A} dr = \u2212 |Z_{1}||Z_{2}| e^{2} / (4\u03c0\u03b5_{0} r)", "2 marks"),
  ("eq", "E_{A} = \u2212 6 x (1.6022 x 10^{-19})^{2} / [4\u03c0(8.8542 x 10^{-12})(2.01 x 10^{-10})]", "2 marks"),
  ("eq", "E_{A} = \u2212 1.540 x 10^{-37} / 2.236 x 10^{-20} = \u2212 6.89 x 10^{-18} J = \u2212 43.0 eV", "2 marks"),
  ("lbl", "(c)    (8 marks)"),
  ("s", 1, "Mass of one molecule / cell content.", None),
  ("eq", "m_{1} = M / N_{A} = 17.031 / 6.0221 x 10^{23} = 2.828 x 10^{-23} g = 2.828 x 10^{-26} kg", "2 marks"),
  ("s", 2, "Volume of one unit cell (= 1 molecule, simple cubic).", None),
  ("eq", "V_{cell} = m_{1} / \u03c1 = 2.828 x 10^{-26} / 817 = 3.46 x 10^{-29} m^{3}", "3 marks"),
  ("s", 3, "Volume actually occupied by the molecule (using the APF).", None),
  ("eq", "v_{mol} = APF x V_{cell} = 0.52 x 3.46 x 10^{-29} = 1.80 x 10^{-29} m^{3}", "3 marks"),
 ]),
 (2, [
  ("lbl", "(a)    (5 marks)"),
  ("bd", "Intramolecular (primary) bonds \u2014 ionic, covalent, metallic \u2014 involve the transfer or sharing of valence electrons, so they are strong (bond energies of order 100\u20131000 kJ/mol).", "3 marks"),
  ("bd", "Intermolecular (secondary) bonds \u2014 van der Waals, dipole\u2013dipole, hydrogen bonds \u2014 involve only electrostatic attraction between already complete molecules / dipoles, with no electron sharing, so they are much weaker (typically 1\u201340 kJ/mol).", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("b", "Al\u2013Cu eutectic composition \u2248 33 wt% Cu  (read from Figure Q2, at 548 \u00b0C).", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("s", 1, "Convert the eutectic composition to moles per 100 g.", None),
  ("eq", "n_{Cu} = 33 / 63.546 = 0.5193 mol ;   n_{Al} = 67 / 26.981 = 2.4832 mol", "2 marks"),
  ("eq", "Al : Cu = 2.4832 : 0.5193 = 4.78 : 1   (\u2248 17.3 at% Cu)", "2 marks"),
  ("lbl", "(b)  (iii)    (8 marks)"),
  ("s", 1, "At 600 \u00b0C draw the tie line through 10 wt% Cu.", None),
  ("s", 2, "Read the two ends of the tie line from Figure Q2.", None),
  ("b", "Solidus (\u03b1 boundary) : C_{\u03b1} \u2248 3.0 wt% Cu", "3 marks"),
  ("b", "Liquidus : C_{L} \u2248 20.3 wt% Cu", "3 marks"),
  ("b", "Phases present : \u03b1 solid solution (fcc Al-rich) and liquid L.", "2 marks"),
  ("lbl", "(b)  (iv)    (6 marks)"),
  ("eq", "W_{\u03b1} = (C_{L} \u2212 C_{0}) / (C_{L} \u2212 C_{\u03b1}) = (20.3 \u2212 10) / (20.3 \u2212 3.0) = 0.60", "3 marks"),
  ("eq", "W_{L} = (C_{0} \u2212 C_{\u03b1}) / (C_{L} \u2212 C_{\u03b1}) = (10 \u2212 3.0) / 17.3 = 0.40", "3 marks"),
 ]),
 (3, [
  ("lbl", "(a)    (15 marks)"),
  ("s", 1, "Conductivity of the doped (p-type) SiC.", None),
  ("b", "Boron is trivalent (acceptor) \u2192 p-type, so \u03c3 \u2248 p e \u03bc_{h}.", "2 marks"),
  ("eq", "\u03c3 = 20 (\u03a9\u00b7m)^{-1}  \u2192  p = \u03c3 / (e \u03bc_{h}) = 20 / (1.6022 x 10^{-19} x 0.032) = 3.90 x 10^{21} m^{-3}", "4 marks"),
  ("s", 2, "Atomic density of SiC.", None),
  ("eq", "n_{SiC} = \u03c1 N_{A} / M = 3160 x 6.0221 x 10^{23} / 0.04096 = 4.65 x 10^{28} m^{-3}", "4 marks"),
  ("s", 3, "Boron concentration in atom percentage.", None),
  ("eq", "atom% = (p / n_{SiC}) x 100 = (3.90 x 10^{21} / 4.65 x 10^{28}) x 100 = 8.4 x 10^{-6} %", "5 marks"),
  ("lbl", "(b)    (10 marks)"),
  ("s", 1, "Numerical aperture from the maximum acceptance angle.", None),
  ("eq", "NA = n_{0} sin \u03b1 = 1 x sin 45\u00b0 = 0.7071", "4 marks"),
  ("s", 2, "Maximum cladding index from NA = \u221a(n_{1}^{2} \u2212 n_{2}^{2}).", None),
  ("eq", "n_{2}^{2} = n_{1}^{2} \u2212 NA^{2} = 1.6^{2} \u2212 0.7071^{2} = 2.06", "3 marks"),
  ("eq", "n_{2} = 1.435", "3 marks"),
 ]),
 (4, [
  ("lbl", "(a)    (5 marks)"),
  ("bd", "Copper has one of the highest room-temperature conductivities of all metals, so a small cross-section carries a large current.", "2 marks"),
  ("bd", "Alloying adds solute atoms, which scatter electrons and raise the resistivity sharply \u2014 the gain in strength does not pay for the loss in conductivity.", "2 marks"),
  ("bd", "Unalloyed copper is also ductile and easy to draw into wire and to joint; alloying raises strength at the cost of conductivity, which is unacceptable for a conductor.", "1 mark"),
  ("lbl", "(b)    (5 marks)"),
  ("eq", "\u03c3 = mg / A = (5 x 9.8) / (1 x 10^{-6}) = 4.90 x 10^{7} Pa = 49 MPa   (< \u03c3_{y} = 117 MPa, elastic)", "2 marks"),
  ("eq", "\u03b5 = \u03c3 / E = 4.90 x 10^{7} / 130 x 10^{9} = 3.77 x 10^{-4}", "2 marks"),
  ("eq", "\u0394l = \u03b5 l_{0} = 3.77 x 10^{-4} x 1 = 0.377 mm", "1 mark"),
  ("lbl", "(c)    (15 marks)"),
  ("s", 1, "Voltage distribution of a 3-unit string.", None),
  ("eq", "x = C_{e}/C ;   V_{2} = V_{1}(1 + x) ;   V_{3} = V_{2} + x(V_{1} + V_{2}) = V_{1}(1 + 3x + x^{2})", "4 marks"),
  ("s", 2, "String voltage.", None),
  ("eq", "V_{string} = V_{1}(3 + 4x + x^{2}) = 40 kV", "2 marks"),
  ("s", 3, "The most heavily stressed unit is the bottom one (V_{3}).", None),
  ("eq", "V_{3} = 40 (1 + 3x + x^{2}) / (3 + 4x + x^{2}) \u2264 20 kV", "3 marks"),
  ("s", 4, "Solve the inequality.", None),
  ("eq", "2(1 + 3x + x^{2}) \u2264 (3 + 4x + x^{2})   \u2192   x^{2} + 2x \u2212 1 \u2264 0", "3 marks"),
  ("eq", "x \u2264 \u221a2 \u2212 1 = 0.414", "2 marks"),
  ("res", "C_{e} \u2264 0.414 x 20 pF = 8.28 pF"),
 ]),
]

# =====================================================================
# 2022/23 LA (25 Mar 2023)
# =====================================================================
P2223L = [
 (1, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("res", "V : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2} 3d^{3}   \u2261 [Ar] 3d^{3} 4s^{2}   (23 electrons)"),
  ("lbl", "(a)  (ii)    (2 marks)"),
  ("eq", "N = (3000 / 50.9415) x 6.0221 x 10^{23} = 3.55 x 10^{25} atoms", "2 marks"),
  ("lbl", "(b)  (i)    (6 marks)"),
  ("s", 1, "Iron phosphide Fe_{3}P is built from Fe^{3+} and P^{3-}.", None),
  ("b", "Z_{1} = +3,  Z_{2} = \u22123,  r = 0.228 nm = 2.28 x 10^{-10} m", "2 marks"),
  ("s", 2, "Coulomb attraction between one Fe^{3+} and one P^{3-}.", None),
  ("eq", "F_{A} = |Z_{1}||Z_{2}| e^{2} / (4\u03c0\u03b5_{0} r^{2}) = 9 x (1.6022 x 10^{-19})^{2} / [4\u03c0(8.8542 x 10^{-12})(2.28 x 10^{-10})^{2}]", "2 marks"),
  ("eq", "F_{A} = 2.310 x 10^{-37} / 5.784 x 10^{-30} = 3.99 x 10^{-8} N", "2 marks"),
  ("lbl", "(b)  (ii)    (6 marks)"),
  ("eq", "E_{A} = \u222b_{\u221e}^{r} F_{A} dr = \u2212 |Z_{1}||Z_{2}| e^{2} / (4\u03c0\u03b5_{0} r)", "2 marks"),
  ("eq", "E_{A} = \u2212 9 x (1.6022 x 10^{-19})^{2} / [4\u03c0(8.8542 x 10^{-12})(2.28 x 10^{-10})]", "2 marks"),
  ("eq", "E_{A} = \u2212 2.310 x 10^{-37} / 2.537 x 10^{-20} = \u2212 9.11 x 10^{-18} J = \u2212 56.9 eV", "2 marks"),
  ("lbl", "(c)    (8 marks)"),
  ("s", 1, "Mass of one molecule.", None),
  ("eq", "m_{1} = M / N_{A} = 86.819 / 6.0221 x 10^{23} = 1.442 x 10^{-22} g = 1.442 x 10^{-25} kg", "2 marks"),
  ("s", 2, "Volume of one unit cell.", None),
  ("eq", "V_{cell} = m_{1} / \u03c1 = 1.442 x 10^{-25} / 6740 = 2.14 x 10^{-29} m^{3}", "3 marks"),
  ("s", 3, "Volume occupied by the molecule (using the APF).", None),
  ("eq", "v_{mol} = APF x V_{cell} = 0.433 x 2.14 x 10^{-29} = 9.26 x 10^{-30} m^{3}", "3 marks"),
 ]),
 (2, [
  ("lbl", "(a)    (5 marks)"),
  ("bd", "Primary bonds (ionic, covalent, metallic) involve transfer or sharing of valence electrons and give strong, high-energy bonds.", "3 marks"),
  ("bd", "Secondary bonds (van der Waals, dipole, hydrogen) are only electrostatic attractions between complete molecules or dipoles \u2014 no electron sharing, so the bond energy is an order of magnitude smaller.", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("b", "Al\u2013Cu eutectic composition \u2248 33 wt% Cu  (read from Figure Q2, at 548 \u00b0C).", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "n_{Cu} = 33 / 63.546 = 0.5193 mol ;   n_{Al} = 67 / 26.981 = 2.4832 mol", "2 marks"),
  ("eq", "Al : Cu = 2.4832 : 0.5193 = 4.78 : 1   (\u2248 17.3 at% Cu)", "2 marks"),
  ("lbl", "(b)  (iii)    (8 marks)"),
  ("s", 1, "45 wt% Cu is hypereutectic, so at 575 \u00b0C the alloy lies in the \u03b8 + L field.", None),
  ("s", 2, "Read the tie line at 575 \u00b0C from Figure Q2.", None),
  ("b", "Liquidus : C_{L} \u2248 41 wt% Cu", "3 marks"),
  ("b", "\u03b8 (CuAl_{2}) : C_{\u03b8} = 54.1 wt% Cu  (stoichiometric CuAl_{2})", "3 marks"),
  ("b", "Phases present : \u03b8 intermetallic and liquid L.", "2 marks"),
  ("lbl", "(b)  (iv)    (6 marks)"),
  ("eq", "W_{\u03b8} = (C_{0} \u2212 C_{L}) / (C_{\u03b8} \u2212 C_{L}) = (45 \u2212 41) / (54.1 \u2212 41) = 0.31", "3 marks"),
  ("eq", "W_{L} = (C_{\u03b8} \u2212 C_{0}) / (C_{\u03b8} \u2212 C_{L}) = (54.1 \u2212 45) / 13.1 = 0.69", "3 marks"),
 ]),
 (3, [
  ("lbl", "(a)    (15 marks)"),
  ("s", 1, "Conductivity of the doped (n-type) SiC.", None),
  ("b", "Bismuth is pentavalent (donor) \u2192 n-type, so \u03c3 \u2248 n e \u03bc_{e}.", "2 marks"),
  ("eq", "\u03c3 = 20 (\u03a9\u00b7m)^{-1}  \u2192  n = \u03c3 / (e \u03bc_{e}) = 20 / (1.6022 x 10^{-19} x 0.09) = 1.39 x 10^{21} m^{-3}", "4 marks"),
  ("s", 2, "Atomic density of SiC.", None),
  ("eq", "n_{SiC} = \u03c1 N_{A} / M = 3160 x 6.0221 x 10^{23} / 0.04096 = 4.65 x 10^{28} m^{-3}", "4 marks"),
  ("s", 3, "Bismuth concentration in atom percentage.", None),
  ("eq", "atom% = (n / n_{SiC}) x 100 = (1.39 x 10^{21} / 4.65 x 10^{28}) x 100 = 3.0 x 10^{-6} %", "5 marks"),
  ("lbl", "(b)    (10 marks)"),
  ("s", 1, "Numerical aperture from the maximum acceptance angle.", None),
  ("eq", "NA = n_{0} sin \u03b1 = 1 x sin 35\u00b0 = 0.5736", "4 marks"),
  ("s", 2, "Maximum cladding index.", None),
  ("eq", "n_{2}^{2} = n_{1}^{2} \u2212 NA^{2} = 1.5^{2} \u2212 0.5736^{2} = 1.921", "3 marks"),
  ("eq", "n_{2} = 1.386", "3 marks"),
 ]),
 (4, [
  ("lbl", "(a)    (5 marks)"),
  ("bd", "Aluminium has a much lower conductivity than copper (\u2248 61 % IACS), so a much larger cross-section is needed for the same current.", "2 marks"),
  ("bd", "It has poor mechanical strength and creeps at joints; the hard oxide layer makes reliable joints difficult and can cause hot spots.", "2 marks"),
  ("bd", "It has a higher thermal expansion coefficient and lower melting point, so it is mainly used where weight matters (overhead lines), not in general wiring.", "1 mark"),
  ("lbl", "(b)    (5 marks)"),
  ("eq", "\u03c3 = mg / A = (3 x 9.8) / (4 x 10^{-6}) = 7.35 x 10^{6} Pa = 7.35 MPa   (< \u03c3_{y} = 11 MPa, elastic)", "2 marks"),
  ("eq", "\u03b5 = \u03c3 / E = 7.35 x 10^{6} / 70 x 10^{9} = 1.05 x 10^{-4}", "2 marks"),
  ("eq", "\u0394l = \u03b5 l_{0} = 1.05 x 10^{-4} x 1 = 0.105 mm", "1 mark"),
  ("lbl", "(c)    (15 marks)"),
  ("s", 1, "Voltage distribution of a 3-unit string.", None),
  ("eq", "x = C_{e}/C ;   V_{2} = V_{1}(1 + x) ;   V_{3} = V_{1}(1 + 3x + x^{2})", "4 marks"),
  ("eq", "V_{string} = V_{1}(3 + 4x + x^{2}) = 40 kV", "2 marks"),
  ("s", 2, "The bottom unit carries the highest voltage.", None),
  ("eq", "V_{3} = 40 (1 + 3x + x^{2}) / (3 + 4x + x^{2}) \u2264 20 kV", "3 marks"),
  ("s", 3, "Solve the inequality.", None),
  ("eq", "2(1 + 3x + x^{2}) \u2264 (3 + 4x + x^{2})   \u2192   x^{2} + 2x \u2212 1 \u2264 0", "3 marks"),
  ("eq", "x \u2264 \u221a2 \u2212 1 = 0.414", "2 marks"),
  ("res", "C_{e} \u2264 0.414 x 10 pF = 4.14 pF"),
 ]),
]

# =====================================================================
# 2023/24 First (11 Dec 2023)
# =====================================================================
P2324 = [
 (1, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("res", "Ca : 1s^{2} 2s^{2} 2p^{6} 3s^{2} 3p^{6} 4s^{2}   \u2261 [Ar] 4s^{2}   (20 electrons)"),
  ("lbl", "(a)  (ii)    (5 marks)"),
  ("s", 1, "Number of Ca atoms in 2 g.", None),
  ("eq", "N = (2 / 40.00) x 6.02 x 10^{23} = 3.01 x 10^{22} atoms", "3 marks"),
  ("s", 2, "Valence electrons per atom.", None),
  ("b", "Ca : 4s^{2} \u2192 2 valence electrons per atom.", "1 mark"),
  ("eq", "Total = 3.01 x 10^{22} x 2 = 6.02 x 10^{22} electrons", "1 mark"),
  ("lbl", "(a)  (iii)    (6 marks)"),
  ("s", 1, "Charges and separation.", None),
  ("b", "Z_{1} = +2 (Ca^{2+}) ;  Z_{2} = \u22122 (O^{2-}) ;  r = 1.5 nm = 1.5 x 10^{-9} m", "2 marks"),
  ("s", 2, "Attraction energy.", None),
  ("eq", "E_{A} = \u2212 |Z_{1}||Z_{2}| e^{2} / (4\u03c0\u03b5_{0} r)", "1 mark"),
  ("eq", "E_{A} = \u2212 4 x (1.6 x 10^{-19})^{2} / [4\u03c0(8.85 x 10^{-12})(1.5 x 10^{-9})]", "1 mark"),
  ("eq", "E_{A} = \u2212 6.14 x 10^{-19} J = \u2212 3.84 eV", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("eq", "BCC : 8 x (1/8) + 1 = 2 atoms per unit cell", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "BCC : 4r = \u221a3 a   \u2192   a = 4 x 0.136 / \u221a3 = 0.3141 nm", "2 marks"),
  ("eq", "V_{cell} = a^{3} = (0.3141 nm)^{3} = 3.10 x 10^{-2} nm^{3} = 3.10 x 10^{-29} m^{3}", "2 marks"),
  ("lbl", "(b)  (iii)    (5 marks)"),
  ("eq", "\u03c1 = nA / (V_{cell} N_{A}) = (2 x 183.84) / (3.10 x 10^{-23} x 6.02 x 10^{23}) = 19.7 g/cm^{3}", "3 marks"),
  ("eq", "m = \u03c1 V = 19.7 x 10 = 197 g", "2 marks"),
 ]),
 (2, [
  ("lbl", "(a)    (6 marks)"),
  ("bd", "Atomic size : r_{Cu} = 0.128 nm and r_{Ni} = 0.125 nm differ by only \u2248 2 %, far below the 15 % limit for extensive solubility.", "2 marks"),
  ("bd", "Crystal structure : both Cu and Ni are FCC, so the solid solution forms without a change of lattice type.", "2 marks"),
  ("bd", "Electronegativity and valence are similar (both about 1.9 and both give +2 ions), so neither a compound nor a strong ordering tendency forms; the two metals are mutually soluble in all proportions (isomorphous).", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("b", "Eutectic temperature \u2248 779 \u00b0C  (read from Figure Q2).", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "L(71.9 wt% Ag)  \u21cc  \u03b1(8.0 wt% Ag) + \u03b2(91.2 wt% Ag)   at 779 \u00b0C", "2 marks"),
  ("b", "On cooling the eutectic reaction is L \u2192 \u03b1 + \u03b2 : the liquid decomposes into the two saturated solid solutions.", "2 marks"),
  ("lbl", "(b)  (iii)    (2 marks)"),
  ("eq", "Cu : \u2248 1085 \u00b0C ;   Ag : \u2248 961 \u00b0C", "2 marks"),
  ("lbl", "(b)  (iv)    (4 marks)"),
  ("b", "Tie line at 900 \u00b0C through 20 wt% Ag :", "1 mark"),
  ("b", "\u03b1 solid : C_{\u03b1} \u2248 3 wt% Ag  (solvus)", "2 marks"),
  ("b", "Liquid : C_{L} \u2248 43.5 wt% Ag  (liquidus)", "1 mark"),
  ("lbl", "(b)  (v)    (7 marks)"),
  ("s", 1, "Lever rule with C_{0} = 20 wt% Ag.", None),
  ("eq", "W_{\u03b1} = (C_{L} \u2212 C_{0}) / (C_{L} \u2212 C_{\u03b1}) = (43.5 \u2212 20) / (43.5 \u2212 3) = 0.58", "4 marks"),
  ("eq", "W_{L} = (C_{0} \u2212 C_{\u03b1}) / (C_{L} \u2212 C_{\u03b1}) = (20 \u2212 3) / 40.5 = 0.42", "3 marks"),
 ]),
 (3, [
  ("lbl", "(a)    (6 marks)"),
  ("b", "Boron is trivalent \u2192 acceptor \u2192 p-type ; holes are the majority carriers.", "2 marks"),
  ("eq", "\u03c3 \u2248 p e \u03bc_{h} = 1.0 x 10^{21} x 1.6 x 10^{-19} x 0.048 = 7.68 (\u03a9\u00b7m)^{-1}", "3 marks"),
  ("eq", "\u03c1 = 1/\u03c3 = 0.130 \u03a9\u00b7m", "1 mark"),
  ("lbl", "(b)  (i)    (3 marks)"),
  ("eq", "sin \u03b8_{2} = (1.0/1.53) sin 10\u00b0 = 0.1135   \u2192   \u03b8_{2} = 6.52\u00b0", "3 marks"),
  ("lbl", "(b)  (ii)    (6 marks)"),
  ("s", 1, "Polystyrene \u2192 glass.", None),
  ("eq", "1.53 sin 6.52\u00b0 = 1.5 sin \u03b8_{3}   \u2192   \u03b8_{3} = 6.65\u00b0", "3 marks"),
  ("s", 2, "Glass \u2192 air; the faces are parallel, so the emergent ray is parallel to the incident ray.", None),
  ("eq", "1.5 sin 6.65\u00b0 = 1.0 sin \u03b8_{4}   \u2192   \u03b8_{4} = 10.0\u00b0", "3 marks"),
  ("lbl", "(c)    (10 marks)"),
  ("s", 1, "Cross-sectional area and stress.", None),
  ("eq", "A_{0} = \u03c0(0.018)^{2} / 4 = 2.545 x 10^{-4} m^{2}", "2 marks"),
  ("eq", "\u03c3 = F / A_{0} = 48500 / 2.545 x 10^{-4} = 1.906 x 10^{8} Pa", "3 marks"),
  ("s", 2, "Strain and elongation.", None),
  ("eq", "\u03b5 = \u03c3 / E = 1.906 x 10^{8} / 207 x 10^{9} = 9.21 x 10^{-4}", "3 marks"),
  ("eq", "\u0394l = \u03b5 l_{0} = 9.21 x 10^{-4} x 250 = 0.230 mm", "2 marks"),
 ]),
 (4, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("eq", "%CW = [1 \u2212 (A_{d}/A_{0})] x 100 = [1 \u2212 (1/2)^{2}] x 100 = 75 %", "4 marks"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("eq", "%CW = [1 \u2212 (1/2)^{2}] x 100 = 75 %", "4 marks"),
  ("lbl", "(a)  (iii)    (2 marks)"),
  ("bd", "The two results are identical : %CW depends only on the initial and final cross-sections, not on the number of passes.", "1 mark"),
  ("bd", "After the cold work the tensile strength rises and the ductility (%EL, %RA) falls.", "1 mark"),
  ("lbl", "(b)  (i)    (5 marks)"),
  ("bd", "Advantages : excellent electrical insulation (very high resistivity) ; good thermal insulation ; low cost, easy to extrude and shape ; good strength-to-weight ratio ; resistant to moisture and many chemicals.", "3 marks"),
  ("bd", "Disadvantages : limited thermal stability \u2014 it degrades and releases HCl above \u2248 70\u201380 \u00b0C ; brittle at low temperature ; plasticiser leaching and poor UV resistance ; toxic fumes when burnt.", "2 marks"),
  ("lbl", "(b)  (ii)    (10 marks)"),
  ("s", 1, "Radii of the insulation.", None),
  ("eq", "A_{c} = 116 x 10^{-6} m^{2}   \u2192   r = \u221a(A/\u03c0) = 6.08 x 10^{-3} m = 6.08 mm", "2 marks"),
  ("eq", "R = r + t = 6.08 + 2.5 = 8.58 mm", "2 marks"),
  ("s", 2, "Insulation resistance per km.", None),
  ("eq", "\u03c1 = 5 x 10^{13} \u03a9\u00b7cm = 5 x 10^{11} \u03a9\u00b7m ;  L = 1000 m", "2 marks"),
  ("eq", "R_{ins} = [\u03c1/(2\u03c0L)] ln(R/r) = [5 x 10^{11}/(2\u03c0 x 1000)] ln(8.58/6.08)", "2 marks"),
  ("eq", "R_{ins} = 7.96 x 10^{7} x 0.3446 = 2.74 x 10^{7} \u03a9 \u2248 27.4 M\u03a9", "2 marks"),
 ]),
]

# =====================================================================
# 2023/24 LA (09 Mar 2024)
# =====================================================================
P2324L = [
 (1, [
  ("lbl", "(a)  (i)    (3 marks)"),
  ("res", "Mg : 1s^{2} 2s^{2} 2p^{6} 3s^{2}   (12 electrons ; 2 valence electrons)"),
  ("lbl", "(a)  (ii)    (5 marks)"),
  ("eq", "N = (3 / 24.31) x 6.02 x 10^{23} = 7.43 x 10^{22} atoms", "3 marks"),
  ("eq", "Total valence electrons = 7.43 x 10^{22} x 2 = 1.49 x 10^{23} electrons", "2 marks"),
  ("lbl", "(a)  (iii)    (6 marks)"),
  ("b", "Z_{1} = +2 (Mg^{2+}) ;  Z_{2} = \u22122 (O^{2-}) ;  r = 1.7 nm = 1.7 x 10^{-9} m", "2 marks"),
  ("eq", "E_{A} = \u2212 4 x (1.6 x 10^{-19})^{2} / [4\u03c0(8.85 x 10^{-12})(1.7 x 10^{-9})]", "2 marks"),
  ("eq", "E_{A} = \u2212 5.42 x 10^{-19} J = \u2212 3.39 eV", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("eq", "Two BCC unit cells : 2 x 2 = 4 atoms", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "a = 4r/\u221a3 = 4 x 0.136 / \u221a3 = 0.3141 nm", "2 marks"),
  ("eq", "V_{cell} = a^{3} = 3.10 x 10^{-2} nm^{3} = 3.10 x 10^{-29} m^{3}", "2 marks"),
  ("lbl", "(b)  (iii)    (5 marks)"),
  ("eq", "\u03c1 = (2 x 183.84) / (3.10 x 10^{-23} x 6.02 x 10^{23}) = 19.7 g/cm^{3}", "3 marks"),
  ("eq", "m = \u03c1 V = 19.7 x 5 = 98.5 g", "2 marks"),
 ]),
 (2, [
  ("lbl", "(a)    (6 marks)"),
  ("bd", "Atomic size : r_{Cu} = 0.128 nm and r_{Ni} = 0.125 nm differ by only \u2248 2 % (< 15 %).", "2 marks"),
  ("bd", "Crystal structure : both are FCC.", "2 marks"),
  ("bd", "Electronegativity and valence are similar, so no compound forms and the two metals dissolve in each other in all proportions.", "2 marks"),
  ("lbl", "(b)  (i)    (2 marks)"),
  ("b", "Eutectic temperature \u2248 779 \u00b0C.", "2 marks"),
  ("lbl", "(b)  (ii)    (4 marks)"),
  ("eq", "L(71.9 wt% Ag)  \u21cc  \u03b1(8.0 wt% Ag) + \u03b2(91.2 wt% Ag)   at 779 \u00b0C", "2 marks"),
  ("b", "On cooling : L \u2192 \u03b1 + \u03b2.", "2 marks"),
  ("lbl", "(b)  (iii)    (2 marks)"),
  ("eq", "Cu : \u2248 1085 \u00b0C ;   Ag : \u2248 961 \u00b0C", "2 marks"),
  ("lbl", "(b)  (iv)    (4 marks)"),
  ("b", "At 1000 \u00b0C the alloy lies essentially on the liquidus, so \u03b1 has only just begun to form :", "1 mark"),
  ("b", "C_{\u03b1} \u2248 1.5 wt% Ag", "1 mark"),
  ("b", "C_{L} \u2248 21 wt% Ag", "2 marks"),
  ("lbl", "(b)  (v)    (7 marks)"),
  ("eq", "W_{\u03b1} = (C_{L} \u2212 C_{0}) / (C_{L} \u2212 C_{\u03b1}) = (21 \u2212 20) / (21 \u2212 1.5) = 0.05", "4 marks"),
  ("eq", "W_{L} = 1 \u2212 0.05 = 0.95", "3 marks"),
 ]),
 (3, [
  ("lbl", "(a)    (6 marks)"),
  ("b", "Phosphorus is pentavalent \u2192 donor \u2192 n-type ; electrons are the majority carriers.", "2 marks"),
  ("eq", "\u03c3 \u2248 n e \u03bc_{e} = 1.0 x 10^{21} x 1.6 x 10^{-19} x 0.14 = 22.4 (\u03a9\u00b7m)^{-1}", "3 marks"),
  ("eq", "\u03c1 = 1/\u03c3 = 0.0446 \u03a9\u00b7m", "1 mark"),
  ("lbl", "(b)    (19 marks)"),
  ("s", 1, "Refraction at the air / polystyrene face.", None),
  ("eq", "sin \u03b8_{2p} = sin 10\u00b0 / 1.53 = 0.1135   \u2192   \u03b8_{2p} = 6.52\u00b0", "4 marks"),
  ("s", 2, "Refraction at the polystyrene / glass face.", None),
  ("eq", "1.53 sin 6.52\u00b0 = 1.5 sin \u03b8_{2g}   \u2192   \u03b8_{2g} = 6.65\u00b0", "5 marks"),
  ("s", 3, "Emergent ray in air.", None),
  ("b", "The two faces are parallel, so the emergent ray is parallel to the incident ray (Snell's law applied twice returns the original angle).", "3 marks"),
  ("s", 4, "Lateral displacement of a parallel-sided slab.", None),
  ("eq", "d = \u03a3 t_{i} sin(\u03b8_{1} \u2212 \u03b8_{2i}) / cos \u03b8_{2i}", "3 marks"),
  ("eq", "d = 1.0 x sin(3.48\u00b0)/cos(6.52\u00b0) + 2.0 x sin(3.35\u00b0)/cos(6.65\u00b0)", "2 marks"),
  ("eq", "d = 0.0612 + 0.1178 = 0.179 cm \u2248 1.79 mm", "2 marks"),
 ]),
 (4, [
  ("lbl", "(a)  (i)    (4 marks)"),
  ("eq", "%CW = [1 \u2212 (1/2.5)^{2}] x 100 = 84 %", "4 marks"),
  ("lbl", "(a)  (ii)    (4 marks)"),
  ("eq", "%CW = [1 \u2212 (1/2.5)^{2}] x 100 = 84 %", "4 marks"),
  ("lbl", "(a)  (iii)    (2 marks)"),
  ("bd", "Identical results \u2014 %CW depends only on the initial and final areas.", "1 mark"),
  ("bd", "Strength increases and ductility decreases after the cold work.", "1 mark"),
  ("lbl", "(b)  (i)    (5 marks)"),
  ("bd", "Advantages : high electrical resistivity (good insulation) ; low thermal conductivity ; cheap and easy to process ; good mechanical toughness ; moisture and chemical resistance.", "3 marks"),
  ("bd", "Disadvantages : low thermal stability (HCl release, \u2248 70\u201380 \u00b0C) ; brittle at low temperature ; plasticiser migration and poor UV resistance ; toxic combustion products.", "2 marks"),
  ("lbl", "(b)  (ii)    (10 marks)"),
  ("s", 1, "Radii.", None),
  ("eq", "A_{c} = 116 x 10^{-6} m^{2}   \u2192   r = 6.08 mm ;  R = 6.08 + 1.5 = 7.58 mm", "3 marks"),
  ("s", 2, "Insulation resistance per km.", None),
  ("eq", "\u03c1 = 5 x 10^{11} \u03a9\u00b7m ;  L = 1000 m", "2 marks"),
  ("eq", "R_{ins} = [5 x 10^{11}/(2\u03c0 x 1000)] ln(7.58/6.08) = 7.96 x 10^{7} x 0.2207", "3 marks"),
  ("eq", "R_{ins} = 1.76 x 10^{7} \u03a9 \u2248 17.6 M\u03a9", "2 marks"),
 ]),
]

PAPERS = {
 "P2122": ("SEHS3315  Material Science of Electrical Engineering        Semester One 2021/22", P2122, 20),
 "P2223": ("SEHS3315  Material Science of Electrical Engineering        Semester One 2022/23  (First Assessment)", P2223, 25),
 "P2223L": ("SEHS3315  Material Science of Electrical Engineering        Semester One 2022/23  (Late Assessment, 25 March 2023)", P2223L, 25),
 "P2324": ("SEHS3315  Material Science of Electrical Engineering        Semester One 2023/24  (First Assessment)", P2324, 25),
 "P2324L": ("SEHS3315  Material Science of Electrical Engineering        Semester One 2023/24  (Late Assessment, 09 March 2024)", P2324L, 25),
}

SUB, DATA, TOT = PAPERS[KEY]

center("Suggested Solution", size=14, bold=True, before=0, after=1)
center(SUB, size=10, after=2)
hr(True)

for n, blocks in DATA:
    QHEAD(n, TOT)
    cell = make_box()
    for it in blocks:
        k = it[0]
        if k == "pic":
            BL(cell, "pic", it[1], it[2] if len(it) > 2 else 8.2)
        elif k == "s":
            BL(cell, "s", it[1], it[2], it[3] if len(it) > 3 else None)
        elif k == "eq":
            BL(cell, "eq", it[1], it[2] if len(it) > 2 else None)
        elif k in ("b", "bd", "res"):
            BL(cell, k, it[1], it[2] if len(it) > 2 else None)
        else:
            BL(cell, k, it[1], it[2] if len(it) > 2 else None)
    first = cell.paragraphs[0]
    if not first.text.strip() and len(cell.paragraphs) > 1:
        first._element.getparent().remove(first._element)

doc.save(OUT)
print("saved", OUT)
