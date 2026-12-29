"""Builds LithoPT_User_Manual.docx and the in-app reader (docs/manual.html, docs/glossary.json)
from one source, so the PDF and the app always say the same thing."""
import json, os, re, datetime, html
import docx
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

H = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(H, "equations.json"), encoding="utf8"))  # written by docs/export_equations.js
VER = D["version"]

doc = docx.Document()
st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(10.5)
st.element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")
for s in doc.sections:
    s.left_margin = s.right_margin = Cm(2.2); s.top_margin = s.bottom_margin = Cm(2.0)


def md(p, text):
    """*italic*, **bold**, _{sub}, ^{sup}, `code`"""
    for tok in re.split(r"(\*\*[^*]+\*\*|\*[^*]+\*|_\{[^}]*\}|\^\{[^}]*\}|`[^`]+`)", text):
        if not tok:
            continue
        if tok.startswith("**"): r = p.add_run(tok[2:-2]); r.bold = True
        elif tok.startswith("*"): r = p.add_run(tok[1:-1]); r.italic = True
        elif tok.startswith("_{"): r = p.add_run(tok[2:-1]); r.font.subscript = True
        elif tok.startswith("^{"): r = p.add_run(tok[2:-1]); r.font.superscript = True
        elif tok.startswith("`"): r = p.add_run(tok[1:-1]); r.font.name = "Consolas"; r.font.size = Pt(9.5)
        else: p.add_run(tok)
    return p


HTML = []  # in-app manual, built alongside the .docx


def mdh(text):
    """Same mini-markup as md(), rendered as HTML; bare URLs become links."""
    out = []
    for tok in re.split(r"(\*\*[^*]+\*\*|\*[^*]+\*|_\{[^}]*\}|\^\{[^}]*\}|`[^`]+`)", str(text)):
        if not tok:
            continue
        e = lambda s: html.escape(s, quote=False)
        if tok.startswith("**"): out.append(f"<strong>{e(tok[2:-2])}</strong>")
        elif tok.startswith("*"): out.append(f"<em>{e(tok[1:-1])}</em>")
        elif tok.startswith("_{"): out.append(f"<sub>{e(tok[2:-1])}</sub>")
        elif tok.startswith("^{"): out.append(f"<sup>{e(tok[2:-1])}</sup>")
        elif tok.startswith("`"): out.append(f"<code>{e(tok[1:-1])}</code>")
        else: out.append(re.sub(r"(https?://(?:[^\s()<]|\([^\s()<]*\))*[^\s()<.,;]|https?://(?:[^\s()<]|\([^\s()<]*\))*\([^\s()<]*\))", r'<a href="\1" target="_blank" rel="noopener noreferrer">\1</a>', e(tok)))
    return "".join(out)


def _dedent(text):
    lines = text.replace("\r", "").split("\n")
    ind = min((len(l) - len(l.lstrip()) for l in lines[1:] if l.strip()), default=0)
    return [l if i == 0 else l[ind:] for i, l in enumerate(lines)]


def P(text, style=None):
    p = doc.add_paragraph(style=style)
    p.paragraph_format.space_after = Pt(5)
    HTML.append(f"<p>{mdh(text)}</p>")
    return md(p, text)


def B(items):
    HTML.append("<ul>" + "".join(f"<li>{mdh(t)}</li>" for t in items) + "</ul>")
    for t in items:
        md(doc.add_paragraph(style="List Bullet"), t)


def EQ(text, label=None):
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(3); p.paragraph_format.space_after = Pt(6)
    md(p, text)
    if label:
        p.add_run(f"      ({label})")
    HTML.append(f'<div class="m-eq"><span>{mdh(text)}</span>' + (f'<span class="m-eqno">({label})</span>' if label else "") + "</div>")


def CODE(text):
    p = doc.add_paragraph()
    pPr = p._p.get_or_add_pPr(); shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), "F2F4F7"); pPr.append(shd)
    p.paragraph_format.left_indent = Cm(0.4); p.paragraph_format.space_after = Pt(6)
    lines = _dedent(text)
    for i, l in enumerate(lines):
        r = p.add_run(l + ("\n" if i < len(lines) - 1 else ""))
        r.font.name = "Consolas"; r.font.size = Pt(8.5)
    HTML.append(f"<pre><code>{html.escape(chr(10).join(lines), quote=False)}</code></pre>")


def TABLE(rows, widths=None, head=True, size=9):
    body = rows[1:] if head else rows
    HTML.append('<div class="m-table"><table>' + (f"<thead><tr>{''.join(f'<th>{mdh(v)}</th>' for v in rows[0])}</tr></thead>" if head else "")
                + "<tbody>" + "".join("<tr>" + "".join(f"<td>{mdh(v)}</td>" for v in r) + "</tr>" for r in body) + "</tbody></table></div>")
    t = doc.add_table(rows=len(rows), cols=len(rows[0])); t.style = "Light Grid Accent 1"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j, v in enumerate(row):
            c = t.cell(i, j); c.text = ""
            p = c.paragraphs[0]; md(p, str(v))
            for r in p.runs:
                r.font.size = Pt(size)
                if i == 0 and head: r.bold = True
            if widths: c.width = Cm(widths[j])
    doc.add_paragraph()
    return t


_ids = set()
def _heading(t, level):
    slug = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-") or "s"
    while slug in _ids: slug += "-"
    _ids.add(slug)
    HTML.append(f'<h{level + 1} id="m-{slug}">{html.escape(t)}</h{level + 1}>')
    return doc.add_heading(t, level=level)
H1 = lambda t: _heading(t, 1)
H2 = lambda t: _heading(t, 2)
H3 = lambda t: _heading(t, 3)

# ============================================================== title page
t = doc.add_paragraph(); t.alignment = WD_ALIGN_PARAGRAPH.CENTER; t.paragraph_format.space_before = Pt(120)
r = t.add_run("LithoPT"); r.bold = True; r.font.size = Pt(34); r.font.color.rgb = RGBColor(0x1E, 0x40, 0xAF)
t = doc.add_paragraph(); t.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = t.add_run("Browser-based thermobarometry with Monte Carlo and model-choice uncertainty"); r.font.size = Pt(15)
t = doc.add_paragraph(); t.alignment = WD_ALIGN_PARAGRAPH.CENTER; t.paragraph_format.space_before = Pt(30)
r = t.add_run(f"User manual and scientific reference\nVersion {VER}"); r.font.size = Pt(13)
t = doc.add_paragraph(); t.alignment = WD_ALIGN_PARAGRAPH.CENTER; t.paragraph_format.space_before = Pt(60)
t.add_run("Kishan Tiwari\nDepartment of Geology and Geophysics, Indian Institute of Technology Kharagpur\nkishantiwari@iitkgp.ac.in  ·  ORCID 0000-0003-0014-914X").font.size = Pt(10.5)
t = doc.add_paragraph(); t.alignment = WD_ALIGN_PARAGRAPH.CENTER; t.paragraph_format.space_before = Pt(40)
t.add_run(f"Licence: MIT\n{datetime.date.today():%B %Y}").font.size = Pt(9.5)
doc.add_page_break()

# ============================================================== how to cite / contents
H1("How to cite")
P("If you publish results obtained with LithoPT, cite (i) the LithoPT software release and (ii) **the original publication of every equation you used** (listed with its DOI for each equation in Chapter 6, in the *Equations & references* tab and in the Share dialog for your calculation). LithoPT reproduces the published equations; the scientific credit for them belongs to their authors.")
H1("Contents"); HTML.pop()  # the app builds its own contents
for c in ["1. Introduction and scope", "2. Getting started", "3. Scientific background", "4. From oxide analyses to mineral components",
          "5. Conventions: units, variables and symbols", "6. Equation reference (all equations)", "7. Coupled P–T solutions",
          "8. Uncertainty: analytical, calibration and model choice", "9. Calibration-domain diagnostics", "10. Equilibrium, input and plausibility tests",
          "11. Pressure-to-depth conversion", "12. Batch processing", "13. Reproducibility, privacy and offline use",
          "14. Verification and validation", "15. Good practice and limitations", "16. Glossary", "17. References"]:
    doc.add_paragraph(c, style="List Paragraph")
doc.add_page_break()

# ============================================================== 1 introduction
H1("1. Introduction and scope")
P(f"LithoPT calculates pressures (P), temperatures (T), melt water contents and oxygen fugacities from the chemical compositions of coexisting minerals and melts. It implements {len(D['eqs'])} published equations in {len(D['systems'])} systems: metamorphic exchange and net-transfer equilibria, mantle two-pyroxene, garnet and olivine–spinel equilibria, mineral–melt and mineral-only thermobarometers and hygrometers for volcanic and plutonic rocks, amphibole thermobarometers, liquid-only and accessory-mineral saturation thermometers, and trace-element thermometers. Every equation is implemented directly from its original publication and checked against the printed equation, including the definitions of its variables and units; where the authors published a worked example or a spreadsheet, LithoPT is tested against it. All calculations run in the web browser of the user: no data are sent to a server and, after the first visit, the application works offline.")

P("Beyond evaluating equations, LithoPT is designed to make three sources of uncertainty explicit, because each of them can be larger than the number a single calculation returns:")
B(["**Analytical uncertainty** — how errors in the microprobe analyses propagate into P and T. LithoPT perturbs every oxide and recomputes everything (Monte Carlo), and reports the full P–T covariance, which is often strongly correlated.",
   "**Calibration uncertainty** — the standard error of estimate (SEE) of each equation, and, where a summary of the calibration dataset is available, whether an analysis lies inside the compositional space in which the equation was calibrated (the *calibration domain*, Chapter 9).",
   "**Model-choice uncertainty** — different published equations for the same equilibrium often disagree by more than their stated errors. LithoPT can solve every compatible thermometer–barometer pair and report their spread."])
P("This manual explains the science behind every calculation. Chapter 3 introduces the thermodynamics of thermobarometry, Chapter 4 the conversion of oxide analyses into mineral components, and Chapter 6 lists every equation exactly as implemented, with its calibration range, standard error, verification status and reference.")

# ============================================================== 2 getting started
H1("2. Getting started")
H2("2.1 Opening the application")
P("Open `index.html` in any current web browser (Chrome, Firefox, Safari or Edge), or visit the hosted web application. No installation is needed. The calculation engine (`lithopt-core.js`) can also be used from Node.js for scripting (Section 13.4).")
H2("2.2 The tabs")
TABLE([["Tab", "Purpose"],
       ["Calculator", "Choose an equilibrium system, enter the P (for thermometers) and T (for barometers) at which to evaluate, and enter oxide analyses of the phases. All equations of the system are evaluated side by side with their SEE, calibration-domain status and verification status. Equilibrium tests and phase components are shown below."],
       ["P–T solution & Monte Carlo", "Pair any thermometer with any barometer whose phases are available; LithoPT finds their intersection, propagates uncertainty by Monte Carlo simulation, converts P to depth and plots the result. The model-ensemble button solves all compatible pairs."],
       ["Structural formula", "Cations per formula unit for garnet, pyroxenes, olivine, spinel, feldspars, biotite and amphibole, with Droop (1987) Fe³⁺ where applicable. *Take from Calculator* and *Send to Calculator* copy an analysis between the two tabs."],
       ["Batch (CSV)", "Upload many samples at once (CSV, text, Excel .xlsx or a pasted table); every applicable equation is evaluated for every row; results can be exported and each sample opened in the calculator."],
       ["Equations & references", "Searchable list of all equations with their type and system, error, how each was checked, calibration range and DOI; it can be filtered by the kind of evidence. The badge under each result in the Calculator opens the entry of that equation."],
       ["User manual and Glossary", "This manual and a glossary of terms, readable offline. Search lists the matching passages; ↑ and ↓ (or Enter and Shift+Enter in the search box) step through every match in the text."]],
      [3.5, 13])
H2("2.3 A first calculation")
B(["Select *Example → Metapelite* in the header. The calculator shows the garnet–biotite thermometer for a garnet, biotite and plagioclase analysis.",
   "Change the pressure field; the temperature updates immediately.",
   "Open *P–T solution & Monte Carlo*, choose *Ferry & Spear (1978)* and *Koziol & Newton (1988) GASP, kyanite*, and press *Solve P–T*. The intersection, Monte Carlo statistics and an error ellipse are shown and plotted.",
   "Press *Share* for a link that reproduces the calculation exactly, including the P–T, Monte Carlo, depth and ensemble settings, a results summary and the list of papers to cite."])
H2("2.4 Entering analyses")
B(["Enter oxide concentrations in weight percent; total iron as FeO_{t}. Blank fields are treated as zero.",
   "Negative values (e.g. below-detection results reported as negative numbers) are rejected with an error message; set them to zero or leave them blank.",
   "Melts (glasses or melt inclusions) accept P_{2}O_{5}, H_{2}O (wt%), Fe³⁺/ΣFe (for the melt oxybarometer and the Fe–Mg equilibrium tests) and Zr (ppm, for zircon saturation). Garnet accepts Ni (ppm) in the garnet-only system. Fields that no equation of the selected system uses are hidden.",
   "The badges next to each phase show the analytical total (green within 98.5–101.5 wt%, or 92–98 wt% for biotite and 95–99.5 wt% for amphibole, and melt totals are taken without H₂O and flagged only above 102 wt%; amber within 97–102 wt%; red otherwise) and, for minerals with a fixed oxygen basis, the cation sum with all Fe as Fe²⁺.",
   "*Paste* on each phase reads oxide values copied from a spreadsheet: a header row with a value row, a list of oxide names with values, or bare numbers in the order of the fields. Blank cells are kept as missing; if the layout is unclear, nothing is pasted. FeO and Fe₂O₃ are combined as total iron unless the text states FeOt. A pasted analysis (one with SiO2, or four or more oxides) replaces the earlier one, including oxides it does not list; fewer values are added to it. An empty P or T field in the Calculator means unknown: equations that need it then give no result."])
H2("2.5 The advisor")
P("The *Advisor* panel at the top of the Calculator answers two questions. Ticking the minerals you analysed lists the systems they allow and how many thermometers and barometers each contains, and states whether a coupled P–T solution is possible. *Rank equations* scores every equation that can be evaluated for the analyses entered, and every thermometer–barometer pair that intersects, on a fixed scale of 0–100:")
TABLE([["Criterion", "Points"],
       ["Phases present and result physically plausible", "25"],
       ["Calibration domain: inside 30, marginal 15, outside 0, not assessed 15; 30 for an equation made for one magma type when the melt is within the limits its authors state; 0 for liquid-only saturation thermometers, and 0 when the result is outside the T or P range, or the sample outside the compositional limit, stated by the source", "30"],
       ["Analytical totals of the phases used (10) and the Fe–Mg equilibrium tests involving them (10)", "20"],
       ["Error of the equation, measured on independent experiments where available, else published: thermometers 15 at ≤ 25 °C to 0 at ≥ 75 °C; barometers 15 at ≤ 1 kbar to 0 at ≥ 4 kbar", "15"],
       ["Pairs only: intersection angle (Section 7), full at ≥ 60°", "10"]], [13, 3])
P("Single equations are scaled from 90 to 100 points. The score ranks what the numbers can show; it cannot check textures, that the minerals grew together, or that buffering phases such as quartz, an Al₂SiO₅ polymorph or rutile are present. Melt-only equations have no domain points; when their result or the melt lies outside the stated limits, they lose the precision points instead. Because calibration-domain summaries exist for only three equations, most equations receive the same domain points, and the ranking is then driven by the error of the equation and the intersection angle. *Apply and solve P–T* selects the pair in the P–T tab and solves it.")

