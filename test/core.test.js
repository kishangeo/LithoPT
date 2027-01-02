// Unit tests for lithopt-core.js. Run: node test/core.test.js
// Reference values were computed independently (hand-coded from the original papers) and are
// hard-coded here; other checks write the printed equation out in full.
// Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>
const assert = require("assert");
const L = require("../lithopt-core.js");

let passed = 0;
const close = (a, b, rel = 1e-9, msg = "") => {
  assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);
  passed++;
};
const T = (id, trace, P = 0) => L.evaluate(id, L.prepare({ Trace: trace }), { P_kbar: P });

// ---- trace-element thermometers (T in K) ----
close(T("T_Watson2006_TiZrc", { Ti_zrc: 10 }), 1013.9720558882236, 1e-12, "Ti-in-zircon W06");
close(T("T_FerryWatson2007_TiZrc", { Ti_zrc: 10, aTiO2: 0.7, aSiO2: 1 }), 1053.533079807251, 1e-12, "Ti-in-zircon FW07");
close(T("T_Watson2006_ZrRt", { Zr_rt: 100 }), 833.9552238805969, 1e-12, "Zr-in-rutile W06");
close(T("T_FerryWatson2007_ZrRt", { Zr_rt: 100, aSiO2: 1 }), 835.7933579335794, 1e-12, "Zr-in-rutile FW07");
close(T("T_Tomkins2007_alpha", { Zr_rt: 100 }, 10), 842.168458664231, 1e-12, "Tomkins α-qz");
close(T("T_Tomkins2007_beta", { Zr_rt: 100 }, 10), 845.2051048280931, 1e-12, "Tomkins β-qz");
close(T("T_Tomkins2007_coe", { Zr_rt: 100 }, 10), 876.2487539669515, 1e-12, "Tomkins coesite");
close(T("T_Hayden2008_ZrTtn", { Zr_ttn: 300, aTiO2: 1, aSiO2: 1 }, 5), 1018.1934467950697, 1e-12, "Zr-in-titanite");
close(T("T_Henry2005_TiBt", { Ti_bt_apfu: 0.3, XMg_bt: 0.5 }), 934.5689630525533, 1e-12, "Ti-in-biotite");
close(T("T_Thomas2010_TiQz", { Ti_qz: 50, aTiO2: 1 }, 5), 849.7663652479034, 1e-5, "TitaniQ Thomas"); // reference used M(TiO2) = 79.866, M(SiO2) = 60.0843; IUPAC values shift it by 2e-6
close(T("T_Huang2012_TiQz", { Ti_qz: 50 }, 5), 1001.9173975878296, 1e-12, "TitaniQ Huang & Audétat");

// ---- checks against the printed equations (see Papers/) ----
{
  const l10 = Math.log10, t = (id, tr, P) => T(id, tr, P);
  // Ferry & Watson (2007) eq. 14: log Zr = 7.420 − 4530/T − log aSiO2
  close(t("T_FerryWatson2007_ZrRt", { Zr_rt: 100, aSiO2: 0.7 }), 4530 / (7.420 - l10(0.7) - 2), 1e-12, "FW07 Zr-in-rutile activity term");
  // Tomkins et al. (2007) eq. 8, printed with −273: T(°C) at 10 kbar, 100 ppm
  close(t("T_Tomkins2007_alpha", { Zr_rt: 100 }, 10) - 273.15, (83.9 + 4.10) / (0.1428 - 0.0083144 * Math.log(100)) - 273, 1e-12, "Tomkins printed form");
}
// Koziol & Newton (1988) eq. 5a: pure end-members give P(bar) = 22.80 T(°C) − 1093
{
  const s = L.prepare({ Grt: { SiO2: 38.4, Al2O3: 21.8, CaO: 37.3 }, Pl: { SiO2: 43.2, Al2O3: 36.7, CaO: 20.1 } });
  const P = L.evaluate("P_Koziol1988_GASP", s, { T_K: 923.15 }) * 1000;
  close(P, 22.80 * 650 - 1093, 5e-4, "GASP end-member line");
}
// Brey & Köhler (1990) Na-partitioning thermometer
{
  const s = L.prepare({ Cpx: { SiO2: 52.4, Al2O3: 4.1, FeOt: 3.1, MgO: 16.2, CaO: 20.3, Na2O: 1.2 }, Opx: { SiO2: 56.8, Al2O3: 0.9, FeOt: 6.1, MgO: 34.1, CaO: 0.85, Na2O: 0.12 } });
  const D = s.Opx.cat.Na / s.Cpx.cat.Na;
  close(L.evaluate("T_Brey1990_Na", s, { P_kbar: 30 }), (35000 + 61.5 * 30) / (Math.log(D) ** 2 + 19.8), 1e-12, "Brey & Köhler T_Na");
}
// Brey & Köhler (1990) eq. 9 (T_BKN) and Table 3 (P_BKN), written out here from the paper
{
  const smp = { Cpx: { SiO2: 52.4, TiO2: 0.35, Al2O3: 4.1, Cr2O3: 0.9, FeOt: 3.1, MnO: 0.09, MgO: 16.2, CaO: 20.3, Na2O: 1.2 },
    Opx: { SiO2: 56.8, TiO2: 0.08, Al2O3: 0.9, Cr2O3: 0.3, FeOt: 6.1, MnO: 0.13, MgO: 34.1, CaO: 0.85, Na2O: 0.12 },
    Grt: { SiO2: 41.9, TiO2: 0.1, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1, Na2O: 0.03 } };
  const s = L.prepare(smp), c = s.Cpx.cat, o = s.Opx.cat, g = s.Grt.cat;
  const KD = (1 - c.Ca / (1 - c.Na)) / (1 - o.Ca / (1 - o.Na));
  close(L.evaluate("T_Brey1990", s, { P_kbar: 30 }), (23664 + (24.9 + 126.3 * c.Fe / (c.Fe + c.Mg)) * 30) / (13.38 + Math.log(KD) ** 2 + 11.59 * o.Fe / (o.Fe + o.Mg)), 1e-12, "T_BKN eq. 9");
  const T = 1373.15, jd = o.Na - o.Cr - 2 * o.Ti, xAlTS = jd < 0 ? (o.Al + jd) / 2 : (o.Al - jd) / 2;
  const m1 = 1 - (o.Al + o.Na - o.Cr - 2 * o.Ti) / 2 - o.Cr - o.Ti, m2 = 1 - o.Ca - o.Na - o.Mn, xmf = o.Mg / (o.Mg + o.Fe);
  const gs = g.Ca + g.Mg + g.Fe + g.Mn, ca = g.Ca / gs, fe = g.Fe / gs, al = g.Al / (g.Al + g.Cr), cr = g.Cr / (g.Al + g.Cr);
  const C1 = -8.3143 * T * Math.log(((1 - ca) ** 3 * al ** 2) / (m1 * m2 ** 2 * xAlTS)) - 5510 + 88.91 * T - 19 * T ** 1.2 + 3 * ca ** 2 * 82458
    + m1 * xmf * m1 * (1 - xmf) * (80942 - 46.7 * T) - 3 * fe * ca * 17793 - ca * cr * (1.164e6 - 420.4 * T) - fe * cr * (-1.25e6 + 565 * T);
  const C2 = -0.832 - 8.78e-5 * (T - 298) + 3 * ca ** 2 * 3.305 - ca * cr * 13.45 + fe * cr * 10.5, C3 = 16.6e-4;
  close(L.evaluate("P_Brey1990", s, { T_K: T }), (-C2 - Math.sqrt(C2 ** 2 + 4 * C3 * C1 / 1000)) / (2 * C3), 1e-12, "P_BKN Table 3");
}

// ---- Droop (1987): synthetic garnet Alm60 Prp20 Grs15 Adr5 with known Fe3+ = 0.10 apfu ----
{
  const em = { Alm: [0.60, { FeO: 3, Al2O3: 1, SiO2: 3 }], Prp: [0.20, { MgO: 3, Al2O3: 1, SiO2: 3 }],
    Grs: [0.15, { CaO: 3, Al2O3: 1, SiO2: 3 }], Adr: [0.05, { CaO: 3, Fe2O3: 1, SiO2: 3 }] };
  const A = L.ATOMIC_WEIGHT, mw = { FeO: L.OX.FeOt.mw, Fe2O3: 2 * A.Fe + 3 * A.O, Al2O3: L.OX.Al2O3.mw, SiO2: L.OX.SiO2.mw, MgO: L.OX.MgO.mw, CaO: L.OX.CaO.mw };
  const wt = {};
  for (const [x, ox] of Object.values(em)) for (const o in ox) wt[o] = (wt[o] || 0) + x * ox[o] * mw[o];
  const comp = { SiO2: wt.SiO2, Al2O3: wt.Al2O3, MgO: wt.MgO, CaO: wt.CaO, FeOt: wt.FeO + wt.Fe2O3 * (2 * mw.FeO) / mw.Fe2O3 };
  const r = L.droopRecalc(comp, 12, 8);
  close(r.cat.Fe3, 0.10, 1e-3, "Droop Fe3+");
  close(r.cat.Fe2, 1.80, 1e-3, "Droop Fe2+");
  close(r.cat.Si, 3.0, 1e-9, "Droop Si");
}

// ---- metamorphic equations, closed-form checks on a pelite ----
const pelite = {
  Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, Cr2O3: 0.02, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5, Na2O: 0.03, K2O: 0.01 },
  Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, CaO: 0.08, Na2O: 0.25, K2O: 9.4 },
  Pl: { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 }
};
{
  const s = L.prepare(pelite);
  const K = (s.Grt.XPrp / s.Grt.XAlm) / (s.Bt.XMg / (1 - s.Bt.XMg));
  close(L.evaluate("T_FerrySpear1978", s, { P_kbar: 6 }), (2089 + 9.56 * 6) / (0.782 - Math.log(K)), 1e-12, "Ferry & Spear");
  const r = L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", s, { Pmin: 0, Pmax: 20 });
  assert.ok(r.converged); passed++;
  close(L.evaluate("P_Koziol1988_GASP", s, { T_K: r.T_K }), r.P_kbar, 1e-6, "solver self-consistency");
}

// ---- alkaline melts: Masotta et al. (2013) experiment MB-22 passes their own K_D test (eq. 35alk), not the basaltic range ----
{
  const s = L.prepare({ Liq: { SiO2: 58, Al2O3: 20, FeOt: 3, MgO: 0.5, CaO: 1.5, Na2O: 9, K2O: 6 }, Cpx: { SiO2: 50, TiO2: 0.8, Al2O3: 3, FeOt: 12, MgO: 10, CaO: 22, Na2O: 1.5 } });
  const names = L.equilibriumTests(s, { T_K: 1127 }).map((t) => t.name);
  assert.ok(names.some((n) => /Masotta/.test(n)) && !names.some((n) => /^Cpx–liq K_D.*Putirka/.test(n))); passed++;
  const t = L.equilibriumTests(s, { T_K: 1127 }).find((x) => /Masotta/.test(x.name)), na = s.Liq.p.Na / (s.Liq.p.Na + s.Liq.p.K);
  close((t.lo + t.hi) / 2, Math.exp(1.735 - 3056 / 1127 - 1.668 * na), 0.01, "eq. 35alk");
}

// ---- solver: every intersection is found, a jump is not one, and a pair on which fixed-point iteration fails is solved ----
{
  const s = L.prepare(pelite), solve = (fP, o) => L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", s, Object.assign({ Pmax: 20, fT: (_, P) => 1000 + P, fP: (_, T) => fP(T - 1000) }, o));
  const two = solve((P) => P + (P - 3.1) * (P - 12.7)); // g(P) = (P − 3.1)(P − 12.7)
  assert.strictEqual(two.roots.length, 2); passed++;
  close(two.P_kbar, 3.1, 1e-6, "first root"); close(two.roots[1].P_kbar, 12.7, 1e-6, "second root");
  assert.strictEqual(solve((P) => P + (P - 3.1) * (P - 12.7), { firstOnly: true }).roots.length, 1); passed++;
  assert.strictEqual(solve((P) => (P < 7.3 ? P + 5 : P - 5)).converged, false); passed++; // discontinuity
  const a = L.prepare({ Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 } });
  const q = L.solvePT("T_Ridolfi2012", "P_Anderson1995", a), g = L.intersectionGeometry("T_Ridolfi2012", "P_Anderson1995", a, q);
  assert.ok(Math.abs(g.dTdP * g.dPdT) > 1 && g.condition === "well-conditioned"); passed++;
  close(L.evaluate("P_Anderson1995", a, { T_K: q.T_K }), q.P_kbar, 1e-4, "solver where iteration diverges");
}

// ---- Monte Carlo: seeded reproducibility and positive spread ----
{
  const a = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", pelite, { N: 200, seed: 7, Pmax: 20 });
  const b = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", pelite, { N: 200, seed: 7, Pmax: 20 });
  assert.strictEqual(a.T_C.mean, b.T_C.mean); passed++;
  assert.ok(a.T_C.sd > 0 && a.P_kbar.sd > 0 && Math.abs(a.rho) <= 1); passed++;
}

// ---- trace-element equations printed in abstracts: Crisp et al. (2023), Kohn (2020), Osborne et al. (2022), Zhang et al. (2020) ----
{
  const l10 = Math.log10, one = { aTiO2: 1, aSiO2: 1 }, f = 1 / (1 + 10 ** -(3.37 - 0.77 * 2)), X = (50 / 47.867) / (50 / 47.867 + (1e6 - 50 * 79.865 / 47.867) / 60.083);
  close(T("T_Crisp2023_TiZrc", { ...one, Ti_zrc: 10, aTiO2: 0.5 }, 20), 4800 / (5.84 - 0.24 - 0.0056 * 8 + l10(0.5) - l10(10 * f)), 1e-12, "Crisp 2023");
  // the abstract says that earlier equations are off by up to 70 °C at low pressure and 300 °C at high pressure (experiments at 1400 °C up to 65 kbar)
  const off = (P, x) => T("T_FerryWatson2007_TiZrc", { ...one, Ti_zrc: x }) - T("T_Crisp2023_TiZrc", { ...one, Ti_zrc: x }, P);
  assert.ok(Math.abs(off(0.001, 935) - 79) < 2 && Math.abs(off(65, 199) + 266) < 3, `Crisp against Ferry & Watson: ${off(0.001, 935)}, ${off(65, 199)}`); passed++;
  close(T("T_Kohn2020_qtz", { ...one, Zr_rt: 100 }, 10), (71360 + 0.378 * 1e4 - 13) / (130.66 - 8.314462618 * Math.log(100)), 1e-12, "Kohn quartz");
  close(T("T_Kohn2020_coe", { ...one, Zr_rt: 100 }, 35), (73910 + 0.247 * 3.5e4 - 13) / (129.65 - 8.314462618 * Math.log(100)), 1e-12, "Kohn coesite");
  close(T("T_Osborne2022_TiQz", { ...one, Ti_qz: 50 }, 10), -(55287 + 26250 - 4030) / (8.314462618 * Math.log(X)), 1e-5, "Osborne 2022");
  close(T("T_Zhang2020_TiQz", { ...one, Ti_qz: 50 }, 2), (1948.4 + 981.4 * 2 ** 0.2) / (5.3226 - l10(50)), 1e-12, "Zhang 2020");
  for (const [id, k] of [["T_Huang2012_TiQz", "aTiO2"], ["T_Watson2006_TiZrc", "aSiO2"], ["T_Tomkins2007_beta", "aSiO2"]]) { assert.match(L.limitWarning(id, L.prepare({ Trace: { ...one, Ti_qz: 50, Zr_rt: 100, Ti_zrc: 10, [k]: 0.5 } })), /no activity term/); passed++; }
  { const bt = (Ti_bt_apfu, P) => L.limitWarning("T_Henry2005_TiBt", L.prepare({ Trace: { Ti_bt_apfu, XMg_bt: 0.5 } }), P, 900);
    assert.equal(bt(0.3, 5), null); assert.match(bt(0.3, 10), /outside 3–6 kbar/); assert.match(bt(0.7, 5), /biotite Ti/); passed += 3; }
  // pressure and SiO2-polymorph checks: only when P is given
  const s = L.prepare({ Trace: { ...one, Ti_qz: 50, Zr_rt: 100 } }), w = (id, P, t) => L.limitWarning(id, s, P, t + 273.15);
  assert.equal(L.limitWarning("T_Thomas2010_TiQz", s), null); assert.equal(w("T_Thomas2010_TiQz", 10, 680), null); passed += 2;
  assert.match(w("T_Thomas2010_TiQz", 2, 510), /outside 5–20 kbar/); assert.match(w("T_Tomkins2007_coe", 10, 600), /quartz is stable/); assert.match(w("T_Kohn2020_qtz", 35, 640), /coesite is stable/); passed += 3;
  assert.match(w("T_Tomkins2007_alpha", 2, 538), /β-quartz/); assert.match(w("T_Tomkins2007_beta", 10, 572), /α-quartz/); assert.match(L.limitWarning("T_Klein2026_Ap", s, 25, 1300), /outside 0–20 kbar/); passed += 3;
}

// ---- amphibole: Ridolfi (2021) choice among the 2012 equations, and temperature limits of barometers ----
{
  const mk = (Al2O3, SiO2) => L.prepare({ Amp: { SiO2, TiO2: 2, Al2O3, FeOt: 12, MnO: 0.2, MgO: 14, CaO: 11.4, Na2O: 2.2, K2O: 0.6 } }), seen = new Set();
  for (let al = 6; al <= 17; al += 0.5) {
    const s = mk(al, 52 - al), [a, b, c, d, e] = ["1a", "1b", "1c", "1d", "1e"].map((k) => L.EQ["P_Ridolfi2012_" + k].fn(s) * 100), v = L.EQ.P_Ridolfi2021.fn(s) * 100, X = (a - e) / a;
    const rules = [[b < 335, b], [b < 399, (b + c) / 2], [c < 415, c], [d < 470, c], [X > 0.22, (c + d) / 2], [d - b > 350, e], [d - b > 210, d], [d - b < 75, c], [X > -0.2, (b + c) / 2], [X > 0.05, (c + d) / 2], [true, a]], i = rules.findIndex((r) => r[0]);
    seen.add(i); assert.ok(Math.abs(v - rules[i][1]) < 1e-9, `Ridolfi 2021, Al2O3 ${al}: rule ${i}`);
  }
  assert.ok(seen.size >= 4, "rules used: " + [...seen]); passed++;
  const s = mk(12, 41), w = (id, t) => L.limitWarning(id, s, 5, t + 273.15);
  assert.equal(w("P_Schmidt1992", 850), null); assert.match(w("P_Schmidt1992", 950), /outside 600–900 °C/); assert.equal(L.limitWarning("P_Schmidt1992", s), null); passed += 3;
  assert.match(w("P_Anderson1995", 850), /600–800 °C/); assert.ok(L.outsideLimits("P_Schmidt1992", s.raw, s, 5, 1250)); assert.ok(!L.outsideLimits("P_Schmidt1992", s.raw, s, 5, 1100)); passed += 3;
  const ap = L.prepare({ Amp: s.raw.Amp, Pl: { SiO2: 45, Al2O3: 35, CaO: 19, Na2O: 0.6 } }); assert.match(L.limitWarning("T_HB1994_A", ap), /X\(An\)/); passed++;
}

// ---- limit status: never "inside" next to a warning, and never empty when a limit was checked ----
{
  const s = L.prepare({ Amp: { SiO2: 42, TiO2: 2, Al2O3: 12, FeOt: 12, MnO: 0.2, MgO: 14, CaO: 11.4, Na2O: 2.2, K2O: 0.6 } });
  for (const e of L.EQUATIONS.filter((x) => x.system === "amp_only")) for (const [P, t] of [[5, 700], [5, 950], [1, 1000], [NaN, NaN]]) {
    const v = L.evaluate(e.id, s, { P_kbar: P, T_K: t + 273.15 }); if (!Number.isFinite(v)) continue;
    const isP = e.kind === "P", w = L.limitWarning(e.id, s, isP ? v : P, isP ? t + 273.15 : v), st = L.limitStatus(e.id, s, v, P, t + 273.15);
    if (w) assert.ok(st && !st.ok && st.why === w, `${e.id}: warning without matching status`); else if (e.limit) assert.ok(st, `${e.id}: limit checked but no status`);
  }
  assert.equal(L.limitStatus("P_Mutch2016", s, 5, NaN, 1223).text, "T outside calibration"); assert.equal(L.limitStatus("P_Medard2022", s, 5, NaN, 950 + 273.15).ok, true); assert.equal(L.limitStatus("P_Ridolfi2012_1a", s, 5, NaN, NaN).text, "P inside calibration"); passed += 3;
}

