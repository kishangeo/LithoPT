"""Lists the training experiments of the LithoPT network and pressure equation with their references.
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>

Writes TRAINING_STUDIES.md (references only) and ../LithoPT_Training_Data.xlsx (all runs; git-ignored, because the analyses
belong to their authors). Needs _experiments.json, _ml_oof.json and _blind.json.   Usage: python validation/training_table.py
"""
import json, os
from collections import Counter
import numpy as np
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, Side
from openpyxl.utils import get_column_letter
import train_ml as t

LIQ = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "Cr2O3", "P2O5", "H2O"]; CPX = LIQ[:10]
TABLE = {"calibration": "Neave & Putirka (2017), calibration", "global_test": "Neave & Putirka (2017), global test", "tholeiite_test": "Neave & Putirka (2017), tholeiite test", "wang_calibration": "Wang et al. (2021), calibration and validation", "wang_test": "Wang et al. (2021), test", "jorgenson": "Jorgenson et al. (2022)", "wieser": "Wieser et al. (2023)", "petrelli": "Petrelli et al. (2020)"}
load = lambda f: json.load(open(os.path.join(t.HERE, f), encoding="utf8"))
REF, NET, RAW = load("training_references.json"), load("_ml_oof.json"), {**load("_experiments.json"), **load("_extra.json")}
LOG = []; D = t.load(LOG)
assert len(D) == len(NET) and all(a["ref"] == b["ref"] and a["Cpx"] == b["Cpx"] and a["Liq"] == b["Liq"] for a, b in zip(D, NET)), "run train_ml.py first"
g = np.array([e["ref"] for e in D]); fold = t.fold_of(g); assert set(g) == set(REF)
names = sorted(REF, key=lambda r: (REF[r]["authors"].lower(), REF[r]["year"])); no = {r: i + 1 for i, r in enumerate(names)}


def short(r):
    a = [x for x in REF[r]["authors"].split(", ")][::2]
    return f"{a[0]}{'' if len(a) == 1 else ' & ' + a[1] if len(a) == 2 else ' et al.'} ({REF[r]['year']})"


def full(r):
    o = REF[r]; return f"{o['authors']} ({o['year']}). {o['title'].rstrip('.')}. {o['journal']} {o['volume']}{', ' + o['pages'] if o['pages'] else ''}."


link = lambda r: "https://doi.org/" + REF[r]["doi"] if REF[r]["doi"] else ""
val = lambda x: round(x, 4) if x else None   # blank: not reported or zero
used = {}
for k in RAW:
    for e in RAW[k]: used.setdefault(t.study(e["ref"]), Counter())[e["ref"]] += 1
other = {}
for e, why in LOG:
    if e.get("maxdiff", 0) > 0.15 and e["table"] != "jorgenson":   # that table gives the melts recalculated to 100 %
        ph, ox = e["oxide"].split(); k = D[e["kept"]]; p = "Cpx" if ph == "Cpx" else "Liq"
        other.setdefault(e["kept"], {})[f"{e['oxide']} is {e[p][ox]:g} in {TABLE[e['table']]} (used: {k[p][ox]:g})"] = 1

F, B, HEAD = Font(name="Times New Roman", size=12, color="000000"), Font(name="Times New Roman", size=12, bold=True, color="000000"), Font(name="Times New Roman", size=14, bold=True, color="000000")
line = Border(bottom=Side(style="thin", color="000000")); wb = Workbook(); wb.remove(wb.active)


def sheet(name, head, rows, width, fmt={}, wrap=()):
    ws = wb.create_sheet(name); ws.append(head)
    for r in rows: ws.append(r)
    for row in ws.iter_rows():
        for c in row: c.font = F; c.alignment = Alignment(vertical="top", wrap_text=head[c.column - 1] in wrap)
    for c in ws[1]: c.font = B; c.border = line; c.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[1].height = 36
    for i, h in enumerate(head):
        L = get_column_letter(i + 1); ws.column_dimensions[L].width = width.get(h, 10)
        if h in fmt:
            for c in ws[L][1:]: c.number_format = fmt[h]
        if h in ("DOI", "Link"):
            for c in ws[L][1:]:
                if c.value: c.hyperlink = c.value; c.font = F
    ws.freeze_panes = {"Training data": "E2"}.get(name, "B2"); ws.auto_filter.ref = ws.dimensions; ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0; ws.sheet_properties.pageSetUpPr.fitToPage = True; ws.print_title_rows = "1:1"
    return ws