# ============================================================== 3 background
H1("3. Scientific background")
H2("3.1 Chemical equilibrium and the equilibrium constant")
P("Thermobarometry rests on the condition of chemical equilibrium. For a balanced reaction among phase components, Σ ν_{i} A_{i} = 0 (ν_{i} positive for products), the Gibbs free energy change is zero at equilibrium:")
EQ("Δ*G*(*P*, *T*) = Δ*H*° − *T* Δ*S*° + (*P* − 1) Δ*V*° + *RT* ln *K* = 0", "3.1")
P("where Δ*H*°, Δ*S*° and Δ*V*° are the enthalpy, entropy and volume changes of the reaction among pure end-members (standard state: pure phase at *P* and *T*), *R* = 8.314 J mol⁻¹ K⁻¹, and the equilibrium constant *K* = Π *a*_{i}^{ν_{i}} is the product of the activities of the components. Activities are written as *a* = *X* γ, the product of a mole fraction and an activity coefficient describing non-ideal mixing. Rearranging Eq. (3.1) gives the two forms used throughout this manual:")
EQ("*T* = (Δ*H*° + *P* Δ*V*°) / (Δ*S*° − *R* ln *K*)      and      *P* = (*T* Δ*S*° − Δ*H*° − *RT* ln *K*) / Δ*V*°", "3.2")
P("A reaction is a good **thermometer** when its Δ*V*° is small and Δ*H*° large (its equilibrium curves in P–T space are steep, so *K* depends mainly on *T*), and a good **barometer** when Δ*V*° is large (curves are flat). Empirical calibrations often retain this functional form, *T* = (*a* + *bP*)/(*c* − ln *K*), with coefficients fitted to experiments.")
H2("3.2 Exchange thermometers")
P("In an exchange reaction two cations swap between two phases, e.g. Fe²⁺–Mg exchange between garnet and biotite:")
EQ("Fe_{3}Al_{2}Si_{3}O_{12} (almandine) + KMg_{3}AlSi_{3}O_{10}(OH)_{2} (phlogopite) = Mg_{3}Al_{2}Si_{3}O_{12} (pyrope) + KFe_{3}AlSi_{3}O_{10}(OH)_{2} (annite)", "3.3")
P("Because the reaction merely redistributes Fe and Mg, Δ*V*° is small and the distribution coefficient *K*_{D} = (Fe/Mg)^{A}/(Fe/Mg)^{B} is a sensitive function of temperature. Other cations (Ca and Mn in garnet, Ti and Al^{VI} in biotite, Na and Fe³⁺ in clinopyroxene) change the activity coefficients of the exchanging components; calibrations therefore include compositional terms such as *X*_{Ca}^{Grt}. LithoPT implements garnet–biotite, garnet–clinopyroxene and garnet–orthopyroxene exchange thermometers.")
H2("3.3 Net-transfer barometers")
P("In a net-transfer reaction the modal amounts of phases change and Δ*V*° is large. The classic example is GASP (garnet–aluminosilicate–plagioclase–quartz):")
EQ("3 CaAl_{2}Si_{2}O_{8} (anorthite) = Ca_{3}Al_{2}Si_{3}O_{12} (grossular) + 2 Al_{2}SiO_{5} (kyanite or sillimanite) + SiO_{2} (quartz)", "3.4")
P("The products occupy about 6.2 J bar⁻¹ less volume than the reactants, so increasing pressure drives the reaction to the right; the activities of grossular in garnet and anorthite in plagioclase fix the pressure at a given temperature. LithoPT also implements the Al-in-orthopyroxene barometer for garnet-bearing assemblages (Brey and Köhler, 1990), based on the dissolution of the MgAl_{2}SiO_{6} (Tschermak) component in orthopyroxene coexisting with garnet.")
H2("3.4 Solvus thermometers")
P("Where two phases of the same structure coexist across a miscibility gap (a *solvus*), their compositions converge with increasing temperature. Two-pyroxene thermometry exploits the solvus between Ca-rich clinopyroxene and Ca-poor orthopyroxene: the enstatite component is partitioned between them as a function of temperature. Brey and Köhler (1990) calibrated this transfer on reversed experiments in a natural lherzolite (T_{BKN}), together with thermometers based on Ca in orthopyroxene and on Na partitioning between the two pyroxenes.")


H2("3.5 Mineral–melt thermobarometry")
P("For volcanic and plutonic rocks, a mineral is compared with the melt (glass or melt inclusion) from which it crystallised. The partitioning of components between crystal and melt depends on T, P and melt composition, e.g. the formation of jadeite from melt components:")
EQ("NaAlSi_{2}O_{6} (jadeite in cpx) = Na^{liq} + Al^{liq} + 2 Si^{liq} (as melt cation fractions)", "3.5")
P("Its equilibrium constant, *K*_{Jd} = *X*_{Jd}^{cpx} / (*X*_{Na}^{liq} *X*_{Al}^{liq} (*X*_{Si}^{liq})²), increases with pressure because jadeite is dense; jadeite–diopside exchange is mainly temperature dependent. Putirka et al. (1996, 2003) and Putirka (2008) regressed such terms, together with melt-composition corrections, against experimental databases; Neave and Putirka (2017) recalibrated the jadeite barometer for crustal pressures and Masotta et al. (2013) for alkaline differentiated magmas. The same approach underlies olivine–, orthopyroxene–, plagioclase– and alkali feldspar–liquid equations. Because the mineral must have grown from the analysed melt, **equilibrium tests** (Chapter 10) are an essential part of mineral–melt thermobarometry.")
H2("3.6 Mineral-only and liquid-only equations")
P("When no coexisting melt is available, mineral-only equations relate P or T to the composition of a single phase: clinopyroxene-only (Putirka, 2008, eqs 32a and 32d; Wang et al., 2021), orthopyroxene-only (Putirka, 2008, eq. 29c) and amphibole-only equations (Ridolfi et al., 2010; Ridolfi and Renzulli, 2012; Ridolfi, 2021; Putirka, 2016), and the Al-in-hornblende barometers for granitoids. These are empirical and implicitly assume the melt compositions of their calibration. Conversely, *liquid-only* thermometers estimate the temperature of a melt saturated in a given phase from the melt composition alone (e.g. MgO-based olivine-saturation thermometers; Helz and Thornber, 1987; Putirka, 2008, eqs 13–16). They are valid only if the melt was saturated in that phase.")
H2("3.7 Trace-element thermometers")
P("The solubility of a trace element in a host mineral buffered by a coexisting saturating phase increases with temperature. For example, Ti in zircon coexisting with rutile and quartz, Zr in rutile coexisting with zircon and quartz, and Zr in titanite. The general form is")
EQ("log(ppm) = *A* − *B*/*T* − log *a*_{SiO₂} + log *a*_{TiO₂}", "3.6")
P("where activity terms correct for the absence of a buffering phase (activity < 1). Ti-in-quartz (TitaniQ) and Ti-in-biotite are further examples. These thermometers can record peak or crystallisation temperatures that major-element thermometers reset during cooling.")
P("Pressure matters. At a given temperature zircon, rutile and quartz take up less Ti or Zr at higher pressure. The equations of Watson et al. (2006) and Ferry and Watson (2007) have no pressure term and hold at about 10 kbar; Tomkins et al. (2007) and Kohn (2020) include it for rutile, Crisp et al. (2023) for zircon. With 10 ppm Ti in zircon, Crisp et al. give about 25 °C less than Ferry and Watson at 1 kbar and 80 °C more at 30 kbar. LithoPT warns when the pressure lies outside the calibration or when the wrong SiO_{2} polymorph is assumed.")
P("Ti-in-quartz needs special care, because the published calibrations disagree. Thomas et al. (2010) and Osborne et al. (2022) agree with each other, but on the experiments of Huang and Audétat (2012) they give temperatures about 140–170 °C too low; the equation of Huang and Audétat gives about 85 °C too much on the experiments of Thomas et al. (240 °C at 5 kbar). Zhang et al. (2020), calibrated on quartz grown from silicic melt at 0.5–4 kbar, lies between them: it reproduces its own 22 experiments to 9 °C, on which Osborne et al. read about 140 °C and Thomas et al. about 100 °C too low. For volcanic quartz at low pressure Zhang et al. is therefore the better choice, and for metamorphic quartz above 5 kbar Osborne et al. Slow equilibration and Ti uptake during fast growth have both been proposed as the cause, and the question is not settled. Report which calibration you used, and do not read the spread as analytical error.")
H2("3.8 Saturation thermometry for accessory minerals")
P("The solubility of zircon and apatite in silicate melts depends on temperature and melt composition. If a melt is saturated in zircon, its Zr content gives a temperature (Watson and Harrison, 1983; Boehnke et al., 2013); similarly P_{2}O_{5} for apatite (Harrison and Watson, 1984; Klein et al., 2026). The compositional parameter for zircon is M = (Na + K + 2Ca)/(Al·Si) in cation fractions.")
P("The published errors are too small for general use. On 626 experiments compiled by Crisp and Berry (2022) the two zircon equations miss the temperature by 52 °C (Watson and Harrison) and 73 °C (Boehnke et al.) on average below 1000 °C. On the apatite experiments compiled by Klein et al. (2026) the equation of Harrison and Watson has an RMSE of 75 °C for melts that are not peraluminous and gives temperatures that are too high, by about 110 °C on average for peraluminous melts and by about 100 °C below 800 °C; the equation of Klein et al. has an RMSE of 32 °C on its own calibration data. LithoPT uses these larger errors. For Klein et al. the SiO_{2} content is normalised to 100% without H_{2}O, as in the data table of the authors. Above 20 kbar, outside its calibration data, its RMSE is about 90 °C. It does not apply to melts with little Ca for their P (molar CaO/P_{2}O_{5} below 5.6). The equation of Crisp and Berry (2022) uses the optical basicity of the melt instead of M and also depends on pressure and on the water content, so enter the H_{2}O of the melt: without it a wet granite reads about 25 °C too high. It covers melts from basalt to rhyolite (40–80 wt% SiO_{2}, 750–1620 °C) with an average misfit of 57 °C on the 626 experiments. On 31 experiments up to 10 kbar listed by Boehnke et al. (2013) its RMSE is 47 °C, without a bias; on their ten experiments at 24–25 kbar it reads about 120 °C too high, so LithoPT marks it as outside its limits above 20 kbar. A whole-rock composition that contains accumulated or inherited zircon or apatite gives temperatures that are too high.")
H2("3.9 Hygrometry and oxybarometry")
P("Because water depresses the stability of plagioclase relative to melt, plagioclase–melt equilibrium can be inverted for melt H_{2}O at known T and P (Putirka, 2008, eq. 25b; Masotta and Mollo, 2019, for trachytic melts). Ca partitioning between olivine and melt decreases with melt water (Gavrilenko et al., 2016). Oxygen fugacity (*f*_{O₂}) is obtained from the olivine–orthopyroxene–spinel equilibrium 6 Fe_{2}SiO_{4} + O_{2} = 3 Fe_{2}Si_{2}O_{6} + 2 Fe_{3}O_{4} (Ballhaus et al., 1991) and, for melts, from the Fe³⁺/ΣFe ratio (Kress and Carmichael, 1991). It is reported relative to the fayalite–magnetite–quartz (FMQ, also called QFM) buffer. The melt equation reads somewhat too oxidised: for the 13 basaltic runs in Table 5 of Kress and Carmichael (1991), ΔFMQ is on average 0.4 log units higher than the imposed value (RMSE 0.6).")
H2("3.10 Mantle garnet thermometry")
P("Ni partitions between olivine and garnet as a function of temperature; because mantle olivine has nearly constant Ni (about 3000 ppm), Ni in garnet alone is a thermometer (Ryan et al., 1996; Canil, 1999; Sudholz et al., 2021). Applied to populations of garnet xenocrysts from kimberlites, it maps the thermal structure of the lithospheric mantle. The Ni content assumed for olivine can be changed in the interface.")

H2("3.11 Empirical versus thermodynamic calibrations")
P("Some equations are derived from thermodynamic data and activity models (e.g. Harley, 1984; Koziol and Newton, 1988; Ballhaus et al., 1991; Beattie, 1993; the Al-in-orthopyroxene barometer of Brey and Köhler, 1990). Many modern equations, especially for mineral–melt systems, are empirical regressions of experimental data (e.g. Putirka, 2008; Neave and Putirka, 2017; Ridolfi and Renzulli, 2012). Empirical equations can be very precise inside their calibration range and badly wrong outside it, which is why LithoPT reports the calibration-domain distance for equations whose calibration dataset is available (Chapter 9) and the stated calibration range for all others (Chapter 6).")

H1("4. From oxide analyses to mineral components")
H2("4.1 Oxides to cations")
P("An analysis gives weight percent (wt%) of oxides. For each oxide *k* with molar mass *M*_{k}, *c*_{k} cations and *o*_{k} oxygens per formula (e.g. Al_{2}O_{3}: *c* = 2, *o* = 3), the molar proportion is *w*_{k}/*M*_{k}. Normalising to a fixed number of oxygens *N*_{O} gives cations per formula unit (apfu):")
EQ("*n*_{j} = *N*_{O} · (*c*_{j} *w*_{j}/*M*_{j}) / Σ_{k} (*o*_{k} *w*_{k}/*M*_{k})", "4.1")
NAMES = {"SiO2": "SiO₂", "TiO2": "TiO₂", "Al2O3": "Al₂O₃", "Cr2O3": "Cr₂O₃", "FeOt": "FeO_{t}", "MnO": "MnO", "MgO": "MgO", "CaO": "CaO", "Na2O": "Na₂O", "K2O": "K₂O", "P2O5": "P₂O₅", "NiO": "NiO"}
TABLE([["Oxide", "Molar mass (g mol⁻¹)", "Cations", "Oxygens"]] + [[NAMES[k], f"{o['mw']:.4f}", o["cat"], o["ox"]] for k, o in D["oxides"].items()], [3, 4, 2.5, 2.5])
P("Molar masses are computed from the IUPAC (CIAAW) standard atomic weights: " + ", ".join(f"{k} {v}" for k, v in D["atomic_weights"].items()) + " g mol⁻¹.")

TABLE([["Phase", "Normalisation", "Fe³⁺ estimate"],
       ["Garnet", "12 O", "none in the equations; Droop (1987) in the structural-formula tab"],
       ["Clinopyroxene, orthopyroxene", "6 O", "charge balance (Papike et al., 1974; Lindsley, 1983) where an equation's site model includes Fe³⁺; optional for the Grt–Cpx K_D"],
       ["Olivine", "4 O; cation fractions for olivine–liquid", "none"], ["Spinel", "4 O, 3 cations", "Droop (1987) — required for the Ballhaus oxybarometer and for Fe–Ti oxides"], ["Ilmenite", "3 O, 2 cations", "Droop (1987)"],
       ["Plagioclase, alkali feldspar", "8 O; cation fractions", "none"], ["Biotite", "22 O", "none (all Fe²⁺)"],
       ["Amphibole", "23 O (Al-in-hornblende, Putirka 2016); 13 cations Si…Mg (Ridolfi et al.)", "none (all Fe²⁺)"],
       ["Melt", "anhydrous cation and mole fractions", "Fe³⁺/ΣFe entered by the user"]], [4.5, 5.5, 6.5])

H2("4.2 Fe³⁺ from stoichiometry (Droop, 1987)")
P("A microprobe cannot distinguish Fe²⁺ from Fe³⁺. If all Fe is calculated as Fe²⁺ and a mineral actually contains Fe³⁺, normalising to *N*_{O} oxygens produces too many cations (*S* > *T*, where *T* is the ideal cation total). Charge balance then gives the Fe³⁺ content per *N*_{O} oxygens:")
EQ("*F* = 2 *N*_{O} (1 − *T*/*S*)", "4.2")
P("after which all cations are rescaled by *T*/*S* and Fe²⁺ = Fe_{t} − *F*. The estimate is sensitive to analytical errors (especially SiO_{2}) and to vacancies; it should not be used for minerals with vacancies or OH (biotite, amphibole).")
P("**Fe³⁺ treatment per phase.** By default every equation receives iron as its calibration defined it, which for most is all Fe as Fe²⁺. The selector on the garnet, clinopyroxene, orthopyroxene, olivine, biotite and amphibole cards can instead remove a share of the iron as Fe³⁺ before the components are computed: *Droop (1987)* (garnet, pyroxenes and olivine only, which have a fixed cation total) or a fixed Fe³⁺/ΣFe between 0 and 1. The choice is kept in links and JSON files, applies to the P–T solution, the Monte Carlo runs, the ensemble and the advisor, and is stated in the interpretation report. Equations calibrated on total Fe are then applied outside their own convention, so the option is meant for testing how sensitive a result is to Fe³⁺, not for routine use. The removed Fe³⁺ is not recast as Fe₂O₃, which slightly changes the cation normalisation.")
H2("4.3 Pyroxene components")
P("Clinopyroxene components for mineral–melt equations follow Putirka (2008, Table 3), from cations on 6 O:")
B(["Al^{IV} = 2 − Si; Al^{VI} = Al − Al^{IV}; Fe³⁺ = Na + Al^{IV} − Al^{VI} − 2Ti − Cr (Papike et al., 1974).",
   "Jadeite, Jd = Al^{VI} or Na, whichever is less; Ca-Tschermak, CaTs = Al^{VI} − Jd (if positive); CaTi = (Al^{IV} − CaTs)/2 (if Al^{IV} > CaTs); CrCaTs = Cr/2.",
   "DiHd = Ca − CaTi − CaTs − CrCaTs; EnFs = (Fe + Mg − DiHd)/2. Putirka et al. (1996) do not subtract CrCaTs from DiHd; LithoPT follows each paper.",
   "LithoPT reproduces the worked example of Putirka (2008, Table 3) to the last printed digit (unit test)."])