// ---- two pyroxenes: Mg# limit of Putirka (2008) eqs 37–39, pressure range of Brey & Köhler (1990) ----
{
  const s = (MgO, FeOt) => L.prepare({ Cpx: { SiO2: 52, Al2O3: 2, FeOt, MgO, CaO: 20, Na2O: 0.3 }, Opx: { SiO2: 53, Al2O3: 1, FeOt: 16, MgO: 26, CaO: 1.5 } });
  for (const id of ["T_Put2008_eq37", "P_Put2008_eq38", "P_Put2008_eq39"]) { assert.equal(L.limitWarning(id, s(16, 7)), null, id); assert.match(L.limitWarning(id, s(13, 12)), /Mg# 0\.66: outside.*≥ 0\.75/, id); }
  assert.equal(L.limitWarning("T_Put2008_eq36", s(13, 12)), null); assert.match(L.conditionWarning("T_Brey1990", 0.001, 1200), /10–60 kbar/); assert.equal(L.conditionWarning("T_Brey1990", 15, 1200), null); passed += 9;
}

// ---- Martian equations (Lessel & Putirka, 2015): FeO-rich melts only, kept out of the default ensemble; Ti range of Liao et al. (2021) ----
{
  const liq = (FeOt) => L.prepare({ Cpx: { SiO2: 52, Al2O3: 1.5, FeOt: 15, MgO: 16, CaO: 15, Na2O: 0.2 }, Liq: { SiO2: 50, TiO2: 1, Al2O3: 8, FeOt, MgO: 7, CaO: 9, Na2O: 1.5, K2O: 0.1 } });
  for (const id of ["P_Lessel2015_eq1", "T_Lessel2015_eq2"]) { assert.match(L.limitWarning(id, liq(8)), /melt FeO/); assert.equal(L.limitWarning(id, liq(18)), null); assert.equal(L.EQ[id].restricted, true); }
  assert.match(L.limitWarning("T_Liao2021", { Amp: { c23: { Ti: 0.05 } } }, 5), /amphibole Ti/); passed += 7;
}

// ---- Beyer et al. (2015): limits and a coupled solution with a garnet–clinopyroxene thermometer ----
{
  const S = { Grt: { SiO2: 40.0, Al2O3: 21.4, FeOt: 12.2, MgO: 11.0, CaO: 12.7 }, Cpx: { SiO2: 53.9, TiO2: 0.16, Al2O3: 12.4, FeOt: 4.6, MgO: 8.7, CaO: 13.0, Na2O: 5.6 } }, lim = (o) => L.limitWarning("P_Beyer2015", L.prepare({ ...S, ...o }));
  assert.equal(lim({}), null);
  assert.match(lim({ Opx: { SiO2: 55, Al2O3: 1, FeOt: 6, MgO: 34, CaO: 1 } }), /orthopyroxene/);
  assert.match(lim({ Cpx: { SiO2: 55, Al2O3: 1.5, FeOt: 3, MgO: 16.5, CaO: 22.5, Na2O: 0.8 } }), /clinopyroxene Na|clinopyroxene Si/);
  const r = L.solvePT("T_EllisGreen1979", "P_Beyer2015", L.prepare(S), { Pmin: 0, Pmax: 100 }); assert.ok(r.converged && Math.abs(r.P_kbar - 60) < 8, "Beyer + Ellis & Green, run at 60 kbar: " + r.P_kbar); passed += 4;
}

// ---- Holdaway (2000): the closed form must satisfy the printed implicit eq. 1, with G and B from numerical derivatives of the excess energy ----
{
  const s = L.prepare({ Grt: { SiO2: 37, Al2O3: 21, FeOt: 33, MnO: 3, MgO: 3, CaO: 3 }, Bt: { SiO2: 35, TiO2: 2.5, Al2O3: 19, FeOt: 20, MgO: 9, K2O: 9 } }), T = L.evaluate("T_Holdaway2000", s, { P_kbar: 5 }), g = s.Grt.cat, b = s.Bt.cat;
  const n = [0.97 * g.Fe, g.Mg, g.Ca, g.Mn], P = 5000, w = [[0, 1, -5672 + 5.993 * T - 0.034 * P, 11622 - 5.503 * T + 0.05 * P], [0, 2, 19932 - 9.67 * T + 0.135 * P, -1304 + 0.337 * T + 0.04 * P], [2, 1, 66114 - 18.983 * T + 0.068 * P, 25759 - 12.873 * T + 0.14 * P], [1, 3, 41249 - 23.01 * T + 0.038 * P, 41249 - 23.01 * T + 0.038 * P], [0, 3, 1617 + 0.024 * P, 1617 + 0.024 * P], [2, 3, 1425 + 0.065 * P, 1425 + 0.065 * P]],
    w3 = [[0, 1, 2, 31326.5 - 9.5725 * T - 0.0515 * P], [0, 1, 3, 45841 - 22.765 * T + 0.07 * P], [0, 2, 3, 12356 - 4.6665 * T + 0.1765 * P], [1, 2, 3, 88610.5 - 38.938 * T + 0.207 * P]]; // three-component coefficients as printed by Wu et al. (2004), eqs A1–A9
  const Gx = (m) => { const S = m.reduce((a, c) => a + c), x = m.map((v) => v / S); return S * (w.reduce((a, [i, j, wi, wj]) => a + x[i] * x[j] * (wi * x[j] + wj * x[i]), 0) + w3.reduce((a, [i, j, k, q]) => a + x[i] * x[j] * x[k] * q, 0)); };
  const h = 1e-5, dG = (k) => (Gx(n.map((v, i) => v + (i === k ? h : 0))) - Gx(n.map((v, i) => v - (i === k ? h : 0)))) / (2 * h);
  const f = 0.884 * b.Fe, al = b.Al - (8 - b.Si), q = f + b.Mg + al + b.Ti, B = ((22998 - 17.396 * T) * (b.Mg - f) + (245559 - 280.306 * T) * al + (310990 - 370.39 * T) * b.Ti) / q;
  assert.ok(Math.abs((40198 + 0.295 * 5000 + dG(1) - dG(0) + B) / (7.802 - 3 * 8.31446 * Math.log(n[1] / n[0] / (b.Mg / f))) - T) < 0.05); passed++;
}

// ---- Fe–Ti oxides ----
{
  const mt = { Sp: { TiO2: 8, Al2O3: 1.5, FeOt: 83, MnO: 0.8, MgO: 0.6 }, Liq: { SiO2: 74, TiO2: 0.2, Al2O3: 13, FeOt: 1.4, MnO: 0.08, MgO: 0.15, CaO: 1, Na2O: 4, K2O: 4.5 } };
  { const A = (13 / 101.961) / (1 / 56.077 + 4 / 61.979 + 4.5 / 94.196 + 0.15 / 40.304), v = L.evaluate("fO2_Arato2017", L.prepare(mt), {}); // eq. 1 written out again
    assert.ok(Math.abs(v - (Math.log10((83 / 1.4) / (8 / 0.2)) + 0.137 * A + 0.102) / (0.288 * A + 0.054)) < 1e-4 && v > 0 && v < 2); }
  assert.ok(L.equilibriumTests(L.prepare(mt)).find((t) => /Arató/.test(t.name)).pass); passed += 2;
  const raw = { Sp: { TiO2: 9.78, Al2O3: 4.94, FeOt: 75.7, MnO: 4.06, MgO: 0.11 }, Ilm: { TiO2: 46.35, Al2O3: 0.33, FeOt: 44.06, MnO: 7.32, MgO: 0.16 } }, s = L.prepare(raw), id = "T_GhiorsoEvans2008", ev = (x) => L.evaluate(id, L.prepare(x), { P_kbar: 1 });
  assert.ok(Math.abs(ev(raw) - 273.15 - 792) < 2 && L.evaluate(id, s, { P_kbar: 1 }) === L.evaluate(id, s, { P_kbar: 9 }));
  assert.ok(Math.abs(ev({ Sp: Object.assign({ SiO2: 0.3, CaO: 0.1 }, raw.Sp), Ilm: raw.Ilm }) - ev(raw)) < 1e-9); // glass around the grain does not count
  assert.ok(L.totalOk("Sp", raw.Sp) && L.totalOk("Ilm", raw.Ilm) && L.classifyMineral(raw.Sp).phase === "Sp" && L.classifyMineral(raw.Ilm).phase === "Ilm");
  assert.ok(L.equilibriumTests(s).some((t) => /Bacon/.test(t.name)) && L.recommendModels(raw, { P_kbar: 1, T_K: 1071 }).thermometers[0].id === id);
  { const pure = { Sp: { TiO2: 15.14, FeOt: 83.79, MgO: 1.07 }, Ilm: { TiO2: 45.88, FeOt: 54.12 } }; assert.ok(ev(pure) > 1000 && ev(pure) < 1400); passed++; } // no Al in either mineral
  assert.ok(/log units measured/.test(L.errText(L.EQ.fO2_GhiorsoEvans2008)) && L.seeOf(L.EQ[id]).abs === 79); passed++;
  { const w = (t) => L.limitWarning("fO2_GhiorsoEvans2008", s, 1, t + 273.15); assert.ok(w(792) === null && /oxide pair \(79\d °C\)/.test(w(1000))); passed++;
    const o = (T) => L.outsideLimits("fO2_GhiorsoEvans2008", s.raw, s, 1.2, 1, T); assert.ok(!o(1065) && !o(NaN) && o(1300)); passed++; } // ΔFMQ must not be read as a temperature
  { // analytical error of single equations: reproducible, zero without perturbation, and the same as error propagation for a simple equation
    const a = L.analyticalErrors([id, "fO2_GhiorsoEvans2008"], raw, { P_kbar: 1, T_K: 1173.15 }, { rel: 0.01 }), z = L.analyticalErrors([id], raw, { P_kbar: 1 }, { rel: 0, floor: 0, N: 5 });
    assert.ok(a[id].half > 5 && a[id].half < 40 && a[id].failed === 0); assert.strictEqual(z[id].half, 0);
    assert.deepStrictEqual(a, L.analyticalErrors([id, "fO2_GhiorsoEvans2008"], raw, { P_kbar: 1, T_K: 1173.15 }, { rel: 0.01 }));
    const w = "T_Watson2006_TiZrc", Tr = { Trace: { Ti_zrc: 10, aTiO2: 1, aSiO2: 1 } }, T0 = L.evaluate(w, L.prepare(Tr), { P_kbar: 10 }), T1 = L.evaluate(w, L.prepare({ Trace: { ...Tr.Trace, Ti_zrc: 11 } }), { P_kbar: 10 });
    const h = L.analyticalErrors([w], Tr, { P_kbar: 10 }, { rel: 0.1, N: 4000 })[w].half; assert.ok(Math.abs(h / (T1 - T0) - 1) < 0.1, `${h} ${T1 - T0}`); passed += 5;
  }
  const noFe3 = { Sp: { TiO2: 33, FeOt: 60 }, Ilm: raw.Ilm }; assert.ok(!(ev(noFe3) > 0) && /Fe³⁺/.test(L.limitWarning(id, L.prepare(noFe3)))); // ulvöspinel without Fe3+
  assert.ok(!(L.evaluate("fO2_Loucks2020", L.prepare({ Trace: { Ti_zrc: 10, aTiO2: 1, aSiO2: 1 } }), { T_K: 1000 }) > -99)); // Ce and U missing
  passed += 6;
}
// ---- pigeonite in the clinopyroxene equations ----
{
  const s = (CaO, MgO) => L.prepare({ Cpx: { SiO2: 52, Al2O3: 1.5, FeOt: 19, MgO, CaO, Na2O: 0.1 }, Liq: { SiO2: 50, TiO2: 1, Al2O3: 10, FeOt: 18, MgO: 7, CaO: 9, Na2O: 1.5, K2O: 0.1 } });
  for (const id of ["T_Put2008_eq33", "P_Put2008_eq31", "P_Neave2017", "T_Wang2021_eq2"]) { assert.match(L.limitWarning(id, s(5, 20)), /pigeonite/, id); assert.ok(!/pigeonite/.test(L.limitWarning(id, s(15, 12)) || ""), id); }
  assert.equal(L.limitWarning("P_Put2008_eq32c", s(5, 20)), null); passed += 9;
}

// ---- depth on other bodies: constant surface gravity, nothing below its range ----
assert.ok(Math.abs(L.pressureToDepth(1, "mars", 2900) - 1e5 / (2900 * 3.73)) < 1e-9); assert.ok(Math.abs(L.pressureToDepth(0.1, "vesta", 2900) - 1e4 / (2900 * 0.25)) < 1e-9); assert.ok(Number.isNaN(L.pressureToDepth(5, "vesta", 2900))); passed += 3;

// ---- input validation ----
assert.throws(() => L.evaluate("T_FerrySpear1978", L.prepare({ Grt: pelite.Grt }), { P_kbar: 5 }), /requires phase Bt/); passed++;

// ---- Raman of carbonaceous material: printed equations (Beyssac et al. 2002; Aoya et al. 2010, as printed by Kaneki et al. 2024; Kouketsu et al. 2014) ----
{
  const g = (R2_Raman, FWHM_D1) => L.prepare({ Trace: { R2_Raman, FWHM_D1, aTiO2: 1, aSiO2: 1 } }), T = (id, s) => L.evaluate(id, s, {}) - 273.15, ids = (t) => L.recommendModels({ Trace: t }).thermometers.map((x) => x.id);
  close(T("T_Beyssac2002_Raman", g(0.4)), 463, 1e-9, "Beyssac 2002"); close(T("T_Aoya2010_Raman", g(0.4)), 672.3 - 254.84 + 35.36, 1e-9, "Aoya 2010"); close(T("T_Kouketsu2014_Raman", g(0, 100)), 263, 1e-9, "Kouketsu 2014");
  assert.match(L.limitWarning("T_Beyssac2002_Raman", g(0.8)), /R2/); assert.match(L.limitWarning("T_Kouketsu2014_Raman", g(0, 40)), /minimum; use R2/); assert.strictEqual(L.limitWarning("T_Kouketsu2014_Raman", g(0, 80)), null);
  assert.match(L.limitWarning("T_Aoya2010_Raman", g(0.4), 8), /contact/); assert.strictEqual(L.limitWarning("T_Beyssac2002_Raman", g(0.4), 8, 736), null);
  assert.deepStrictEqual(ids({ R2_Raman: 0.4 }).sort(), ["T_Aoya2010_Raman", "T_Beyssac2002_Raman"]); assert.deepStrictEqual(ids({ FWHM_D1: 100 }), ["T_Kouketsu2014_Raman"]);
  assert.deepStrictEqual(ids({ FWHM_D1: 40 }), []); assert.deepStrictEqual(L.lacking({ Trace: { Ti_zrc: 10 } }, L.EQ.T_FerryWatson2007_TiZrc), ["aTiO2", "aSiO2"]); passed += 2;
  assert.ok(L.plausible("T_Kouketsu2014_Raman", 165 + 273.15)); passed += 8;
}
// ---- accessory-mineral saturation, printed forms (Watson & Harrison 1983; Boehnke et al. 2013; Harrison & Watson 1984) ----
{
  const liq = { SiO2: 72, TiO2: 0.3, Al2O3: 14, FeOt: 2, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2, P2O5: 0.12, Zr_ppm: 150 };
  const s = L.prepare({ Liq: liq }), c = s.Liq.cf, M = (c.Na + c.K + 2 * c.Ca) / (c.Al * c.Si), lnD = Math.log(497644 / 150);
  close(L.evaluate("T_Watson1983_Zrc", s, {}), 12900 / (lnD + 3.80 + 0.85 * (M - 1)), 1e-12, "W&H83");
  close(L.evaluate("T_Boehnke2013_Zrc", s, {}), 10108 / (lnD + 1.16 * (M - 1) + 1.48), 1e-12, "Boehnke13");
  close(L.evaluate("T_Harrison1984_Ap", s, {}), (8400 + (0.72 - 0.5) * 2.64e4) / (Math.log(42 / 0.12) + 3.1 + 12.4 * (0.72 - 0.5)), 1e-12, "H&W84");
  // Crisp & Berry (2022): melt 50:50 of their Table 1 has optical basicity 0.554; zircon solubility from eq. 8 must give the temperature back
  const cb = { SiO2: 60.39, TiO2: 0.03, Al2O3: 15.32, MgO: 7.3, FeOt: 0.07, CaO: 6.37, Na2O: 1.93, K2O: 2.05, P2O5: 0.03, H2O: 6.5 }, xw = 0.2095, zr = 10 ** (0.96 - 5790 / 1273.15 - 1.28 + 12.39 * 0.554 + 0.83 * xw + 2.06 * 0.554);
  close(L.evaluate("T_Crisp2022_Zrc", L.prepare({ Liq: { ...cb, Zr_ppm: zr } }), { P_kbar: 10 }) / 1273.15, 1, 0.004, "Crisp & Berry 2022");
  assert.match(L.limitWarning("T_Crisp2022_Zrc", L.prepare({ Liq: { ...cb, SiO2: 20, Zr_ppm: zr } })), /SiO2|optical basicity/); passed++;
  { // melt-only thermometers: water, pressure and the minerals named with the melt
    const m = { SiO2: 52, TiO2: 1, Al2O3: 17, FeOt: 8, MgO: 6, CaO: 10, Na2O: 3, K2O: 0.7 }, wet = { Liq: { ...m, H2O: 4 } }, top = (x, P = 5) => L.recommendModels(x, { P_kbar: P }).thermometers;
    const mol = { SiO2: 60.0843, TiO2: 79.8658, Al2O3: 101.9613, FeOt: 71.8444, MgO: 40.3044, CaO: 56.0774, Na2O: 61.9789, K2O: 94.196, H2O: 18.01528 }, tot = Object.keys(mol).reduce((a, o) => a + wet.Liq[o] / mol[o], 0), x = (o) => 100 * wet.Liq[o] / mol[o] / tot;
    close(L.evaluate("T_Sug2000_eq3", L.prepare(wet), { P_kbar: 5 }), 1293 + 14.6 * x("MgO") + 0.0055 * 5000 - 5.403 * x("H2O"), 1e-4, "Sugawara (2000) eqs 3 and 7a");
    for (const e of L.EQUATIONS) if (e.system === "liq_only" && e.kind === "T") assert.ok(e.sat.every((p) => L.MELT_MINERALS[p]), e.id); passed++;
    assert.match(L.limitWarning("T_Montierth1995", L.prepare(wet), 0.001), /60–130 °C too high/); assert.match(L.limitWarning("T_Shea2022_MgO", L.prepare({ Liq: m }), 5), /made at 1 atm/); assert.strictEqual(L.limitWarning("T_Montierth1995", L.prepare({ Liq: m }), 0.001), null); passed += 3;
    assert.strictEqual(top(wet)[0].id, "T_Put2008_eq28b_opx_sat"); assert.ok(top(wet)[0].why.some((w) => /say in the Calculator/.test(w))); passed += 2; // minerals unknown: the equation with the smallest error on melts where its mineral was not analysed
    for (const [k, id] of [["Ol", "T_Sug2000_eq3"], ["Pl", "T_Put2008_eq26_plag_sat"], ["Amp", "T_Molina2015_amp_sat"]]) { assert.strictEqual(top({ ...wet, MeltWith: k })[0].id, id); passed++; }
    assert.ok(top({ ...wet, MeltWith: "Ol+Cpx" }).every((t) => L.EQ[t.id].sat.every((p) => ["Ol", "Cpx"].includes(p)))); passed++;
    { // Higgins & Stock (2024): eqs 10a and 10b written out with water-free cation fractions; a pressure only when all three minerals are known
      const c = {}, cat = { SiO2: 1, TiO2: 1, Al2O3: 2, FeOt: 1, MgO: 1, CaO: 1, Na2O: 2, K2O: 2 }, sum = Object.keys(cat).reduce((a, o) => a + (c[o] = m[o] / mol[o] * cat[o]), 0); for (const o in c) c[o] /= sum;
      close(L.evaluate("P_HigginsStock2024", L.prepare(wet), {}), 90.17 - 258.61 * c.SiO2 + 34.47 * c.Al2O3 + 107.4 * c.MgO - 191.57 * c.CaO - 50.28 * c.Na2O + 191.9 * c.SiO2 ** 2, 2e-4, "Higgins & Stock (2024) eq. 10a");
      close(L.evaluate("T_HigginsStock2024", L.prepare(wet), {}) - 273.15, -6807.12 + 7805.36 * c.SiO2 + 5364.02 * c.FeOt + 8395.4 * c.MgO + 6146.55 * c.Na2O + 8280.95 * c.K2O + 7251.05 * c.Al2O3 / (c.Al2O3 + c.SiO2) + 17637.9 * c.SiO2 * c.TiO2 + 1019.36 * c.CaO / c.Al2O3, 2e-4, "Higgins & Stock (2024) eq. 10b");
      const pair = (x) => L.recommendModels(x, { topOnly: true }).pairs[0];
      assert.strictEqual(pair(wet), undefined); assert.strictEqual(pair({ ...wet, MeltWith: "Ol+Cpx" }), undefined); assert.strictEqual(pair({ ...wet, MeltWith: "Ol+Pl+Cpx" }).P, "P_HigginsStock2024"); passed += 3;
      assert.match(L.limitWarning("P_HigginsStock2024", L.prepare(wet)), /say in the Calculator/); assert.match(L.limitWarning("P_HigginsStock2024", L.prepare({ Liq: { ...m, SiO2: 90 }, MeltWith: "Ol+Pl+Cpx" })), /SiO2/); passed += 2;
    }
    assert.deepStrictEqual(L.unconfirmed(L.EQ.T_Put2008_eq16, L.prepare({ ...wet, MeltWith: "Ol", Cpx: { SiO2: 51, MgO: 16, CaO: 20, FeOt: 8, Al2O3: 3 } })), ["plagioclase"]); passed++; // an analysed mineral counts as seen
  }
  // a melt-only equation outside its stated range must rank below those inside it: basalt MgO thermometers for a granite
  const rk = L.recommendModels({ Liq: liq }).thermometers, sc = (id) => rk.find((x) => x.id === id).score;
  assert.ok(sc("T_Montierth1995") < sc("T_Watson1983_Zrc") && sc("T_Shea2022_MgO") < sc("T_Crisp2022_Zrc")); passed++;
  // Klein et al. (2026) eq. 6; SiO2 as weight fraction without H2O, ASI = Al/(2Ca + Na + K)
  const w = 72 / (72 + 0.3 + 14 + 2 + 0.5 + 1.5 + 3.8 + 4.2 + 0.12), asi = c.Al / (2 * c.Ca + c.Na + c.K), T = (id, l) => L.evaluate(id, L.prepare({ Liq: l }), {}) - 273.15;
  close(L.evaluate("T_Klein2026_Ap", s, {}), 1e4 * (6.71 - 7.15 * w) / (-Math.log10(0.12) + 50.15 - 55.6 * w + 2.5 * asi), 1e-12, "Klein26");
  close(T("T_Klein2026_Ap", { ...liq, H2O: 6 }), T("T_Klein2026_Ap", liq), 1e-12, "Klein26 does not depend on H2O");
  assert.equal(L.limitWarning("T_Klein2026_Ap", s), null); passed++;
  assert.match(L.limitWarning("T_Klein2026_Ap", L.prepare({ Liq: { ...liq, CaO: 0.2, P2O5: 0.6 } })), /too little Ca/); passed++;
  assert.match(L.limitWarning("T_Harrison1984_Ap", L.prepare({ Liq: { ...liq, Al2O3: 17 } })), /peraluminous/); passed++;
  assert.ok(Math.abs(L.evaluate("T_Boehnke2013_Zrc", s, {}) - 273.15 - 800) < 80); passed++; // sanity: granite ~ 750–850 °C
}

{ // a melt without H2O is read as dry: the app says what 3 wt% would change; an entered 0 is respected
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 52, TiO2: 1, Al2O3: 17, FeOt: 8, MnO: 0.2, MgO: 5, CaO: 9, Na2O: 3, K2O: 0.8 };
  const eff = (l, id = "T_Put2008_eq33", o = {}) => { const smp = { Cpx, ...(l && { Liq: l }) }, p = l ? "P_Neave2017" : "P_Wang2021_eq1"; return L.waterEffect(id, p, smp, L.solvePT(id, p, L.prepare(smp), o), o); };
  const a = eff(Liq); assert.ok(a.dT < -30 && a.dT > -120); assert.match(a.text, /with 3 wt% H₂O, T is \d+ °C lower/); assert.strictEqual(eff({ ...Liq, H2O: 0 }), null); assert.strictEqual(eff({ ...Liq, H2O: 2 }), null);
  assert.ok(Math.abs(eff(null, "T_Wang2021_eq2").dT + 3 * 23.384) < 0.01); assert.strictEqual(eff(null, "T_Wang2021_eq2", { eqOpt: { meltH2O: 0 } }), null); passed += 6;
  // equations with measured errors rank like those inside their calibration data, but only for melts like those of the experiments
  const moon = { SiO2: 44, TiO2: 9, Al2O3: 8, FeOt: 20, MgO: 9, CaO: 10, Na2O: 0.3, K2O: 0.05 }, dom = (l, id) => { const r = L.recommendModels({ Cpx, Liq: l }, { P_kbar: 5, T_K: 1400 }); return r.barometers.find((x) => x.id === id).parts.domain; };
  assert.strictEqual(dom(Liq, "P_Put2008_eq31"), 30); assert.strictEqual(dom(moon, "P_Put2008_eq31"), 15); assert.match(L.unlikeTested(L.prepare({ Liq: moon })), /outside the experiments/); assert.strictEqual(L.unlikeTested(L.prepare({ Liq })), null); passed += 4;
  // Martian equations are not chosen for Fe-rich terrestrial melts
  const fe = (Al2O3) => L.limitWarning("P_Lessel2015_eq1", L.prepare({ Cpx, Liq: { ...Liq, FeOt: 15, Al2O3 } })); assert.match(fe(14), /Al-poor Martian/); assert.strictEqual(fe(9), null); passed += 2;
}

{ // hygrometers: limits of their calibration, and errors in wt%
  const x = L.prepare({ Pl: { SiO2: 51, Al2O3: 31, CaO: 14, Na2O: 3.4, K2O: 0.1 }, Liq: { SiO2: 52, TiO2: 1, Al2O3: 17, FeOt: 8, MgO: 6, CaO: 10, Na2O: 3, K2O: 0.7 } });
  assert.strictEqual(L.limitWarning("H_Waters2015", x, 2, 1323), null); assert.match(L.limitWarning("H_Waters2015", x, 8, 1323), /too little in experiments at higher pressure/); assert.match(L.limitWarning("H_Waters2015", x, 2, 1573), /750–1244 °C/); assert.match(L.limitWarning("H_Masotta2019", x, 2, 1223), /SiO2/); passed += 4;
  assert.match(L.errText(L.EQ.H_Waters2015), /^±0\.9 wt% measured; published ±0\.35 wt%$/); passed++;
}

// ---- robustness: invalid input, invalid bounds, implausible output ----
assert.throws(() => L.prepare({ Grt: { SiO2: 37, FeOt: -1 } }), /negative/); passed++;
assert.throws(() => L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", L.prepare(pelite), { Pmin: 20, Pmax: 5 }), /invalid pressure bounds/); passed++;
assert.strictEqual(L.plausible("T_FerrySpear1978", -5000), false); passed++;
assert.strictEqual(L.plausible("T_FerrySpear1978", 973), true); passed++;

// ---- worked examples printed in the source papers ----
const near = (a, b, abs, msg) => { assert.ok(Math.abs(a - b) <= abs, `${msg}: ${a} vs ${b}`); passed++; };
{ // Putirka (2008) Table 1 (melt), Table 2 (orthopyroxene), Table 3 (clinopyroxene)
  const l = L.prepare({ Liq: { SiO2: 47.05, TiO2: 0.89, Al2O3: 16.11, FeOt: 7.96, MnO: 0.15, MgO: 12.78, CaO: 11.13, Na2O: 2.18, K2O: 0.04 } }).Liq;
  [["Si", 0.4327], ["Al", 0.1746], ["Fe", 0.0612], ["Mg", 0.1752], ["Ca", 0.1096], ["Na", 0.0389]].forEach(([k, v]) => near(l.p[k], v, 1.5e-4, "Putirka T1 " + k));
  near(l.CNM, 0.3472, 1.5e-4, "Putirka T1 C_NM"); near(l.NF, -0.7148, 2e-4, "Putirka T1 NF");
  const o = L.prepare({ Opx: { SiO2: 55.7, TiO2: 0.03, Al2O3: 1.88, FeOt: 13.82, MgO: 27.7, CaO: 1.47, Na2O: 0.44 } }).Opx.P;
  near(o.NaAlSi2O6, 0.0302, 1.5e-4, "Putirka T2 Jd"); near(o.FmAl2SiO6, 0.0185, 1.5e-4, "Putirka T2 FmAl2SiO6"); near(o.Fm2Si2O6, 0.8973, 1.5e-4, "Putirka T2 Fm2Si2O6");
  const c = L.prepare({ Cpx: { SiO2: 52.5, TiO2: 0.33, Al2O3: 1.58, FeOt: 9.89, MnO: 0.24, MgO: 13.29, CaO: 22.5, Na2O: 0.37, Cr2O3: 0.05 } }).Cpx.P;
  near(c.Jd, 0.0247, 1.5e-4, "Putirka T3 Jd"); near(c.CaTi, 0.0223, 1.5e-4, "Putirka T3 CaTi"); near(c.DiHd, 0.8747, 1.5e-4, "Putirka T3 DiHd"); near(c.EnFs, 0.0856, 1.5e-4, "Putirka T3 EnFs");
}
{ // Masotta et al. (2013) supplementary spreadsheet, pair MB-22: Talk2012 = 854.01 °C, Palk2012 = 1.0059 kbar
  const s = L.prepare({ Cpx: { SiO2: 52.3, TiO2: 0.86, Al2O3: 0.85, FeOt: 11.3, MnO: 1.14, MgO: 11.9, CaO: 20.8, Na2O: 0.92 },
    Liq: { SiO2: 60.7, TiO2: 0.67, Al2O3: 19.4, FeOt: 3.1, MnO: 0.16, MgO: 0.28, CaO: 0.6, Na2O: 9.8, K2O: 5.34, H2O: 3.12 } });
  near(L.evaluate("T_Mas2013_Talk2012", s, {}) - 273.15, 854.010, 0.05, "Masotta Talk2012");
  near(L.evaluate("P_Mas2013_Palk2012", s, {}), 1.0059, 0.002, "Masotta Palk2012");
}
{ // Ridolfi et al. (2010) Amp-TB spreadsheet, sample RE_1amp1: Al_T = 1.543 (13 cations), P = 176.6 MPa
  const s = L.prepare({ Amp: { SiO2: 45.474, TiO2: 2.529, Al2O3: 9.07, Cr2O3: 0.026, FeOt: 12.682, MnO: 0.235, MgO: 14.214, CaO: 11.315, Na2O: 2.038, K2O: 0.62 } });
  near(s.Amp.c13.Al, 1.543, 1e-3, "Ridolfi Al_T"); near(L.evaluate("P_Ridolfi2010", s, {}) * 100, 176.6, 0.3, "Ridolfi 2010 P");
}
{ // Putirka (2016) Table 4 worked example
  const s = L.prepare({ Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 } });
  near(s.Amp.c23.Si, 6.09, 0.006, "Putirka 2016 Si"); near(s.Amp.c23.Al, 2.27, 0.006, "Putirka 2016 Al");
  near(L.evaluate("T_Put2016_eq5", s, {}) - 273.15, 956, 0.6, "Putirka 2016 eq5");
  near(L.evaluate("T_Put2016_eq6", s, { P_kbar: 6.2 }) - 273.15, 952, 0.6, "Putirka 2016 eq6");
  near(L.evaluate("T_Put2016_SiHbl", s, {}) - 273.15, 972, 0.6, "Putirka 2016 Si-in-Hbl");
  [["P_Hammarstrom1986_eq1", 7.5], ["P_Hollister1987", 8.0], ["P_Johnson1989", 6.1], ["P_Schmidt1992", 7.8]].forEach(([id, v]) => near(L.evaluate(id, s, {}), v, 0.06, id));
}
{ // equilibrium tests and redox: basalt with Fo-rich olivine in Fe–Mg equilibrium (K_D = 0.30)
  const liq = { SiO2: 50.5, TiO2: 1.2, Al2O3: 15.8, FeOt: 9.6, MnO: 0.17, MgO: 7.6, CaO: 11.2, Na2O: 2.6, K2O: 0.45, Fe3Fet: 0.15 };
  const s = L.prepare({ Liq: liq, Ol: { SiO2: 39.5, FeOt: 16.9, MgO: 43.4 } });
  const t = L.equilibriumTests(s)[0];
  assert.ok(t && t.name.startsWith("Ol–liq") && t.value > 0.2 && t.value < 0.45); passed++;
  const d = L.evaluate("fO2_Kress1991", s, { T_K: 1473.15, P_kbar: 0.001 });
  assert.ok(d > -1 && d < 2, "Kress ΔFMQ for Fe3+/ΣFe = 0.15 at 1200 °C should be near FMQ: " + d); passed++;
  const lo = L.evaluate("fO2_Kress1991", L.prepare({ Liq: Object.assign({}, liq, { Fe3Fet: 0.08 }) }), { T_K: 1473.15, P_kbar: 0.001 });
  assert.ok(lo < d, "more reduced melt gives lower fO2"); passed++;
}
// Wang et al. (2021) eq. 1 against the authors' calculation sheet (Supplement Table S2, row SV89 of Villiger et al., 2007): 8.01644 kbar
near(L.evaluate("P_Wang2021_eq1", L.prepare({ Cpx: { SiO2: 52.45, TiO2: 0.25, Al2O3: 5.08, Cr2O3: 1.02, FeOt: 5.64, MnO: 0.22, MgO: 19.86, CaO: 16.53, Na2O: 0.31, K2O: 0 } }), {}), 8.01644, 0.001, "Wang 2021 eq. 1, SV89");
// Montierth et al. (1995) eq. 2: T(°C) = 23.0 MgO + 1012
near(L.evaluate("T_Montierth1995", L.prepare({ Liq: { SiO2: 51, TiO2: 2.2, Al2O3: 13.5, FeOt: 10, MgO: 7, CaO: 11, Na2O: 2.3, K2O: 0.4 } }), {}) - 273.15, 1173, 1e-9, "Montierth 1995");
// every equation is registered once, belongs to a system and has a parsable or explicitly absent SEE
{
  const ids = new Set();
  // RMSE from the mean and SD of Sudholz et al. (2022): eclogites for grt-cpx, peridotites for Harley (1984)
  for (const [id, m, sd] of [["T_EllisGreen1979", 18.59, 97.44], ["T_Powell1985", 13.74, 100.54], ["T_Krogh1988", 41.81, 113.21], ["T_Ravna2000", 40.12, 131.8], ["T_Harley1984", 32.96, 87.3], ["T_Nimis2010_GrtOpx", 7.37, 104.71]]) assert.strictEqual(L.seeOf(L.EQ[id]).abs, Math.round(Math.hypot(m, sd)), id);
  // Sudholz et al. (2022): calibration limits
  { const g = (Ca, Mg, Fe) => ({ XCa_FMC: Ca / (Ca + Mg + Fe), cat: { Ca, Mg, Fe } }), w = (Grt) => L.limitWarning("T_Sudholz2022_GrtCpx", { Grt, Cpx: { cat: { Fe: 0.1, Mg: 0.5 } } });
    // run V772-3 of Beyer et al. (2015), 1200 °C, 40 kbar: clinopyroxene Ca + Na 0.47
    { const s = L.prepare({ Grt: { SiO2: 38.8, Al2O3: 21.3, FeOt: 30.2, MgO: 6, CaO: 4.2 }, Cpx: { SiO2: 51.9, Al2O3: 4.5, FeOt: 24.3, MgO: 9.6, CaO: 7.3, Na2O: 2.3 } });
      for (const id of ["T_EllisGreen1979", "T_Nakamura2009", "P_Beyer2015"]) assert.match(L.limitWarning(id, s), /Ca \+ Na 0\.47/); assert.ok(!/Ca \+ Na/.test(L.limitWarning("T_Pickles2016", s))); }
    assert.strictEqual(w(g(0.6, 1.3, 1.1)), null); assert.ok(/X\(Ca\) 0\.50/.test(w(g(1.5, 0.8, 0.7)))); assert.ok(/X\(Mg\)/.test(w(g(0.6, 0.5, 1.9)))); }
  for (const e of L.EQUATIONS) { assert.ok(!ids.has(e.id), "duplicate " + e.id); ids.add(e.id); assert.ok(L.SYSTEMS[e.system], e.id + " system"); assert.ok(L.seeOf(e) || e.see === "not stated", e.id + " SEE: " + e.see); }
  passed++;
}

// ---- decision support: phase guess, ranking, intersection geometry, report ----
{
  const A = {
    Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, Cr2O3: 0.02, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5, Na2O: 0.03, K2O: 0.01 },
    Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, CaO: 0.08, Na2O: 0.25, K2O: 9.4 },
    Pl: { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 },
    Cpx: { SiO2: 52.4, TiO2: 0.35, Al2O3: 4.1, Cr2O3: 0.9, FeOt: 3.1, MnO: 0.09, MgO: 16.2, CaO: 20.3, Na2O: 1.2, K2O: 0.01 },
    Opx: { SiO2: 56.8, TiO2: 0.08, Al2O3: 0.9, Cr2O3: 0.3, FeOt: 6.1, MnO: 0.13, MgO: 34.1, CaO: 0.85, Na2O: 0.12 },
    Ol: { SiO2: 40.8, FeOt: 9.2, MnO: 0.13, MgO: 49.5, CaO: 0.05 },
    Sp: { TiO2: 0.1, Al2O3: 50.0, Cr2O3: 17.0, FeOt: 12.5, MnO: 0.1, MgO: 20.0 },
    Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 },
    Ms: { SiO2: 46.5, TiO2: 0.4, Al2O3: 35.5, FeOt: 1.2, MgO: 0.7, Na2O: 1.1, K2O: 9.6 },
    Chl: { SiO2: 26, Al2O3: 22, FeOt: 22, MgO: 18 },
    Cal: { FeOt: 0.6, MnO: 0.2, MgO: 1.9, CaO: 53.2 },
    Crd: { SiO2: 48.6, Al2O3: 33.1, FeOt: 7.9, MnO: 0.2, MgO: 8.9, Na2O: 0.2 },
    Kfs: { SiO2: 64.8, Al2O3: 18.6, CaO: 0.1, Na2O: 1.5, K2O: 14.5 },
    Liq: { SiO2: 72.0, TiO2: 0.3, Al2O3: 14.0, FeOt: 2.0, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2 }
  };
  for (const [ph, comp] of Object.entries(A)) { assert.strictEqual(L.classifyMineral(comp).phase, ph, "classifyMineral " + ph); passed++; }
  assert.ok(Object.keys(A).every((k) => L.classifyMineral(A[k]).supported)); passed++;
  for (const c of [{ SiO2: 99.8 }, { SiO2: 30.65, TiO2: 40.75, CaO: 28.6 }, { SiO2: 27.5, Al2O3: 54.5, FeOt: 13.5, MgO: 2 }, { SiO2: 42, Al2O3: 1.5, FeOt: 5, MgO: 38 }, { SiO2: 62, Al2O3: 0.3, FeOt: 1, MgO: 31 }]) { assert.strictEqual(L.classifyMineral(c).phase, null, "quartz, titanite, staurolite, serpentine and talc are not a melt"); passed++; }

  const pelite = { Grt: A.Grt, Bt: A.Bt, Pl: A.Pl }, opt = { Pmin: 0, Pmax: 70, eqOpt: { gammaGrs: 1, gammaAn: 1 } };
  const rec = L.recommendModels(pelite, Object.assign({ P_kbar: 6, T_K: 923.15 }, opt));
  { // a barometer used far outside its stated range loses its calibration points (Wang et al., 2021: 1 bar–12 kbar)
    const ecl = { Grt: { SiO2: 39.5, TiO2: 0.1, Al2O3: 22, FeOt: 21, MnO: 0.4, MgO: 9.5, CaO: 7.5 }, Cpx: { SiO2: 55.5, TiO2: 0.1, Al2O3: 10.5, FeOt: 4, MnO: 0.02, MgO: 9.5, CaO: 14, Na2O: 6.3 } };
    for (const q of L.recommendModels(ecl, { P_kbar: 20, T_K: 1023 }).pairs.filter((x) => x.P === "P_Wang2021_eq1")) assert.ok(q.P_kbar <= 12 || q.why.some((w) => /outside its stated range/.test(w)));
    passed++;
  }
  assert.ok(rec.pairs.length >= 1 && rec.thermometers.length >= 1 && rec.barometers.length >= 1, "recommendModels returns ranked lists");
  assert.ok(rec.pairs.every((p, i, a) => !i || a[i - 1].score >= p.score), "pairs sorted by score");
  assert.ok(rec.thermometers.every((t) => t.score >= 0 && t.score <= 100 && t.parts.phases + t.parts.domain + t.parts.health + t.parts.precision === +t.raw.toFixed(1)), "score is the sum of its parts");
  passed += 3;

  // geometry: two straight lines with known slopes cross at the angle given by their SEE-scaled directions
  const det = L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", L.prepare(pelite), opt);
  const g = L.intersectionGeometry("T_FerrySpear1978", "P_Koziol1988_GASP", L.prepare(pelite), det, opt);
  const a1 = Math.atan2(1 / g.scaleP, g.dTdP / g.scaleT), a2 = Math.atan2(g.dPdT / g.scaleP, 1 / g.scaleT);
  close(g.angle, Math.abs(a1 - a2) * 180 / Math.PI, 1e-9, "intersection angle");
  assert.strictEqual(g.condition, "well-conditioned"); passed++;
  // error of the solved pair: the same as the spread of a Monte Carlo run with perfect analyses, for a good crossing and for a poor one (garnet–orthopyroxene, where it is twice the error of the equations)
  const lherz = { Grt: { SiO2: 42, Al2O3: 21, Cr2O3: 2, FeOt: 8, MgO: 21, CaO: 5, MnO: 0.3 }, Opx: { SiO2: 55.5, Al2O3: 2.5, Cr2O3: 0.5, FeOt: 6, MgO: 33, CaO: 1.5, Na2O: 0.15 } };
  for (const [t, p, smp, grows] of [["T_FerrySpear1978", "P_Koziol1988_GASP", pelite, false], ["T_Nimis2010_GrtOpx", "P_Taylor1998", lherz, true]]) {
    const o = { ...opt, Pmin: -40, Pmax: 150 }, d = L.solvePT(t, p, L.prepare(smp), o), h = L.intersectionGeometry(t, p, L.prepare(smp), d, o), mc = L.monteCarloPT(t, p, smp, { ...o, N: 1500, rel: 0, floor: 0, calibration: true });
    assert.ok(Math.abs(Math.log(h.sdT / mc.T_C.sd)) < 0.2 && Math.abs(Math.log(h.sdP / mc.P_kbar.sd)) < 0.2, `${t}: ${h.sdT} ${h.sdP} against ${mc.T_C.sd} ${mc.P_kbar.sd}`); assert.strictEqual(h.grows, grows, t); passed += 2;
  }
  assert.strictEqual(L.pairErrorText({ sdT: 99.4, sdP: 3.12 }), "±99 °C and ±3.1 kbar"); assert.strictEqual(L.pairErrorText({ sdT: NaN, sdP: 3 }), ""); passed += 2;

  // zero perturbation: no spread, so the correlation is undefined rather than a division by zero
  { // anorthite activity, Fuhrman & Lindsley (1988): eq. 13 must be the partial molar quantity of the free energy in their eq. 6 (with W_H of An–Or as in lithopt-core.js)
    const T = 923, p = 6000, a = 0.66, o = 0.04, n = 0.3, R = 8.314462618;
    const G = (x, y, z) => R * T * (x * Math.log(x * (1 - z * z)) + y * Math.log(y * (1 - z * z)) + z * Math.log((z * (1 + z) ** 2) / 4)) + (27320 - 10.3 * T + 0.394 * p) * y * x * (x + z / 2) + (18810 - 10.3 * T + 0.394 * p) * y * x * (y + z / 2)
      + 52468 * y * z * (z + x / 2) + (47396 - 0.12 * p) * y * z * (y + x / 2) + 28226 * x * z * (z + y / 2) + 8471 * x * z * (x + y / 2) + (8700 - 1.094 * p) * y * x * z;
    const F = (k) => (1 + k) * G(a / (1 + k), o / (1 + k), (n + k) / (1 + k)), h = 1e-5;
    close(Math.log(n * L.gammaAn({ Ab: a, Or: o, An: n }, T, 6)), (F(h) - F(-h)) / (2 * h) / (R * T), 1e-4, "Fuhrman & Lindsley a_An");
    close(L.gammaAn({ Ab: 0, Or: 0, An: 1 }, T, 6), 1, 1e-12, "pure anorthite");
    const s = L.prepare({ Grt: pelite.Grt, Pl: pelite.Pl || { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 } }), P = L.evaluate("P_Koziol1988_GASP", s, { T_K: T }), g = L.gammaAn(s.Pl, T, P);
    close(L.evaluate("P_Koziol1988_GASP", s, { T_K: T, opt: { gammaAn: g } }), P, 1e-6, "calculated gamma An"); assert.ok(L.evaluate("P_Koziol1988_GASP", s, { T_K: T, opt: { gammaAn: 1 } }) - P > 1);
  }
  { // garnet–biotite and GASP: stated limits, and the Al2SiO5 polymorph must match the solution
    const Pl = { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 }, lim = (id, s) => L.limitWarning(id, L.prepare(s)), g = { Grt: pelite.Grt, Bt: pelite.Bt, Pl };
    assert.ok(/biotite/.test(lim("T_FerrySpear1978", g))); assert.ok(/garnet/.test(lim("T_FerrySpear1978", { ...g, Grt: { ...g.Grt, MnO: 6 } })));
    assert.strictEqual(lim("P_Koziol1988_GASP", g), null); assert.ok(/X\(Grs\)/.test(lim("P_Koziol1988_GASP", { ...g, Grt: { ...g.Grt, CaO: 0.7 } }))); assert.ok(/X\(An\)/.test(lim("P_Koziol1988_GASP_sil", { ...g, Pl: { SiO2: 66, Al2O3: 21, CaO: 2, Na2O: 10.3 } })));
    assert.strictEqual(L.polymorphWarning("P_Koziol1988_GASP", 923, 10), null); assert.ok(/sillimanite/.test(L.polymorphWarning("P_Koziol1988_GASP", 923, 4))); assert.ok(L.polymorphWarning("P_Koziol1988_GASP_sil", 923, 10)); assert.strictEqual(L.polymorphWarning("P_Brey1990", 923, 10), null);
    const top = L.recommendModels(g, { Pmin: 0, Pmax: 20, topOnly: true }).pairs[0]; assert.strictEqual(L.polymorphWarning(top.P, top.T_C + 273.15, top.P_kbar), null);
    passed++;
  }
  { // pyroxene equations made for magmas are outside their limits beside garnet + opx, and are never the first choice there; iron under a wrong name is refused
    const Cpx = { SiO2: 54.5, Al2O3: 2.3, Cr2O3: 1.0, FeOt: 2.6, MgO: 17.0, CaO: 20.6, Na2O: 1.6 }, Opx = { SiO2: 57.6, Al2O3: 0.8, Cr2O3: 0.2, FeOt: 5.0, MgO: 35.5, CaO: 0.5, Na2O: 0.05 }, Grt = { SiO2: 41.9, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1 };
    const g = { Cpx, Opx, Grt }, a = L.prepare(g), b = L.prepare({ Cpx, Opx });
    for (const id of ["P_Put2008_eq39", "P_Put2008_eq32a", "P_Wang2021_eq1", "T_Put2008_eq37"]) { assert.ok(/garnet/.test(L.limitWarning(id, a)), id); assert.ok(!/garnet/.test(L.limitWarning(id, b) || ""), id); }
    assert.strictEqual(L.limitWarning("P_NickelGreen1985", a), null);
    { // eclogite: garnet + clinopyroxene alone; not when a melt is entered as well
      const e = { Grt: { SiO2: 38.9, TiO2: 0.05, Al2O3: 21.9, FeOt: 22.5, MnO: 0.5, MgO: 8.1, CaO: 8.3 }, Cpx: { SiO2: 55.2, TiO2: 0.1, Al2O3: 9.6, FeOt: 4.1, MgO: 9.2, CaO: 14.6, Na2O: 6.4 } }, Liq = { SiO2: 50, Al2O3: 15, FeOt: 9, MgO: 8, CaO: 11, Na2O: 2.5 };
      assert.match(L.limitWarning("P_Wang2021_eq1", L.prepare(e)), /no melt entered.*eclogites/); assert.ok(!/garnet/.test(L.limitWarning("P_Wang2021_eq1", L.prepare({ ...e, Liq })) || ""));
      assert.strictEqual(L.recommendModels(e, { Pmin: 0, Pmax: 80, topOnly: true }).pairs[0].P, "P_Beyer2015");
    }
    assert.ok(!/Put2008|Wang/.test(L.recommendModels(g, { Pmin: 0, Pmax: 80, topOnly: true }).pairs[0].P));
    assert.throws(() => L.prepare({ Grt: { SiO2: 41.9, FeO: 7.4, MgO: 20.6 } }), /FeOt/);
    // the same pyroxenes are recognised without garnet, magmatic ones are not; Taylor (1998) run T2188 (20 kbar, 1175 °C) is recovered
    assert.ok(/peridotite/.test(L.limitWarning("P_Put2008_eq38", b))); assert.ok(!/peridotite/.test(L.limitWarning("P_Put2008_eq38", L.prepare({ Cpx, Opx: { ...Opx, FeOt: 11.3, MgO: 30.7 } })) || ""));
    const t = { Opx: { SiO2: 53.4, TiO2: 0.69, Al2O3: 5.94, Cr2O3: 0.75, FeOt: 7.28, MgO: 30.75, CaO: 1.19 }, Cpx: { SiO2: 50.9, TiO2: 1.88, Al2O3: 7.92, Cr2O3: 1.17, FeOt: 4.26, MgO: 16.69, CaO: 15.39, Na2O: 1.79 }, Grt: { SiO2: 41.58, TiO2: 1.02, Al2O3: 22.67, Cr2O3: 1.31, FeOt: 8.27, MgO: 19.94, CaO: 5.2 } };
    const best = L.recommendModels(t, { Pmin: 0, Pmax: 80, topOnly: true }).pairs[0]; assert.ok(Math.abs(best.T_C - 1175) < 60 && Math.abs(best.P_kbar - 20) < 4, `${best.T} ${best.T_C}, ${best.P} ${best.P_kbar}`);
    // REE of two pyroxenes: the unit cancels, three elements are not enough, a disturbed pattern is flagged, equal ratios to the model give no error
    const ree = (v) => Object.fromEntries(["La", "Nd", "Sm", "Gd", "Dy", "Er", "Yb"].map((k, i) => [`${k}_ppm`, v[i]])), oR = [21, 36, 12, 16, 51, 65, 121], cR = [15443, 10537, 1517, 1223, 1298, 889, 883];
    const two = (o, c) => L.prepare({ Opx: { SiO2: 55.57, TiO2: 0.02, Al2O3: 3.29, Cr2O3: 0.34, FeOt: 5.48, MnO: 0.14, MgO: 34.51, CaO: 0.45, Na2O: 0.03, ...ree(o) }, Cpx: { SiO2: 53.55, TiO2: 0.06, Al2O3: 3.82, Cr2O3: 0.75, FeOt: 2.39, MnO: 0.08, MgO: 16.45, CaO: 22.17, Na2O: 0.92, ...ree(c) } });
    const good = two(oR, cR), tR = L.evaluate("T_Liang2013", good, {}); assert.ok(Math.abs(tR - 273.15 - 933) < 40, tR);
    assert.ok(Math.abs(tR - L.evaluate("T_Liang2013", two(oR.map((x) => x / 1000), cR.map((x) => x / 1000)), {})) < 1e-6); assert.strictEqual(L.limitWarning("T_Liang2013", good), null);
    assert.ok(Number.isNaN(L.evaluate("T_Liang2013", two(oR.slice(0, 3), cR.slice(0, 3)), {}))); assert.match(L.limitWarning("T_Liang2013", two(oR.map((x, i) => x * [30, 9, 4, 1, 0.5, 0.3, 0.1][i]), cR)), /do not define one temperature/);
    // REE of garnet and clinopyroxene: partitioning written out from Sun & Liang (2015) eqs 6–8 for 900 °C and 30 kbar is inverted to that T and P, alone and as a pair; altered light REE and too few elements are reported
    const G = { SiO2: 40.5, TiO2: 0.2, Al2O3: 22.3, Cr2O3: 0.1, FeOt: 15, MnO: 0.3, MgO: 14.5, CaO: 7.6 }, C = { SiO2: 54.9, TiO2: 0.3, Al2O3: 7.5, Cr2O3: 0.1, FeOt: 4.2, MnO: 0.04, MgO: 11.5, CaO: 15.6, Na2O: 5 };
    const rad = { La: 1.16, Ce: 1.143, Nd: 1.109, Sm: 1.079, Gd: 1.053, Dy: 1.027, Y: 1.019, Er: 1.004, Yb: 0.985, Lu: 0.977 }, base = L.prepare({ Grt: G, Cpx: C }), g0 = base.Grt.cat, c0 = base.Cpx.cat, TK = 1173.15, RT = 8.314462618 * TK;
    const strain = (E, r0, r) => (-4 * Math.PI * 602.214076 * E * ((r0 / 2) * (r0 - r) ** 2 - (r0 - r) ** 3 / 3)) / RT, alT = 2 - c0.Si, m2 = (1 - c0.Ca - c0.Na - c0.Mn) * c0.Mg / (c0.Mg + c0.Fe), rc = 1.066 - 0.104 * (c0.Al - alT) - 0.212 * m2, rg = 0.785 + 0.153 * g0.Ca;
    const lnD = (r) => -2.01 + (9.03e4 - 93.02 * 3 * (37.78 - 3)) / RT - 1.04 * g0.Ca + strain((-1.67 + 2.35 * rg) * 1e3, rg, r) - (-7.14 + 7.19e4 / RT + 4.37 * alT + 1.98 * m2 + strain((2.27 * rc - 2) * 1e3, rc, r));
    const gc = (els, f = () => 1) => L.prepare({ Grt: { ...G, ...Object.fromEntries(els.map((k) => [`${k}_ppm`, 2 * Math.exp(lnD(rad[k])) * f(k)])) }, Cpx: { ...C, ...Object.fromEntries(els.map((k) => [`${k}_ppm`, 2])) } }), all = gc(Object.keys(rad));
    assert.ok(Math.abs(L.evaluate("T_SunLiang2015", all, { P_kbar: 30 }) - TK) < 0.1 && Math.abs(L.evaluate("P_SunLiang2015", all, {}) - 30) < 0.02); assert.strictEqual(L.limitWarning("T_SunLiang2015", all, 30, TK), null);
    const sl = L.solvePT("T_SunLiang2015", "P_SunLiang2015", all, { Pmax: 100 }); assert.ok(Math.abs(sl.T_K - TK) < 0.1 && Math.abs(sl.P_kbar - 30) < 0.02);
    const alt = gc(Object.keys(rad), (k) => ({ La: 60, Ce: 12 })[k] || 1); assert.match(L.limitWarning("P_SunLiang2015", alt, 30, TK), /given no weight: La, Ce/); assert.ok(Math.abs(L.evaluate("P_SunLiang2015", alt, {}) - 30) < 0.1);
    assert.ok(Number.isNaN(L.evaluate("T_SunLiang2015", gc(["La", "Nd", "Dy", "Yb"]), { P_kbar: 30 }))); assert.ok(Number.isNaN(L.evaluate("P_SunLiang2015", base, {})));
    // Pickles et al. (2016) eq. 3, written out from the paper (garnet per 8 cations, P in GPa): REE made for 900 °C and 30 kbar give 900 °C back, and scattered ones are reported
    const k8 = 8 / g0.sum, f3 = 24 * (1 - k8), fe = k8 * g0.Fe - f3, X = fe + k8 * (g0.Mg + g0.Mn + g0.Ca), and = (f3 + k8 * g0.Cr) / 2; assert.ok(f3 > 0 && f3 < k8 * g0.Fe);
    const r0 = (0.9302 * k8 * g0.Mg + 0.993 * k8 * g0.Ca + 0.916 * fe + 0.946 * k8 * g0.Mn) / X + (1.05 - 0.993) * and - 0.0044 * (3 - 3) + 0.000058 * (TK - 1818), rC = 0.974 + 0.067 * c0.Ca - 0.051 * (c0.Al - alT);
    const eG = 2826 * (1.38 + r0) ** -3 + 12.4 * 3 - 0.072 * TK + 237 * k8 * (g0.Al + g0.Cr), eC = 318.6 + 6.9 * 3 - 0.036 * TK, ls = (r) => strain(eG, r0, r) - strain(eC, rC, r);
    const pk = (els, f = () => 1) => L.prepare({ Grt: { ...G, ...Object.fromEntries(els.map((k) => [`${k}_ppm`, 3 * Math.exp(ls(rad[k])) * f(k)])) }, Cpx: { ...C, ...Object.fromEntries(els.map((k) => [`${k}_ppm`, 3])) } });
    const tP = (s) => L.evaluate("T_Pickles2016", s, { P_kbar: 30 }), pa = pk(Object.keys(rad)); assert.ok(Math.abs(tP(pa) - TK) < 0.5, tP(pa) - TK); assert.strictEqual(L.limitWarning("T_Pickles2016", pa, 30, TK), null);
    assert.ok(Math.abs(tP(pk(Object.keys(rad), (k) => (k === "La" || k === "Ce" ? 50 : 1))) - TK) < 0.5); assert.ok(Number.isNaN(tP(pk(["La", "Ce", "Nd", "Gd", "Y", "Yb"]))));
    assert.match(L.limitWarning("T_Pickles2016", pk(Object.keys(rad), (k) => ({ Nd: 3, Gd: 0.3, Er: 3 })[k] || 1), 30, TK), /do not follow one curve/);
    // equations with very large errors stay in the table and are not chosen automatically
    const rec = L.recommendModels({ Grt: all.raw.Grt, Cpx: all.raw.Cpx }, { Pmin: 0, Pmax: 80 }), has = (r, id) => r.pairs.some((p) => p.T === id || p.P === id);
    assert.ok(rec.pairs.length && !has(rec, "P_SunLiang2015") && has(rec, "T_Pickles2016") && has(L.recommendModels({ Grt: all.raw.Grt, Cpx: all.raw.Cpx }, { Pmin: 0, Pmax: 80, restricted: true }), "P_SunLiang2015"));
    // pairs within two points of the best: the thermometer with the smallest error first (eclogite run of Shatskiy et al., 2023, 1300 °C, 60 kbar)
    { const e = { Grt: { SiO2: 41.3, TiO2: 0.5, Al2O3: 21.1, FeOt: 9.83, MnO: 0.37, MgO: 15.2, CaO: 10.8 }, Cpx: { SiO2: 54.7, TiO2: 0.15, Al2O3: 6.54, FeOt: 3.45, MgO: 13.1, CaO: 17.9, Na2O: 3.89 } };
      const all = L.recommendModels(e, { Pmin: 0, Pmax: 80 }).pairs, top = L.recommendModels(e, { Pmin: 0, Pmax: 80, topOnly: true }).pairs[0];
      assert.strictEqual(`${all[0].T}+${all[0].P}`, "T_Nakamura2009+P_Beyer2015"); assert.strictEqual(top.T, all[0].T); assert.ok(Math.max(...all.map((p) => p.score)) - all[0].score <= 2); }
    { // Wu (2019): a metapelite without plagioclase gets a pressure, close to the one GASP gives with plagioclase; eclogite garnet is flagged
      const m = { Grt: { SiO2: 37.52, Al2O3: 21.4, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5 }, Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MgO: 11.2, Na2O: 0.25, K2O: 9.4 } }, pl = { SiO2: 60.1, Al2O3: 25, CaO: 6.6, Na2O: 7.6 };
      const p = L.recommendModels(m, { Pmin: 0, Pmax: 30 }).pairs[0], g = L.recommendModels({ ...m, Pl: pl }, { Pmin: 0, Pmax: 30 }).pairs.find((q) => q.T === p.T && q.P === "P_Koziol1988_GASP");
      assert.strictEqual(`${p.T}+${p.P}`, "T_Holdaway2000+P_Wu2019"); assert.ok(Math.abs(p.P_kbar - g.P_kbar) < 0.5);
      assert.ok(/X\(Fe\)/.test(L.limitWarning("P_Wu2019", { Grt: { XGrs: 0.2, XAlm: 0.3 } }))); }
    { // Granulites and garnet amphibolites: Eckert et al. (1991), Kohn & Spear (1990)
      const R = 8.3144, T = 1023.15, px = { Al_VI: 0, Ti: 0, Cr: 0, Ca: 0, Na: 0, Mn: 0, Mg: 2, Fe: 0 }, g = { Ca: 1, Mg: 2, Fe: 0, Mn: 0 }, w = (13807 - 6.3 * T) / R / T;
      // pure anorthite and enstatite, garnet Prp67Grs33: only the garnet terms remain (their eq. 7 as printed would add 20 kbar here)
      const lnK = Math.log(1 / 3) + w * (4 / 9) + 2 * (Math.log(2 / 3) + w / 9);
      assert.ok(Math.abs(L.EQ.P_Eckert1991_Opx.fn({ Grt: { cat: g }, Pl: { An: 1 }, Opx: { cat: px } }, T) - (3.47 + 0.01307 * T + 0.003504 * T * lnK)) < 1e-3);
      const G = { Grt: { SiO2: 38.5, Al2O3: 21.5, FeOt: 26, MnO: 1, MgO: 7, CaO: 6.5 }, Pl: { SiO2: 57, Al2O3: 27, CaO: 9, Na2O: 6.3, K2O: 0.3 }, Cpx: { SiO2: 51, TiO2: 0.4, Al2O3: 3.5, FeOt: 10, MnO: 0.2, MgO: 12.5, CaO: 21.5, Na2O: 0.7 } };
      const top = (m) => L.recommendModels(m, { Pmin: 0, Pmax: 70 }).pairs[0], a = top(G), b = top({ ...G, Opx: { SiO2: 51.5, TiO2: 0.1, Al2O3: 1.5, FeOt: 25, MnO: 0.4, MgO: 21, CaO: 0.6 } });
      assert.strictEqual(a.P, "P_Eckert1991_Cpx"); assert.strictEqual(b.P, "P_Eckert1991_Opx"); assert.ok(Math.abs(a.P_kbar - b.P_kbar) < 0.5); // not GASP; the two barometers agree
      assert.ok(/kyanite or sillimanite/.test(L.limitWarning("P_Koziol1988_GASP", L.prepare(G))));
      const A = { Grt: { SiO2: 37.75, Al2O3: 21.17, FeOt: 30.44, MnO: 3.37, MgO: 2.35, CaO: 4.48 }, Amp: { SiO2: 42.2, TiO2: 0.3, Al2O3: 17.61, FeOt: 17.37, MnO: 0.29, MgO: 7.01, CaO: 11.05, Na2O: 1.25, K2O: 0.29 }, Pl: { SiO2: 53.05, Al2O3: 29.95, CaO: 12.33, Na2O: 4.55, K2O: 0.05 } }, c = top(A);
      assert.strictEqual(`${c.T}+${c.P}`, "T_HB1994_A+P_KohnSpear1990_Mg"); assert.ok(Math.abs(c.P_kbar - 3.75) < 0.5); // their pressure for 71-49H
      assert.ok(/made for magmas/.test(L.limitWarning("P_Schmidt1992", L.prepare(A)))); assert.ok(!/made for magmas/.test(L.limitWarning("P_Schmidt1992", L.prepare({ Amp: A.Amp })) || "")); }
    { // Granulite PCFM-1 of Pattison et al. (2003), Table 4: Al-in-Opx and plagioclase give 807 °C, 7.63 kbar there (868 °C after correction for late exchange), Fe–Mg exchange 703 °C
      const G = { Grt: { SiO2: 39.28, Al2O3: 22.14, FeOt: 24.18, MnO: 3.08, MgO: 9.98, CaO: 1.34 }, Opx: { SiO2: 51.23, TiO2: 0.36, Al2O3: 4.58, FeOt: 21.28, MnO: 0.32, MgO: 22.24 }, Pl: { SiO2: 60.42, Al2O3: 24.97, CaO: 6.5, Na2O: 7.76, K2O: 0.35 } };
      const s = L.prepare(G), q = L.recommendModels(G, { Pmin: 0, Pmax: 70 }).pairs[0]; assert.strictEqual(`${q.T}+${q.P}`, "T_AranovichBerman1997+P_Eckert1991_Opx"); assert.ok(Math.abs(q.T_C - 807) < 30 && Math.abs(q.P_kbar - 7.63) < 0.8);
      for (const t of ["T_HarleyGreen1982", "T_AranovichBerman1997", "T_Pattison2003"]) assert.ok(/nearly parallel/.test(L.solvePT(t, "P_HarleyGreen1982", s).reason)); // both from Al in orthopyroxene
      const b = L.recommendModels({ ...G, Bt: { SiO2: 37, TiO2: 4.28, Al2O3: 14.79, FeOt: 12.5, MnO: 0.16, MgO: 16.01, Na2O: 0.07, K2O: 10.19 } }, { P_kbar: 7, T_K: 1080, Pmin: 0, Pmax: 70 }); // biotite must not bring back the reset Fe–Mg temperature
      assert.strictEqual(b.pairs[0].T, "T_AranovichBerman1997"); assert.ok(/slow cooling/.test(b.thermometers.find((x) => x.id === "T_Holdaway2000").why.join(" ")));
      for (const id of ["P_Brey1990", "P_Taylor1998", "P_NickelGreen1985", "T_Nimis2010_GrtOpx"]) assert.ok(/mantle rocks/.test(L.limitWarning(id, s))); }
    { // Peridotite runs of Green et al. (2014) with less than 0.5 wt% Cr2O3 in clinopyroxene: 60 kbar, 1350 °C and 24 kbar, 1100 °C
      const X = [[60, 1350, { SiO2: 56.73, TiO2: 0.2, Al2O3: 1.46, Cr2O3: 0.24, FeOt: 5.79, MgO: 33.19, CaO: 1.96, Na2O: 0.43 }, { SiO2: 55.22, TiO2: 0.24, Al2O3: 2.42, Cr2O3: 0.44, FeOt: 4.74, MgO: 21.01, CaO: 14.54, Na2O: 1.4 }],
        [24, 1100, { SiO2: 56.89, TiO2: 0.22, Al2O3: 3.04, Cr2O3: 0.28, FeOt: 3.73, MgO: 34.87, CaO: 0.97 }, { SiO2: 54.1, TiO2: 0.51, Al2O3: 6.32, Cr2O3: 0.48, FeOt: 2.05, MgO: 16.87, CaO: 17.48, Na2O: 2.19 }]], o = { Pmin: 0, Pmax: 100 };
      for (const [P, T, Opx, Cpx] of X) { const q = L.recommendModels({ Opx, Cpx }, o).pairs[0], s = L.prepare({ Opx, Cpx }); assert.strictEqual(q.P, "P_NimisTaylor2000"); assert.ok(Math.abs(q.T_C - T) < 40 && Math.abs(q.P_kbar - P) < 7, `${q.T_C}, ${q.P_kbar}`); assert.match(L.limitWarning("P_Put2008_eq39", s), /peridotite/); }
      // without garnet the Cr-in-clinopyroxene pressure is only an upper limit
      { const [, , Opx, Cpx] = X[0], w = (x) => /only an upper limit/.test(L.limitWarning("P_NimisTaylor2000", L.prepare(x)) || ""); assert.ok(w({ Opx, Cpx })); assert.ok(w({ Cpx })); assert.ok(!w({ Opx, Cpx, Grt: { SiO2: 42.6, Al2O3: 20.9, Cr2O3: 1.8, FeOt: 7.9, MgO: 21.1, CaO: 5.2 } })); }
      // no Cr2O3 analysis: no barometer is left, and the reason is given; with garnet there is one
      { const [, , Opx, Cpx] = X[0], c = { ...Cpx, Cr2O3: undefined }, r = L.recommendModels({ Opx, Cpx: c }, o); assert.strictEqual(r.pairs.length, 0); assert.ok(r.thermometers.length > 3); assert.match(r.missing, /^no barometer can be recommended.*Nimis & Taylor \(2000\) Cr-in-Cpx: clinopyroxene Cr₂O₃ not entered/); assert.match(r.missing, /eq\. 39.*peridotite.*not entered/);
        assert.strictEqual(L.recommendModels({ Opx, Cpx }, o).missing, null); assert.strictEqual(L.recommendModels({ Opx: { SiO2: 55, Al2O3: 3, FeOt: 8, MgO: 31, CaO: 1 }, Ol: { SiO2: 40, FeOt: 11, MgO: 48 } }, o).missing.slice(0, 2), "no"); }
      // Cr-diopside alone (run P-8 of the same study, 40 kbar, 1150 °C): no equation for magmas; with little Na, little Cr, a melt or plagioclase they stay
      { const Cpx = { SiO2: 54.78, TiO2: 0.23, Al2O3: 2.2, Cr2O3: 0.71, FeOt: 2.95, MgO: 18.63, CaO: 19.58, Na2O: 0.91 }, r = L.recommendModels({ Cpx }, o), q = r.pairs[0]; assert.strictEqual(q.P, "P_NimisTaylor2000"); assert.ok(Math.abs(q.P_kbar - 40) < 2 && Math.abs(q.T_C - 1150) < 50); assert.strictEqual(r.disagree, null);
        const m = (x) => /Cr-diopside like/.test(L.limitWarning("P_Put2008_eq32a", L.prepare(x)) || ""); assert.ok(m({ Cpx })); for (const y of [{ Na2O: 0.3 }, { Cr2O3: 0.2 }, { FeOt: 9 }]) assert.ok(!m({ Cpx: { ...Cpx, ...y } })); assert.ok(!m({ Cpx, Pl: { SiO2: 50, Al2O3: 31, CaO: 14, Na2O: 3.5 } })); assert.ok(!m({ Cpx, Liq: { SiO2: 49, Al2O3: 15, FeOt: 9, MgO: 9, CaO: 11, Na2O: 2.5, K2O: 0.3 } })); }
      // the best pairs differ by more than 1.5 times their combined error
      { const Amp = { SiO2: 42.2, TiO2: 0.3, Al2O3: 17.61, FeOt: 17.37, MnO: 0.29, MgO: 7.01, CaO: 11.05, Na2O: 1.25, K2O: 0.29 }, Pl = { SiO2: 53.05, Al2O3: 29.95, CaO: 12.33, Na2O: 4.55, K2O: 0.05 }, r = L.recommendModels({ Amp, Pl }, o), [a, b] = r.pairs; assert.ok(Math.abs(a.T_C - b.T_C) > 1.5 * Math.hypot(a.sdT, b.sdT)); assert.match(r.disagree, /^the best pairs do not agree: 645 °C.*but 837 °C/); assert.strictEqual(L.recommendModels({ Amp, Pl }, { ...o, topOnly: true }).disagree, r.disagree); }
      // the same pyroxenes with a melt may be boninitic: then the magma equations stay
      assert.ok(!/peridotite/.test(L.limitWarning("P_Put2008_eq39", L.prepare({ Opx: X[0][2], Cpx: X[0][3], Liq: { SiO2: 55, Al2O3: 12, FeOt: 8, MgO: 12, CaO: 9, Na2O: 1.5, K2O: 0.5 } })) || ""));
      // Al in orthopyroxene: the older barometers only up to 0.25 wt% TiO2
      const w = (TiO2) => L.limitWarning("P_Brey1990", L.prepare({ Opx: { ...X[0][2], TiO2 }, Grt: { SiO2: 42.6, TiO2: 0.5, Al2O3: 20.9, Cr2O3: 1.8, FeOt: 7.9, MgO: 21.1, CaO: 5.2 } })); assert.match(w(0.3), /use Taylor \(1998\)/); assert.ok(!/Taylor/.test(w(0.2) || ""));
      // Cr-diopside with Mg-rich garnet is peridotite: no eclogite barometer
      const g = { SiO2: 42.6, Al2O3: 20.9, Cr2O3: 1.8, FeOt: 7.9, MgO: 21.1, CaO: 5.2 }, b = (Cpx, Grt) => /garnet peridotite/.test(L.limitWarning("P_Beyer2015", L.prepare({ Cpx, Grt })) || ""); assert.ok(b(X[0][3], g)); assert.ok(!b({ ...X[0][3], Cr2O3: 0.1 }, g)); assert.ok(!b(X[0][3], { ...g, FeOt: 16, MgO: 14 })); }
    { // Metapelite: with biotite the barometer that needs no Al2SiO5 mineral comes first; without biotite GASP stays, with its condition
      const M = { Grt: { SiO2: 37.5, Al2O3: 21.2, FeOt: 33, MnO: 1.5, MgO: 4, CaO: 2.5 }, Bt: { SiO2: 35.5, TiO2: 2.2, Al2O3: 19, FeOt: 19, MgO: 10, K2O: 9.2, Na2O: 0.2 }, Pl: { SiO2: 61, Al2O3: 24.3, CaO: 5.8, Na2O: 8.2, K2O: 0.1 } };
      const q = L.recommendModels(M, { P_kbar: 7, T_K: 930, Pmin: 0, Pmax: 70 }), g = q.barometers.find((x) => x.id === "P_Koziol1988_GASP"); assert.ok(/^P_Wu2004/.test(q.pairs[0].P), q.pairs[0].P); assert.ok(/upper limit/.test(g.why.join(" "))); }
    { // Micas: sillimanite schist 7A with the oxides of the calculator of Wu (2020): 596.1 °C, 4.72 kbar. No pressure is chosen until the Al2SiO5 mineral is known
      const m = { Bt: { SiO2: 39.4, TiO2: 2.2, Al2O3: 18.9, FeOt: 17.5, MnO: 0.06, MgO: 10, Na2O: 0.26, K2O: 8.7 }, Ms: { SiO2: 45.8, TiO2: 0.66, Al2O3: 36.5, FeOt: 1, MnO: 0.01, MgO: 0.19, CaO: 0.02, Na2O: 1.2, K2O: 9.4 } }, o = { Pmin: 0, Pmax: 70 }, best = (x) => L.recommendModels(x, o).pairs[0];
      const s = L.prepare(m), c = s.Ms.cat; assert.ok(Math.abs(L.evaluate("T_WuChen2015_Bt", s, { P_kbar: 4.8368 }) - 273.15 - 596.13) < 0.05); assert.ok(Math.abs(L.evaluate("P_Wu2020_Sil", s, { T_K: 869.28 }) - 4.722) < 0.005);
      assert.ok(Math.abs(L.evaluate("T_WuChen2015_Ms", s, { P_kbar: 5 }) - 273.15 - Math.E ** 7.258 * c.Ti ** 0.289 * 5 ** 0.031 * Math.E ** (0.158 * c.Mg / (c.Mg + c.Fe))) < 1e-9);
      assert.strictEqual(best(m), undefined); assert.ok(/which Al₂SiO₅ mineral/.test(L.limitWarning("P_Wu2020_Ky", s))); assert.strictEqual(best({ ...m, Al2SiO5: "none" }), undefined);
      for (const [k, id] of [["ky", "Ky"], ["sil", "Sil"], ["and", "And"]]) { const q = best({ ...m, Al2SiO5: k }); assert.strictEqual(q.P, `P_Wu2020_${id}`); if (k !== "and") assert.strictEqual(q.T, "T_WuChen2015_Bt"); }
      const mc = (a, t, p, id) => { const r = L.mineralCheck(a, t + 273.15, p, id); return r && (r.ok ? "in" : r.far ? "far" : "near"); }; // triple point 550 °C, 4.5 kbar
      for (const [a, t, p, w] of [["sil", 600, 5, "in"], ["sil", 652, 6.8, "near"], ["sil", 700, 9, "far"], ["sil", 540, 4.4, "near"], ["sil", 500, 3, "far"], ["ky", 600, 5.6, "in"], ["ky", 600, 5, "near"], ["ky", 700, 5, "far"], ["and", 500, 3, "in"], ["and", 600, 4, "near"], ["and", 500, 5.2, "far"], ["and", 850, 2, "far"], ["none", 600, 5, null], [undefined, 600, 5, null]]) assert.strictEqual(mc(a, t, p), w, [a, t, p].join());
      assert.ok(/no test here/.test(L.mineralCheck("sil", 873.15, 5, "P_Wu2020_Sil").text)); assert.ok(/kyanite field, 2.6 kbar above the sillimanite field/.test(L.mineralCheck("sil", 923.15, 9.17).text));
      assert.ok(/andalusite field.*sillimanite/.test(L.polymorphWarning("P_Wu2020_Sil", 850, 2))); assert.strictEqual(L.polymorphWarning("P_Wu2020_Ky", 850, 7), null); assert.strictEqual(L.polymorphWarning("P_Wu2020_And", 750, 2), null);
      const g = { Grt: { SiO2: 37.5, Al2O3: 21.2, FeOt: 33, MnO: 1.5, MgO: 4, CaO: 2.5 }, Pl: { SiO2: 61, Al2O3: 24.3, CaO: 5.8, Na2O: 8.2, K2O: 0.1 } }, all = { ...m, ...g, Al2SiO5: "sil" }; // garnet comes first, and GASP is the one for sillimanite
      assert.ok(/^P_Wu2004/.test(best(all).P) && !/WuChen/.test(best(all).T)); assert.strictEqual(best({ ...m, Grt: g.Grt, Al2SiO5: "sil" }).P, "P_Wu2019");
      const ids = (x) => L.ensemblePT(x, o).pairs.map((q) => q.P); assert.ok(ids(all).includes("P_Koziol1988_GASP_sil") && !ids(all).includes("P_Koziol1988_GASP")); assert.ok(!ids({ ...g, Bt: m.Bt, Al2SiO5: "none" }).some((q) => /GASP/.test(q)));
      assert.ok(/melt entered/.test(L.limitWarning("T_WuChen2015_Bt", L.prepare({ ...m, Liq: A.Liq })))); assert.ok(/made for metapelites/.test(L.limitWarning("T_WuChen2015_Bt", L.prepare({ ...m, Amp: A.Amp })))); }
    { // Garnet + muscovite without biotite (Wu & Zhao, 2006). Inside its limits the thermometer is used, outside it is left out; with biotite, garnet–biotite stays first
      const m = { Grt: { SiO2: 37.5, Al2O3: 21.2, FeOt: 33, MnO: 1.5, MgO: 4, CaO: 2.5 }, Pl: { SiO2: 61, Al2O3: 24.3, CaO: 5.8, Na2O: 8.2, K2O: 0.1 }, Ms: { SiO2: 46.5, TiO2: 0.6, Al2O3: 35, FeOt: 1.1, MgO: 0.9, Na2O: 1.1, K2O: 9.4 } }, o = { Pmin: 0, Pmax: 70 };
      const s = L.prepare(m), p = L.recommendModels(m, o).pairs[0]; assert.strictEqual(L.limitWarning("T_WuZhao2006", s), null); assert.strictEqual(p.T, "T_WuZhao2006"); assert.ok(/^P_WuZhao2006/.test(p.P), p.P); assert.ok(/rough estimate/.test(p.why.join(" ")));
      const q = { ...m, Ms: { ...m.Ms, MgO: 2.6, SiO2: 49, Al2O3: 31 } }; assert.ok(/outside the compositions/.test(L.limitWarning("T_WuZhao2006", L.prepare(q)))); assert.ok(!L.ensemblePT(q, o).pairs.some((x) => x.T === "T_WuZhao2006"));
      assert.strictEqual(L.recommendModels({ ...m, Bt: { SiO2: 35.5, TiO2: 2.2, Al2O3: 19, FeOt: 19, MgO: 10, K2O: 9.2, Na2O: 0.2 } }, o).pairs[0].T, "T_Holdaway2000"); assert.ok(/clinopyroxene present/.test(L.limitWarning("P_WuZhao2006_Fe", L.prepare({ ...m, Cpx: A.Cpx })))); }
    { // Chlorite + quartz (Bourdelle et al., 2013), written out again from Tables 3 and 4 for one analysis of Table 2 (chl26, 204 °C)
      const m = { Chl: { SiO2: 27.92, Al2O3: 21.72, FeOt: 23.3, MnO: 0.11, MgO: 14.57, K2O: 0.38 } }, s = L.prepare(m), { Si, Al, Fe, Mg } = s.Chl.cat, q = 4 - Si, x = Al - 2 * q, r = 2 - q - x / 2, M = r * Mg / (Mg + Fe), id = "T_Bourdelle2013";
      const K = ((q / 2) ** 4 * ((Mg - M) / 4) ** 4) ** 3 / (((2 - q) / 2) ** 2 * ((Mg - M) / 4) ** 4 * (M / 2) ** 2 * (256 * (2 - q) / 2 * (q / 2) ** 2 * (x / 4) * ((Mg - M) / 4) ** 2 * (x / 4) ** 2) ** 3);
      const t = L.evaluate(id, s) - 273.15; assert.ok(Math.abs(t - (9400 / (23.4 - Math.log10(K)) - 273)) < 1e-9); assert.ok(Math.abs(t - 185) < 5, "chl26 " + t); assert.ok(L.plausible(id, 370) && !L.plausible("T_FerrySpear1978", 370));
      assert.strictEqual(L.limitWarning(id, s, 1), null); assert.ok(/outside 0–4 kbar/.test(L.limitWarning(id, s, 6))); assert.ok(/K₂O/.test(L.limitWarning(id, L.prepare({ Chl: { ...m.Chl, K2O: 1.2 } }), 1)));
      for (const c of [{ SiO2: 26, Al2O3: 18, FeOt: 28, MgO: 14 }, { SiO2: 25, Al2O3: 17, FeOt: 30, MgO: 14 }]) { const no = L.prepare({ Chl: c }); assert.ok(no.Chl.vac < 0.002 && !Number.isFinite(L.evaluate(id, no))); } // 0.001 and −0.11 vacancies: no result
      const all = { ...pelite, Chl: m.Chl }; assert.ok(/grew later/.test(L.limitWarning(id, L.prepare(all), 1))); assert.ok(!L.recommendModels(all, opt).pairs.some((p) => p.T === id) && !L.ensemblePT(all, opt).pairs.some((p) => p.T === id));
      const one = L.recommendModels(m, { P_kbar: 1, T_K: 450 }); assert.deepStrictEqual([one.thermometers.length, one.pairs.length], [1, 0]); }
    // Nakamura (2009): values of a second, separate typing of the printed equation, and the two limits
    { const s = (Ca, Mg, Fe, Mn, Al, F, M) => ({ Grt: { XGrs: Ca / 3, cat: { Ca, Mg, Fe, Mn } }, Cpx: { cat: { Al, Fe: F, Mg: M } } }), e = L.EQ.T_Nakamura2009;
      const a = s(0.75, 1.35, 0.85, 0.05, 0.4, 0.1, 0.5), b = s(1.32, 0.6, 1.05, 0.03, 0.35, 0.2, 0.45);
      assert.ok(Math.abs(e.fn(a, 30) - 273.15 - 1046.008) < 0.01 && Math.abs(e.fn(b, 50) - 273.15 - 1174.785) < 0.01);
      assert.strictEqual(L.limitWarning("T_Nakamura2009", a), null);
      for (const id of ["T_EllisGreen1979", "T_Powell1985", "T_Krogh1988", "T_Ravna2000"]) { const g = (x, m = 0.02) => ({ ...a, Grt: { ...a.Grt, XCa_FMC: x, XGrs: x, XSps: m, MgNo: 0.5 } }); assert.strictEqual(L.limitWarning(id, g(0.45)), null); assert.ok(/0\.55.*0\.5/.test(L.limitWarning(id, g(0.55))));
        assert.strictEqual(/Mn/.test(L.limitWarning(id, g(0.3, 0.2)) || ""), id !== "T_Ravna2000"); } // garnet rich in Mn: only Ravna (2000) of these has an Mn term
      { const g = (Ca, Mg, Mn) => ({ Grt: { XGrs: 0.2, XSps: Mn }, Cpx: { cat: { Ca, Mg, Fe: 1 - Ca - Mg } } }); assert.strictEqual(L.limitWarning("T_Ganguly1996", g(0.43, 0.4, 0.3)), null); assert.ok(/0\.48/.test(L.limitWarning("T_Ganguly1996", g(0.48, 0.4, 0.3)))); }
      assert.ok(/Grs/.test(L.limitWarning("T_Nakamura2009", s(1.8, 0.6, 0.6, 0, 0.35, 0.2, 0.45)))); assert.ok(/Al/.test(L.limitWarning("T_Nakamura2009", s(0.75, 1.35, 0.85, 0.05, 0.7, 0.1, 0.5)))); }
    // an equation that fails because an oxide is missing says which one
    const at = { P_kbar: 20, T_K: 1448 };
    assert.deepStrictEqual(L.missingOxides("T_Brey1990_Na", t, at), ["Na₂O in Opx"]); assert.strictEqual(L.missingOxides("T_Taylor1998", t, at), null);
    const melt = { Liq: { SiO2: 72, TiO2: 0.3, Al2O3: 14, FeOt: 2, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2 } };
    for (const [id, x] of [["T_Watson1983_Zrc", "Zr in Liq"], ["T_Klein2026_Ap", "P₂O₅ in Liq"], ["fO2_Kress1991", "Fe³⁺/ΣFe in Liq"]]) assert.deepStrictEqual(L.missingOxides(id, melt, at), [x]);
    passed++;
  }
  { // measured errors replace the published SEE in the calculations of magmatic systems only, and both are shown
    const E = L.EQ.T_Put1996_eqT2, G = L.EQ.T_FerrySpear1978;
    assert.deepStrictEqual(L.seeOf(E), { abs: L.testedOf(E).err }); assert.ok(L.testedOf(E).err > 100 && L.errText(E).includes(E.see));
    assert.strictEqual(L.testedOf(G), null); assert.strictEqual(L.errText(G), G.see);
    for (const e of L.EQUATIONS) { const q = L.testedOf(e); if (q) assert.ok(q.n >= 30 && q.studies >= (e.see === "not stated" ? 9 : 10) && q.err > 0 && /^(cpx|opx|ol|plag|amp|two|fe|liq)_/.test(e.system), e.id); }
    passed++;
  }
  { // draws below 0 kbar are kept: same spread as a search that starts far below zero; a P min above 0 is respected
    const shallow = { Cpx: { SiO2: 52.5, TiO2: 0.5, Al2O3: 2.2, FeOt: 7, MgO: 16.5, CaO: 20.5, Na2O: 0.22 } }, run = (Pmin) => L.monteCarloPT("T_Wang2021_eq2", "P_Wang2021_eq1", shallow, { N: 400, seed: 3, calibration: true, Pmin, Pmax: 70 });
    const m = run(0), wide = run(-20);
    assert.ok(m.below > 20 && Math.abs(m.P_kbar.sd / wide.P_kbar.sd - 1) < 0.05 && Math.abs(m.P_kbar.median - wide.P_kbar.median) < 0.1, JSON.stringify([m.below, m.P_kbar, wide.P_kbar]));
    assert.ok(run(1).points.every((q) => q.P_kbar >= 1));
  }
  const mc0 = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", pelite, Object.assign({ N: 20, rel: 0, floor: 0 }, opt));
  assert.ok(Number.isNaN(mc0.rho) && mc0.T_C.sd < 1e-9, "rho undefined without spread"); passed++;

  const R = require("../lithopt-report.js");
  const rep = R.build({ L, sample: pelite, system: "grt_bt", cond: { P_kbar: 6, T_C: 650 }, eqOpt: opt.eqOpt, date: "test",
    pt: { tId: "T_FerrySpear1978", pId: "P_Koziol1988_GASP", det, solveOpt: opt, mc: { N: 200, rel: 0.02, floor: 0.02, seed: 42 } }, ens: L.ensemblePT(pelite, opt) });
  for (const must of ["## 1. Summary", "## 2. Compositions", "## 3. Equations", "## 4. Uncertainty", "## 5. Coupled solution", "## 6. Diagram", "Variance budget", "X_Alm 0.663", "Fe–Mg cation exchange", "Net-transfer reaction", "intermediate T/P"])
    assert.ok(rep.markdown.includes(must), "report contains: " + must);
  assert.ok(rep.mcTotal.T_C.sd > rep.mcAnalytical.T_C.sd, "calibration error widens the Monte Carlo spread");
  const html = R.toHtml(rep.markdown + "\n\n<script>alert(1)</script>");
  assert.ok(html.includes("<table>") && html.includes("<h2>") && !html.includes("<script>"), "report HTML is built and escaped");
  assert.ok(/allow no thermometer–barometer pair/.test(R.build({ L, sample: { Chl: A.Chl }, system: "chl_qz", cond: { P_kbar: 1, T_C: 200 } }).markdown)); passed++;
  const noPt = R.build({ L, sample: { Amp: A.Amp }, system: "amp_only", cond: { P_kbar: 5, T_C: 950 } });
  assert.ok(noPt.markdown.includes("No coupled P–T solution") && noPt.markdown.includes("Empirical single-phase"), "report without a P–T solution");
  passed += 4;
}

