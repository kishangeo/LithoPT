"""Builds lithopt-domains.js: calibration-domain summaries from datasets published by the calibration authors.
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>

Only summary statistics (mean vector, precision matrix, percentiles of D2) are written; the experiments
themselves are not redistributed. Also writes validation/_experiments.json (git-ignored) for local
evaluation of LithoPT against the same authors' independent test data.

Usage: python validation/make_domains.py <folder or zip with 5968_Appendix1.xlsx> <folder or zip with "Table S1.xlsx"> [zip of Jorgenson et al.]
Sources: Neave & Putirka (2017), Am. Mineral. 102, 777-794, Appendix 1 (deposit item AM-17-45968);
         Wang et al. (2021), Eur. J. Mineral. 33, 621-637, Supplement, Table S1;
         Jorgenson et al. (2022), JGR Solid Earth 127, e2021JB022904, code archive (https://doi.org/10.5281/zenodo.5838122), only for the network.
"""
import io, json, os, sys, zipfile
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
SRC_WANG = sys.argv[2] if len(sys.argv) > 2 else "."
# experiment number as printed; Excel turned some (for example 11-31) into dates
run_id = lambda x: "" if pd.isna(x) else f"{x.month}-{x.year % 100}" if hasattr(x, "year") else str(x)
LAMBDA = 0.05  # shrinkage of the covariance towards its diagonal
LIQ = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "Cr2O3", "P2O5", "H2O"]
CPX = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "Cr2O3"]
# variables that define the domain: major oxides of both phases (minor, often unreported oxides are left out)
FEATURES = [f"Liq_{o}" for o in LIQ[:9]] + [f"Cpx_{o}" for o in ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"]]


def book(src, name):
    """The workbook `name` from a folder or from a zip archive (at any depth in it)."""
    if not zipfile.is_zipfile(src):
        return os.path.join(src, name)
    z = zipfile.ZipFile(src)
    return io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(name) and "__MACOSX" not in n)))


def read(sheet):
    df = pd.read_excel(book(SRC, "5968_Appendix1.xlsx"), sheet_name=sheet, header=None)
    rows = []
    for r in range(6, df.shape[0]):
        v = df.iloc[r]
        try:
            P, T = float(v[3]), float(v[4])
        except (TypeError, ValueError):
            continue
        num = lambda x: 0.0 if pd.isna(x) else float(x)
        liq = {o: num(v[5 + i]) for i, o in enumerate(LIQ)}
        cpx = {o: num(v[18 + i]) for i, o in enumerate(CPX)}
        if np.isfinite(P) and np.isfinite(T) and liq["SiO2"] > 0 and cpx["SiO2"] > 0:
            rows.append({"ref": str(v[0]), "run": run_id(v[1]), "P_kbar": P, "T_C": T, "Liq": liq, "Cpx": cpx})
    return rows


def read_wang(sheet, p, liq0, cpx0):
    """Wang et al. (2021) Table S1: P (kbar) in column p, T (deg C) next to it, then 12 melt and 10 clinopyroxene oxides."""
    df = pd.read_excel(book(SRC_WANG, "Table S1.xlsx"), sheet_name=sheet, header=None)
    wcpx = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"]  # column order differs from Neave & Putirka
    rows = []
    for r in range(2, df.shape[0]):
        v = df.iloc[r]
        num = lambda x: float(x) if isinstance(x, (int, float)) and not pd.isna(x) else 0.0
        if not isinstance(v[p], (int, float)) or not isinstance(v[p + 1], (int, float)) or pd.isna(v[p]) or pd.isna(v[p + 1]):
            continue
        cpx = {o: num(v[cpx0 + i]) for i, o in enumerate(wcpx)}
        if cpx["SiO2"] > 0:
            rows.append({"ref": str(v[0]), "run": run_id(v[1]), "P_kbar": float(v[p]), "T_C": float(v[p + 1]), "Liq": {o: num(v[liq0 + i]) for i, o in enumerate(LIQ)}, "Cpx": cpx})
    return rows