P("Orthopyroxene components follow Putirka (2008, Table 2): NaAlSi_{2}O_{6} = Al^{VI} or Na, whichever is less; FmTiAlSiO_{6} = Ti; CrAl_{2}SiO_{6} = Cr; FmAl_{2}SiO_{6} = Al^{VI} − NaAlSi_{2}O_{6} − CrAl_{2}SiO_{6}; CaFmSi_{2}O_{6} = Ca; Fm_{2}Si_{2}O_{6} = (Fe + Mn + Mg − FmTiAlSiO_{6} − FmAl_{2}SiO_{6} − CaFmSi_{2}O_{6})/2; X_{En} and X_{Di} are Fm_{2}Si_{2}O_{6} and CaFmSi_{2}O_{6} multiplied by Mg/(Mg + Fe + Mn).")
B(["Two-pyroxene thermometry of Brey and Köhler (1990): Ca* = Ca/(1 − Na) and X_{Fe} = Fe/(Fe + Mg) in each pyroxene.",
   "Two-site enstatite activity of Wood and Banno (1973), used also by Wells (1977): Ca, Na and Mn on M2; Al^{VI}, Cr, Ti and Fe³⁺ on M1; Mg and Fe²⁺ distributed randomly over the remaining sites; a_{En} = X_{Mg}^{M2} X_{Mg}^{M1}.",
   "Orthopyroxene site occupancies for the Al-in-Opx barometer, from Brey and Köhler (1990, Table 3) with Fe³⁺ = 0: X_{Al}^{M1} = (Al + Na − Cr − 2Ti)/2; jadeite = Na − Cr − 2Ti; X_{Al,TS}^{M1} = (Al + jadeite)/2 if jadeite < 0, otherwise (Al − jadeite)/2; X_{MF}^{M1} = 1 − X_{Al}^{M1} − Cr − Ti; X_{MF}^{M2} = 1 − Ca − Na − Mn; X_{MF} = Mg/(Mg + Fe)."])

H2("4.4 Garnet, feldspar, olivine, spinel and amphibole variables")
B(["Garnet: *X*_{Alm}, *X*_{Prp}, *X*_{Grs}, *X*_{Sps} = Fe, Mg, Ca, Mn/(Fe + Mg + Ca + Mn); *X*_{Ca} (FMC) = Ca/(Ca + Mg + Fe); Mg# = Mg/(Mg + Fe); Cr/(Cr + Al).",
   "Feldspars: An, Ab, Or = Ca, Na, K/(Ca + Na + K); the Si and Ca cation fractions of alkali feldspar for Putirka (2008) eq. 27a.",
   "Olivine: Fo = Mg/(Mg + Fe); D_{Mg} = X_{Mg}^{ol}/X_{Mg}^{liq} from cation fractions.",
   "Amphibole: cations on 23 O for the Al-in-hornblende barometers and Putirka (2016); 13-cation normalisation (Si + Ti + Al + Cr + Fe + Mn + Mg = 13; Leake et al., 1997) for Ridolfi et al. (2010), Ridolfi and Renzulli (2012), Ridolfi (2021), Mutch et al. (2016) and Molina et al. (2015).",
   "Spinel (4 O, Droop Fe³⁺): Cr# = Cr/(Cr + Al); *X*_{Fe²⁺} = Fe²⁺/(Fe²⁺ + Mg); *X*_{Fe³⁺} and *X*_{Al} = Fe³⁺ or Al/(Al + Cr + Fe³⁺).",
  ])
H2("4.5 Melt variables")
P("For the equations of Putirka and co-workers, melt compositions are converted to anhydrous cation fractions (*X*_{Si}^{liq}, *X*_{Al}^{liq}, … summing to 1) over nine oxides (SiO_{2}, TiO_{2}, Al_{2}O_{3}, FeO_{t}, MnO, MgO, CaO, Na_{2}O, K_{2}O), without renormalising the weight percentages, exactly as in Putirka (2008, Table 1), whose worked example LithoPT reproduces; oxide mole fractions use the same oxides. Melt Mg# = Mg/(Mg + Fe) with total Fe. The Beattie (1993) terms are C_{NM} = X_{Fe} + X_{Mn} + X_{Mg} + X_{Ca} and NF = 7/2 ln(1 − X_{Al}) + 7 ln(1 − X_{Ti}). H_{2}O is entered in wt% and enters equations directly. Zircon saturation uses M = (Na + K + 2Ca)/(Al·Si) from cation fractions of all oxides (Watson and Harrison, 1983); the melt oxybarometer uses oxide mole fractions including P_{2}O_{5} (Kress and Carmichael, 1991).")

H1("5. Conventions: units, variables and symbols")
P("Inside all equations LithoPT uses **temperature in kelvin** and **pressure in kbar** (1 kbar = 0.1 GPa = 100 MPa). The interface shows temperature in °C. Some papers print their equations in °C with −273 instead of −273.15; LithoPT reproduces the printed form exactly. Implemented expressions in Chapter 6 are shown as JavaScript; the symbols map as follows:")
TABLE([["In the code", "Meaning"],
       ["`P`, `T`", "pressure (kbar), temperature (K) at which the equation is evaluated"],
       ["`ln`, `log10`", "natural and decimal logarithm"],
       ["`s.Grt.XAlm`, `XPrp`, `XGrs`, `XSps`", "garnet Fe, Mg, Ca, Mn/(Fe + Mg + Ca + Mn)"],
       ["`s.Grt.XCa_FMC`, `s.Grt.MgNo`", "garnet Ca/(Ca + Mg + Fe), Mg/(Mg + Fe)"],
       ["`s.Grt.cat`, `s.Cpx.cat`, `s.Opx.cat`", "cations per formula unit (12 O garnet; 6 O pyroxenes), including `Al_IV`, `Al_VI` for pyroxenes"],
       ["`s.Bt.XMg`", "Mg/(Mg + Fe) of biotite (22 O)"],
       ["`s.Pl.An`", "anorthite fraction Ca/(Ca + Na + K) of plagioclase"],
       ["`s.Ol.Fo`", "forsterite fraction of olivine"],
       ["`s.Sp.XFe2`, `XFe3`, `XAl`", "spinel Fe²⁺/(Fe²⁺ + Mg) and Fe³⁺ or Al/(Al + Cr + Fe³⁺), Droop Fe³⁺"],
       ["`s.Liq.p` (written `l`), `s.Liq.mf`", "melt cation fractions and oxide mole fractions of Putirka (2008, Table 1)"],
       ["`s.Liq.MgNo`, `s.Liq.H2O`, `s.Liq.CNM`, `s.Liq.NF`", "melt Mg#, H₂O (wt%), and the Beattie (1993) terms C_{NM} and NF"],
       ["`s.Liq.cf`, `liqWt(s, 'SiO2')`", "melt cation fractions over all oxides; melt oxide in wt%"],
       ["`s.Cpx.P.Jd`, `.CaTs`, `.CaTi`, `.CrCaTs`, `.DiHd`, `.EnFs`, `.AlVI`", "clinopyroxene components of Putirka (2008, Table 3)"],
       ["`s.Opx.P.NaAlSi2O6`, `.FmAl2SiO6`, `.Fm2Si2O6`, `.En`, `.Di`", "orthopyroxene components of Putirka (2008, Table 2)"],
       ["`s.Amp.c23`, `s.Amp.c13`", "amphibole cations on 23 O and on 13 cations"],
       ["`s.Kfs.Ab`, `s.Kfs.cf`", "alkali feldspar end-members and cation fractions"],
       ["`dMg(s)`, `anCaAlSi(s)`", "D_{Mg}^{ol/liq}; ln[An/(X_{Ca} X_{Al}² X_{Si}²)^{liq}]"],
       ["`p96(s)`, `rr(a, c)`", "terms of Putirka et al. (1996); weighted sum of amphibole cations (Ridolfi and Renzulli, 2012, Table 3)"],
       ["`aEn2site(c)`, `fe3Px(c)`", "two-site enstatite activity (Wood and Banno, 1973); pyroxene Fe³⁺ by charge balance"],
       ["`s.Trace.Ti_zrc`, `Zr_rt`, `Zr_ttn`, `Ti_qz` …", "trace-element concentrations (ppm) and activities aTiO₂, aSiO₂"],
       ["`kdGrtCpx(s)`", "(Fe/Mg)^{Grt}/(Fe/Mg)^{Cpx}; Cpx Fe²⁺ = total Fe or Lindsley Fe²⁺ (option)"],
       ["`breyOpxGrt(o, g)`", "orthopyroxene site occupancies and garnet fractions of Brey and Köhler (1990, Table 3)"],
       ["`gaspP(...)`", "GASP pressure from ΔG° and ΔV (Section 6, GASP)"],
       ["`zirconM(l)`", "zircon-saturation parameter M from melt cation fractions"]], [6.5, 10])

