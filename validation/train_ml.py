"""Trains the two neural-network ensembles of LithoPT (clinopyroxene + melt, clinopyroxene only) and writes ../lithopt-ml.js.
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>

Data: published experiments at or below 30 kbar compiled by Neave & Putirka (2017), Wang et al. (2021), Jorgenson et al. (2022), Wieser et al. (2023) and Petrelli et al. (2020),
read from _experiments.json (make_domains.py) and _extra.json (make_extra.py), which are not redistributed. All errors come from predictions of studies that
were left out of training as a whole. Also writes _ml_oof.json for compare_ml.js.   Usage: python validation/train_ml.py
"""
import os
for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"): os.environ[k] = "1"
os.environ["PYTHONWARNINGS"] = "ignore"
import json
import re
import unicodedata
import numpy as np
from joblib import Parallel, delayed
from scipy.optimize import nnls
from sklearn.neural_network import MLPRegressor

HERE = os.path.dirname(os.path.abspath(__file__))
OX = {"SiO2": (60.084, 1), "TiO2": (79.866, 1), "Al2O3": (101.961, 2), "FeOt": (71.844, 1), "MnO": (70.937, 1), "MgO": (40.304, 1),
      "CaO": (56.077, 1), "Na2O": (61.979, 2), "K2O": (94.196, 2), "Cr2O3": (151.99, 2)}
CPX, LIQ = [o for o in OX if o != "K2O"], list(OX)
FOLDS, NETS, HIDDEN, ALPHA, FLOOR = 8, 5, (24, 12), 4.0, (0.5, 10.0)


# one name per study: the compilations use several, and one lists the runs of Whitaker et al. (2007) as 2007, 2008, ... 2027
ALIAS = {"Berndt2005": "Berndt, J., Koepke, J., Holtz, F. (2005)", "Botcharnikov2008": "Botcharnikov, R.E., Almeev, R.R., Koepke, J., Holtz, F. (2008)",
         "Villiger2007": "Villiger, S., Ulmer, P., Muntener, O. (2007)", "Whitaker2007": "Whitaker, M.L., Nekvasil, H., Lindsley, D.H., Difrancesco, N.J. (2007)",
         "Whitaker2008": "Whitaker, M.L., Nekvasil, H., Lindsley, D.H., McCurry M. (2008)",
         "Thy2006": "Thy, P. (2006)", "ToplisCarroll1995": "Toplis, M.J., Carroll, M.C. (1995)", "Villiger, S., Ulmer, P., Muntener, O., and Thompson, A.B. (2007)": "Villiger, S., Ulmer, P., Muntener, O. (2007)",
         "Mèntener, O., Kelemen, P.B., Grove, T.L. (2001)": "Müntener, O., Kelemen, P.B., Grove, T.L. (2001)", "Patino-Douce, A.E., Beard, J.S> (1995)": "Patino-Douce, A.E., Beard, J.S (1995)",
         # names in the table of Jorgenson et al. (2022)
         "Berndt et al (2005)": "Berndt, J., Koepke, J., Holtz, F. (2005)", "Blatter, D.L., Carmichael, I.S.E. (2001)": "Blatter, D.W., Carmichael, I.S.E. (2001)",
         "Botcharnikov et al (2008a)": "Botcharnikov, R.E., Almeev, R.R., Koepke, J., Holtz, F. (2008)", "Conte et al (2009)": "Conte, A.M., Dolfi, D., Gaeta, M., Misiti, V., Mollo, S., and Perinelli, C. (2009)",
         "Feig (2006)": "Feig, S.T., Koepke, J., Snow, J.E. (2006)", "Feig (2010)": "Feig2010", "Freda et al  (1997)": "Freda et al., (2008)",
         "Gaetani, G.A., Kent, A.J.R., Grove, T.L., Hutcheon, I.D., and Stolper, E.M. (2003)": "Gaetani, G.A., Grove, T.L. (1998)",
         "Grove, T.L., Elkins-Tanton, L.T., Parman, S.W., Chatterjee, N., Muntener, O., Gaetani, G.A. (2003)": "Grove, T.L., Elkins-Tanton, L.T., Parman, S.W., Chatterjee, N., Mèntener, O., Gaetani, G.A. (2003)",
         "Kogi, R., Muntener, O., Ulmer, P., Ottolini, L. (2005)": "Kogi, R., Mèntener, O., Ulmer, P., Ottolini, L. (2005)", "Muntener, O., Kelemen, P.B., Grove, T.L. (2001)": "Müntener, O., Kelemen, P.B., Grove, T.L. (2001)",
         "Patino-Douce, A.E. (1995)": "Pati_o-Douce, A.E. (1995)", "Pichavant, M., Mysen, B.O., MacDold, R. (2002)": "Pichavant, M., Mysen, B.O., MacDonald, R. (2002)", "Scaillet, B., MacDold, R. (2003)": "Scaillet, B., MacDonald, R. (2003)",
         "Skjerlie, K.P., Patino Douce, A.E. (2002)": "Skjerlie, K.P., Pati_o Douce, A.E. (2002)", "Takagi, D., Sato, H., and kagawa, N. (2005)": "Takagi, D., Sato, H., and Nakagawa, N. (2005)",
         "Takahahshi, E., kajima, K., Wright, T.L. (1998)": "Takahahshi, E., Nakajima, K., Wright, T.L. (1998)", "Villiger, S., Ulmer, P., and Muntener, O. (2007)": "Villiger, S., Ulmer, P., Muntener, O. (2007)",
         "Thy, P., Lesher, C.E., and Fram, M.S. (2004)": "Thy, P., Lesher, C.E., and Fram, M.S. (1998)"}
