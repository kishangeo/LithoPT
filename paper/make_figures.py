"""Figures 1 and 3 to 6 of the LithoPT paper, drawn from paper/results.json (written by paper/evaluate.js).
Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>.  Usage: python paper/make_figures.py [output folder; default paper/figures]"""
import json, os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

H = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(H, "results.json"), encoding="utf8"))
F = sys.argv[1] if len(sys.argv) > 1 else os.path.join(H, "figures")
os.makedirs(F, exist_ok=True)
plt.rcParams.update({"font.family": "Times New Roman", "mathtext.fontset": "stix", "font.size": 9, "axes.spines.top": False, "axes.spines.right": False, "savefig.dpi": 600, "pdf.fonttype": 42})
C = {"inside": "#0b6468", "marginal": "#c98a1b", "outside": "#b23b3b", "grey": "#8a8a85"}
META = {"Author": "Kishan Tiwari", "Software": None}


def save(fig, name):
    fig.savefig(os.path.join(F, name), bbox_inches="tight", metadata=META)
    fig.savefig(os.path.join(F, name[:-4] + ".pdf"), bbox_inches="tight", metadata={"Author": "kishan tiwari", "Title": "", "Creator": "", "Producer": ""})  # vector copy for submission
    plt.close(fig)


# ---- Fig. 1: architecture
fig, ax = plt.subplots(figsize=(7, 3.6)); ax.set_xlim(0, 10); ax.set_ylim(0, 5.2); ax.axis("off")
def box(x, y, w, h, title, lines, fc="#ffffff"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.03,rounding_size=0.08", fc=fc, ec="#333333", lw=0.9))
    ax.text(x + w / 2, y + h - 0.28, title, ha="center", va="center", weight="bold", fontsize=9)
    ax.text(x + w / 2, y + (h - 0.5) / 2, "\n".join(lines), ha="center", va="center", fontsize=7.6, linespacing=1.35)
def arrow(x0, y0, x1, y1):
    ax.annotate("", (x1, y1), (x0, y0), arrowprops=dict(arrowstyle="-|>", lw=0.9, color="#333333"))
box(0.1, 3.3, 2.6, 1.8, "Input", ["oxide wt% per phase (form)", "CSV, TXT, XLSX tables", "state link or JSON file"])
box(3.4, 0.3, 3.3, 4.8, "Engine (lithopt-core.js)", ["formulae, Fe$^{3+}$, components", "equation registry (%d equations)" % R["nEquations"], "equilibrium tests", "calibration-domain distance", "bracketed coupled solver", "Monte Carlo propagation", "model ensemble"], fc="#eef4f3")
box(7.4, 2.9, 2.5, 2.2, "Browser interface", ["results, advisor, P–T plot", "interpretation report", "PNG / SVG / CSV / JSON", "offline (service worker)"])
box(7.4, 0.3, 2.5, 2.1, "Node.js", ["unit tests (paper", "worked examples)", "fuzzing, cross-check", "evaluation scripts"])
box(0.1, 0.3, 2.6, 2.2, "Domain summaries", ["means, precision matrices,", "$D^2$ percentiles of", "calibration datasets", "(lithopt-domains.js)"])
arrow(2.7, 4.3, 3.4, 4.3); arrow(6.7, 4.3, 7.4, 4.3); arrow(6.7, 1.4, 7.4, 1.4); arrow(2.7, 1.4, 3.4, 1.4)
save(fig, "fig1_architecture.png")

# ---- Fig. 3: calibration-domain distance against barometer error
D = R["domain"]; pts = np.array(D["global_test"]["points"]); d2, res = pts[:, 0], pts[:, 1]
grp = np.where(d2 <= D["p95"], "inside", np.where(d2 <= D["p99"], "marginal", "outside"))
fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 3.1), gridspec_kw={"width_ratios": [1.5, 1]})
for g in ("inside", "marginal", "outside"):
    m = grp == g
    a.scatter(d2[m], np.abs(res[m]), s=5, color=C[g], alpha=0.55, lw=0, label="%s (n = %d)" % (g, m.sum()))
a.axvline(D["p95"], color="#333333", lw=0.7, ls="--"); a.axvline(D["p99"], color="#333333", lw=0.7, ls=":")
a.set_xscale("log"); a.set_xlabel("Calibration-domain distance $D^2$"); a.set_ylabel("|P residual| (kbar)"); a.legend(frameon=True, facecolor="white", edgecolor="none", framealpha=0.95, fontsize=7.5, loc="upper right", bbox_to_anchor=(1, 0.86))
a.text(0.02, 1.03, "(a)", transform=a.transAxes, weight="bold")
sets = [("calibration", D["calibration"]["groups"]), ("global test", D["global_test"]["groups"]), ("tholeiite test", D["tholeiite_test"]["groups"])]
x = np.arange(len(sets)); w = 0.26
for i, g in enumerate(("inside", "marginal", "outside")):
    v = [s[1][g]["rmse"] for s in sets]
    bars = b.bar(x + (i - 1) * w, v, w, color=C[g])
    for xx, s, vv in zip(x, sets, v):
        b.text(xx + (i - 1) * w, vv + 0.15, str(s[1][g]["n"]), ha="center", fontsize=6.3, color="#444444")