H1("6. Equation reference")
P(f"This chapter lists all {len(D['eqs'])} equations, grouped by system. For each equation the table gives its type, the phases required, the standard error of estimate reported by its authors, the calibration or validity range, whether it has a calibration-domain check, how it was verified and the original reference; the implemented expression follows. Every equation was implemented from the original publication and checked coefficient by coefficient, including variable definitions and units; **How it was checked** gives the strongest further evidence (Chapter 14).")
INTRO = {
 "grt_bt": "Fe–Mg exchange between garnet and biotite (Eq. 3.3). K_D = (Mg/Fe)^{Grt}/(Mg/Fe)^{Bt}. Ferry and Spear (1978) calibrated the reaction on synthetic almandine–pyrope garnet and annite–phlogopite biotite at 2.07 kbar, 550–800 °C. Their eq. 7, 12,454 − 4.662T + 0.057P(bar) + 3RT ln K = 0, rearranges to the form implemented. It applies to garnets poor in Ca and Mn (X_{Ca+Mn} < 0.2) and biotite poor in Ti and Al^{VI}; higher contents cause systematic errors. LithoPT marks a sample as outside these limits when garnet X_{Ca+Mn} exceeds 0.2 or the biotite share (Al^{VI} + Ti)/(Al^{VI} + Ti + Fe + Mg) exceeds 0.15. Bhattacharya et al. (1992) combined these experiments with those of Perchuk and Lavrent’eva (1983) and with garnet mixing data; their two versions (HW and GS) correct for Ca and Mn in garnet, but not for Al^{VI} and Ti in biotite, so the biotite limit is shown for them as well. Their abstract states no error; the values given here (±51 and ±48 °C) are the 68 % misfits to the 16 experiments of Ferry and Spear (1978), which are part of their calibration data. Holdaway (2000) is the only one of the four that also corrects for Al^{VI} and Ti in biotite, so it is the first choice for ordinary metapelites. LithoPT uses his average garnet model (5AV) and takes 3 % of the iron in garnet and 11.6 % of the iron in biotite as Fe³⁺, his values for rocks with ilmenite and graphite; do not use it for rocks with hematite or magnetite. His paper does not print the Fe–Mn, Ca–Mn and excess-volume terms of garnet, which he describes as small, and they are left out. LithoPT gives 611, 612 and 630 °C for the mean compositions of three localities for which Holdaway (2001) printed 601, 608 and 629 °C; the values tabulated by Wu (2019) for the same model are on average 17 °C lower than those of LithoPT, within the stated ±25 °C. Combined with GASP for the 575 metapelites in the table of Wu (2019) that are within the GASP limits, Holdaway (2000) puts 98 % of the sillimanite rocks and 91 % of the kyanite rocks in the right field, but only 7 of 38 andalusite rocks; the others fall typically less than 1 kbar inside the sillimanite field. The temperatures and pressures tabulated by Wu show the same tendency (13 of 38). Ferry and Spear (1978) gives 91, 90 and 92 %, but a much wider spread of temperatures. For andalusite rocks compare the thermometers.",
 "grt_cpx": "Fe²⁺–Mg exchange between garnet and clinopyroxene, the standard thermometer for eclogites and garnet granulites/pyroxenites. K_D = (Fe/Mg)^{Grt}/(Fe/Mg)^{Cpx}. Ca in garnet increases K_D at a given T (non-ideal Ca–Mg–Fe mixing), hence the X_{Ca} terms. Fe³⁺ in omphacite strongly affects K_D; by default all Cpx Fe is treated as Fe²⁺, optionally Fe³⁺ from charge balance (Lindsley, 1983). X_{Ca} is Ca/(Ca + Mg + Fe) for Ellis and Green (1979) and Powell (1985) and Ca/(Ca + Mn + Fe + Mg) for Krogh (1988) and Ravna (2000), as defined in the papers. Sudholz et al. (2022) tested the four thermometers on about 200 eclogite experiments: from their means and standard deviations the RMSE is 99 °C for Ellis and Green (1979), 101 °C for Powell (1985), 121 °C for Krogh (1988) and 138 °C for Ravna (2000), about twice the published errors, and all four are on average 14–42 °C too high. LithoPT uses these larger errors. They found overestimates mainly where garnet X_{Ca} exceeds 0.30 (Ravna, 2000) or 0.35 (Powell, 1985). The four equations share the same K_D, so agreement between them is not independent support. The same authors recalibrated the thermometer on 193 experiments with X_{Ca} and X_{Mg} of garnet and Jd = Na − Cr − 2Ti of clinopyroxene; it always takes all Fe as Fe²⁺. Their own test on independent experiments gives an RMSE of 109 °C for eclogites and 93 °C for peridotites. It is calibrated above 850 °C, and LithoPT marks compositions outside the calibration data; for crustal eclogites it is an extrapolation. Pressure comes from Beyer et al. (2015): CaTs + diopside = 2/3 grossular + 1/3 pyrope. It reproduces nine of the authors’ runs with an error of 2 kbar; on five independent eclogite experiments at 60 kbar (Shatskiy et al., 2023) the error is 8 kbar, and it is largest below 1000 °C. It depends on the small amount of tetrahedral Al, so clinopyroxene needs an accurate SiO₂ analysis and less than 1.985 Si per 6 O. It is not made for rocks with orthopyroxene (about 12 kbar too high for lherzolite) or for crustal eclogites below 900 °C. Two terms of their eq. 15 are misprinted; LithoPT uses the form that is symmetrical with eq. 14 and fits their runs better.",
 "grt_opx": "Fe–Mg exchange between garnet and orthopyroxene (Harley, 1984; X_{Ca} = Ca/(Ca + Mg + Fe) in garnet, R = 1.987 cal) and the Al-in-orthopyroxene barometer P_{BKN} of Brey and Köhler (1990, Table 3), based on the dissolution of the MgAl_{2}SiO_{6} component in Opx coexisting with garnet — the standard barometer for garnet peridotite xenoliths. P_{BKN} solves a quadratic in P; site occupancies are given in Section 4.3. Nickel and Green (1985, eq. 5) is an alternative Al-in-Opx barometer for Cr-bearing garnet lherzolite, with garnet Cr and Ca terms; X_{Al}^{M1} = (Al − Cr − 2Ti + Na)/2 in Opx (6 O, total Fe), R = 1.987 cal. On 137 peridotite experiments Sudholz et al. (2022) found a mean misfit of 33 °C and a standard deviation of 87 °C for Harley (1984), an RMSE of 93 °C, which LithoPT uses. Their own garnet–orthopyroxene thermometer (166 experiments, 850–1525 °C, 16–70 kbar) is stated to ±100 °C. The thermometer of Nimis and Grütter (2010) was fitted to 764 natural mantle rocks so that it agrees with the two-pyroxene thermometer of Taylor (1998); on the experiments of Brey et al. (1990) its error is 71 °C, close to that of the other two (57–62 °C).",
 "gasp": "Net-transfer barometer (Eq. 3.4) for Ca-bearing metapelites with garnet, plagioclase, an Al_{2}SiO_{5} polymorph and quartz. LithoPT uses Koziol and Newton (1988): ΔG° (J; T in °C) = 141.59 T − 6788 with ΔV = −6.210 J bar⁻¹ (kyanite; their Appendix B), and −0.0009648 T² + 120.67 T − 130 with ΔV = −5.154 J bar⁻¹ (sillimanite; via the Ky–Sil curve of Holdaway, 1971). The pressure is P = [ΔG° + RT ln(a_{Grs}/a_{An}³)]/|ΔV|. Activities are a_{Grs} = (γ_{Grs}X_{Grs})³ and a_{An} = γ_{An}X_{An}. γ_{An} is calculated with the ternary-feldspar model of Fuhrman and Lindsley (1988, Am. Mineral. 73, 201–215, eq. 13 and Table 1) unless a value is entered; γ_{Grs} is 1 unless entered. The result is sensitive to both, and the P–T tab shows by how much for the sample at hand. The choice was tested on 575 natural metapelites within the limits below, tabulated by Wu (2019, https://doi.org/10.3390/min9090540). With both γ = 1, pressures are 1.6 kbar higher (median; 16–84 %: 1.2–2.0 kbar) than those of the GASP calibration of Holdaway (2001) at the same temperatures; with the feldspar model they are 0.2 kbar lower (16–84 %: 0.1–0.6 kbar). LithoPT marks samples with garnet X_{Grs} below 0.03 or plagioclase X_{An} below 0.17 as unreliable, the limits used by Wu (2017, https://doi.org/10.1111/jmg.12264) after Todd (1998) and Holdaway (2001). A solution in the kyanite field with the sillimanite equation, or the reverse, is marked and ranked lower (kyanite–sillimanite line after Pattison, 1992).",
 "two_px": "Two-pyroxene thermobarometry. Wood and Banno (1973) and Wells (1977) use the ideal two-site enstatite activities of Section 4.3; Putirka (2008) eqs 36–37 (thermometers) and 38–39 (barometers) are regressions of experiments, best for Mg#^{cpx} > 0.75 (the term X_{Di}^{cpx} of eq. 37 is not defined in the paper and is taken as DiHd·Mg/(Mg + Fe + Mn)). Brey and Köhler (1990) for mantle lherzolites: T_{BKN} (their eq. 9) from the transfer of enstatite between coexisting Cpx and Opx, calibrated on reversed experiments in a natural lherzolite (900–1400 °C, 10–60 kbar; ±15 °C); the Ca-in-Opx thermometer (eq. 10; ±19 °C on the natural-system experiments) and the Na-partitioning thermometer (eq. 11), which was fitted to natural garnet lherzolites and agrees with T_{BKN} to ±56 °C. On 240 experiments with both pyroxenes (mostly hydrous arc magmas, 33 studies) Putirka eq. 36 has an error of 58 °C and eq. 37 one of 44 °C for Mg#^{cpx} > 0.75; Wood and Banno (1973) and Wells (1977) have 89 °C. All of them read 70–110 °C too high on average for runs at 900–1000 °C. T_{BKN} is good near mantle pressures but reads about 40 °C too high below 5 kbar, so LithoPT warns outside 10–60 kbar. Eqs 37–39 are flagged for Mg#^{cpx} below 0.75, where eq. 38 is about 8 kbar too high. The Fe–Mg test uses K_D = 1.09 ± 0.14 from magmatic experiments. K_D falls with temperature, from about 1.3 above 1100 °C to 0.8 below 900 °C in the same runs, so pairs from metamorphic rocks or slowly cooled meteorites can fail the test although they are in equilibrium.",
 "ol_sp": "Olivine–spinel equilibria: Al-in-olivine thermometry for primitive magmas and peridotites (Wan et al., 2008; Coogan et al., 2014; both need precise Al_{2}O_{3} in olivine, e.g. by LA-ICP-MS or long-count microprobe analysis; k_{d} = Al_{2}O_{3}^{ol}/Al_{2}O_{3}^{sp} in wt%), and the olivine–orthopyroxene–spinel oxybarometer (Ballhaus et al., 1991), which requires Fe³⁺ in spinel from stoichiometry (Section 4.2) and assumes orthopyroxene saturation. For equilibrated chondrites, Wlotzka (2005) refitted the olivine–spinel Fe–Mg thermometer of Fabriès (1979): *T* (K) = (5099*Y* + 917)/(ln K_D + 2.402*Y* + 0.282), with *Y* = Cr/(Cr + Al) of spinel and K_D = (Mg/Fe)^{ol}/(Mg/Fe)^{sp} from total Fe. The coefficients were taken from a later paper that quotes them; with group-average olivine they reproduce 14 temperatures in the tables of Wlotzka within 35 °C. No calibration error is given. The author regards the temperatures as mainly relative, because the low-temperature end is not calibrated by experiments. Homogeneous chromite records a closure temperature during cooling, usually 20–70 °C below that of Al-rich Cr spinel in the same meteorite.",
 "fe_ti": "Magnetite–ilmenite thermometry and oxybarometry of volcanic rocks (Ghiorso and Evans, 2008). The exchange Fe_{2}O_{3} + Fe_{2}TiO_{4} = FeTiO_{3} + Fe_{3}O_{4} gives the temperature, and 6Fe_{2}O_{3} = 4Fe_{3}O_{4} + O_{2} the oxygen fugacity. LithoPT evaluates the full thermodynamic model: spinel of Sack and Ghiorso (1991), rhombohedral oxide of Ghiorso and Evans (2008, Table 2, super-system parameters), end members of Berman (1988) and O_{2} from the NIST-JANAF tables (Chase, 1998), with the equilibrium cation order of both minerals found at each temperature. Magnetite is entered under Spinel. Total iron is entered as FeOt, and Fe³⁺ follows from stoichiometry (4 O and 3 cations; 3 O and 2 cations); Si, Ca, Na and K are left out. Mn in spinel is treated as Mg, as by the authors; V is not considered. The pressure effect is neglected, and ΔFMQ refers to 1 bar. On 13 experiments of Evans et al. (2006), which are part of the calibration data, the mean difference is −8 °C. Independent experiments show larger errors: on 31 runs from nine studies compiled by Arató and Audétat (2017, Table S-1), 68 % of the temperatures lie within 79 °C, with most of them too low (about 25 °C at 825–875 °C, 80 °C in 1 bar runs above 1000 °C), and 68 % of the oxygen fugacities within 0.5 log units. LithoPT uses these two errors. When the ilmenite share of the rhombohedral oxide is below about 0.7 (more than about 1.5 log units above NNO), this mineral is disordered and temperatures were wrong by up to 200 °C in these experiments and 400 °C in others; LithoPT marks such pairs, whose oxygen fugacity remains usable. For 150 natural pairs, LithoPT gives temperatures about 15 °C lower and oxygen fugacities about 0.25 log units higher than published values calculated with the authors’ program; the cause of this constant difference is not known. The test of Bacon and Hirschmann (1988) compares Mg/Mn in the two oxides and applies to fresh volcanic rocks only.",
 "mt_liq": "Magnetite–melt oxybarometry (FeTiMM; Arató and Audétat, 2017, eq. 1) from the ratio of the partition coefficients of Fe and Ti (wt%) and the melt parameter AMCNK = molar Al_{2}O_{3}/(CaO + Na_{2}O + K_{2}O + MgO). It needs no ilmenite and almost no knowledge of T, and was fitted to 109 experiments with basaltic to rhyolitic melts. LithoPT reproduces the authors’ values for all 136 experiments of their Table S-1. On the 27 runs without ilmenite that were not used in the fit, 68 % lie within 0.8 log units of the imposed oxygen fugacity; part of this misfit comes from the experiments, whose imposed values are uncertain. LithoPT shows the published error (0.5). Magnetite is entered under Spinel. The accompanying test requires (Mn/Mg)^{mt}/(Mn/Mg)^{melt} between 1 and 4.",
 "cpx_liq": "Clinopyroxene–melt thermobarometry (Section 3.5), the most widely used method for magma storage conditions. Temperature equations use Jd–DiHd exchange and melt composition; barometers use jadeite formation (K_{Jd}). Putirka et al. (1996, 2003) and Putirka (2008) are global calibrations; Neave and Putirka (2017) is calibrated for 1 atm–20 kbar and is more precise within that range (its printed equation shows (X_{Na}X_{K})², whereas the authors' spreadsheet computes (X_{Na} + X_{K})², which LithoPT uses); Masotta et al. (2013) is specific to alkaline, differentiated (trachytic–phonolitic) melts, is implemented with the full-precision coefficients of the authors' spreadsheet and reproduces its worked examples. Equilibrium must be tested (Chapter 10).",
 "cpx_only": "Clinopyroxene-only barometers and thermometers for rocks without preserved melt: Putirka (2008) eq. 32a (P) and 32d (T), and Wang et al. (2021) eqs 1 (P) and 2 (T). Wang eq. 2 needs the H₂O content of the melt the clinopyroxene grew from, entered under the system options (default 0). Their precision is lower and they implicitly assume melt compositions similar to those of the calibration experiments. For Wang et al. (2021), LithoPT uses the coefficients of the authors' calculation sheet; the intercept printed in the paper (23.00) differs from it (25.0019) and gives pressures about 2 kbar too low. For Cr-diopside from garnet peridotite, Nimis and Taylor (2000) give a Cr-in-Cpx barometer (eqs 9–10) and an enstatite-in-Cpx thermometer (eqs 15, 17), which LithoPT solves together; the numbered equations, calibrated on K-free clinopyroxene, are used (the abstract adds K to every Na term).",
 "opx_liq": "Orthopyroxene–melt equilibria (Putirka, 2008, eqs 28a, 29a, 29b; Beattie, 1993, eq. 11 with the measured D_{Mg}), used for andesitic–dacitic and some basaltic systems.",
 "opx_only": "Orthopyroxene-only barometer (Putirka, 2008, eq. 29c), requiring Cr in orthopyroxene.",
 "ol_liq": "Olivine–melt thermometry: the partition coefficient D_{Mg} = X_{Mg}^{ol}/X_{Mg}^{liq} decreases with temperature (Beattie, 1993, eq. 10 with his Table 2; Putirka, 2008, eqs 19, 21, 22). Melt H_{2}O lowers the temperature at given D_{Mg}. The Ca-in-olivine hygrometer of Gavrilenko et al. (2016) uses the decrease of D_{CaO} with melt water, with the melt normalised anhydrous and separate fits for low- and high-MgO melts. Pu et al. (2017) recalibrated the Beattie form (their eq. 1) with molar D and oxide mole fractions for Mg and for Ni; the Ni-thermometer needs NiO (wt%) in olivine and Ni (ppm) in the melt and is insensitive to melt H_{2}O up to 4.3 wt% (Pu et al., 2021), whereas the Mg-thermometer overestimates T in hydrous melts. The Mg-thermometer carries the Herzberg and O'Hara (2002) pressure term of their eq. 2. LithoPT reproduces run 22 of Pu et al. (2021, Table 5: 1234 and 1201 °C), a built-in example. When T is known, the measured K_{D}(Fe–Mg) is also compared with the composition-dependent value of Toplis (2005, eq. 10).",
 "plag_liq": "Plagioclase–melt equilibria: An–Ab partitioning depends on T, P and strongly on melt H_{2}O. Putirka (2008) eqs 23 and 24a are thermometers, eq. 25a a barometer (which its author does not recommend outside well-studied compositions) and eq. 25b a hygrometer; Masotta and Mollo (2019) is a hygrometer for trachytic melts, which LithoPT reproduces on the authors' calibration data to 0.30 wt% (stated error 0.29 wt%). Waters and Lange (2015) is a hygrometer for metaluminous to alkaline melts (45–80 wt% SiO_{2}); LithoPT follows the authors' published code (Deposit AM-15-105232), including their polynomial fits to the Holland and Powell (1992) plagioclase activities, and reproduces their 214 calibration experiments with a residual standard deviation of 0.35 wt% (stated SEE 0.35 wt%).",
 "kfs_liq": "Alkali feldspar–melt thermometer (Putirka, 2008, eq. 24b) for evolved natural magmas below 1050 °C.",
 "two_fsp": "Two-feldspar (plagioclase–alkali feldspar) thermometry from albite partitioning with An corrections (Putirka, 2008, eqs 27a and 27b). Suitable for felsic volcanic and plutonic rocks with coexisting feldspars. For three plutonic pairs with X_{Or} above 0.25 in plagioclase (Fuhrman and Lindsley, 1988, Table 3) they give 670–810 °C where other thermometers give about 880–1020 °C, so LithoPT marks such samples as outside their limits. The ternary-feldspar thermometer of Fuhrman and Lindsley (1988) uses the exchange of Ab, Or and An, each of which gives a temperature. As in the authors' program, both compositions may move by up to 2 mol% (steps of 0.5 mol%) and the most concordant set is used; LithoPT reports T(Ab), and the equilibrium test shows the spread of the three. The authors take a spread below about 40 °C as equilibrium. In slowly cooled rocks T(Or) is often too low, and exsolved feldspars must be reintegrated first. The two W_{H} values for An–Or are interchanged with respect to the printed Table 1, because only then are the temperatures in their Tables 3 and 4 returned (16 of 21 T(Ab) within 3 °C, all within 40 °C). Elkins and Grove (1990) refitted the model to their own experiments with single-site ideal mixing; LithoPT applies it with the same search. On their 20 experiments (650–900 °C, 1–3 kbar; compositions as analysed) the mean error and RMSE are −31 and 59 °C for Fuhrman and Lindsley (1988), an independent test, and −19 and 41 °C for Elkins and Grove (1990), 5 and 20 °C for Putirka’s eq. 27a and 9 and 21 °C for eq. 27b, all three calibrated with these experiments (27a without one of them). A small spread of the three temperatures does not guarantee a correct one: one pair with a spread of 3 °C is 117 °C too low.",
 "amp_only": "Amphibole thermobarometry. Al-in-hornblende barometers (Hammarstrom and Zen, 1986; Hollister et al., 1987; Johnson and Rutherford, 1989; Schmidt, 1992; Anderson and Smith, 1995; Mutch et al., 2016) apply only to granitoids crystallising the buffering assemblage quartz + plagioclase + K-feldspar + biotite + hornblende + titanite + Fe–Ti oxide near the solidus. Ridolfi et al. (2010), Ridolfi and Renzulli (2012) and Putirka (2016) are empirical amphibole-only equations for calc-alkaline and alkaline magmas; their pressures are debated and should be interpreted with care. LithoPT reproduces the Amp-TB spreadsheet of Ridolfi et al. (2010) and the worked example of Putirka (2016, Table 4). In Ridolfi and Renzulli (2012) pressures are in MPa, including the ln P term of their thermometer; all five are shown, and Ridolfi (2021, Amp-TB2) chooses among or averages them by eleven rules, which is the value to report if a single pressure is wanted. On 327 experiments the 2021 pressures are nearly unbiased (mean +0.1 kbar, RMSE 2.8 kbar), but below 500 MPa eq. 1b alone is as good. The melt-water equation of Ridolfi (2021) is left out: against the melt H_{2}O of 229 experiments its RMSE is 3.6 wt%, more than the 2.2 wt% obtained by always assuming the mean. Mutch et al. (2016) is calibrated at 0.8–10 kbar on mean amphibole rims next to plagioclase at 725 ± 75 °C; its Al_{tot} is taken on 13 cations, which reproduces the authors' Holland and Blundy (1994)-based values (Table 11) to 0.002 apfu; its published error is ±16 % of P. Médard and Le Pennec (2022) use only octahedral Al (23 O, Fe³⁺/ΣFe = 0.2), which hardly depends on temperature. Their equation needs plagioclase and biotite; on 142 experiments with plagioclase, most of which are not known to contain biotite, it reads 0.9 kbar too high on average and is better than the total-Al barometers only above 950 °C, outside the range its authors tested. The Ti-in-amphibole thermometer of Liao et al. (2021) is taken from the abstract, with Ti on 23 O and all Fe as FeO; it reproduces the 902 °C that Bartoli et al. (2024, https://doi.org/10.1007/s00410-024-02149-6) calculate for 0.30 Ti. It holds only with ilmenite, titanite or rutile present: on magmatic experiments, for which this was not checked, it reads 85 °C too low on average, so the measured error shown (±113 °C) is a worst case and not the error for a suitable amphibolite. On the experiments the first four Al-in-hornblende barometers and that of Mutch et al. miss by about 1.7–2.2 kbar at or below 900 °C and by 2.8–3.9 kbar above it, so LithoPT warns above 900 °C; Anderson and Smith (1995) is about 5 kbar too low above 800 °C and is flagged there.",
 "amp_plag": "Amphibole–plagioclase thermobarometry. Thermometers of Holland and Blundy (1994): thermometer A (edenite + 4 quartz = tremolite + albite) for quartz-bearing rocks, and thermometer B (edenite + albite = richterite + anorthite), which does not need quartz. Amphibole is recalculated on 23 O with Fe³⁺ from their Appendix B (mean of the bracketing normalisation factors; analyses that cannot be made stoichiometric give no result), and plagioclase non-ideality follows their eqs 8–9. Their f_{9} is printed as 36/(46 + Al + Si + Ti); the constraint it encodes (Fe³⁺ ≤ 2 − Al^{VI} − Ti) gives 36/(46 − Al − Si − Ti), which LithoPT uses. Both thermometers agree with an independent implementation to 0.1 K; a built-in example uses hornblende FY1301 of Mutch et al. (2016, Table 11). On hydrous magmatic experiments thermometer B reads about 45 °C too low on average. Molina et al. (2021) recalibrated the reaction of thermometer B: A2 uses the feldspar model of Elkins and Grove (1990), B2 that of Holland and Powell (1992). Fe³⁺ must follow Dale et al. (2005, Appendix A), whose eighth limit is 13/(Σ − Ca − Mn − Na − K); with the limit printed in 1994, 12.9/(Σ − Ca − Na − K), both equations read about 80 °C too high on the authors' data. Their errors on experiments not in the 2015 compilation of these authors are 39 and 43 °C, half those of thermometers A and B. The barometer of Molina et al. (2015) uses the partitioning of Al and Si between plagioclase and amphibole and needs T; an error of +50 °C usually changes P by less than 1 kbar. Al/Si of plagioclase is taken from X_{An} as (1 + X_{An})/(3 − X_{An}), because this gives the values of the paper's Appendix A and fits the authors' 92 calibration and test pairs (RMSE 1.8 kbar); their spreadsheet uses the analysed Al/Si and reads about 1.5 kbar higher. On 90 other experiments within its limits its error is 2.8 kbar. It fails for low-Al amphibole of shallow granitoids (Al^{IV} below 0.94 apfu), which is flagged.",
 "amp_liq": "Amphibole–melt thermobarometry. Molina et al. (2015) give a thermometer based on the partitioning of Mg, which needs neither P nor melt H_{2}O (error 30 °C on 171 experiments not used by its authors). Putirka (2016): barometers 7a and 7b, based on the partitioning of Al (D_{Al}) and Na between amphibole and melt, and the Na–K exchange thermometer, eq. 9. Melt terms are hydrous mole fractions, so melt H_{2}O must be entered; eq. 7a pressures rise by about 0.4 kbar per wt% H_{2}O. LithoPT reproduces the paper's worked example (Table 4c: 6.2 and 4.3 kbar, 963 °C), which is also a built-in example. Eq. 4b is not implemented: as printed it gives 652 °C for that example instead of the 927 °C reported. Eq. 7c is not implemented; the author recommends it only as a crude check. Equilibrium is tested with K_{D}(Fe–Mg) = 0.28 ± 0.11 (Putirka, 2016, eq. 2; total Fe). The barometers are for calcic amphiboles only.",
 "grt_only": "Ni-in-garnet thermometers for peridotitic garnet xenocrysts (Section 3.10). Ryan et al. (1996) assume constant Ni in olivine; Canil (1999) and Sudholz et al. (2021) use D = Ni^{grt}/Ni^{ol} with the olivine Ni content set by the user (default 3000 ppm).",
 "trace": "Trace-element thermometers (Section 3.7). Ti-in-zircon (Watson et al., 2006; Ferry and Watson, 2007; Crisp et al., 2023), Zr-in-rutile (Watson et al., 2006; Ferry and Watson, 2007; Tomkins et al., 2007 for the α-quartz, β-quartz and coesite fields; Kohn, 2020 for quartz and coesite), Zr-in-titanite (Hayden et al., 2008), Ti-in-biotite for graphitic metapelites (Henry et al., 2005) and Ti-in-quartz (Thomas et al., 2010; Huang and Audétat, 2012; Zhang et al., 2020; Osborne et al., 2022). Loucks et al. (2020) add a pressure term to the Ti-in-zircon thermometer of Ferry and Watson (2007) and give the oxygen fugacity of the melt from Ce, U and Ti in zircon, without T, P or melt composition (±0.6 log units; U corrected for decay; best as the mean of about 12 spots; not for S-type or strongly peralkaline granites). Activities of TiO_{2} and SiO_{2} must be estimated when rutile or quartz is absent.",
 "liq_only": "Liquid-only equations (Sections 3.6, 3.8, 3.9): olivine-saturated MgO thermometers (Helz and Thornber, 1987; Montierth et al., 1995; Sugawara, 2000; Putirka, 2008, eqs 13–16; Shea et al., 2022), phase-saturation thermometers (clinopyroxene: Putirka, 1999, 2008; orthopyroxene, plagioclase and alkali feldspar: Putirka, 2008; amphibole: Molina et al., 2015), zircon and apatite saturation thermometers and the Kress and Carmichael (1991) melt oxybarometer, reported relative to the FMQ buffer of Frost (1991). They are valid only when the melt was saturated in the relevant phase and are therefore left out of model ensembles unless selected."}