# names in the tables of Wieser et al. (2023) and Petrelli et al. (2020); the first words are enough where the wording differs
ALIAS.update({"Mercer, C.N., and Johnston, A.D. (2008)": "Mercer, C.M., and Johnston, A.D. (2008)", "Freda et al. (1997)": "Freda et al., (2008)", "Almeev2013_notinLEPR": "Almeev (2013)", "Andujar2015_notinLEPR": "Andujar (2015)", "Berndt2005_notinLEPR": "Berndt, J., Koepke, J., Holtz, F. (2005)", "Feig2010_notinLEPR": "Feig2010",
              "Husen2016_notinLEPR": "Husen, A., Almeev, R.R., Holtz, F. (2016)", "Kraw2013_notinLEPR": "Krawczynski (2012)", "Melekhova2015_notinLEPR": "Melekhova (2015)", "Nandekar2014_notinLEPR": "Nandedkar (2014)",
              "Nandedkar et al 2014": "Nandedkar (2014)", "Neave2019_notinLEPR": "Neave et al (2019)", "Parat2014_notinLEPR": "Parat (2014)", "Ulmer2018_notinLEPR": "Ulmer (2018)", "Pichavent2007_notinLEPR": "Pichavant (2007)",
              "Blatter et al 2013": "Blatter (2013)", "Medard and Grove (2007)": "Medard, E., Grove, T.L. (2007)", "Mollo et al. (2010)": "Mollo et al (2010)", "Conte et al. (2009)": "Conte, A.M., Dolfi, D., Gaeta, M., Misiti, V., Mollo, S., and Perinelli, C. (2009)"})
WIESER = lambda ref: re.sub(r"^([A-Za-z_]+)((?:19|20)\d\d)_notinLEPR$", r"\1 (\2)", ref)   # Cadoux2014_notinLEPR -> Cadoux (2014)
TABLES = ["wang_calibration", "wang_test", "calibration", "tholeiite_test", "global_test", "jorgenson"]
MAIN = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"]
def short(ref):
    """Study name used so far for a reference that is written differently (with title and DOI, for example)."""
    m = re.match(r"(.*?\((?:19|20)\d\d\))", ref); ref = m.group(1) if m else WIESER(ref); ref = ALIAS.get(ref, ref); key = plain(ref)
    return next((k for k in NAMES if plain(k) == key), ref)