// ---- per-phase Fe3+ treatment (sensitivity option; default unchanged) ----
{
  const g = { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5, Na2O: 0.03, K2O: 0.01 };
  const b = { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, CaO: 0.08, Na2O: 0.25, K2O: 9.4 };
  const T = (feMode) => L.evaluate("T_FerrySpear1978", L.prepare({ Grt: g, Bt: b, feMode }), { P_kbar: 6 });
  close(T({ Grt: { mode: "allFe2" } }), T(), 1e-12, "allFe2 is the default");
  const c = L.droopRecalc(g, 12, 8).cat;
  close(L.fe3Fraction("Grt", g, { mode: "droop" }), c.Fe3 / c.Fe, 1e-12, "Droop fraction from droopRecalc");
  assert.strictEqual(L.fe3Fraction("Bt", b, { mode: "droop" }), 0, "no Droop estimate without a fixed cation total"); passed++;
  assert.strictEqual(L.fe3Fraction("Grt", g, { mode: "fixed", ratio: 7 }), 1, "fixed ratio is clamped to [0, 1]"); passed++;
  assert.ok(T({ Grt: { mode: "fixed", ratio: 0.1 } }) > T(), "less Fe2+ in garnet raises the Grt–Bt temperature"); passed++;
  const mc = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", { Grt: g, Bt: b, Pl: { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 }, feMode: { Grt: { mode: "droop" } } },
    { N: 20, Pmin: 0, Pmax: 70, eqOpt: { gammaGrs: 1, gammaAn: 1 } });
  assert.ok(mc.points.length === 20, "Monte Carlo keeps the Fe3+ setting out of the perturbation"); passed++;
}