KIND = {"T": "Thermometer (T in K for given P)", "P": "Barometer (P in kbar for given T)", "H2O": "Hygrometer (melt H₂O, wt%)", "fO2": "Oxybarometer (log units relative to FMQ)"}
EVD = json.load(open(os.path.join(H, "evidence.json"), encoding="utf8"))
def evidence(i):
    r = EVD["equations"][i]; src = "; ".join(r["source"])
    return {"author": "reproduces the authors' numbers: ", "independent": "agrees with an independent calculation: ", "experiments": "recovers published experiments: ", "printed": ""}[r["level"]] + (src if r["level"] != "printed" else "coefficients compared with the printed equation only")
DOM_OF = {eid: d["label"] for d in D["domains"].values() for eid in d["equations"]}
order = list(D["systems"].keys())
for si, sk in enumerate(order, 1):
    sysd = D["systems"][sk]
    eqs = [e for e in D["eqs"] if e["system"] == sk]
    H2(f"6.{si} {sysd['name']}")
    P(INTRO.get(sk, ""))
    P(f"Phases required: {', '.join(sysd['phases'])}. Equations: {len(eqs)}.")
    for e in eqs:
        H3(e["name"])
        ref = (f"https://doi.org/{e['doi']}" if e["doi"] else e.get("ref") or "")
        TABLE([["Identifier", f"`{e['id']}`"], ["Type", KIND[e["kind"]]], ["Standard error", e["see"]], ["Calibration / validity", e["range"]],
               ["Calibration-domain check", DOM_OF.get(e["id"], "not available (calibration data not distributed)")],
               ["How it was checked", evidence(e["id"])],
               ["Reference", ref]], [4, 12.5], head=False, size=8.5)
        CODE(e["code"])

# ============================================================== 7 solver
H1("7. Coupled P–T solutions")
P("A thermometer returns T for an assumed P and a barometer P for an assumed T. The equilibrium P–T point is their intersection. LithoPT finds the root of")
EQ("*g*(*P*) = *P*_{eq}(*T*_{eq}(*P*)) − *P* = 0", "7.1")
P("by scanning *g* on 120 equal intervals between user bounds (default 0–70 kbar) for sign changes, each followed by bisection to 10⁻⁶ kbar; a sign change at a discontinuity, where *g* does not vanish, is rejected. If the curves cross more than once, all intersections are listed and the one at the lowest pressure is used, also in the Monte Carlo draws; narrow the pressure bounds to choose another. Fixed-point (Picard) iteration — alternately applying thermometer and barometer — converges only if the product of the slopes dT_{eq}/dP · dP_{eq}/dT is smaller than one in absolute value, whatever the starting guess; bisection has no such restriction. If *g* does not change sign within the bounds, LithoPT reports *no intersection* instead of returning a number. Equations that are independent of P or T (e.g. Al-in-hornblende) simply give flat or vertical curves.")
P("**Quality of the intersection.** Where two curves cross at a small angle, a small shift of either one moves the solution far. LithoPT computes the local slopes d*T*/d*P* of the thermometer and d*P*/d*T* of the barometer by central differences (±0.05 kbar, ±1 K), scales T and P by the standard errors of the two equations, and reports the angle between the curves in the scaled plane: **well-conditioned** at ≥ 30°, **oblique** at 15–30°, **grazing** below 15°. For a grazing intersection the Monte Carlo spread, not the published SEE, is the realistic error.")
P("The P–T diagram plots T_{eq}(P) (orange), P_{eq}(T) (blue), the solution, Monte Carlo points and 1σ/2σ ellipses, and optionally all model-ensemble solutions and reference gradients of 10, 20 and 35 °C/km from a 0 °C surface (for the chosen depth model). *Show continental geotherms* draws the conductive geotherms of Hasterok and Chapman (2011) for surface heat flows of 40–90 mW/m², labelled in mW/m²; the P–T values are those tabulated by the authors in their supplementary file (computed with their heat-production model and P–T-dependent conductivity), sampled every 2 km to 300 km. Each curve joins the authors' mantle adiabat (about 1330 °C at its top) at the base of the thermal lithosphere, so the hotter curves merge at depth. *Show reference phase boundaries* adds quartz/coesite, P(kbar) = 21.945 + 0.006901·T(K) (Bose & Ganguly, 1995, eq. 1), graphite/diamond interpolated linearly in Day's (2012) Table 3 preferred curve (298–2000 K; 16.2 kbar at 298 K, 33.9 kbar at 1000 K), and the Al₂SiO₅ boundaries through the triple point at 550 °C and 4.5 kbar with slopes of 11.5 (Ky/And), 20.7 (Ky/Sil) and −16.0 bar/°C (And/Sil) (Pattison, 1992). These are end-member reactions for orientation, not constraints on the sample. Moving the pointer over the diagram, or tapping it on a touch screen, shows T, P and depth and draws dashed crosshair lines; the crosshair is not part of exported images. *Export PNG* saves a 1400 × 1040 pixel image; *Export SVG* saves a vector drawing for illustration software.")

