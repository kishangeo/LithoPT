"""Searches for short, readable clinopyroxene-melt equations for P and T; writes EQUATION_DISCOVERY.md.
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>

Forward selection over thermodynamically meaningful terms (cation fractions, clinopyroxene components, ln K and ln D). The terms are
selected again without the tested studies in every fold. This is sparse regression, a classical statistical method. Needs
_ml_oof.json (train_ml.py) and Node.js.   Usage: python validation/discover_eq.py
"""
import json
import os
import re
import subprocess
from compare_ml_published import pt, t   # first: sets one thread per process
import numpy as np
from collections import Counter
from joblib import Parallel, delayed

NO = {"SiO2": 2, "TiO2": 2, "Al2O3": 3, "FeOt": 1, "MnO": 1, "MgO": 1, "CaO": 1, "Na2O": 1, "K2O": 1, "Cr2O3": 3}
SYM = {"SiO2": "Si", "TiO2": "Ti", "Al2O3": "Al", "FeOt": "Fe", "MnO": "Mn", "MgO": "Mg", "CaO": "Ca", "Na2O": "Na", "K2O": "K", "Cr2O3": "Cr"}
KMAX, TERMS = 10, 4


def terms(e):
    """Clinopyroxene cations on 6 O (c), melt cation fractions without P2O5 and H2O (l), all Fe as Fe2+."""
    c = e["Cpx"]; o = sum(c.get(k, 0) / t.OX[k][0] * NO[k] for k in t.CPX); ln = lambda x: np.log(max(x, 1e-3))
    A = {SYM[k]: c.get(k, 0) / t.OX[k][0] * t.OX[k][1] * 6 / o for k in t.CPX}; M = {SYM[k]: v for k, v in zip(t.LIQ, t.cations(e["Liq"], t.LIQ))}
    iv = max(0, 2 - A["Si"]); vi = max(0, A["Al"] - iv); jd = min(A["Na"], vi); cats = max(0, vi - jd); dihd = max(0, A["Ca"] - cats)
    F = {"c" + k: v for k, v in A.items()}; F.update({"cAlIV": iv, "cAlVI": vi, "cJd": jd, "cCaTs": cats, "cDiHd": dihd, "cEnFs": max(0, (A["Mg"] + A["Fe"] - dihd) / 2)})
    F.update({"l" + k: v for k, v in M.items()}); F["lMg#"] = M["Mg"] / (M["Mg"] + M["Fe"]); F["cMg#"] = A["Mg"] / (A["Mg"] + A["Fe"]); F["lNaK"] = M["Na"] + M["K"]; F["lASI"] = M["Al"] / (M["Na"] + M["K"] + 2 * M["Ca"] + 1e-3)
    F["lnK(Jd)"] = ln(jd) - ln(M["Na"] * M["Al"] * M["Si"] ** 2); F["lnK(DiHd)"] = ln(dihd) - ln(M["Ca"] * (M["Mg"] + M["Fe"]) * M["Si"] ** 2)
    F["lnK(CaTs)"] = ln(cats) - ln(M["Ca"] * M["Al"] ** 2 * M["Si"]); F["lnK(Jd-DiHd)"] = F["lnK(Jd)"] - F["lnK(DiHd)"]
    F.update({f"lnD({k})": ln(A[k]) - ln(M[k]) for k in ("Na", "Al", "Ti", "Mg", "Ca", "Fe", "Cr")}); return F


def forward(X, y, k):
    """Greedy selection of k terms, all coefficients refitted at every step (orthogonal least squares)."""
    R = (X - X.mean(0)) / (X.std(0) + 1e-12); r = y - y.mean(); S = []
    for _ in range(k):
        n = (R ** 2).sum(0); s = np.where(n > 0.01 * len(y), (R.T @ r) ** 2 / np.maximum(n, 1e-9), -1); s[S] = -1; j = int(s.argmax()); S.append(j)
        v = R[:, j] / np.sqrt(n[j]); r = r - v * (v @ r); R = R - np.outer(v, v @ R)
    return S


one = lambda X: np.c_[np.ones(len(X)), X]
fit = lambda X, y: np.linalg.lstsq(one(X), y, rcond=None)[0]
TO = (lambda P: P, lambda T: 1e4 / (T + 273.15)); BACK = (lambda z: np.clip(z, 0, None), lambda z: 1e4 / np.clip(z, 4.5, 12) - 273.15)