ox2 = {**{f"{p} {o}": "0.00" for p, L in (("Melt", LIQ), ("Cpx", CPX)) for o in L}, "P (kbar)": "0.0##", "T (°C)": "0", "Predicted P (kbar)": "0.0", "Predicted T (°C)": "0", "P error (kbar)": "0.0", "T error (°C)": "0"}
order = sorted(range(len(D)), key=lambda i: (no[g[i]], D[i]["P_kbar"], -D[i]["T_C"])); data = []
for n, i in enumerate(order, 1):
    e, q = D[i], NET[i]["net"]
    data.append([n, no[g[i]], short(g[i]), e["run"], e["P_kbar"], e["T_C"], *(val(e["Liq"].get(o, 0)) for o in LIQ), *(val(e["Cpx"].get(o, 0)) for o in CPX), int(fold[i]) + 1, q[0], q[1], q[0] - e["P_kbar"], q[1] - e["T_C"], TABLE[e["table"]], "; ".join(other.get(i, {})), link(g[i])])
head = ["No.", "Study no.", "Study", "Run", "P (kbar)", "T (°C)", *(f"Melt {o}" for o in LIQ), *(f"Cpx {o}" for o in CPX), "Test group", "Predicted P (kbar)", "Predicted T (°C)", "P error (kbar)", "T error (°C)", "Taken from", "Differences between the source tables", "DOI"]
refs = []
for r in names:
    E = [e for e in D if e["ref"] == r]; P, T = [e["P_kbar"] for e in E], [e["T_C"] for e in E]; o = REF[r]
    refs.append([no[r], short(r), len(E), min(P), max(P), min(T), max(T), full(r), link(r), o["checked"], "; ".join(used[r]), o["note"]])
gone = [[short(e["ref"]) if e["ref"] in REF else e["ref"], e["run"], e["P_kbar"], e["T_C"], TABLE[e["table"]], why] for e, why in LOG if not why.startswith("repeat")]
count = Counter(why for _, why in LOG); raw = sum(len(v) for v in RAW.values())
BL = load("_blind.json"); same = lambda e: e["Cpx"]["SiO2"] == e["Liq"]["SiO2"] and e["Cpx"]["MgO"] == e["Liq"]["MgO"]
blind = [[i, e["ref"], e["P_kbar"], e["T_C"], *(val(e["Liq"].get(o, 0)) for o in LIQ), *(val(e["Cpx"].get(o, 0)) for o in CPX), "melt analysis is a copy of the clinopyroxene" if same(e) else "above 30 kbar" if e["P_kbar"] > 30 else ""] for i, e in enumerate(BL, 1)]

ws = wb.create_sheet("About"); ws.column_dimensions["A"].width = 30; ws.column_dimensions["B"].width = 110
about = [("Training data of LithoPT", ""), ("Author", "Kishan Tiwari (kishantiwari@iitkgp.ac.in)"), ("Used for", "The experimental neural-network estimate (clinopyroxene, with or without melt) and the pressure equation found by data search. The published equations in LithoPT are not trained on these data."),
         ("Size", f"{len(D)} experiments from {len(names)} studies, at or below 30 kbar"), ("Source 1", "Neave, D.A., Putirka, K.D. (2017). A new clinopyroxene-liquid barometer, and implications for magma storage pressures under Icelandic rift zones. American Mineralogist 102, 777-794. https://doi.org/10.2138/am-2017-5968 (supplement AM-17-45968)"),
         ("Source 2", "Wang, X., Hou, T., Wang, M., Zhang, C., Zhang, Z., Pan, R., Marxer, F., Zhang, H. (2021). A new clinopyroxene thermobarometer for mafic to intermediate magmatic systems. European Journal of Mineralogy 33, 621-637. https://doi.org/10.5194/ejm-33-621-2021 (Table S1)"),
         ("Source 3", "Jorgenson, C., Higgins, O., Petrelli, M., Bégué, F., Caricchi, L. (2022). A machine learning-based approach to clinopyroxene thermobarometry: model optimization and distribution for use in Earth sciences. Journal of Geophysical Research: Solid Earth 127, e2021JB022904. https://doi.org/10.1029/2021JB022904 (data: https://doi.org/10.5281/zenodo.5838122)"),
         ("Source 4", "Wieser, P.E., Kent, A.J.R., Till, C.B. (2023). Barometers behaving badly II: a critical evaluation of Cpx-only and Cpx-Liq thermobarometry in variably-hydrous arc magmas. Journal of Petrology 64, egad050. https://doi.org/10.1093/petrology/egad050 (file ArcPL_Dec2022.xlsx; no licence stated)"),
         ("Source 5", "Petrelli, M., Caricchi, L., Perugini, D. (2020). Machine learning thermo-barometry: application to clinopyroxene-bearing magmas. Journal of Geophysical Research: Solid Earth 125, e2020JB020130. https://doi.org/10.1029/2020JB020130 (data: https://doi.org/10.5281/zenodo.3972790, CC-BY-4.0)"),
         ("How to cite", "Cite the original study of each run (sheet References) and the five compilations above."),
         ("From the tables to this list", f"The source tables have {raw} rows. {count['repeat of a run already listed']} rows repeat a run and were merged; {len(gone)} rows were left out (sheet Left out). Where copies of a run differ by more than 0.15 wt% in an oxide, the column 'Differences between the source tables' gives both values. The original papers were not checked."),
         ("Study names", "Some studies have several names in the source tables; for example, the runs of Whitaker et al. (2007) are listed as 2007, 2008, ... 2027. They were joined into one study (sheet References)."),
         ("Units", "Oxides in wt%; FeOt is total iron as FeO. A blank cell means zero or not reported. Melt H2O, P2O5 and clinopyroxene K2O are listed but not used by the network. Runs taken from Jorgenson et al. (2022) have melts recalculated to 100 % without H2O, and that table lists no melt H2O; several analyses of one run were averaged."),
         ("Test group, predictions", "Each study belongs to one of eight groups. The predictions come from networks trained without that group, so they show the error for a study that was not seen. Error = prediction minus experiment."),
         ("References", f"{sum(bool(o['doi']) for o in REF.values())} of {len(REF)} references have a DOI. Titles and years were matched with Crossref, or with OpenAlex where there is no DOI. The source tables give only authors and year, so the choice of paper is an inference; notes mark the uncertain ones."),
         ("Blind test", "This sheet is NOT training data: Guo, J., Wang, H. (2026). A compiled experimental dataset of clinopyroxene-liquid pairs (2021-2025) for evaluating machine learning-based clinopyroxene, Version 1.0. Interdisciplinary Earth Data Alliance (IEDA). https://doi.org/10.60520/IEDA/114343 (CC-BY-4.0)"),
         ("Sharing", "The analyses belong to their authors. This file is for your own use and is not part of the public LithoPT repository.")]