# ============================================================== 8 uncertainty
H1("8. Uncertainty: analytical, calibration and model choice")
H2("8.1 Analytical uncertainty (Monte Carlo)")
P("*Single equations.* **Add analytical error** below the results of the Calculator shows how far each result moves when the analyses change within their error: half the range between the 16th and 84th percentiles of 300 draws, with the oxide errors set in the P–T tab, at the P and T entered. It is given for every equation, also in systems that have no barometer (Fe–Ti oxides, zircon, Ti-in-quartz, olivine–melt), and comes on top of the error of the equation. The text below describes the calculation for a thermometer–barometer pair.")
P("For each of *N* draws (default 1000), every oxide *x* of every phase is perturbed independently:")
EQ("*x*′ = max(0, *x* + σ *z*),   σ = max(*r x*, *f*),   *z* ~ N(0, 1)", "8.1")
P("with relative uncertainty *r* (default 2%) and absolute floor *f* (default 0.02 wt%) representing detection-limit-scale errors; trace elements are perturbed with the same relative σ; Fe³⁺/ΣFe and activities are held fixed. Mineral formulae and components are recomputed from the perturbed analyses and the coupled system is re-solved for every draw. Perturbing oxides (rather than derived end-member fractions) keeps compositions internally consistent and propagates errors correctly into ratios such as K_D. Normal deviates are generated by the Box–Muller transform, *z* = √(−2 ln *u*_{1}) cos(2π*u*_{2}), from a seeded 32-bit pseudo-random generator (mulberry32), so a simulation is exactly reproducible from its seed.")
P("Reported statistics: mean, median, 16th and 84th percentiles and standard deviation of T and P, their covariance and the correlation coefficient ρ = cov(T, P)/(σ_{T} σ_{P}), and the number of draws without an intersection. For shallow samples part of the draws cross below 0 kbar. These pressures are not physical, but leaving them out would raise the median and make σ_{P} too small, so they are kept in the statistics (down to 20 kbar below the lower bound, unless that bound is set above 0). If they are more than 5% of the draws, LithoPT says that the pressure cannot be told from zero and gives the 95th percentile as an upper limit. **The real error can be larger.** The published standard errors come from the data chosen by the authors of each equation. For other samples, above all for pressure, the difference from the true value is often larger, so read the total σ as a minimum and compare several equations. The ellipses are drawn from the eigen-decomposition of the covariance matrix at 1σ and 2σ. **Correlation matters**: for a garnet–biotite–GASP metapelite T and P are strongly correlated, so the true uncertainty region is a narrow ellipse, and quoting independent ±T and ±P overstates the area of uncertainty several-fold.")
H2("8.2 Calibration uncertainty")
P("Each equation has a standard error of estimate (SEE) reported by its authors, describing the scatter of calibration experiments about the regression. It is systematic for a given equation: averaging many analyses reduces analytical error but not calibration error. With the option *Also propagate calibration error*, every Monte Carlo draw adds Gaussian offsets δT ~ N(0, SEE_{T}) and δP ~ N(0, SEE_{P}) (or relative offsets for percentage SEEs) to the thermometer and barometer before solving, giving combined uncertainties.")
P("**Measured errors.** For the equations of the magmatic systems (clinopyroxene, orthopyroxene, olivine, plagioclase and amphibole, with or without melt, and two pyroxenes) LithoPT uses, instead of the published SEE, the error measured on experiments compiled by Wieser et al. (2023, https://doi.org/10.1093/petrology/egad050): the 68th percentile of the absolute difference between the calculated and the experimental value, with the other variable at its experimental value. Samples outside the limits of an equation are left out, and so are runs used to calibrate Wang et al. (2021) or Neave and Putirka (2017); equations with fewer than 30 runs or 10 studies keep their published error. For magnetite–ilmenite pairs, which have no published error, the error comes from another compilation with 31 runs from nine studies (Section 6.7). The experiments cover 0–20 kbar and 700–1475 °C, mostly hydrous arc magmas. Many equations do as well as published; some, mainly those made for anhydrous melts, do much worse. Al-in-hornblende barometers were tested without checking for the quartz- and feldspar-bearing assemblage they require, so they can do better in suitable granitoids. All other systems (garnet-bearing and metamorphic rocks, trace elements, melt saturation) use the published SEE, which can be too small. Both numbers are shown for each equation.")
P("**Garnet lherzolites.** The pyroxene equations of Putirka (2008; eqs 29c, 32a, 32d and 36–39) and Wang et al. (2021) are marked as outside their limits when garnet and orthopyroxene are both entered. On the garnet lherzolite experiments of Brey et al. (1990; 28–60 kbar, 900–1400 °C) these barometers give pressures about 25–35 kbar too low and these thermometers temperatures about 100 °C or more too high. The garnet–pyroxene equations and those of Brey and Köhler (1990) and Nickel and Green (1985) reproduce the same experiments about as well as published; for Brey and Köhler (1990) these are the calibration data, not an independent test.")
H2("8.3 Model-choice uncertainty (ensemble)")
P("The ensemble solves every thermometer–barometer pair whose phases are present (optionally restricted to selected systems), discards solutions outside physical limits (Chapter 10), and reports the median, 16th–84th percentiles and standard deviation of the solutions — for all pairs and for pairs within known limits, which means that neither equation is outside its calibration data or, where no data set is available, outside the temperature or pressure range stated in its paper, and that the sample keeps the compositional limits its authors state. The solutions are also listed by equation. When the medians of two barometers (or two thermometers) differ by more than three times their combined standard error, LithoPT warns that the overall median mixes equations that disagree; equations not made for the rock type can be unticked before running again. Three kinds of equation are left out unless requested: equations marked *pending*, calibrations restricted to particular magma types (the alkaline-only equations of Masotta et al., 2013), and the liquid-only saturation thermometers, which assume saturation in a phase that may be absent.")
P("The spread shows how much a result depends on the choice of equations; it is an additional, not a complete, measure of uncertainty. Equations calibrated on overlapping data can share a bias that a median does not remove.")
MLI = json.loads(re.search(r"const M = (\{.*?\});\n", open(os.path.join(H, "..", "lithopt-ml.js"), encoding="utf8").read()).group(1))
H2("8.4 Neural-network estimate (experimental)")
P(f"When a clinopyroxene analysis is entered, the Calculator also shows an estimate from five small neural networks. With a melt analysis both phases are used; this is the model described first. Their input is the cation fractions of both phases (total Fe as Fe²⁺); melt H₂O is not used. They were trained on {MLI['n']} published experiments at or below {MLI['Pmax']} kbar from {MLI['studies']} studies, compiled by Neave and Putirka (2017), Petrelli et al. (2020), Wang et al. (2021), Jorgenson et al. (2022) and Wieser et al. (2023). Runs listed twice, studies listed under several names and rows with copying errors were merged or removed; all studies are listed in validation/TRAINING_STUDIES.md. The network is unpublished and not peer reviewed. The estimate is separate from the published equations: it does not enter the P–T solution or the ensemble. In batch files it fills the columns that start with *NN* for every row with clinopyroxene; *NN input* tells whether the melt was used. The Interpretation report compares it with the P–T solution, and a switch above the P–T diagram draws it as a square with its 68 % intervals.")
P(f"**Accuracy.** Whole studies were left out of training and then predicted. The median error was {MLI['medianError'][0]:.1f} kbar and {MLI['medianError'][1]:.0f} °C (RMSE {MLI['rmse'][0]:.1f} kbar and {MLI['rmse'][1]:.0f} °C). On the same experiments the pressures were more accurate than those of four published thermometer–barometer pairs; the temperatures were not clearly better than those of Putirka (2008, eq. 33). The file validation/ML_EVALUATION.md gives the comparison.")
P(f"**Intervals.** The half-widths grow with the disagreement among the five networks and, for pressure, with pressure. In experiments from studies not used to set them, the 68 % and 90 % intervals contained the true pressure in {100 * MLI['coverage'][0][0]:.0f} % and {100 * MLI['coverage'][0][1]:.0f} % of cases, and the true temperature in {100 * MLI['coverage'][1][0]:.0f} % and {100 * MLI['coverage'][1][1]:.0f} %. They include the scatter of the experiments, but not a wrong pairing of crystal and melt.")
O = MLI["only"]
P(f"**Without a melt analysis.** A second set of five networks uses clinopyroxene alone. For left-out studies its median error was {O['medianError'][0]:.1f} kbar and {O['medianError'][1]:.0f} °C (RMSE {O['rmse'][0]:.1f} kbar and {O['rmse'][1]:.0f} °C), so a melt analysis is worth adding. Its RMSE was lower than those of the clinopyroxene-only pairs of Putirka (2008, eqs 32a and 32d) and Wang et al. (2021). In the test on later studies below its median errors were 1.5 kbar and 35 °C. All training crystals grew from melt, so nothing is shown when garnet or orthopyroxene is entered, and the value must not be used for metamorphic or mantle clinopyroxene. The limit for high pressure works less well than with a melt: it caught 63 of 95 experiments above 30 kbar.")
P("**Which oxides control the estimate.** The line below the estimate opens a list of the oxides with the largest effect, calculated by raising and lowering each oxide by 2 % of its value, and the effect of independent 2 % errors in all oxides together. The intervals already include the analytical errors of the experiments.")
P("**Compared with published machine learning.** Petrelli et al. (2020) and Jorgenson et al. (2022) use ensembles of decision trees. Their recipes were refitted and tested on the same left-out studies. The network had a lower pressure RMSE (2.8 against about 3.4 kbar) and equal temperatures (validation/ML_PUBLISHED.md).")
P("**Test on later studies.** The network and the equation of Section 8.5 were tested on experiments published in 2021–2025 that were not used for training (data set of Guo and Wang, 2026, https://doi.org/10.60520/IEDA/114343): 174 pairs from 10 studies. For pressure the network had a median error of 1.3 kbar and an RMSE of 2.2 kbar, and for temperature 19 °C and 47 °C. The published model of Jorgenson et al. (2022) had 1.4 and 2.8 kbar, and 32 °C and 59 °C; for temperature a difference in RMSE between the two is not demonstrated. The equation had 1.5 and 4.2 kbar. The 90 % intervals of the network contained 95 % of the pressures and 93 % of the temperatures. The set was used several times during development, so it is no longer strictly blind. Fourteen pairs were left out because their melt analysis is a copy of the clinopyroxene analysis (validation/BLIND_TEST.md).")
P("**Limits.** The network cannot extrapolate: experiments above 30 kbar come out far too shallow. No value is given when the pressure plus its 90 % half-width exceeds 25 kbar; this rule caught 90 of 95 experiments above 30 kbar. The composition is compared with the training data in the same way as for the equations (Chapter 9). When you publish, report the result of a published equation as well.")

H2("8.5 Pressure equation found by data search (experimental)")
P("Below the network, the Calculator shows a short equation that you can check by hand: P (kbar) = 3.95 + 48.1 Al(VI) + 78.8 (Mg − Ca)melt + 1.64 ln(Na cpx / Na melt). Al(VI) = Al − (2 − Si) and Na cpx are cations per 6 oxygens with all Fe as Fe²⁺; the melt values are cation fractions of Si, Ti, Al, Fe, Mn, Mg, Ca, Na, K and Cr. It needs neither temperature nor melt H₂O.")
P("**Origin.** A stepwise search (sparse regression, a classical statistical method) chose the terms from cation fractions, clinopyroxene components and partition coefficients of the experiments that also trained the network. Al(VI) and the Mg and Ca of the melt were chosen in all eight folds and the Na term in seven. The equation is new, unpublished and not peer reviewed, and is not counted among the published equations.")
P("**Accuracy and limits.** For left-out studies the four-term search had a median error of 1.9 kbar and an RMSE of 3.6 kbar; the network was more accurate. The equation reads about 2 kbar too high near 1 atm and far too low above 20 kbar, so a warning appears, and batch files leave the value blank, when the result is above 15 kbar. The comparison with published barometers is in validation/EQUATION_DISCOVERY.md. No temperature equation is given, because none was better than Putirka (2008, eq. 33).")
H2("8.6 Interpretation report")
P("The *Interpretation report* card, below the results in the Calculator and in the P–T tab, writes the current calculation as a report that can be viewed, downloaded as Markdown or printed to PDF with the browser's print dialog. Its text is generated from the numbers by fixed rules. It contains:")
B(["**Summary**: the P–T solution in °C, K, kbar and GPa; depth for the chosen density; the apparent average gradient (°C/km and °C/GPa). For metamorphic systems the ratio T/P is classed as low (< 375 °C/GPa), intermediate or high (> 775 °C/GPa) T/P metamorphism (Brown and Johnson, 2018); for magmatic systems the depth is placed in the upper, middle or lower crust of a nominal 40 km section.",
   "**Compositions**: oxides and totals; cations per formula unit and Fe³⁺/ΣFe (Section 4.2); the components used by the equations; flags for totals outside the usual range and cation sums more than 0.03 apfu from the ideal; the Fe–Mg equilibrium tests (Chapter 10).",
   "**Equations**: for each equation its source, SEE, calibration range, type (Fe–Mg exchange, net-transfer, solvus, trace-element, melt saturation, mineral–melt or single-phase empirical) with what that type implies, and its calibration-domain status; then a table of every equation that can be evaluated.",
   "**Uncertainty**: two Monte Carlo runs with the settings of the P–T tab, analytical only and analytical plus calibration. With σ²_{total} ≈ σ²_{analytical} + σ²_{calibration} the report states which share of the variance of T and of P comes from each source, and interprets the correlation ρ.",
   "**Coupled solution**: the solver, the slopes and intersection angle (Section 7), and the model ensemble. When Fe–Mg exchange thermometers give a median more than 60 °C below that of other thermometers for the same sample, the report notes that this is the usual signature of exchange during cooling; agreement within 30 °C is noted as consistent with preserved peak compositions.",
   "**Diagram and sources**: the P–T diagram (in the PDF), the papers to cite and the share link that reproduces the calculation."])
P("Without a coupled solution the report covers the single-equation results at the assumed P or T and omits the depth, gradient and Monte Carlo sections.")

H1("9. Calibration-domain diagnostics")
P("An empirical equation is reliable only for compositions similar to those of its calibration experiments. For equations whose calibration datasets are openly available, LithoPT summarises each dataset by the mean vector **μ** and covariance **Σ** of the oxide compositions of the phases used (up to 21 variables) and computes, for an analysis **x**, the squared Mahalanobis distance")
EQ("*D*² = (**x** − **μ**)^{T} **Σ**_{λ}^{−1} (**x** − **μ**),   **Σ**_{λ} = (1 − λ)**Σ** + λ diag(**Σ**),  λ = 0.05", "9.1")
P("The Mahalanobis distance measures how many standard deviations a point lies from the centre of a multivariate distribution, taking correlations between oxides into account; the shrinkage λ stabilises the inversion of the covariance matrix. *D*² is compared with the 95th and 99th percentiles of the distances of the calibration data themselves, and each analysis is classified as **inside** (≤ 95th percentile), **marginal** (95th–99th) or **outside** (> 99th). Only the summary statistics (mean vector, precision matrix, percentiles) are distributed with the software.")
TABLE([["Calibration dataset", "n", "Variables", "D² 95th / 99th", "Equations"]] +
      [[d["label"], d["n"], len(d["features"]), f"{d['p95']:.1f} / {d['p99']:.1f}", ", ".join(d["equations"])] for d in D["domains"].values()], [6.5, 1.2, 1.8, 2.8, 3.2])
P("A result flagged *outside* should not be trusted without independent support, but the flag is a warning about extrapolation, not a prediction of the error of an individual analysis; *inside* does not guarantee accuracy (other assumptions, such as equilibrium, must also hold).")
P("The domain of the clinopyroxene-only barometer and thermometer of Wang et al. (2021) is built from the seven major oxides of clinopyroxene. A domain defined by the crystal alone cannot see the melt.")
P("Summaries are available at present for these three equations, whose authors published their calibration datasets. Every other equation is compared with the T or P range stated in its paper (*inside/outside stated range*), or is marked *not checkable* when the paper states none; analyses should then be compared with the calibration range in Chapter 6. Summaries are added as calibration datasets become available (`validation/make_domains.py`).")

P("**Stated compositional limits.** Where a paper states an explicit compositional limit, LithoPT checks it and adds a warning to the result, the P–T summary, the advisor and the report, without hiding the value. For example, Ridolfi & Renzulli (2012): Mg-rich calcic amphibole with Mg/(Mg + Fe²⁺) > 0.5 on 13 cations; Fe²⁺ follows the amphibole's Fe³⁺ setting. Masotta et al. (2013): melts with 53–69 wt% SiO₂ and 10–17 wt% Na₂O + K₂O. Nimis & Taylor (2000): clinopyroxene with more than 0.5 wt% Cr₂O₃. Wang et al. (2021): subalkaline melts with less than 60 wt% SiO₂, checked only when a melt is entered. Other limits come from the range of the calibration data, and a few, named as such in the system descriptions, from tests against experiments (e.g. the upper temperature of the Al-in-hornblende barometers).")
P("For a composition outside or at the edge of the calibration data of an equation, the app names the oxide that accounts for most of the distance and the value that the other oxides suggest. This shows where to look first: a typing error, an unusual rock or a mixed analysis.")
H1("10. Equilibrium, input and plausibility tests")
TABLE([["Test", "Criterion", "Reference"],
       ["Olivine–liquid K_D(Fe–Mg)", "0.30 ± 0.03 (melt Fe²⁺ from Fe³⁺/ΣFe)", "Roeder and Emslie (1970)"],
       ["Clinopyroxene–liquid K_D(Fe–Mg)", "0.28 ± 0.08", "Putirka (2008)"],
       ["The same, trachytic–phonolitic melts (SiO₂ 53–69, Na₂O + K₂O 10–17 wt%)", "exp[1.735 − 3056/T − 1.668 Na/(Na + K)] ± 0.05, T in K, melt cations", "Masotta et al. (2013), eq. 35alk"],
       ["Orthopyroxene–liquid K_D(Fe–Mg)", "0.4805 − 0.3733 X_{Si}^{liq} ± 0.06", "Putirka (2008)"],
       ["Clinopyroxene–orthopyroxene K_D(Fe–Mg)", "1.09 ± 0.14", "Putirka (2008)"],
       ["Amphibole–liquid K_D(Fe–Mg), total Fe", "0.28 ± 0.11", "Putirka (2016)"],
       ["Olivine–liquid K_D(Fe–Mg), at T and P", "Toplis (2005) eq. 10 ± 0.03", "Toplis (2005)"],
       ["Clinopyroxene–liquid EnFs", "predicted ± 2 × 0.13 (eq. 2.2)", "Putirka (1999)"],
       ["Clinopyroxene–liquid CaTs", "predicted ± 2 × 0.05 (eq. 3.4)", "Putirka (1999)"],
       ["Physical plausibility", "200–2200 °C; −2 to 150 kbar; 0–25 wt% H₂O; ±10 log units ΔFMQ", "LithoPT"],
       ["Input validation", "no negative or non-numeric values; phase not empty", "LithoPT"]], [5, 6.5, 5])
P("K_D tests compare the measured Fe–Mg exchange coefficient between two phases with the value expected at equilibrium. A failing test suggests that the mineral did not crystallise from the analysed melt (e.g. antecrysts, mixing, post-entrapment modification). Results that fail the plausibility limits (typically from compositions far outside the calibration, where a denominator approaches zero) are shown as *physically implausible* and excluded from batch outputs and ensembles.")
P("The clinopyroxene component tests compare the measured EnFs and CaTs (Section 4.3) with those predicted from the melt composition at the current T and P (calculator conditions, batch columns or the coupled solution in the report): EnFs by Putirka (1999) eq. 2.2, CaTs by eq. 3.4. The accepted range is the prediction ± twice the standard error the paper gives for that component (Table 2); the paper itself sets no cut-off. On the experimental database (Chapter 14), 92–100 % of experiments pass both at their run conditions. DiHd is not tested: neither printed DiHd equation (eqs 2.1 and 3.1b) reproduces the experiments.")