{ // Ridolfi & Renzulli (2012) stated limit Mg/(Mg + Fe2+) > 0.5
  const amp = { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 };
  assert.strictEqual(L.limitWarning("T_Ridolfi2012", L.prepare({ Amp: amp })), null, "Mg-rich amphibole passes the RR12 limit"); passed++;
  assert.ok(/≤ 0.5/.test(L.limitWarning("P_Ridolfi2012_1a", L.prepare({ Amp: Object.assign({}, amp, { FeOt: 25, MgO: 5 }) }))), "Fe-rich amphibole is flagged"); passed++;
  assert.strictEqual(L.limitWarning("P_Ridolfi2010", L.prepare({ Amp: amp })), null, "equations without a stated limit give no warning"); passed++;
}

{ // 4.4: Wang et al. (2021) eq. 2 against the authors' sheet (Table S2, row 9: Villiger et al. 2007, SV89 → 1252.992 °C)
  const cpx = { SiO2: 52.45, TiO2: 0.25, Al2O3: 5.08, Cr2O3: 1.02, FeOt: 5.64, MnO: 0.22, MgO: 19.86, CaO: 16.53, Na2O: 0.31, K2O: 0 };
  assert.ok(Math.abs(L.evaluate("T_Wang2021_eq2", L.prepare({ Cpx: cpx }), { opt: { meltH2O: 0 } }) - 273.15 - 1252.992) < 0.01, "Wang eq. 2 reproduces the sheet"); passed++;
  // two-layer crust: 15 km at 2700 then 2900 kg/m3; constant model unchanged
  const P1 = 15e3 * 2700 * 9.81 / 1e8;
  assert.ok(Math.abs(L.pressureToDepth(P1, "two_layer", 2700, { h1: 15, rho2: 2900 }) - 15) < 1e-9); passed++;
  assert.ok(Math.abs(L.pressureToDepth(P1 + 2900 * 9.81 * 1e4 / 1e8, "two_layer", 2700, { h1: 15, rho2: 2900 }) - 25) < 1e-9, "10 km of lower layer"); passed++;
  // Putirka (1999) component tests appear only when T is given
  const X = { P_kbar: 0.548, T_C: 1000, // Blatter & Carmichael (2001), first experiment of the Neave & Putirka (2017) calibration set
    Liq: { SiO2: 64.58, TiO2: 0.68, Al2O3: 16.98, FeOt: 3.628798, MnO: 0.06, MgO: 1.65, CaO: 4.25, Na2O: 4.64, K2O: 2.26, Cr2O3: 0.03, P2O5: 0, H2O: 2.53 },
    Cpx: { SiO2: 51.51, TiO2: 0.7, Al2O3: 2.76, FeOt: 7.5, MnO: 0.2, MgO: 15.73, CaO: 20.49, Na2O: 0.29, K2O: 0, Cr2O3: 0.03 } };
  const s = L.prepare({ Cpx: X.Cpx, Liq: X.Liq });
  assert.ok(!L.equilibriumTests(s).some((t) => /1999/.test(t.name))); passed++;
  assert.strictEqual(L.equilibriumTests(s, { T_K: X.T_C + 273.15, P_kbar: X.P_kbar }).filter((t) => /1999/.test(t.name) && t.pass).length, 2, "an experiment passes EnFs and CaTs"); passed++;
}