def fold(X, Y, f, q, j):
    a = f != q; y = TO[j](Y[a, j]); S = forward(X[a], y, KMAX); return S, [BACK[j](one(X[~a][:, S[:k]]) @ fit(X[a][:, S[:k]], y)) for k in range(1, KMAX + 1)]


def three(D): return np.array([[x["cAlVI"], x["lMg"] - x["lCa"], x["lnD(Na)"]] for x in map(terms, D)])


def pairs(D):
    """Published pairs, solved with LithoPT's engine."""
    js = """const L=require(process.argv[1]),D=JSON.parse(require("fs").readFileSync(0));console.log(JSON.stringify([["T_Put2008_eq33","P_Neave2017"],["T_Put2008_eq33","P_Put2008_eq30"],["T_Put2008_eq33","P_Put2008_eq31"],["T_Wang2021_eq2","P_Wang2021_eq1"]].map(([t,p])=>D.map(e=>{try{const r=L.solvePT(t,p,L.prepare({Cpx:e.Cpx,Liq:e.Liq}),{Pmin:-1,Pmax:100});return r.converged?Math.max(0,r.P_kbar):null}catch(x){return null}}))))"""
    out = subprocess.run(["node", "-e", js, os.path.abspath(os.path.join(t.HERE, "..", "lithopt-core.js"))], input=json.dumps(D), capture_output=True, text=True, check=True).stdout
    return dict(zip(("Putirka (2008) eq. 33 + Neave & Putirka (2017)", "Putirka (2008) eq. 33 + eq. 30", "Putirka (2008) eq. 33 + eq. 31", "Wang et al. (2021) eq. 2 + eq. 1"), np.array(json.loads(out), float)))