def read_jorgenson(src):
    """Jorgenson et al. (2022): their filtered table input.csv (at most 30 kbar) and the deeper runs of cpx_dat.csv. Analyses of one run are averaged."""
    out = []
    for name in ("input.csv", "cpx_dat.csv"):
        d = pd.read_csv(book(src, name), encoding="mac_roman")
        num = d.columns.difference(["Run", "Ref"]); d[num] = d[num].apply(pd.to_numeric, errors="coerce").fillna(0)
        for ph in ("cpx", "liq"): d[f"FeOt.{ph}"] = d[f"FeO.{ph}"] + (0.89981 * d[f"Fe2O3.{ph}"] if f"Fe2O3.{ph}" in d else 0)
        if name == "cpx_dat.csv": d = d[d.P > 30]
        d["Run"] = [("" if pd.isna(x) else str(x).strip()) for x in d.Run]; key = [r or f"row {i}" for i, r in enumerate(d.Run)]
        for (ref, _, P, T), q in d.groupby([d.Ref.astype(str).str.strip(), key, d.P, d["T"]], sort=False):
            m = q.select_dtypes("number").mean()
            out.append({"ref": ref, "run": q.Run.iloc[0], "P_kbar": float(P), "T_C": float(T), "analyses": len(q), "Liq": {o: float(m.get(f"{o}.liq", 0)) for o in LIQ}, "Cpx": {o: float(m[f"{o}.cpx"]) for o in CPX}})
    return out


def summary(rows, features, label, equations):
    X = np.array([[r[f.split("_")[0]][f.split("_")[1]] for f in features] for r in rows])
    mu, S = X.mean(axis=0), np.cov(X, rowvar=False)
    prec = np.linalg.inv((1 - LAMBDA) * S + LAMBDA * np.diag(np.diag(S)))
    d2 = np.einsum("ij,jk,ik->i", X - mu, prec, X - mu)
    return {"label": label, "n": int(len(rows)), "equations": equations, "features": features,
            "mean": [round(float(v), 6) for v in mu], "precision": [[float(f"{v:.6g}") for v in row] for row in prec],
            "d2_p95": round(float(np.percentile(d2, 95)), 3), "d2_p99": round(float(np.percentile(d2, 99)), 3)}


cal, glob, thol = read("Calibration data"), read("Global test data"), read("Tholeiite test data")
wcal, wtest = read_wang("Cali&Validation data", 4, 6, 19), read_wang("Test data", 3, 5, 18)
domains = {"NeavePutirka2017": summary(cal, FEATURES, "Neave & Putirka (2017) calibration experiments", ["P_Neave2017"]),
           # a clinopyroxene-only calibration: the domain is defined by the clinopyroxene alone
           "Wang2021": summary(wcal, FEATURES[9:], "Wang et al. (2021) calibration and validation experiments", ["P_Wang2021_eq1", "T_Wang2021_eq2"])}

js = ("// Calibration-domain summaries generated by validation/make_domains.py. Do not edit.\n"
      "// Summary statistics only; see that script for the published source of each dataset.\n"
      "(function (root, d) { if (typeof module === \"object\" && module.exports) module.exports = d; else root.LithoPT_DOMAINS = d; })"
      "(typeof self !== \"undefined\" ? self : this, " + json.dumps(domains, separators=(",", ":")) + ");\n")
open(os.path.join(HERE, "..", "lithopt-domains.js"), "w", encoding="utf8", newline="\n").write(js)
json.dump({"calibration": cal, "global_test": glob, "tholeiite_test": thol, "wang_calibration": wcal, "wang_test": wtest, "jorgenson": read_jorgenson(sys.argv[3]) if len(sys.argv) > 3 else []}, open(os.path.join(HERE, "_experiments.json"), "w"))
for k, d in domains.items():
    print(f"{k}: n={d['n']}, {len(d['features'])} variables, D2 p95={d['d2_p95']}, p99={d['d2_p99']}")
print(f"Neave & Putirka: global test n={len(glob)}, tholeiite test n={len(thol)}; Wang et al.: test n={len(wtest)}")