{ // Putirka (2016) amphibole–liquid: worked example of Table 4c (eq. 7a 6.2, 7b 4.3 kbar; eq. 9 963 °C; K_D 0.27)
  const s = L.prepare({ Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 },
    Liq: { SiO2: 62.317, TiO2: 0.593, Al2O3: 17.015, FeOt: 5.579, MnO: 0.147, MgO: 1.494, CaO: 5.199, Na2O: 3.8, K2O: 3.84, P2O5: 0.321, H2O: 5 } });
  assert.strictEqual(L.evaluate("P_Put2016_eq7a", s).toFixed(1), "6.2"); passed++;
  assert.strictEqual(L.evaluate("P_Put2016_eq7b", s).toFixed(1), "4.3"); passed++;
  assert.strictEqual((L.evaluate("T_Put2016_eq9", s) - 273.15).toFixed(0), "963"); passed++;
  assert.strictEqual(L.equilibriumTests(s).find((t) => /Amp–liq/.test(t.name)).value.toFixed(2), "0.27"); passed++;
  // Mutch et al. (2016): Table 11, FY1305, Al_tot 0.719 apfu
  const a = L.prepare({ Amp: { SiO2: 50.72, TiO2: 0.62, Al2O3: 4.22, FeOt: 11.72, MnO: 0.41, MgO: 15.97, CaO: 12.20, Na2O: 0.95, K2O: 0.44 } });
  assert.ok(Math.abs(a.Amp.c13.Al - 0.719) < 0.003); passed++;
}