b.set_xticks(x); b.set_xticklabels([s[0] for s in sets], fontsize=8); b.set_ylabel("RMSE of P (kbar)")
b.text(0.02, 1.03, "(b)", transform=b.transAxes, weight="bold")
fig.tight_layout(); save(fig, "fig3_domain.png")

# ---- Fig. 4: second calibration (clinopyroxene only), Wang et al. (2021), on the authors' own test experiments
Wg = R["domainWang"]
fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 3.0))
sets = [("calibration", Wg["calibration"]), ("test", Wg["test"]), ("test, P ≤ 12 kbar", Wg["test_stated_P"])]
x = np.arange(len(sets)); w = 0.26
for ax, key, lab, off in ((a, "groups", "RMSE of P (kbar)", 0.07), (b, "groupsT", "RMSE of T (°C)", 2.0)):
    for i_, g in enumerate(("inside", "marginal", "outside")):
        v = [s_[1][key][g]["rmse"] for s_ in sets]
        ax.bar(x + (i_ - 1) * w, v, w, color=C[g], label=g)
        for xx, s_, vv in zip(x, sets, v):
            ax.text(xx + (i_ - 1) * w, vv + off, str(s_[1][key][g]["n"]), ha="center", fontsize=6.3, color="#444444")
    ax.set_xticks(x); ax.set_xticklabels([s_[0] for s_ in sets], fontsize=8); ax.set_ylabel(lab)
a.legend(frameon=False, fontsize=7.5, loc="upper left"); a.text(0.02, 1.03, "(a)", transform=a.transAxes, weight="bold"); b.text(0.02, 1.03, "(b)", transform=b.transAxes, weight="bold")
fig.tight_layout(); save(fig, "fig4_domain_cpx.png")

# ---- Fig. 5: correlated uncertainty for a metapelite
pe = R["pelite"]; e = np.array(pe["ellipse"])
fig, ax = plt.subplots(figsize=(3.6, 3.2))
ax.scatter(e[:, 0], e[:, 1], s=4, color=C["inside"], alpha=0.4, lw=0)
ax.errorbar(pe["T_C"], pe["P_kbar"], xerr=pe["sdT_cal"], yerr=pe["sdP_cal"], color="#333333", lw=0.8, capsize=2, fmt="o", ms=3.5, mfc="white")
ax.set_xlabel("T (°C)"); ax.set_ylabel("P (kbar)"); ax.set_ylim(7.4, None)
ax.text(0.96, 0.08, "analytical: ±%.0f °C, ±%.2f kbar, ρ = %.2f" % (pe["sdT"], pe["sdP"], pe["rho"]), transform=ax.transAxes, fontsize=7.3, ha="right")
ax.text(0.96, 0.02, "with calibration: ±%.0f °C, ±%.1f kbar, ρ = %.2f" % (pe["sdT_cal"], pe["sdP_cal"], pe["rho_cal"]), transform=ax.transAxes, fontsize=7.3, ha="right")
fig.tight_layout(); save(fig, "fig5_pelite.png")

# ---- Fig. 6: model-choice uncertainty
E_ = R["ensemble"]; pr = E_["pairs"]
fig, ax = plt.subplots(figsize=(3.8, 3.2))
ax.scatter([p["rmseT"] for p in pr], [p["rmseP"] for p in pr], s=16, color=C["grey"], lw=0, label="single pair (n = %d)" % len(pr))
ax.scatter(E_["ensembleMedian"]["rmseT"], E_["ensembleMedian"]["rmseP"], s=55, marker="D", color=C["outside"], label="ensemble median, all")
ax.scatter(E_["ensembleMedianNotOutsideDomain"]["rmseT"], E_["ensembleMedianNotOutsideDomain"]["rmseP"], s=55, marker="D", color=C["inside"], label="ensemble median, not outside domain")
ax.set_xlabel("RMSE of T (°C)"); ax.set_ylabel("RMSE of P (kbar)"); ax.legend(frameon=False, fontsize=7.2, loc="lower right"); ax.set_ylim(2.8, 6.6)
fig.tight_layout(); save(fig, "fig6_ensemble.png")
print("figures written to", F)