H1("11. Pressure-to-depth conversion")
P("Depth *z* = *P*/(ρ*g*) for a constant density ρ (default 2700 kg m⁻³) and *g* = 9.81 m s⁻²; 1 kbar corresponds to 3.8 km at 2700 kg m⁻³. The *two-layer crust* model uses ρ down to a chosen thickness *h*₁ (default 15 km) and a second density ρ₂ (default 2900 kg m⁻³) below it: *z* = *h*₁ + (*P* − ρ*gh*₁)/(ρ₂*g*) for pressures below the boundary. Enter the densities and thickness for your area from a seismic or gravity model. Real densities vary continuously with depth, so either result is an approximation. For meteorites choose *Mars*, *Moon* or *Vesta*: the same formula is used with the surface gravity of the body (3.73, 1.62 and 0.25 m s⁻²) and the density you enter. Gravity is kept constant with depth, so no depth is given below 339, 174 and 65 km.")
P("*Martian, lunar and asteroidal samples.* The equations for magmas were calibrated almost only on terrestrial compositions. In 20 one-atmosphere experiments on Martian basalts, Putirka (2008) eq. 33 has an error of 14 °C for augite and the olivine-saturation thermometers 25–36 °C. In four experiments on the shergottite Y-980459 (Musselwhite et al., 2006; 1410–1525 °C, 4–12 kbar), eqs 19 and 22 and Beattie (1993) read 26 to 29 °C too low on average. The measured Fe–Mg K_D of olivine and melt is 0.34–0.36 there, so the test of Roeder and Emslie (0.30 ± 0.03) fails although the authors show equilibrium; the test of Toplis (2005), which allows for composition, passes. For lunar basalts the melt-only thermometers based on MgO alone, and those for Hawaiian glasses, read more than 100 °C too low; use mineral–melt pairs. Lessel and Putirka (2015) calibrated equations for Martian compositions; LithoPT has their eq. 1 (P) and eq. 2 (T) for clinopyroxene and melt, eq. 3 (P) for orthopyroxene and melt, and eq. 5 (T) for olivine and melt. They need a melt with at least 12 wt% FeO and are left out of the model ensemble unless restricted calibrations are switched on. Their eq. 4 is not included, because as printed it read 40 and 107 °C too low in two runs on Y-980459. Clinopyroxene equations are made for augite. For pigeonite and very Ca-poor augite, Ca/(Ca + Mg + Fe) < 0.25, most of them have at least twice their usual error, so LithoPT marks them as outside their limits; Putirka (2008) eq. 32c is the exception.")

H1("12. Batch processing")
P("A CSV file has one row per sample. Recognised columns:")
B(["`Sample`, `P_kbar` (pressure for thermometers), `T_C` (temperature for barometers). Headers with another unit, such as `P (GPa)`, `P_MPa` or `T_K`, are converted; a header without a unit is not used.",
   "`Phase_Oxide`, with Phase ∈ {Grt, Bt, Cpx, Opx, Liq, Ol, Pl, Kfs, Amp, Sp, Ilm} and Oxide ∈ {SiO2, TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO, CaO, Na2O, K2O}; melts also `Liq_P2O5`, `Liq_H2O`, `Liq_Fe3Fet`, `Liq_Zr_ppm`, `Liq_Ni_ppm`; garnet also `Grt_Ni_ppm`; olivine also `Ol_NiO`.",
   "The order `Oxide_Phase` (`SiO2_Cpx`, `SiO2 (Cpx)`, `SiO2.cpx`) and common mineral names (`garnet_SiO2`) are also read. Columns in mol% or ppm are not used as wt%. Iron may be given as total iron (FeOt, FeO*, TFeO, Total FeO), FeO, Fe2O3 or both: a stated total is used if there is one, otherwise FeO + Fe₂O₃ recalculated as FeO.",
   "`Trace_Ti_zrc`, `Trace_Ce_zrc`, `Trace_U_zrc`, `Trace_Zr_rt`, `Trace_Zr_ttn`, `Trace_Ti_qz`, `Trace_Ti_bt_apfu`, `Trace_XMg_bt`, `Trace_aTiO2`, `Trace_aSiO2`."])
P("Unrecognised columns are listed rather than guessed; a phase whose cells are all blank or zero is treated as absent; cells reading n.d., b.d.l., <…, – or n/a are treated as missing values (not 0) and listed in a Note column; rows with other non-numeric values in recognised columns are skipped with a message; a decimal comma is accepted. A blank P_kbar or T_C cell, or a missing column, means that the condition is unknown. If both are unknown, T and P of the sample are solved together (Section 7) with its best-ranked thermometer–barometer pair; if only one is unknown, it is calculated at the given value of the other with the best-ranked barometer or thermometer. If no barometer is available, thermometers are read at the pressure set in the Calculator, T_C is their median, and results that need T are left blank, except the oxygen fugacity: it is calculated at the temperature of the magnetite–ilmenite pair, or else at the median. The equations used are named in a 'P–T from' column with their standard errors, and every equation is evaluated at the resulting P and T. Every equation whose phases are present is evaluated; equilibrium tests are appended; implausible values are left blank. The options of the Calculator (activity coefficients and the Fe³⁺ treatment per phase) apply to every row. A 'Check' column names minerals or melts with an unusual analytical total, and says when an equation behind a calculated P or T is used outside its limits. The last column, 'Outside limits', lists every equation whose calibration data, compositional limit or stated T or P range does not cover the sample. On export, text cells beginning with =, +, − or @ are prefixed with an apostrophe so that spreadsheet programs do not interpret them as formulas. Results can be exported as CSV. A template is available from the batch tab.")

# ============================================================== 13 reproducibility
P("**Other inputs.** Excel workbooks (.xlsx, read in the browser with no external library; legacy .xls files are not read) and tables pasted with *Paste table* are accepted. Tables with the oxides down the first column and one analysis per column are turned round automatically. A blank sample name takes the name before it (merged cells). Rows of standard deviations or detection limits, and minerals that LithoPT does not use, are set to *skip this row*. If a workbook has several worksheets, the first one that holds a table of oxides is read and another can be chosen above the results; worksheets are not combined. Title rows above the header are skipped. Where a row of mineral names stands above the oxide names, as in many published tables, the two are joined (*Clinopyroxene* above SiO2 becomes `Cpx_SiO2`); blocks without a mineral name, such as cation proportions, are not used, and of repeated columns the first counts. A table with one analysis per row — oxide columns, optionally `Sample`, `Phase` or `Mineral`, `P_kbar` and `T_C` — is shown first as a preview: the mineral of each row is taken from the Phase column (common names and abbreviations are recognised) or estimated from its stoichiometry, with a confidence score, and can be changed or skipped. Rows with the same Sample name form one sample; several analyses of the same mineral are averaged, oxide by oxide, leaving out missing values. Iron is read as described above, so total iron is not counted twice when a table lists FeO, Fe₂O₃ and FeOt.")
P("**Stoichiometric mineral estimate.** For each candidate mineral the analysis is recalculated on that mineral's oxygen basis (12 O garnet, 6 O pyroxenes, 4 O olivine and spinel, 8 O feldspars, 11 O micas, 23 O amphibole, 3 O ilmenite) and compared with windows for Si, Al, the main cation groups, the cation sum and the analytical total. Each criterion scores 1 inside its window, falling to 0 half a window-width outside; the score is the mean of the minimum and the average. Analyses scoring below 0.85 for every mineral are treated as glass or whole rock. Glass cannot always be told from amphibole or pyroxene by stoichiometry alone, which is why the preview must be confirmed.")
P("Click a sample name in the results table to open that sample in the calculator, with the same options. Columns such as `Point_ID`, `Analysis`, `Label`, `Experiment` or `Run` are read as the sample name, and oxide headers with units (`Al2O3_wt%`, `SiO2 (wt%)`, `FeO_tot`) are recognised.")
P("**Batch samples on the P–T diagram.** *Plot on P–T diagram* solves every sample with the thermometer–barometer pair you chose in the P–T tab, or, if you chose none or the sample lacks a phase of that pair, with its highest-ranked pair (Section 2.5). Each solution receives 200 Monte Carlo draws with the settings of the P–T tab, and is plotted as a numbered point with its 1σ ellipse; the pair used and the result are listed under *Batch solutions* and added to the batch table and its CSV export (T, P, their 1σ and their correlation). *Join samples in file order* draws a P–T path, for example from core to rim. Different samples may use different pairs, which the list states; for a path, give every sample the phases of one pair.")

H1("13. Reproducibility, privacy and offline use")
B(["**Share link**: the complete state (compositions, system, equations, options) is encoded in the URL fragment (#state=…). Fragments are never sent to the web server; only the recipient's browser reads them. Opening the link restores the calculation exactly.",
   "**JSON state**: *Save JSON* and *Load JSON* store and restore the same state as a file. On loading, only recognised phases and numeric fields are accepted.",
   "**Seeds**: Monte Carlo simulations are reproducible from the random seed shown in the interface.",
   "**Offline**: a service worker caches the application after the first visit; updates are fetched when online.",
   "**Last session**: when the page is closed or hidden, the current state is kept in this browser's local storage and restored on the next visit; a share link or an example replaces it.",
   "**Saved samples**: *Load example → Save current sample…* keeps the complete state under a name in this browser; saved samples are listed in the same menu and removed with *Delete a saved sample…*. They are not shared between browsers or devices; use *Save JSON* to move them.",
   "**Keyboard**: Ctrl/⌘+Enter solves P–T; the keys 1–7 switch tabs when the cursor is not in a field; ? lists the shortcuts; Esc closes a dialog.",
   "**Privacy**: all calculations run locally in the browser; no analyses are uploaded."])
H2("13.4 Scripting with Node.js")
CODE('''const L = require("./lithopt-core.js");
const sample = { Cpx: { SiO2: 52.4, Al2O3: 4.1, Cr2O3: 0.9, FeOt: 3.1, MgO: 16.2, CaO: 20.3, Na2O: 1.2 },
                 Opx: { SiO2: 56.8, Al2O3: 0.9, Cr2O3: 0.3, FeOt: 6.1, MgO: 34.1, CaO: 0.85, Na2O: 0.12 },
                 Grt: { SiO2: 41.9, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1 } };
const s = L.prepare(sample);
L.evaluate("T_Brey1990", s, { P_kbar: 30 });                     // K
L.solvePT("T_Brey1990", "P_Brey1990", s, { Pmax: 70 });          // {T_K, P_kbar, converged}
L.monteCarloPT("T_Brey1990", "P_Brey1990", sample, { N: 1000, seed: 1, calibration: true, Pmax: 70 });
L.ensemblePT(sample, { systems: ["two_px", "grt_opx"], Pmax: 70 });''')

H1("14. Verification and validation")
P(f"**Evidence for each equation.** `test/evidence.test.js` records the strongest evidence found for every equation and shows it in the *Equations & references* tab. {EVD['count']['author']} equations reproduce numbers computed or tabulated by their authors (worked examples, spreadsheets, tables or calibration data); {EVD['count']['independent']} agree with an independent calculation; {EVD['count']['experiments']} recover the temperature or pressure of at least five published experiments or calibration samples, with the mean difference and RMSE given in the register; for {EVD['count']['printed']} the coefficients were compared with the printed equation only.")
P(f"**Checks against the papers.** All {len(D['eqs'])} equations were implemented from the printed equations of the original publications and compared coefficient by coefficient, including variable definitions and units. Osborne et al. (2022) print the pressure term of their Ti-in-quartz equation (abstract and eq. 7) with a sign that would make Ti in quartz rise with pressure; LithoPT uses the opposite sign, which reproduces the 67 experiments of their Table 1 with an error of 18 °C. Unit tests (`test/core.test.js`) compare them with independently computed values, with the printed equation written out in full, or with worked examples and spreadsheets published by the authors: the liquid, orthopyroxene and clinopyroxene examples of Putirka (2008, Tables 1–3); the spreadsheet of Masotta et al. (2013), reproduced to 0.02 °C and 0.0005 kbar; the Amp-TB spreadsheet of Ridolfi et al. (2010); the worked amphibole example of Putirka (2016, Table 4); and the calibration data of Masotta and Mollo (2019) and Neave and Putirka (2017), reproduced with errors equal to those the authors state. Other tests cover the Droop (1987) routine, the solver, Monte Carlo reproducibility, input validation and plausibility limits; a randomised robustness test (`test/fuzz.js`) evaluates 3,000 random and degenerate compositions.")
P("**Independent cross-check.** Where another open implementation of an equation exists, it is run as an external reference: `validation/crosscheck_thermobar.py` runs a locally installed copy of Thermobar (Wieser et al., 2022) on 200 synthetic compositions per equation and `validation/crosscheck.js` compares the results. Of 80 equations compared, 73 agree to within 2 K, 0.5 kbar or 0.05 wt% H₂O (differences arise from molar masses) and 7 differ for reasons that were traced to the sources. The table lists these and the cases in which a paper and its authors' own calculation disagree:")
TABLE([["Equation", "LithoPT follows", "Evidence"],
       ["Neave & Putirka (2017)", "(X_{Na} + X_{K})², not the printed (X_{Na}X_{K})²", "authors' spreadsheet; agrees with Thermobar"],
       ["Putirka (2008) eq. 29a", "NaAlSi₂O₆ = lesser of Al^{VI} and Na", "Putirka (2008), Table 2"],
       ["Putirka (2008) eq. 37", "X_{Di}^{cpx} = DiHd·Mg/(Mg + Fe + Mn)", "undefined in the text; reproduces Putirka (2008), Table 5 (964 °C)"],
       ["Ridolfi & Renzulli (2012) eq. 2", "ln P with P in MPa", "pressures are in MPa throughout the paper's Table 3"],
       ["Ridolfi et al. (2010) eq. 4", "Al_{T} on 13 cations", "authors' Amp-TB spreadsheet"],
       ["Putirka (2016) Si-in-hornblende", "T = 1977 − 165 Si", "printed equation and worked example"],
       ["Gavrilenko et al. (2016)", "melt normalised anhydrous", "stated in the paper"],
       ["Beattie (1993) eq. 11", "measured D_{Mg}^{opx/liq}", "paper; predicted D_{Mg} agrees to 0.2 K"],
       ["Masotta & Mollo (2019)", "coefficients of the authors' spreadsheet (paper rounds the T term to 0.035)", "reproduces the spreadsheet to 0.04 wt%"],
       ["Putirka (2008) eq. 27a", "printed equation", "gives 813 °C for the feldspars of Table 7, which reports 743 °C; agrees with Thermobar"],
       ["Wang et al. (2021) eq. 1", "intercept 25.0019 (paper prints 23.00)", "authors' calculation sheet; fits their 559 calibration experiments without bias"],
       ["Molina et al. (2021) A2, B2", "Fe³⁺ limit f_{8} of Dale et al. (2005), not that of Holland & Blundy (1994)", "bias on the authors' 2015 data falls from about +80 to 0 °C"],
       ["Molina et al. (2015) barometer", "Al/Si of plagioclase from X_{An} (authors' spreadsheet uses analysed Al/Si)", "reproduces RT ln D of their Appendix A; on their 67 pairs with full analyses RMSE 1.6 against 3.1 kbar"],
       ["Holland & Blundy (1994), Appendix B", "f_{9} = 36/(46 − Al − Si − Ti) (printed with +)", "follows from their constraint 9"],
       ["Nimis & Taylor (2000)", "numbered eqs 9, 10, 15, 17 (Na only)", "abstract adds K; calibration cpx are K-free"],
       ["Wang et al. (2021) eq. 2", "sheet coefficients (paper prints them ÷ 100, two decimals)", "reproduces the sheet's 10 example rows to 0.001 °C"]], [4.6, 6.2, 5.7], size=8.5)
P("No Thermobar code or output is distributed with LithoPT.")
P("**Interface tests.** End-to-end tests drive the web application in Chromium, Firefox and WebKit (Safari) and require every displayed value, Monte Carlo statistic, share-link restoration and batch output to equal the engine result. All tests run with `npm test` and `npx playwright test`.")

H1("15. Good practice and limitations")
B(["Check equilibrium (K_D tests, textures, zoning) before interpreting mineral–melt results; use core or rim compositions consistently.",
   "Check that your compositions fall within the calibration range stated for each equation (Chapter 6), and the calibration-domain status where it is available; treat *outside* results as unreliable.",
   "Report analytical and calibration uncertainties separately, and the P–T correlation where a coupled solution is used; consider the model ensemble to show how much the result depends on the choice of equation.",
   "State which equation (identifier and reference), Fe³⁺ treatment, activity model (GASP) and assumed P or T you used.",
   "Al-in-hornblende barometers require the buffering granitoid assemblage and near-solidus conditions (LithoPT warns above 900 °C); amphibole-only pressures are contested.",
   "The GASP barometer treats garnet as an ideal solution unless γ_{Grs} is entered; with γ_{An} = 1 as well, it overestimates the pressure of natural metapelites by about 1–2 kbar.",
   "Trace-element thermometers require realistic a_{TiO₂} and a_{SiO₂} when rutile or quartz is absent.",
   "Liquid-only thermometers give the temperature of saturation in a phase; they are meaningful only if that phase was present.",
   "The advisor score and the interpretation report are fixed rules applied to the numbers. They do not replace petrographic evidence of equilibrium, and the report's text should be checked before it is quoted.",
   "Limitations: Fe³⁺ in biotite and amphibole is not estimated; GASP activity models are user-supplied; analytical errors are treated as independent and Gaussian; covariances of regression coefficients are not propagated; calibration-domain summaries exist for two datasets (three equations); the Cr-in-garnet barometer of Ryan et al. (1996), published machine-learning thermobarometers (LithoPT has only its own experimental network, Section 8.4) and elastic (host–inclusion) barometry are not included."])