{ // 4.5: Pu et al. (2017) against Pu et al. (2021) Tables 4–5, run 22 (1 bar): T_Mg 1234 °C, T_Ni 1201 °C
  const s = L.prepare({ Ol: { SiO2: 41.25, Al2O3: 0.09, Cr2O3: 0.06, FeOt: 10.98, MnO: 0.17, MgO: 46.7, CaO: 0.22, NiO: 0.52 },
    Liq: { SiO2: 52.29, TiO2: 0.76, Al2O3: 17.53, FeOt: 7.47, MnO: 0.13, MgO: 9.0, CaO: 8.72, Na2O: 3.34, K2O: 0.63, P2O5: 0.13, Ni_ppm: 283 } });
  assert.strictEqual((L.evaluate("T_Pu2017_Mg", s, { P_kbar: 0.001 }) - 273.15).toFixed(0), "1234"); passed++;
  assert.strictEqual((L.evaluate("T_Pu2017_Ni", s, {}) - 273.15).toFixed(0), "1201"); passed++;
  // Toplis (2005) eq. 10 test is added only when T is known; this run passes it
  assert.ok(!L.equilibriumTests(s).some((t) => /Toplis/.test(t.name))); passed++;
  assert.ok(L.equilibriumTests(s, { T_K: 1498.15, P_kbar: 0.001 }).find((t) => /Toplis/.test(t.name)).pass); passed++;
  // Holland & Blundy (1994): Mutch et al. (2016) FY1301 hornblende with Ab72 plagioclase at 1.4 kbar.
  // Independent reference (Thermobar 1.0.73, run locally): A 932.5 K, B 908.6 K.
  const ab = 0.72, an = 1 - ab, mw = { SiO2: 60.083, Al2O3: 101.961, CaO: 56.077, Na2O: 61.979 };
  const pl = { SiO2: (2 * an + 3 * ab) * mw.SiO2, Al2O3: (an + ab / 2) * mw.Al2O3, CaO: an * mw.CaO, Na2O: (ab / 2) * mw.Na2O };
  const h = L.prepare({ Amp: { SiO2: 49.17, TiO2: 0.57, Al2O3: 4.99, FeOt: 13.27, MnO: 0.45, MgO: 14.0, CaO: 12.25, Na2O: 0.73, K2O: 0.45 }, Pl: pl });
  assert.ok(Math.abs(L.evaluate("T_HB1994_A", h, { P_kbar: 1.4 }) - 932.5) < 0.1); passed++;
  assert.ok(Math.abs(L.evaluate("T_HB1994_B", h, { P_kbar: 1.4 }) - 908.6) < 0.1); passed++;
  // Nimis & Taylor (2000) and Nickel & Green (1985) give garnet-peridotite conditions for the mantle presets
  const c = L.solvePT("T_NimisTaylor2000", "P_NimisTaylor2000", L.prepare({ Cpx: { SiO2: 54.5, TiO2: 0.2, Al2O3: 2.5, Cr2O3: 1.6, FeOt: 2.2, MnO: 0.08, MgO: 16.5, CaO: 20.0, Na2O: 1.6 } }));
  assert.ok(c.converged && c.T_K > 1200 && c.T_K < 1350 && c.P_kbar > 30 && c.P_kbar < 45); passed++;
  const g = L.prepare({ Opx: { SiO2: 57.5, TiO2: 0.05, Al2O3: 0.9, Cr2O3: 0.35, FeOt: 5.0, MnO: 0.12, MgO: 34.8, CaO: 0.85, Na2O: 0.15 },
    Grt: { SiO2: 41.9, TiO2: 0.1, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1, Na2O: 0.03 } });
  assert.ok(Math.abs(L.evaluate("P_NickelGreen1985", g, { T_K: 1273.15 }) - L.evaluate("P_Brey1990", g, { T_K: 1273.15 })) < 2, "close to Brey & Köhler"); passed++;
}