plain = lambda x: re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", x).encode("ascii", "ignore").decode().lower())
NAMES = []   # filled by load() with the names in the first tables
study = lambda ref: ALIAS["Whitaker2007"] if ref.startswith("Whitaker et al.") else ALIAS.get(ref) or short(ref)


ADDED = ("wieser", "petrelli")
tag = lambda e: re.sub("[^a-z0-9]", "", str(e["run"]).lower().split(",")[0])


def mix(e):
    """Main oxides of both phases, each recalculated to 100 %: compilations differ in how they normalise the melt."""
    v = np.array([[e[p].get(o, 0) for o in MAIN] for p in ("Cpx", "Liq")], float); return (100 * v / np.maximum(v.sum(1, keepdims=True), 1e-9)).ravel()


def load(log=None):
    """The training experiments: one row per run. `log` receives (row, reason) for every row left out."""
    raw = json.load(open(os.path.join(HERE, "_experiments.json"), encoding="utf8")); out, arr = [], []; drop = (lambda e, why: log.append((e, why))) if log is not None else (lambda e, why: None)
    NAMES[:] = sorted({ALIAS.get(e["ref"], e["ref"]) for k in TABLES for e in raw[k]})
    rows = [{**e, "ref": study(e["ref"]), "table": k, "first": e["ref"].startswith("Whitaker et al.")} for k in TABLES for e in raw[k]]
    extra = os.path.join(HERE, "_extra.json"); blind = [mix(e) for e in json.load(open(os.path.join(HERE, "_blind.json")))]
    if os.path.exists(extra): rows += [{**e, "ref": study(e["ref"]), "table": k, "first": False} for k, x in json.load(open(extra)).items() for e in x]
    comp = []
    name = lambda e: e["run"].strip().lower()
    # where copies of a run differ, the first one below is kept: the series with the correct FeO for Whitaker et al. (2007), then the later compilation
    for e in sorted(rows, key=lambda e: not e.pop("first")):
        c, l = e["Cpx"], e["Liq"]
        if 0 < l.get("SiO2", 0) <= 30: drop(e, "melt SiO2 below 30 wt% (carbonate-rich or misprinted)"); continue
        if not (l.get("SiO2", 0) > 0 and c.get("SiO2", 0) > 30 and c.get("MgO", 0) > 0 and e["T_C"] > 0 and e["ref"]): drop(e, "analysis incomplete"); continue
        if e["ref"] == "Medard, E., Grove, T.L. (2007)": drop(e, "the same run is listed under Krawczynski (2012)"); continue
        if e["ref"] == "Mollo et al (2010)": drop(e, "cooling-rate experiments, not made to reach equilibrium"); continue
        if "npublished" in e["ref"]: drop(e, "unpublished, no source to cite"); continue
        old = e["table"] not in ("jorgenson", *ADDED)
        if old and e["ref"].startswith(("Berndt, J., Holtz", "Dann, J.C.")) or e["table"] == "petrelli" and e["ref"].startswith(("Berndt, J., Holtz", "Dann, J.C.")): drop(e, "P and T belong to other runs of the study in this table (inferred: " + ("Wieser et al. (2023) and Jorgenson et al. (2022) agree on another order" if e["ref"].startswith("Berndt") else "Jorgenson et al. (2022) gives another order") + ", in which melt MgO rises with T)"); continue
        if e["table"] == "calibration" and e["ref"].startswith("Putirka, K., Johnson") and e["run"] == "MA-10": drop(e, "analyses of run A-9 under the name MA-10"); continue
        if e["table"] == "jorgenson" and e["ref"].startswith("Berndt, J., Koepke") and e["run"].startswith("127"): drop(e, "T of 1050 C is a misprint of 1150 C"); continue
        if e["ref"].startswith("Conte") and e["run"] == "PC106" and e["P_kbar"] == 9.7: drop(e, "repeat of a run already listed"); continue
        if e["table"] in ADDED:
            if e["ref"] in ("Marxer (2022)", "Nakatani (2022)") or min(np.abs(mix(e) - b).mean() for b in blind) < 0.1: drop(e, "kept for the blind test"); continue
            m = mix(e); k = next((k for k in range(len(out)) if np.abs(comp[k] - m).mean() < 0.1 or out[k]["ref"] == e["ref"] and tag(e) and tag(e) == tag(out[k]) and abs(out[k]["T_C"] - e["T_C"]) <= 6), None)
            if k is not None: drop({**e, "kept": k, "maxdiff": 0}, "repeat of a run already listed"); continue
        if not 0 <= e["P_kbar"] <= 30: drop(e, "above 30 kbar"); continue
        if e["ref"].startswith("Whitaker") and l["Al2O3"] == l["FeOt"]: drop(e, "melt FeO is a copy of Al2O3 in the source table"); continue
        if c["CaO"] + c["Na2O"] < 2: drop(e, "not clinopyroxene (CaO + Na2O below 2 wt%)"); continue
        v = np.array([p[o] for p in (c, l) for o in MAIN]); same = None
        for k in range(len(out)):   # same study, P and T, and the same clinopyroxene or the same pair apart from up to two oxides
            if out[k]["ref"] == e["ref"] and abs(out[k]["P_kbar"] - e["P_kbar"]) <= 0.1 and abs(out[k]["T_C"] - e["T_C"]) <= 1:
                d = np.abs(arr[k] - v)
                if e["table"] == "jorgenson" and name(e) and name(e) == name(out[k]): same = k; break
                if d.max() <= 0.02 or (out[k]["table"] != e["table"] or not e["run"]) and ((d[:7] <= 0.02).all() or (d <= 0.15).sum() >= 12): same = k; break
        if same is not None: drop({**e, "kept": same, "maxdiff": float(d.max()), "oxide": ("Cpx ", "Melt ")[int(d.argmax()) // 7] + MAIN[int(d.argmax()) % 7]}, "repeat of a run already listed"); continue
        out.append(e); arr.append(v); comp.append(mix(e))
    return out


def cations(d, oxides):
    v = np.array([d.get(o, 0) / OX[o][0] * OX[o][1] for o in oxides]); return v / v.sum()


def fold_of(g, seed=0):
    r, n, f = np.random.RandomState(seed), np.zeros(FOLDS), {}
    for s in sorted(r.permutation(np.unique(g)), key=lambda s: -(g == s).sum()): f[s] = int(np.argmin(n)); n[f[s]] += (g == s).sum()
    return np.array([f[s] for s in g])


def net(X, Y, seed):
    return MLPRegressor(HIDDEN, activation="tanh", alpha=ALPHA, solver="lbfgs", max_iter=250, random_state=seed).fit((X - X.mean(0)) / X.std(0), (Y - Y.mean(0)) / Y.std(0))


def held_out(X, Y, f, k, seed):
    a, b = f != k, f == k
    return net(X[a], Y[a], seed).predict((X[b] - X[a].mean(0)) / X[a].std(0)) * Y[a].std(0) + Y[a].mean(0)


def design(m, s, j, d): return np.c_[np.ones(len(m)), s[:, j], np.clip(m[:, 0], 0, None) * (j == 0), d]


def r(a, n=6): return [r(x, n) for x in a] if hasattr(a, "__len__") else float(f"{float(a):.{n}g}")


def train(X, Y, g):
    """Returns (model for the app, predictions for left-out studies, networks trained on everything)."""
    u, f = np.unique(g), fold_of(g)
    R = Parallel(8)([delayed(held_out)(X, Y, f, k, i) for k in range(FOLDS) for i in range(NETS)] + [delayed(net)(X, Y, i) for i in range(NETS)])
    O, nets = np.zeros((NETS, len(X), 2)), R[FOLDS * NETS:]
    for k in range(FOLDS):
        for i in range(NETS): O[i, f == k] = R[k * NETS + i]
    m, s = O.mean(0), O.std(0); err = np.abs(m - Y); e = m - Y

    # interval half-width = quantile * max(floor, a + b * spread of networks + c * P + d * distance from the training data); coverage tested on studies not used to set it
    mean, C = X.mean(0), np.cov(X.T); prec = np.linalg.inv(0.95 * C + 0.05 * np.diag(np.diag(C)))
    d2 = np.einsum("ij,jk,ik->i", X - mean, prec, X - mean)
    rng, coef, quant, cover = np.random.RandomState(0), [], [], []
    for j in (0, 1):
        F = design(m, s, j, np.sqrt(d2)); fit = lambda i: nnls(F[i], err[i, j])[0]; width = lambda b: np.maximum(F @ b, FLOOR[j])
        cov = []
        for _ in range(100):
            half = set(rng.permutation(u)[:len(u) // 2]); i = np.array([x in half for x in g]); w = width(fit(i))
            cov.append([(err[~i, j] <= np.quantile(err[i, j] / w[i], q) * w[~i]).mean() for q in (0.68, 0.90)])
        b = fit(np.ones(len(X), bool)); coef.append(b.tolist()); quant.append(np.quantile(err[:, j] / width(b), [0.68, 0.90]).tolist()); cover.append(np.mean(cov, 0).tolist())

    model = {"n": len(X), "studies": len(u), "Pmax": 30, "x": [r(X.mean(0), 8), r(X.std(0), 8)], "y": [r(Y.mean(0), 8), r(Y.std(0), 8)],
             "nets": [[[r(w.T), r(b)] for w, b in zip(n.coefs_, n.intercepts_)] for n in nets], "floor": FLOOR, "scale": r(coef), "q": r(quant), "coverage": r(cover, 3),
             "prec": r(prec, 8), "d2": r(np.quantile(d2, [0.95, 0.99])), "rmse": r(np.sqrt((e ** 2).mean(0)), 3), "medianError": r(np.median(np.abs(e), 0), 3)}
    return model, m, nets


def reference(X, Y, nets):
    """Values for the test: scikit-learn against the JavaScript forward pass, for random inputs (not experiments)."""
    Z = np.random.RandomState(1).normal(0, 1, (15, X.shape[1])); q = np.mean([n.predict(Z) for n in nets], 0) * Y.std(0) + Y.mean(0)
    return [{"x": r(X.mean(0) + z * X.std(0), 12), "P_kbar": float(p), "T_C": float(t)} for z, (p, t) in zip(Z, q)]


if __name__ == "__main__":
    D = load(); C, L = [np.array([cations(e[p], ox) for e in D]) for p, ox in (("Cpx", CPX), ("Liq", LIQ))]
    Y = np.array([[e["P_kbar"], e["T_C"]] for e in D]); g = np.array([e["ref"] for e in D]); XP = np.c_[C, L]
    pair, mp, np_ = train(XP, Y, g); only, mo, no_ = train(C, Y, g)
    model = {**pair, "cpx": CPX, "liq": LIQ, "oxides": {k: list(v) for k, v in OX.items()}, "only": only}
    js = open(os.path.join(HERE, "ml_template.js"), encoding="utf8").read().replace("/*MODEL*/", json.dumps(model, separators=(",", ":")))
    open(os.path.join(HERE, "..", "lithopt-ml.js"), "w", encoding="utf8", newline="\n").write(js)
    json.dump([{**x, "net": p.tolist(), "only": o.tolist()} for x, p, o in zip(D, mp, mo)], open(os.path.join(HERE, "_ml_oof.json"), "w"))
    json.dump({"pair": reference(XP, Y, np_), "only": reference(C, Y, no_)}, open(os.path.join(HERE, "..", "test", "ml_reference.json"), "w"))
    for m in (pair, only): print({k: m[k] for k in ("n", "studies", "rmse", "medianError", "coverage", "scale", "q", "d2")})