H1("16. Glossary")
GL = [
 ("Activity (a)", "The effective concentration of a component in a solution, a = X γ; equal to the mole fraction for ideal mixing."),
 ("Activity coefficient (γ)", "Factor describing deviation from ideal mixing; γ > 1 for positive deviations."),
 ("Al^{IV}, Al^{VI}", "Aluminium in tetrahedral (IV) and octahedral (VI) coordination."),
 ("Analytical total", "Sum of oxide weight percentages of an analysis; ~100% for anhydrous phases."),
 ("Anhydrous basis", "Composition recalculated without H₂O (sum of other oxides normalised)."),
 ("apfu", "Atoms per formula unit: number of cations in the mineral formula normalised to a fixed number of oxygens or cations."),
 ("Barometer", "Equilibrium whose composition depends mainly on pressure; used to estimate P at known T."),
 ("Box–Muller transform", "Method generating normally distributed random numbers from pairs of uniform random numbers."),
 ("Bisection", "Root-finding method that repeatedly halves an interval in which a function changes sign; always converges."),
 ("Calibration dataset", "The experiments (or natural samples) used to fit an empirical equation."),
 ("Calibration domain", "The compositional (and P–T) space covered by a calibration dataset; LithoPT measures it with the Mahalanobis distance."),
 ("Cation fraction", "Number of atoms of a cation divided by the total number of cations (anhydrous)."),
 ("Charge balance", "Condition that positive and negative charges in a mineral formula are equal; used to estimate Fe³⁺."),
 ("Correlation coefficient (ρ)", "cov(T, P)/(σ_T σ_P); ±1 perfect correlation, 0 none."),
 ("Covariance", "Measure of joint variability of two quantities."),
 ("Cr#", "Cr/(Cr + Al), molar."),
 ("D (partition coefficient)", "Concentration ratio of an element between two phases, e.g. D_Mg^{ol/liq}."),
 ("D²", "Squared Mahalanobis distance (Chapter 9)."),
 ("Droop (1987) method", "Estimation of Fe³⁺ from stoichiometry and charge balance (Section 4.2)."),
 ("Ensemble (model ensemble)", "Set of solutions from all compatible thermometer–barometer pairs; its spread measures model-choice uncertainty."),
 ("Equilibrium constant (K)", "Product of activities of products over reactants, each raised to its stoichiometric coefficient."),
 ("Exchange reaction", "Reaction exchanging two cations between phases, with small volume change; a good thermometer."),
 ("FeO_t", "Total iron expressed as FeO."),
 ("FMQ (QFM)", "Fayalite–magnetite–quartz oxygen buffer; ΔFMQ is log fO₂ relative to it."),
 ("fO₂", "Oxygen fugacity, the effective partial pressure of oxygen; describes the redox state."),
 ("GASP", "Garnet–Al₂SiO₅–plagioclase–quartz barometer."),
 ("Hygrometer", "Equation estimating melt water content."),
 ("K_D", "Distribution (exchange) coefficient, e.g. (Fe/Mg)^A/(Fe/Mg)^B."),
 ("K_D equilibrium test", "Comparison of measured and expected K_D to test whether two phases were in equilibrium."),
 ("kbar", "Kilobar; 1 kbar = 0.1 GPa ≈ 3.3–3.7 km of crust."),
 ("Mahalanobis distance", "Distance of a point from the mean of a multivariate distribution in units of standard deviation, accounting for correlations."),
 ("Mg#", "Mg/(Mg + Fe) molar (often ×100)."),
 ("Monte Carlo simulation", "Repeated calculation with randomly perturbed inputs to estimate output uncertainty."),
 ("Net-transfer reaction", "Reaction changing modal amounts of phases, usually with large ΔV; a good barometer."),
 ("Oxybarometer", "Equation estimating oxygen fugacity."),
 ("Plausibility limits", "Broad physical bounds outside which results are flagged."),
 ("RMSE", "Root-mean-square error between calculated and reference values."),
 ("Saturation thermometer", "Thermometer based on the solubility of a phase in a melt that is saturated in it."),
 ("SEE", "Standard error of estimate of a regression: scatter of calibration data about the fitted equation."),
 ("Seed", "Starting value of a pseudo-random number generator; the same seed gives the same Monte Carlo sample."),
 ("Solvus", "Miscibility gap between two coexisting phases of the same structure."),
 ("Standard state", "Reference state for thermodynamic properties; here the pure phase at P and T."),
 ("Structural formula", "Mineral formula expressed as cations per formula unit."),
 ("Thermometer", "Equilibrium whose composition depends mainly on temperature; used to estimate T at known P."),
 ("Trace-element thermometer", "Thermometer based on the temperature-dependent concentration of a trace element in a buffered mineral."),
 ("X_i", "Mole fraction of component i.")]
TABLE([["Term", "Definition"]] + [[a, b] for a, b in GL], [4.3, 12.2], size=9)

# ============================================================== 17 references
H1("17. References")
REFS = {}
for e in D["eqs"]:
    link = f"https://doi.org/{e['doi']}" if e["doi"] else e.get("ref", "")
    nm = re.split(r" eq\.| \(Ni|,? [A-Z][a-z]+[- ]in-| Talk| Palk| alk-| T_| P_BKN| Al-in| Ca-in| Na part| two-f| Opx| hygro| melt| Cr-| Ni-| MgO| CaO| Si-in| GASP| saturation| Δ| redox", e["name"])[0]
    m = re.search(r"[A-Z][^,]*\(\d{4}\)", e["name"])
    key = link or nm
    REFS.setdefault(key, set()).add(m.group(0) if m else nm)
P("Equation sources (with DOI):")
B([f"{'; '.join(sorted(names))} — {d}" for d, names in sorted(REFS.items(), key=lambda kv: sorted(kv[1])[0])])
P("Other works cited in this manual:")
B(["Bacon, C.R., Hirschmann, M.M., 1988. Mg/Mn partitioning as a test for equilibrium between coexisting Fe–Ti oxides. American Mineralogist 73, 57–61.",
   "Berman, R.G., 1988. Internally-consistent thermodynamic data for minerals in the system Na₂O–K₂O–CaO–MgO–FeO–Fe₂O₃–Al₂O₃–SiO₂–TiO₂–H₂O–CO₂. Journal of Petrology 29, 445–522. https://doi.org/10.1093/petrology/29.2.445",
   "Bose, K., Ganguly, J., 1995. Quartz–coesite transition revisited: reversed experimental determination at 500–1200 °C and retrieved thermochemical properties. American Mineralogist 80, 231–238. https://doi.org/10.2138/am-1995-3-404",
   "Brown, M., Johnson, T., 2018. Secular change in metamorphism and the onset of global plate tectonics. American Mineralogist 103, 181–196. https://doi.org/10.2138/am-2018-6166",
   "CIAAW (Commission on Isotopic Abundances and Atomic Weights), 2021. Standard atomic weights. https://www.ciaaw.org",
   "Crisp, L.J., Berry, A.J., 2022. A new model for zircon saturation in silicate melts. Contributions to Mineralogy and Petrology 177, 71. https://doi.org/10.1007/s00410-022-01925-6",
   "Day, H.W., 2012. A revised diamond–graphite transition curve. American Mineralogist 97, 52–62. https://doi.org/10.2138/am.2011.3763",
   "Droop, G.T.R., 1987. A general equation for estimating Fe³⁺ concentrations in ferromagnesian silicates and oxides from microprobe analyses, using stoichiometric criteria. Mineralogical Magazine 51, 431–435. https://doi.org/10.1180/minmag.1987.051.361.10",
   "Evans, B.W., Scaillet, B., Kuehner, S.M., 2006. Experimental determination of coexisting iron–titanium oxides in the systems FeTiAlO, FeTiAlMgO, FeTiAlMnO, and FeTiAlMgMnO at 800 and 900 °C, 1–4 kbar, and relatively high oxygen fugacity. Contributions to Mineralogy and Petrology 152, 149–167. https://doi.org/10.1007/s00410-006-0098-z",
   "Elkins, L.T., Grove, T.L., 1990. Ternary feldspar experiments and thermodynamic models. American Mineralogist 75, 544–559.",
   "Frost, B.R., 1991. Introduction to oxygen fugacity and its petrologic importance. Reviews in Mineralogy 25, 1–9.",
   "Fuhrman, M.L., Lindsley, D.H., 1988. Ternary-feldspar modeling and thermometry. American Mineralogist 73, 201–215.",
   "Guo, J., Wang, H., 2026. A compiled experimental dataset of clinopyroxene-liquid pairs (2021–2025) for evaluating machine learning-based clinopyroxene, Version 1.0. Interdisciplinary Earth Data Alliance (IEDA). https://doi.org/10.60520/IEDA/114343",
   "Hasterok, D., Chapman, D.S., 2011. Heat production and geotherms for the continental lithosphere. Earth and Planetary Science Letters 307, 59–70. https://doi.org/10.1016/j.epsl.2011.04.034",
   "Herzberg, C., O'Hara, M.J., 2002. Plume-associated ultramafic magmas of Phanerozoic age. Journal of Petrology 43, 1857–1883. https://doi.org/10.1093/petrology/43.10.1857",
   "Holdaway, M.J., 1971. Stability of andalusite and the aluminum silicate phase diagram. American Journal of Science 271, 97–131.",
   "Holdaway, M.J., 2001. Recalibration of the GASP geobarometer in light of recent garnet and plagioclase activity models and versions of the garnet-biotite geothermometer. American Mineralogist 86, 1117–1129. https://doi.org/10.2138/am-2001-1001",
   "Holland, T.J.B., Powell, R., 1992. Plagioclase feldspars: activity–composition relations based upon Darken's quadratic formalism and Landau theory. American Mineralogist 77, 53–61.",
   "Klein, B.Z., Müntener, O., Gillespie, J., Marxer, F., 2026. Apatite saturation revisited: new model formulations and applications to igneous rocks. Contributions to Mineralogy and Petrology 181, 18. https://doi.org/10.1007/s00410-026-02300-5",
   "Jorgenson, C., Higgins, O., Petrelli, M., Bégué, F., Caricchi, L., 2022. A machine learning-based approach to clinopyroxene thermobarometry: model optimization and distribution for use in Earth sciences. Journal of Geophysical Research: Solid Earth 127, e2021JB022904. https://doi.org/10.1029/2021JB022904",
   "Leake, B.E., et al., 1997. Nomenclature of amphiboles. American Mineralogist 82, 1019–1037.",
   "Lindsley, D.H., 1983. Pyroxene thermometry. American Mineralogist 68, 477–493.",
   "Mahalanobis, P.C., 1936. On the generalised distance in statistics. Proceedings of the National Institute of Sciences of India 2, 49–55.",
   "Papike, J.J., Cameron, K.L., Baldwin, K., 1974. Amphiboles and pyroxenes: characterization of other than quadrilateral components and estimates of ferric iron from microprobe data. Geological Society of America Abstracts with Programs 6, 1053–1054.",
   "Pattison, D.R.M., 1992. Stability of andalusite and sillimanite and the Al₂SiO₅ triple point: constraints from the Ballachulish aureole, Scotland. Journal of Geology 100, 423–446. https://doi.org/10.1086/629596",
   "Petrelli, M., Caricchi, L., Perugini, D., 2020. Machine learning thermo-barometry: application to clinopyroxene-bearing magmas. Journal of Geophysical Research: Solid Earth 125, e2020JB020130. https://doi.org/10.1029/2020JB020130",
   "Pu, X., Moore, G.M., Lange, R.A., Touran, J.P., Gagnon, J.E., 2021. Experimental evaluation of a new H₂O-independent thermometer based on olivine-melt Ni partitioning at crustal pressure. American Mineralogist 106, 235–250. https://doi.org/10.2138/am-2020-7014",
   "Putirka, K., 1999. Clinopyroxene + liquid equilibria to 100 kbar and 2450 K. Contributions to Mineralogy and Petrology 135, 151–163. https://doi.org/10.1007/s004100050503",
   "Roeder, P.L., Emslie, R.F., 1970. Olivine-liquid equilibrium. Contributions to Mineralogy and Petrology 29, 275–289. https://doi.org/10.1007/BF00371276",
   "Sack, R.O., Ghiorso, M.S., 1991. Chromian spinels as petrogenetic indicators: thermodynamics and petrological applications. American Mineralogist 76, 827–847.",
   "Shatskiy, A., Bekhtenova, A., Arefiev, A., Litasov, K., 2023. Melt composition and phase equilibria in the eclogite-carbonate system at 6 GPa and 900–1500 °C. Minerals 13, 82. https://doi.org/10.3390/min13010082",
   "Sudholz, Z.J., Green, D.H., Yaxley, G.M., Jaques, A.L., 2022. Mantle geothermometry: experimental evaluation and recalibration of Fe–Mg geothermometers for garnet-clinopyroxene and garnet-orthopyroxene in peridotite, pyroxenite and eclogite systems. Contributions to Mineralogy and Petrology 177. https://doi.org/10.1007/s00410-022-01944-3",
   "Taylor, W.R., 1998. An experimental test of some geothermometer and geobarometer formulations for upper mantle peridotites with application to the thermobarometry of fertile lherzolite and garnet websterite. Neues Jahrbuch für Mineralogie, Abhandlungen 172, 381–408.",
   "Toplis, M.J., 2005. The thermodynamics of iron and magnesium partitioning between olivine and liquid: criteria for assessing and predicting equilibrium in natural and experimental systems. Contributions to Mineralogy and Petrology 149, 22–39. https://doi.org/10.1007/s00410-004-0629-4",
   "Wieser, P.E., Petrelli, M., Lubbers, J., Wieser, E., Özaydın, S., Kent, A.J.R., Till, C.B., 2022. Thermobar: An open-source Python3 tool for thermobarometry and hygrometry. Volcanica 5, 349–384. https://doi.org/10.30909/vol.05.02.349384",
   "Wieser, P.E., Kent, A.J.R., Till, C.B., 2023. Barometers behaving badly II: a critical evaluation of Cpx-only and Cpx-Liq thermobarometry in variably-hydrous arc magmas. Journal of Petrology 64, egad050. https://doi.org/10.1093/petrology/egad050",
   "Wu, C.-M., 2019. Original calibration of a garnet geobarometer in metapelite. Minerals 9, 540. https://doi.org/10.3390/min9090540"])



cp = doc.core_properties; cp.author = cp.last_modified_by = "kishan tiwari"; cp.title = ""
out = os.path.join(H, "..", "LithoPT_User_Manual.docx")
doc.save(out); print("saved", out)

# in-app reader: the manual body (title page and contents list are replaced by the app's own header and table of contents)
head = (f'<header class="m-title"><p class="m-kicker">User manual and scientific reference · version {VER}</p>'
        '<h1>LithoPT</h1><p>Browser-based thermobarometry with Monte Carlo and model-choice uncertainty</p>'
        '<p class="m-author">Kishan Tiwari · Department of Geology and Geophysics, Indian Institute of Technology Kharagpur · '
        '<a href="https://orcid.org/0000-0003-0014-914X" target="_blank" rel="noopener noreferrer">ORCID 0000-0003-0014-914X</a></p></header>')
with open(os.path.join(H, "manual.html"), "w", encoding="utf8") as f:
    f.write(f"<!-- generated by docs/build_manual.py; do not edit -->\n{head}\n" + "\n".join(HTML) + "\n")
with open(os.path.join(H, "glossary.json"), "w", encoding="utf8") as f:
    json.dump([{"term": mdh(a), "text": mdh(b)} for a, b in GL], f, ensure_ascii=False, indent=0)
print("saved docs/manual.html, docs/glossary.json")