{ // Waters & Lange (2015): calibration run #41 (Berndt et al., 2005; Appendix C), measured 4.78 wt% H2O; model SEE 0.35 wt%
  const an = 0.877, ab = 0.123, pl = { CaO: an * 56.077, Na2O: ab / 2 * 61.979, Al2O3: (an + ab / 2) * 101.961, SiO2: (2 * an + 3 * ab) * 60.083 };
  const s = L.prepare({ Pl: pl, Liq: { SiO2: 51.13, TiO2: 0.98, Al2O3: 18.17, FeOt: 8.62, MgO: 6.03, CaO: 12.19, Na2O: 2.43, K2O: 0.07 } });
  assert.ok(Math.abs(L.evaluate("H_Waters2015", s, { T_K: 1323.15, P_kbar: 2.02 }) - 4.78) < 0.7); passed++;
}

{ // Hasterok & Chapman (2011) geotherms: 19 curves, 30–120 mW/m²; a hotter surface heat flow is hotter at every pressure
  const G = require("../lithopt-geotherms.js"), q = Object.keys(G).map(Number);
  assert.deepStrictEqual(q, Array.from({ length: 19 }, (_, i) => 30 + 5 * i)); passed++;
  assert.ok(G[40].every(([p, t], i) => i === 0 || (p > G[40][i - 1][0] && t > G[40][i - 1][1])), "P and T increase with depth"); passed++;
  assert.ok(G[80][25][1] > G[60][25][1] && G[60][25][1] > G[40][25][1], "hotter at 50 km for higher heat flow"); passed++;
}

{ // Calibration-domain summaries: Neave & Putirka (2017) and Wang et al. (2021); equations without one return null
  const cpx = { SiO2: 51.2, TiO2: 0.33, Al2O3: 7.25, FeOt: 5.89, MnO: 0.16, MgO: 17.7, CaO: 17.5, Na2O: 0.44 }; // Wang et al. (2021) Table S1, Baker & Eggler (1987) run 802
  for (const id of ["P_Wang2021_eq1", "T_Wang2021_eq2"]) { const a = L.applicability(id, { Cpx: cpx }); assert.strictEqual(a.status, "inside", id); assert.strictEqual(a.n, 559); passed += 2; }
  const omph = { SiO2: 55.5, TiO2: 0.1, Al2O3: 10.5, FeOt: 4.0, MnO: 0.05, MgO: 9.0, CaO: 13.8, Na2O: 6.8 }; // omphacite, far from any magmatic calibration
  assert.strictEqual(L.applicability("P_Wang2021_eq1", { Cpx: omph }).status, "outside"); passed++;
  assert.strictEqual(L.applicability("P_Put2008_eq32a", { Cpx: cpx }), null, "no summary, no verdict"); passed++;
  assert.deepStrictEqual(Object.keys(L.DOMAINS()).sort(), ["NeavePutirka2017", "Wang2021"]); passed++;
}