for a in about: ws.append(a)
for row in ws.iter_rows():
    row[0].font = B; row[1].font = F
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
for i, (_, x) in enumerate(about, 1): ws.row_dimensions[i].height = 17 * (len(x) // 88 + 1) + 4
ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0; ws.sheet_properties.pageSetUpPr.fitToPage = True
ws["A1"].font = HEAD; ws["A1"].alignment = Alignment(wrap_text=False)
W = {"Study": 34, "Run": 24, "Taken from": 46, "Differences between the source tables": 60, "DOI": 46, "Reference": 90, "Names in the source tables": 60, "Note": 50, "Reason": 56, "Source table": 46, "Checked with": 14, "No.": 8, "Not used because": 46, **{k: 12 for k in ("Predicted P (kbar)", "Predicted T (°C)")}}
sheet("Training data", head, data, W, ox2)
sheet("References", ["Study no.", "Study", "Runs", "P min (kbar)", "P max (kbar)", "T min (°C)", "T max (°C)", "Reference", "DOI", "Checked with", "Names in the source tables", "Note"], refs, W, {"P min (kbar)": "0.0##", "P max (kbar)": "0.0##", "T min (°C)": "0", "T max (°C)": "0"}, ("Reference", "Names in the source tables", "Note"))
sheet("Left out", ["Study", "Run", "P (kbar)", "T (°C)", "Source table", "Reason"], gone, W, ox2)
sheet("Blind test (not training)", ["No.", "Study", "P (kbar)", "T (°C)", *(f"Melt {o}" for o in LIQ), *(f"Cpx {o}" for o in CPX), "Not used because"], blind, W, ox2)
p = wb.properties; p.creator = p.lastModifiedBy = "kishan tiwari"; p.title = p.subject = p.keywords = p.description = None
wb.save(os.path.join(t.HERE, "..", "LithoPT_Training_Data.xlsx"))

nl = "\n"
open(os.path.join(t.HERE, "TRAINING_STUDIES.md"), "w", encoding="utf8", newline="\n").write(f"""# Studies behind the network and the pressure equation

Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>. Generated by `validation/training_table.py`.

{len(D)} clinopyroxene–melt experiments at or below 30 kbar from {len(names)} studies, taken from the supplements of Neave & Putirka (2017, https://doi.org/10.2138/am-2017-5968), Wang et al. (2021, https://doi.org/10.5194/ejm-33-621-2021), Jorgenson et al. (2022, https://doi.org/10.1029/2021JB022904), Wieser et al. (2023, https://doi.org/10.1093/petrology/egad050) and Petrelli et al. (2020, https://doi.org/10.1029/2020JB020130). The analyses are not redistributed here. The {raw} rows of those tables repeat many runs ({count['repeat of a run already listed']} rows merged) and list some studies under several names (joined). Left out: {'; '.join(f'{w}, {c} rows' for w, c in count.items() if not w.startswith('repeat'))}. References were matched with Crossref or OpenAlex from the authors and year given in the tables.

| No. | Runs | P (kbar) | Reference |
|---|---|---|---|
""" + nl.join(f"| {r[0]} | {r[2]} | {r[3]:.3g}–{r[4]:.3g} | {r[7]} {r[8]}{' *' + r[11] + '*' if r[11] else ''} |" for r in refs) + nl)
print(len(data), "runs,", len(refs), "studies,", len(gone), "left out,", len(blind), "blind rows")