if __name__ == "__main__":
    D = json.load(open(os.path.join(t.HERE, "_ml_oof.json"))); Y = pt(D); P = Y[:, 0]; g = np.array([e["ref"] for e in D]); f = t.fold_of(g); N = np.array([e["net"] for e in D])
    F = [terms(e) for e in D]; names = list(F[0]); X = np.array([list(r.values()) for r in F])
    R = Parallel(8)(delayed(fold)(X, Y, f, q, j) for j in (0, 1) for q in range(t.FOLDS)); held = np.zeros((2, KMAX, len(D)))
    for j in (0, 1):
        for q in range(t.FOLDS): held[j][:, f == q] = R[j * t.FOLDS + q][1]
    st = lambda e, d: f"{np.nanmedian(abs(e)):.{d}f} | {np.sqrt(np.nanmean(e ** 2)):.{d}f}"
    counts = Counter(names[i] for S, _ in R[:t.FOLDS] for i in S[:TERMS])
    A = three(D); b = fit(A, P); app = [float(x) for x in re.search(r"EQ = \[(.*?)\]", open(os.path.join(t.HERE, "ml_template.js"), encoding="utf8").read()).group(1).split(",")]
    assert np.allclose(one(A) @ app, one(A) @ b, atol=0.05), (app, b)   # the app uses the fitted coefficients, rounded
    p3 = np.zeros(len(D))
    for q in range(t.FOLDS): p3[f == q] = BACK[0](one(A[f == q]) @ fit(A[f != q], P[f != q]))
    groups = [np.where(g == s)[0] for s in np.unique(g)]; rng = np.random.RandomState(0); boots = [np.concatenate([groups[i] for i in rng.randint(0, len(groups), len(groups))]) for _ in range(1000)]
    lo, hi = np.quantile([fit(A[i], P[i]) for i in boots], [0.025, 0.975], 0); p4 = held[0][TERMS - 1]; ours, rows, h2o = pairs(D), [], np.array([e["table"] != "jorgenson" for e in D])
    for n in ours:
        ok = np.isfinite(ours[n]) & h2o; a, c = p4 - P, ours[n] - P; bi = [i[ok[i]] for i in boots]
        m = np.quantile([np.median(abs(a[i])) - np.median(abs(c[i])) for i in bi], [0.025, 0.975]); r = np.quantile([np.sqrt((a[i] ** 2).mean()) - np.sqrt((c[i] ** 2).mean()) for i in bi], [0.025, 0.975])
        rows.append(f"| {n} | {ok.sum()} | {st(a[ok], 2)} | {st(c[ok], 2)} | {m[0]:.2f} to {m[1]:.2f} | {r[0]:.2f} to {r[1]:.2f} |")
    bins = [(-1, 0.01, "1 atm"), (0.01, 5, "up to 5"), (5, 10, "5–10"), (10, 15, "10–15"), (15, 20, "15–20"), (20, 30, "20–30")]
    raw = json.load(open(os.path.join(t.HERE, "_experiments.json"), encoding="utf8")); deep = [e for k in t.TABLES for e in raw[k] if e["P_kbar"] > 30 and e["Cpx"].get("MgO", 0) > 0 and e["Liq"].get("SiO2", 0) > 30]
    pd_ = one(three(deep)) @ app; w = np.quantile(abs(p3 - P), [0.68, 0.9]); print("half-widths", w)
    print("above 15 kbar: deep runs", (pd_ > 15).mean(), "20-30 kbar", (p3[P > 20] > 15).mean(), "<=12 kbar", (p3[P <= 12] > 15).mean())
    nl = "\n"; md = f"""# Search for a readable clinopyroxene–melt equation

Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>. Generated by `validation/discover_eq.py`.

Method: forward selection of terms with least-squares refitting (sparse regression) from {len(names)} terms: cation fractions of both phases, clinopyroxene components, ln K and ln D. Data: {len(D)} experiments at or below 30 kbar from {len(groups)} studies. The terms and coefficients were chosen again in each of {t.FOLDS} folds without the tested studies.

## Result

**P (kbar) = {app[0]:.2f} + {app[1]:.1f} Al(VI) + {app[2]:.1f} (Mg − Ca)melt + {app[3]:.2f} ln(Na cpx / Na melt)**

Al(VI) and Na cpx: cations per 6 O with all Fe as Fe²⁺; Al(VI) = Al − (2 − Si). Melt: cation fractions of Si, Ti, Al, Fe, Mn, Mg, Ca, Na, K and Cr. Neither T nor melt H₂O is used.

95 % ranges of the coefficients (studies resampled): {", ".join(f"{x:.1f} to {y:.1f}" for x, y in zip(lo, hi))}.

The search chose four terms; Mg and Ca of the melt received nearly equal and opposite coefficients and were joined into one. Choices in the {t.FOLDS} folds: {", ".join(f"{k} {v}" for k, v in counts.most_common())}. The last term is therefore less certain than the others.

## Errors for studies left out

| Number of terms | P, median error (kbar) | P, RMSE | T, median error (°C) | T, RMSE |
|---|---|---|---|---|
{nl.join(f"| {k} | {st(held[0][k - 1] - P, 2)} | {st(held[1][k - 1] - Y[:, 1], 0)} |" for k in (1, 2, 3, 4, 6, 8, 10))}
| Equation above (form chosen with all data) | {st(p3 - P, 2)} | | |
| Neural network | {st(N[:, 0] - P, 2)} | {st(N[:, 1] - Y[:, 1], 0)} |

The four-term row is the fair estimate, because its terms were chosen without the tested studies. The T equations were not better than Putirka (2008) eq. 33, so none is used in LithoPT.

## Pressure against published pairs

Four-term search, tested on left-out studies. The published equations were calibrated on some of these experiments. The {int((~h2o).sum())} runs taken from Jorgenson et al. (2022) are left out here, because that table gives no melt H₂O, which some published equations need.

| Published pair | n | Search: median | RMSE | Pair: median | RMSE | 95 % range, median | 95 % range, RMSE |
|---|---|---|---|---|---|---|---|
{nl.join(rows)}

A negative range means that the search result is better; a range that includes zero shows no demonstrated difference.

## Limits

| Pressure of the experiment (kbar) | n | Median error | RMSE | Mean error |
|---|---|---|---|---|
{nl.join(f"| {n} | {m.sum()} | {st((p3 - P)[m], 2)} | {(p3 - P)[m].mean():+.2f} |" for a, z, n in bins for m in [(P > a) & (P <= z)])}

Results are too high near 1 atm and far too low above 20 kbar. For {len(deep)} experiments at 32–100 kbar the equation gives {pd_.min():.0f}–{pd_.max():.0f} kbar. LithoPT therefore warns when the result is above 15 kbar.
"""
    open(os.path.join(t.HERE, "EQUATION_DISCOVERY.md"), "w", encoding="utf8", newline="\n").write(md)