// ensemble: garnet lherzolite, where barometers for magmas and for garnet peridotite disagree
{
  const smp = { Cpx: { SiO2: 52.4, TiO2: 0.35, Al2O3: 4.1, Cr2O3: 0.9, FeOt: 3.1, MnO: 0.09, MgO: 16.2, CaO: 20.3, Na2O: 1.2, K2O: 0.01 },
    Opx: { SiO2: 56.8, TiO2: 0.08, Al2O3: 0.9, Cr2O3: 0.3, FeOt: 6.1, MnO: 0.13, MgO: 34.1, CaO: 0.85, Na2O: 0.12 },
    Grt: { SiO2: 41.9, TiO2: 0.1, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1, Na2O: 0.03 } };
  const all = L.ensemblePT(smp, {}), some = L.ensemblePT(smp, { systems: ["grt_opx"] });
  assert.ok(all.conflictP && all.conflictP.high.median - all.conflictP.low.median > 20, "barometers disagree"); passed++;
  assert.ok(!some.conflictP, "garnet-orthopyroxene barometers agree"); passed++;
  for (const q of all.pairs.filter((x) => x.plausible && x.inDomain)) for (const [id, v] of [[q.T, q.T_C + 273.15], [q.P, q.P_kbar]]) {
    const r = L.applicability(id, smp) ? null : L.statedRange(id, v); assert.ok(!r || r.inside, `${id} outside its stated range counted as within limits`);
  }
  passed++;
}
// neural-network estimate: same numbers as scikit-learn, and its guards
{
  const ML = require("../lithopt-ml.js");
  for (const [k, run] of [["pair", ML.fromFeatures], ["only", ML.onlyFromFeatures]]) for (const r of require("./ml_reference.json")[k]) { const q = run(r.x); assert.ok(Math.abs(q.P_kbar - r.P_kbar) < 0.02 && Math.abs(q.T_C - r.T_C) < 0.3, `network: ${q.P_kbar} against ${r.P_kbar}`); }
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 };
  const q = ML.predict({ Cpx, Liq }), h = ML.predict({ Cpx, Liq: Object.assign({ H2O: 4 }, Liq) });
  assert.ok(q.P_kbar > -1 && q.P_kbar < 8 && q.T_C > 1050 && q.T_C < 1250 && !q.tooDeep && q.P90 > q.P68); assert.strictEqual(q.P_kbar, h.P_kbar);
  const only = ML.predict({ Cpx }), s = ML.sensitivity({ Cpx, Liq });
  assert.ok(only.only && !q.only && only.P90 > q.P90 && only.T90 > q.T90, "without melt the interval is wider");
  for (const [k, p] of [["Opx", { SiO2: 54 }], ["Grt", { SiO2: 41 }], ["Liq", { SiO2: 50 }]]) assert.strictEqual(ML.predict({ Cpx, [k]: p }), null, `no clinopyroxene-only estimate with ${k}`);
  const up = ML.predict({ Cpx: { ...Cpx, [s.P[0].oxide]: Cpx[s.P[0].oxide] * 1.02 }, Liq }).P_kbar - q.P_kbar;
  assert.ok(s.P[0].phase !== "Cpx" || Math.abs(up - s.P[0].dP) < 0.1 * Math.abs(up) + 0.02, `sensitivity ${s.P[0].dP} against ${up}`); passed += 3;
  assert.strictEqual(ML.predict({ Cpx: { SiO2: 50 }, Liq }), null);
  const deep = ML.predict({ Cpx: { SiO2: 55, Al2O3: 10, FeOt: 4, MgO: 13, CaO: 12, Na2O: 5 }, Liq: { SiO2: 46, TiO2: 1, Al2O3: 11, FeOt: 10, MgO: 20, CaO: 10, Na2O: 1.5 } });
  assert.ok(deep.tooDeep || deep.status === "outside", "deep sample must be flagged"); passed += 5;
  // pressure equation found by data search: value worked out separately from the printed formula
  const NoMn = (o) => Object.assign({}, o, { MnO: 0 }), eq = ML.equation({ Cpx: NoMn(Cpx), Liq: NoMn(Liq) });
  assert.ok(Math.abs(eq.P_kbar - 4.68257) < 1e-3 && !eq.high, `data-search equation: ${eq.P_kbar}`);
  assert.strictEqual(ML.equation({ Cpx, Liq: Object.assign({}, Liq, { Na2O: 0 }) }), null);
  assert.ok(ML.equation({ Cpx: { SiO2: 55, Al2O3: 10, FeOt: 4, MgO: 13, CaO: 12, Na2O: 5 }, Liq: { SiO2: 46, TiO2: 1, Al2O3: 11, FeOt: 10, MgO: 20, CaO: 10, Na2O: 1.5 } }).high, "deep sample must be flagged by the equation"); passed += 3;
  // analysis equal to the training mean: finite share, not 0/0
  for (const [id, d] of Object.entries(L.DOMAINS()).map(([, d]) => [d.equations[0], d])) {
    const smp = {}; d.features.forEach((f, i) => { const [p, o] = f.split("_"); (smp[p] = smp[p] || {})[o] = d.mean[i]; });
    const a = L.applicability(id, smp); assert.ok(a && Number.isFinite(a.main.share), `share at the mean of ${id}`); passed++;
  }
}
{ // limits: composition (authors' text), calibration data, and the ensemble follow the same rule
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, basalt = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 }, dacite = { SiO2: 66, TiO2: 0.6, Al2O3: 16, FeOt: 4, MnO: 0.1, MgO: 1.5, CaO: 4, Na2O: 4, K2O: 2.5 };
  const why = (id, Liq) => L.outsideLimits(id, { Cpx, Liq }, L.prepare({ Cpx, Liq }), 5);
  assert.strictEqual(why("P_Wang2021_eq1", basalt), null); assert.match(why("P_Wang2021_eq1", dacite), /subalkaline/);
  assert.match(why("P_Neave2017", Object.assign({}, basalt, { K2O: 9 })), /Liq K2O/);
  const e = L.ensemblePT({ Cpx, Liq: dacite }, { Pmin: 0, Pmax: 30 }), w = e.pairs.filter((q) => q.plausible && /Wang2021/.test(q.T + q.P));
  assert.ok(w.length && w.every((q) => !q.inDomain), "a broken compositional limit is not within limits"); passed += 4;
}
{ // blank P and T (0 kbar, 0 °C) must not remove T-dependent barometers from the choice of a pair
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 66, TiO2: 0.6, Al2O3: 16, FeOt: 4, MnO: 0.1, MgO: 1.5, CaO: 4, Na2O: 4, K2O: 2.5 };
  const top = (c) => L.recommendModels({ Cpx, Liq }, { ...c, Pmin: 0, Pmax: 70 }), blank = top({ P_kbar: 0, T_K: 273.15 }), real = top({ P_kbar: 2, T_K: 1440 });
  assert.strictEqual(blank.pairs[0].P, real.pairs[0].P); assert.ok(L.EQ[blank.pairs[0].P].kind === "P" && blank.pairs.some((q) => q.P === "P_Neave2017")); assert.strictEqual(blank.pairs[0].T, real.pairs[0].T); assert.strictEqual(blank.pairs.length, real.pairs.length);
  assert.ok(!blank.barometers.some((x) => x.id === "P_Neave2017"), "single results are listed only where they are plausible"); passed += 4;
}
{ // the same analysis entered for two phases is reported
  const c = { SiO2: 53, Al2O3: 2, FeOt: 2, MgO: 18, CaO: 22 };
  assert.deepStrictEqual(L.copiedPhases({ Cpx: c, Liq: Object.assign({ H2O: 1 }, c), Pl: { SiO2: 53, Al2O3: 28, CaO: 12, Na2O: 4 } }), [["Cpx", "Liq"]]);
  assert.deepStrictEqual(L.copiedPhases({ Cpx: c, Liq: Object.assign({}, c, { MgO: 5 }), Opx: { SiO2: 0 } }), []); passed += 2;
}
{ // the oxide behind an out-of-range composition is named, and correcting it removes the distance it accounts for
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 9 };
  const a = L.applicability("P_Neave2017", { Cpx, Liq }), b = L.applicability("P_Neave2017", { Cpx, Liq: Object.assign({}, Liq, { K2O: a.main.expected }) });
  assert.ok(a.status === "outside" && a.main.phase === "Liq" && a.main.oxide === "K2O" && b.status === "inside"); assert.ok(Math.abs(a.d2 * (1 - a.main.share) - b.d2) < 1e-6 * a.d2); passed += 2;
}
{ // topOnly skips pairs that cannot win; the winner must not change
  const Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 };
  for (const [Al2O3, Na2O] of [[2, 0.2], [3.5, 0.35], [7, 1.1]]) for (const T_K of [273.15, 1423]) {
    const smp = { Cpx: { SiO2: 51.5, TiO2: 0.7, Al2O3, FeOt: 7.5, MgO: 16, CaO: 20, Na2O }, Liq }, o = { P_kbar: 0, T_K, Pmin: 0, Pmax: 70 };
    const all = L.recommendModels(smp, o), top = L.recommendModels(smp, { ...o, topOnly: true });
    assert.ok(all.pairs.length > top.pairs.length); assert.deepStrictEqual(top.pairs[0], all.pairs[0]); passed += 2;
  }
}
{ // ensemble: pairs count with 1/(σT·σP)²; uncertain melt H2O widens the Monte Carlo result
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3, H2O: 3 }, o = { Pmin: 0, Pmax: 30 };
  const e = L.ensemblePT({ Cpx, Liq }, o), good = e.pairs.filter((q) => q.plausible), w = (T, P) => good.find((q) => q.T === T && q.P === P).weight, se = (id) => L.seeOf(L.EQ[id]).abs;
  assert.ok(Math.abs(good.reduce((a, q) => a + q.weight, 0) - 1) < 1e-9 && Math.abs(e.thermometers.reduce((a, x) => a + x.weight, 0) - 1) < 1e-9);
  const P = "P_Put2008_eq31", a = "T_Put2008_eq33", b = "T_Put1996_eqT1"; assert.ok(Math.abs(w(a, P) / w(b, P) - (se(b) / se(a)) ** 2) < 1e-6 && se(b) > se(a));
  const s = [...good].sort((x, y) => x.T_C - y.T_C); let c = 0; const below = s.find((q) => (c += q.weight) >= 0.35).T_C; c = 0; const above = s.find((q) => (c += q.weight) >= 0.65).T_C;
  assert.ok(e.summary.T_C.p16 <= e.summary.T_C.median && e.summary.T_C.median <= e.summary.T_C.p84 && e.summary.T_C.median >= below && e.summary.T_C.median <= above);
  const one = L.ensemblePT({ Cpx, Liq }, { ...o, exclude: L.EQUATIONS.map((x) => x.id).filter((id) => ![a, P, "P_Neave2017"].includes(id)) }); assert.ok(one.summary.n === 2 && Number.isFinite(one.summary.T_C.sd));
  const sd = (h2o, smp = { Cpx, Liq }, eqOpt) => L.monteCarloPT(a, P, smp, { N: 300, h2o, eqOpt, ...o }).T_C.sd; assert.ok(sd(1) > 1.5 * sd(0)); assert.strictEqual(sd(0), sd(undefined)); assert.strictEqual(sd(1, { Cpx, Liq: { ...Liq, H2O: undefined } }), sd(0, { Cpx, Liq: { ...Liq, H2O: undefined } }));
  const far = (T_C, P_kbar, t = a, p = P) => L.farFromEnsemble(t, p, T_C, P_kbar, e), T0 = e.summaryInDomain.T_C.median, P0 = e.summaryInDomain.P_kbar.median;
  assert.strictEqual(far(T0, P0), null); assert.match(far(T0 + 2.1 * se(a), P0), /; T differs/); assert.strictEqual(far(T0 + 1.9 * se(a), P0), null); assert.match(far(T0, P0 + 2.1 * se(P)), /; P differs/); assert.match(far(T0 - 2.1 * se(a), P0 + 2.1 * se(P)), /T and P differ/);
  assert.strictEqual(far(T0 + 900, P0, "T_Mas2013_Talk2012"), null); assert.strictEqual(L.farFromEnsemble(a, P, 0, 0, null), null); passed += 7;
  const moon = L.ensemblePT({ Cpx, Liq: { SiO2: 44, TiO2: 9, Al2O3: 9, FeOt: 19, MgO: 9, CaO: 10, Na2O: 0.4, K2O: 0.05 } }, o); assert.ok(!e.unlike && moon.unlike && moon.summary && L.farFromEnsemble(a, P, 3000, 50, moon) === null); passed++; // no judgement by the ensemble on melts unlike the tested ones
  // the tested error is given only for the ensemble that was tested: magma minerals with a usual melt, H2O entered, nothing added or left out by the user
  const err = (smp, opt) => L.ensemblePT(smp, { ...o, ...opt }).error, S = { Cpx, Liq }, dry = { Cpx, Liq: { ...Liq, H2O: undefined } }, sys = Object.keys(L.SYSTEMS);
  assert.ok(e.error && e.error.below === (e.summaryInDomain.P_kbar.median < 5 ? 5 : Infinity) && /68 % of \d+ experiments/.test(L.ensembleErrorText(e))); assert.strictEqual(L.ensembleErrorText(moon), ""); assert.strictEqual(moon.error, null);
  for (const [smp, opt, yes] of [[S, { systems: sys.filter((k) => k !== "liq_only") }, 1], [S, { exclude: ["P_Beyer2015"] }, 1], [dry, { eqOpt: { meltH2O: 3 } }, 1], [{ Cpx, Liq: { ...Liq, H2O: 0 } }, {}, 1], [dry, {}, 0], [{ Cpx }, {}, 0], [{ ...S, Grt: { SiO2: 41, Al2O3: 22, FeOt: 9, MgO: 20, CaO: 5 } }, {}, 0], [S, { exclude: [a] }, 0], [S, { systems: ["cpx_liq"] }, 0], [S, { systems: sys }, 0], [S, { restricted: true }, 0]]) { assert.strictEqual(!!err(smp, opt), !!yes, JSON.stringify(opt)); passed++; }
  passed += 3;
  const wang = (h2o) => L.monteCarloPT("T_Wang2021_eq2", "P_Wang2021_eq1", { Cpx }, { N: 300, h2o, eqOpt: { meltH2O: 3 }, ...o }).T_C.sd; assert.ok(wang(1) > 1.5 * wang(0)); passed += 8;
}
{ // melt H2O from plagioclase and melt, solved together with P and T
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 56, TiO2: 0.9, Al2O3: 18, FeOt: 7, MnO: 0.2, MgO: 3.5, CaO: 7.5, Na2O: 3.8, K2O: 1.4 }, Pl = { SiO2: 52, Al2O3: 30, FeOt: 0.6, CaO: 12.5, Na2O: 4.2, K2O: 0.2 };
  const o = { Pmin: 0, Pmax: 30 }, t = "T_Put2008_eq33", p = "P_Neave2017", s = { Cpx, Liq, Pl }, w = L.waterFromPlagioclase(t, p, s, o), wet = (h) => ({ ...s, Liq: { ...Liq, H2O: h } });
  assert.ok(w && w.h2o > 0.5 && w.h2o < 8); // the three results agree with each other: the pair solved with this H2O gives this P and T, and the hygrometers at this P and T give this H2O
  const r = L.solvePT(t, p, L.prepare(wet(w.h2o)), o), h = ["H_Waters2015", "H_Put2008_eq25b"].map((id) => L.evaluate(id, L.prepare(wet(w.h2o)), { P_kbar: w.P_kbar, T_K: w.T_K })); assert.ok(Math.abs(r.T_K - w.T_K) < 0.01 && Math.abs(r.P_kbar - w.P_kbar) < 0.01); assert.ok(Math.abs((h[0] + h[1]) / 2 - w.h2o) < 0.011);
  assert.strictEqual(L.waterFromPlagioclase(t, p, wet(0), o), null); assert.strictEqual(L.waterFromPlagioclase(t, p, { Cpx, Liq }, o), null); assert.strictEqual(L.waterFromPlagioclase(t, p, { ...s, Pl: { SiO2: 43.5, Al2O3: 36, CaO: 19.8, Na2O: 0.1 } }, o), null); // An 99, outside the limits of the hygrometers
  const e = L.waterEffect(t, p, s, L.solvePT(t, p, L.prepare(s), o), o); assert.strictEqual(e.h2o, +w.h2o.toFixed(1)); assert.match(e.text, /plagioclase and melt give [\d.]+ ± 1\.3 wt% H₂O/); assert.ok(e.dT < -10); passed += 9;
}
{ // without melt H2O, equations are ranked and weighted by their error with the H2O left out; with H2O entered (also 0) by the usual one
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 56, TiO2: 0.9, Al2O3: 18, FeOt: 7, MnO: 0.2, MgO: 3.5, CaO: 7.5, Na2O: 3.8, K2O: 1.4 }, Pl = { SiO2: 52, Al2O3: 30, FeOt: 0.6, CaO: 12.5, Na2O: 4.2, K2O: 0.2 };
  const at = (H2O) => ({ Cpx, Pl, Liq: H2O == null ? Liq : { ...Liq, H2O } }), o = { Pmin: 0, Pmax: 70 }, prec = (h, id, eqOpt) => L.recommendModels(at(h), { ...o, eqOpt }).thermometers.find((x) => x.id === id), w = (h, id) => L.ensemblePT(at(h), o).thermometers.find((x) => x.id === id).weight;
  assert.ok(prec(null, "T_Put2008_eq33").parts.precision > prec(null, "T_Put2008_eq23").parts.precision + 5); assert.ok(prec(0, "T_Put2008_eq23").parts.precision > prec(0, "T_Put2008_eq33").parts.precision);
  assert.match(prec(null, "T_Put2008_eq23").why.join("; "), /no melt H₂O entered: read as a dry melt, its error is ±193 °C instead of ±32/); assert.doesNotMatch(prec(0, "T_Put2008_eq23").why.join("; "), /read as a dry melt/); assert.doesNotMatch(prec(null, "T_Put2008_eq23", { meltH2O: 3 }).why.join("; "), /read as a dry melt/);
  assert.notStrictEqual(L.recommendModels(at(null), { ...o, topOnly: true }).pairs[0].T, "T_Put2008_eq23"); assert.ok(w(null, "T_Put2008_eq23") / w(null, "T_Put2008_eq33") < 0.5 * (w(0, "T_Put2008_eq23") / w(0, "T_Put2008_eq33"))); passed += 7;
  // the Monte Carlo and the text of the error follow the same rule
  const E = L.EQ.T_Put2008_eq33, sd = (h) => L.monteCarloPT(E.id, "P_Neave2017", at(h), { ...o, N: 200, calibration: true }).T_C.sd; assert.ok(sd(null) > 1.7 * sd(0) && sd(null) > 80);
  assert.strictEqual(L.errText(E, L.prepare(at(null))), "±94 °C without the melt H₂O, ±40 with it"); assert.strictEqual(L.errText(E, L.prepare(at(3))), L.errText(E)); assert.match(L.errText(E), /^±40 °C measured; published/);
  assert.match(L.errText(L.EQ.T_Wang2021_eq2, L.prepare({ Cpx })), /^±143 °C without the melt H₂O, ±52 with it$/); assert.match(L.errText(L.EQ.T_Put2008_eq14, L.prepare({ Liq: { ...Liq, H2O: 2 } })), /^±49 °C as long as the minerals it needs are not confirmed, ±41 when they are$/); passed += 6;
}
{ // clinopyroxene without a melt analysis: Wang et al. (2021), which can be corrected for H2O, goes before eq. 32d, and its pair reports the effect of the missing H2O; with garnet nothing changes
  const s = { Cpx: { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 } }, o = { Pmin: 0, Pmax: 70 }, r = L.recommendModels(s, o), p = r.pairs[0], rank = (id) => r.pairs.findIndex((x) => x.T === id);
  assert.strictEqual(p.T, "T_Wang2021_eq2"); assert.ok(rank("T_Put2008_eq32d") > 0); assert.match(p.seeT, /^±143 °C without the melt H₂O, ±52 with it$/); assert.match(p.why.join("; "), /106 °C too high on 785 experiments/);
  const e = L.waterEffect(p.T, p.P, s, L.solvePT(p.T, p.P, L.prepare(s), o), o); assert.ok(e && e.dT < -40 && e.h2o === null); passed += 5;
  // an iron-rich clinopyroxene without a melt analysis most likely grew from a silicic melt: three of the four equations say so, and only without a melt
  const low = { Cpx: { ...s.Cpx, MgO: 11, FeOt: 13 } }, lw = (x, id) => L.limitWarning(id, L.prepare(x), 5, 1300); for (const id of ["T_Wang2021_eq2", "T_Put2008_eq32d", "P_Put2008_eq32a"]) { assert.match(lw(low, id), /Mg number 0\.60: below 0\.70/); assert.doesNotMatch(lw(s, id) || "", /Mg number/); assert.doesNotMatch(lw({ ...low, Liq: { SiO2: 52, Al2O3: 17, FeOt: 8, MgO: 5, CaO: 9, Na2O: 3, H2O: 2 } }, id) || "", /Mg number/); }
  assert.strictEqual(lw(low, "P_Wang2021_eq1"), null); passed += 10;
  // with orthopyroxene a two-pyroxene thermometer (44 °C) goes before clinopyroxene alone read without H2O (143 °C)
  const two = L.recommendModels({ ...s, Opx: { SiO2: 54, TiO2: 0.3, Al2O3: 2.2, FeOt: 14, MnO: 0.3, MgO: 27.3, CaO: 1.9, Na2O: 0.05 } }, o); assert.strictEqual(L.EQ[two.pairs[0].T].system, "two_px"); assert.strictEqual(two.thermometers.find((x) => x.id === "T_Wang2021_eq2").parts.precision, -15); passed += 2;
  // a melt unlike the tested magmas (here lunar) is not charged with the error of a missing H2O, a basalt is
  const err = (l) => L.errText(L.EQ.T_Put2008_eq33, L.prepare({ ...s, Liq: l })); assert.doesNotMatch(err({ SiO2: 44, TiO2: 9, Al2O3: 8, FeOt: 20, MgO: 9, CaO: 10, Na2O: 0.3, K2O: 0.05 }), /without the melt/); assert.match(err({ SiO2: 50, TiO2: 1, Al2O3: 17, FeOt: 9, MgO: 7, CaO: 11, Na2O: 3, K2O: 0.5 }), /without the melt H₂O/); passed += 2;
  // dacitic melt: eqs 32a and 32d are marked; eq. 25 (plagioclase-melt) comes last once clinopyroxene is there, but is used without it
  const dac = { Liq: { SiO2: 65, TiO2: 0.5, Al2O3: 16, FeOt: 4, MgO: 1.5, CaO: 4.5, Na2O: 4, K2O: 2, H2O: 4 }, Pl: { SiO2: 56, Al2O3: 27.5, CaO: 9.8, Na2O: 5.7, K2O: 0.3 } };
  for (const id of ["P_Put2008_eq32a", "T_Put2008_eq32d"]) assert.match(lw({ ...s, ...dac }, id), /≥ 60 wt% SiO₂ this equation/); assert.strictEqual(lw({ ...s, Liq: { SiO2: 50, TiO2: 1, Al2O3: 17, FeOt: 9, MgO: 7, CaO: 11, Na2O: 3, K2O: 0.5 } }, "P_Put2008_eq32a"), null);
  const rk = (x) => L.recommendModels(x, { ...o, P_kbar: 3, T_K: 1240 }), a = rk(dac), b = rk({ ...s, ...dac }), p25 = (r) => r.barometers.find((x) => x.id === "P_Put2008_eq25"); assert.strictEqual(a.pairs[0].P, "P_Put2008_eq25"); assert.ok(p25(a).parts.domain > 0); assert.notStrictEqual(b.pairs[0].P, "P_Put2008_eq25"); assert.strictEqual(p25(b).parts.domain + p25(b).parts.precision, 0); assert.match(p25(b).why.join(";"), /Putirka \(2008\) recommends the plagioclase/); passed += 8;
}
// ---- granitoids near their solidus: sample.Granite sets the errors and the choice; results outside the calibrated pressures are flagged ----
{
  const A = (al, si, fe, mg) => ({ SiO2: si, TiO2: 1.2, Al2O3: al, FeOt: fe, MnO: 0.4, MgO: mg, CaO: 11.8, Na2O: 1.2, K2O: 0.9 }), o = { Pmin: 0, Pmax: 70 }; // rounded analyses of shallow (1–2 kbar) and deeper (5–6 kbar) plutons
  const shallow = { Amp: { SiO2: 49.17, TiO2: 0.57, Al2O3: 4.99, FeOt: 13.27, MnO: 0.45, MgO: 14, CaO: 12.25, Na2O: 0.73, K2O: 0.45 } }, deep = { Amp: A(9.9, 44.3, 17, 10.9) };
  const w = (id, v) => L.limitStatus(id, L.prepare(shallow), v, NaN, 980);
  assert.equal(w("P_Johnson1989", 0.24).text, "P outside calibration"); assert.match(w("P_Johnson1989", 0.24).why, /outside 2–8 kbar, the pressures of its calibration data/); assert.equal(w("P_Mutch2016", 1.5).ok, true); passed += 3;
  assert.equal(L.recommendModels(shallow, o).pairs[0].P, "P_Mutch2016", "in range at 1.5 kbar"); passed++;
  const g = { ...deep, Granite: true }, r = L.recommendModels(g, o), r0 = L.recommendModels(deep, o), b = (q, id) => q.barometers.find((x) => x.id === id);
  assert.ok(/^P_(Hammarstrom1986_eq1|Schmidt1992|Anderson1995|Hollister1987)$/.test(r.pairs[0].P) && Math.abs(r.pairs[0].P_kbar - 5) < 1, r.pairs[0].P + " " + r.pairs[0].P_kbar); passed++;
  assert.match(b(r, "P_Schmidt1992").see, /^±1.2 kbar measured on granitoids near their solidus, ±2.2 on hotter magmas/); assert.match(b(r0, "P_Schmidt1992").see, /^±2.2 kbar measured/); passed += 2;
  assert.ok(b(r0, "P_Schmidt1992").why.some((x) => /tick it in the Calculator/.test(x)) && !b(r, "P_Schmidt1992").why.some((x) => /tick it/.test(x))); passed++;
  const melt = { SiO2: 65, TiO2: 0.5, Al2O3: 16, FeOt: 4, MgO: 1.5, CaO: 4.5, Na2O: 4, K2O: 2, H2O: 4 }; assert.equal(b(L.recommendModels({ ...g, Liq: melt }, o), "P_Schmidt1992").see, b(r0, "P_Schmidt1992").see, "no effect with a melt"); passed++;
}
{ // minerals matched with melts: three clinopyroxenes, an anorthite and five glasses of Sisson & Grove (1993, https://doi.org/10.1007/bf00283225), 2 kbar, 1000–1050 °C
  const o = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "H2O"], a = (v) => Object.fromEntries(v.map((x, i) => [o[i], x]));
  const cpx = [[50.9, 0.38, 4.37, 4.56, 0, 15.4, 23.1, 0.2], [51, 0.47, 4.4, 4.7, 0.07, 15.7, 22.3, 0.21], [50.3, 0.73, 4.12, 5.83, 0, 15, 22.7, 0.24]].map(a), Pl = a([44.6, 0, 35.3, 0.57, 0, 0.12, 18.9, 0.75]);
  const melts = [[49.4, 0.72, 19.2, 8.28, 0.15, 6.58, 12.6, 2.77, 0.12, 6], [49, 0.72, 19.7, 8.69, 0.16, 6.37, 12.1, 3.08, 0.11, 6], [49.1, 0.73, 19.5, 8.77, 0.17, 6.37, 12.2, 2.99, 0.11, 6], [52.5, 0.98, 19.2, 8.04, 0.2, 4.99, 9.64, 4.15, 0.21, 6], [51.5, 1.19, 19.2, 8.7, 0.19, 4.98, 10, 3.72, 0.42, 6]].map(a), rhyolite = a([76, 0.1, 13, 0.8, 0, 0.1, 0.8, 4, 4.6, 5]);
  for (const Cpx of cpx) { const m = L.matchMelts({ Cpx }, [rhyolite, ...melts]); assert.ok(m.n === 6 && m.matched.length >= 3 && m.matched.every((x) => x.i > 0) && m.T_C.median > 1000 && m.T_C.median < 1060 && Math.abs(m.P_kbar.median - 2) < 1 && m.pId && m.error[0] === 70, JSON.stringify(m.T_C)); passed++; }
  const p = L.matchMelts({ Pl }, melts, { P_kbar: 2 }); assert.ok(p.pId === null && p.matched.length >= 3 && Math.abs(p.T_C.median - 1030) < 30 && p.P_kbar.median === 2); passed++;
  assert.equal(L.matchMelts({ Pl }, melts).matched.length, 0, "plagioclase needs a pressure"); assert.deepEqual(L.matchMelts({ Cpx: cpx[0] }, []), { n: 0, matched: [], closest: null }); passed += 2;
  for (const s of [{ Cpx: cpx[0] }, { Pl }]) { const q = L.matchMelts(s, [rhyolite], { P_kbar: 2 }); assert.ok(!q.matched.length && q.closest.i === 0 && q.closest.tests.some((t) => !t.pass)); passed++; }
  const ab = (Liq, T) => L.equilibriumTests(L.prepare({ Pl, Liq }), { T_K: T + 273.15, P_kbar: 2 }).find((t) => /An–Ab/.test(t.name)), dry = { ...melts[0], H2O: 0 };
  assert.deepEqual([ab(dry, 1000), ab(dry, 1100), ab(melts[0], 1100)].map((t) => [t.lo, t.hi]), [[0.05, 0.15], [0.16, 0.38], [0.05, 0.38]]); assert.ok(!L.equilibriumTests(L.prepare({ Pl, Liq: melts[0] })).length, "needs T"); passed += 2;
  const ol = (f) => L.equilibriumTests(L.prepare({ Ol: a([39.9, 0, 0.04, 14.6, 0.26, 45.5, 0.41]), Liq: { ...melts[0], ...f } }))[0]; // this true pair has K_D 0.25 with total iron
  assert.ok(ol({}).pass && ol({}).lo === 0.189 && /not entered/.test(ol({}).name) && !ol({ Fe3Fet: 0 }).pass && ol({ Fe3Fet: 0.15 }).pass && ol({ Fe3Fet: 0.15 }).lo === 0.27); passed++;
}
{ // olivine + chromite: the chondrite equation only for chondrites, Fe–Mg for other rocks, Al in olivine first when it was measured; no pressure, with the reason
  const Ol = { SiO2: 41.17, FeOt: 8.17, MgO: 50.65 }, Sp = { Al2O3: 6.85, Cr2O3: 61.89, FeOt: 17.19, MgO: 13.07 }, ids = (s) => L.recommendModels(s, { P_kbar: 25 }).thermometers.map((x) => x.id);
  assert.deepEqual(ids({ Ol, Sp }), ["T_Ballhaus1991", "T_Li1995"]); /* too Cr-rich for Li et al. */ assert.equal(ids({ Ol: { SiO2: 41.8, FeOt: 8.04, MgO: 51.2 }, Sp: { TiO2: 0.36, Al2O3: 29.71, Cr2O3: 37.58, FeOt: 14.16, MgO: 17.65 } })[0], "T_Li1995"); assert.ok(Math.abs(L.evaluate("T_Ballhaus1991", L.prepare({ Ol, Sp }), { P_kbar: 25 }) - 273.15 - 1106) < 1);
  assert.ok(/^T_(Wan2008|Coogan2014)$/.test(ids({ Ol: { ...Ol, Al2O3: 0.05 }, Sp: { Al2O3: 29.7, Cr2O3: 37.6, FeOt: 14.2, MgO: 17.7 } })[0]));
  assert.equal(ids({ Ol: { SiO2: 39.3, FeOt: 17.4, MnO: 0.45, MgO: 43 }, Sp: { TiO2: 2.19, Al2O3: 6.86, Cr2O3: 57, FeOt: 28.7, MnO: 0.81, MgO: 3.44 } })[0], "T_Wlotzka2005");
  assert.match(JSON.stringify(L.recommendModels({ Ol, Sp }).missing), /chromite hardly record pressure/); passed++;
  const md = require("../lithopt-report.js").build({ L, sample: { Ol: { SiO2: 41.8, Al2O3: 0.05, FeOt: 8.04, MnO: 0.12, MgO: 51.2 }, Sp: { TiO2: 0.36, Al2O3: 29.71, Cr2O3: 37.58, FeOt: 14.16, MnO: 0.17, MgO: 17.65 } }, system: "ol_sp", cond: { P_kbar: 15, T_C: 1235 } }).markdown;
  assert.match(md, /Al in olivine with spinel/); assert.match(md, /exchange temperatures are 90 °C lower, but the exchange thermometers differ by up to 114 °C/); passed++;
}
{ // Ti-in-quartz: by pressure, the equations that the runs of other studies support; Ti-in-zircon: T rises with P, and the equation with the opposite sign is never recommended
  const first = (t, P) => L.recommendModels({ Trace: { aTiO2: 1, aSiO2: 1, ...t } }, { P_kbar: P }).thermometers.map((x) => x.id);
  for (const P of [1, 3]) assert.match(first({ Ti_qz: 60 }, P)[0], /Huang|Zhang/); for (const P of [8, 15]) assert.match(first({ Ti_qz: 60 }, P)[0], /Thomas|Osborne/); for (const aTiO2 of [1, 0.5]) assert.match(first({ Ti_qz: 60, aTiO2 }, 28)[0], /Osborne/); passed++;
  assert.match(L.recommendModels({ Trace: { Ti_qz: 60, aTiO2: 0.5, aSiO2: 1 } }, { P_kbar: 2 }).thermometers[0].id, /Zhang/); // rutile-free rhyolite
  for (const P of [1, 10, 30]) assert.equal(first({ Ti_zrc: 10 }, P)[0], "T_Crisp2023_TiZrc"); assert.ok(!first({ Ti_zrc: 10 }, 10).slice(0, 3).includes("T_Loucks2020_TiZrc"));
  // Crisp et al. (2023), Table 1: runs at 1400 °C; only the relative Ti contents are used (flux, not melt), scaled to Ferry & Watson at 10 kbar
  const s = (ti) => L.prepare({ Trace: { Ti_zrc: ti / 1445 * 10 ** (5.711 - 4800 / 1673.15), aTiO2: 1, aSiO2: 1 } }), t = (id) => [[0.001, 3385], [5, 2440], [20, 1120], [30, 802]].map(([P, ti]) => L.evaluate(id, s(ti), { P_kbar: P }) - 1673.15);
  assert.ok(t("T_Crisp2023_TiZrc").slice(1).every((d) => Math.abs(d) < 110)); assert.ok(t("T_Loucks2020_TiZrc")[0] > 400 && t("T_Loucks2020_TiZrc")[3] < -400); passed++;
}
{ // the Advisor knows every mineral that an equation uses, and a ticked mineral always gives equations or what to add
  const names = (...p) => L.unlocks(new Set(p)).open.map((g) => `${g.system} ${g.eqs.length}`), M = Object.keys(L.MINERALS);
  for (const e of L.EQUATIONS) for (const m of [...L.mineralsOf(e), ...(e.sat || [])]) assert.ok(L.MINERALS[m], `${e.id}: ${m}`);
  for (const m of M) { const u = L.unlocks(new Set([m])); assert.ok(u.open.length || (u.idle[0].mineral === m && u.idle[0].add.length), m); }
  const all = L.unlocks(new Set(M)); assert.equal(new Set(all.open.flatMap((g) => g.eqs)).size, L.EQUATIONS.length); assert.ok(all.open.every((g) => !g.absent.length) && !all.idle.length); passed++;
  assert.deepEqual(names("Ol", "Sp"), ["ol_sp 6"]); assert.ok(names("Grt", "Crd").includes("grt_crd 3")); for (const e of L.EQUATIONS) if (e.kind === "T" && e.trange) assert.deepEqual([L.statedRange(e.id, NaN).lo, L.statedRange(e.id, NaN).hi].map(Number), e.trange, e.id); assert.deepEqual(names("Ol", "Mt"), []); assert.deepEqual(names("Mt", "Ilm"), ["fe_ti 2"]); assert.deepEqual(names("Ap", "Liq"), ["liq_only 3"]);
  assert.deepEqual(L.unlocks(new Set(["Grt", "Pl"])).open.find((g) => g.system === "gasp").absent, ["Als", "Qz"]); passed++;
  assert.deepEqual([...L.mineralsIn({ Sp: { FeOt: 80, TiO2: 10 }, Trace: { Zr_rt: 100, aTiO2: 1 }, Al2SiO5: "ky", MeltWith: "Zrc", Ol: {} })], ["Mt", "Rt", "Als", "Zrc"]);
  assert.deepEqual([...L.mineralsIn({ Sp: { Cr2O3: 55, Al2O3: 12, FeOt: 20, MgO: 12 }, Al2SiO5: "none" })], ["Sp"]); passed++;
}
console.log(`core.test.js: ${passed} assertions passed`);
