"""Reads the added compilations into _extra.json (private, not redistributed), one row per run.
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>

Sources: ArcPL_Dec2022.xlsx of Wieser et al. (2023), sheet Cpx-Liq (no licence stated: private use only);
         Petrelli et al. (2020), global data set, https://doi.org/10.5281/zenodo.3972790 (CC-BY-4.0).
Usage: python validation/make_extra.py <folder of Wieser> <folder of Petrelli>
"""
import json, os, re, sys
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
OX = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "Cr2O3"]


def wieser(folder):
    d = pd.read_excel(os.path.join(folder, "ArcPL_Dec2022.xlsx"), sheet_name="Cpx-Liq"); col = [f"{o}_{p}" for p in ("Cpx", "Liq") for o in OX]
    d[col] = d[col].fillna(0); out = []
    for (ref, run, P, T), q in d.groupby(["Citation_x", d.Experiment.astype(str), "P_kbar_x", "T_K_x"], sort=False):   # analyses of one run are averaged
        m = q[col].mean(); out.append({"ref": ref, "run": run, "P_kbar": float(P), "T_C": float(T) - 273.15, "analyses": len(q), "Cpx": {o: float(m[f"{o}_Cpx"]) for o in OX}, "Liq": {**{o: float(m[f"{o}_Liq"]) for o in OX}, "H2O": float(q.H2O_Liq.fillna(0).mean())}})
    return out


def petrelli(folder):
    out = []
    for f in ("TrainValidation", "Test"):
        d = pd.read_excel(os.path.join(folder, f"GlobalDataset_Final_rev9_{f}.xlsx"), header=1); d.columns = [str(c).strip() for c in d.columns]
        x = lambda r, k: 0.0 if pd.isna(v := pd.to_numeric(r.get(k), errors="coerce")) else float(v)
        for _, r in d.iterrows():
            if not x(r, "T_K"): continue
            m = re.match(r"(.*?\(?(?:19|20)\d\d\)?)(.*)", str(r["Sample_ID"])); ref, run = m.groups() if m else (str(r["Sample_ID"]), "")
            out.append({"ref": ref.strip() + (")" if "(" in ref and ")" not in ref else ""), "run": run.strip(" -_)"), "P_kbar": 10 * x(r, "P_GPa"), "T_C": x(r, "T_K") - 273.15, "Cpx": {o: x(r, o + ".1") for o in OX}, "Liq": {**{o: x(r, o) for o in OX}, "H2O": x(r, "H2O")}})
    return out


if __name__ == "__main__":
    E = {"wieser": wieser(sys.argv[1]), "petrelli": petrelli(sys.argv[2])}; json.dump(E, open(os.path.join(HERE, "_extra.json"), "w")); print({k: len(v) for k, v in E.items()})
