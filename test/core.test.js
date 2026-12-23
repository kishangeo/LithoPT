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

// ---- input validation ----
assert.throws(() => L.evaluate("T_FerrySpear1978", L.prepare({ Grt: pelite.Grt }), { P_kbar: 5 }), /requires phase Bt/); passed++;

// ---- accessory-mineral saturation, printed forms (Watson & Harrison 1983; Boehnke et al. 2013; Harrison & Watson 1984) ----
{
  const liq = { SiO2: 72, TiO2: 0.3, Al2O3: 14, FeOt: 2, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2, P2O5: 0.12, Zr_ppm: 150 };
  const s = L.prepare({ Liq: liq }), c = s.Liq.cf, M = (c.Na + c.K + 2 * c.Ca) / (c.Al * c.Si), lnD = Math.log(497644 / 150);
  close(L.evaluate("T_Watson1983_Zrc", s, {}), 12900 / (lnD + 3.80 + 0.85 * (M - 1)), 1e-12, "W&H83");
  close(L.evaluate("T_Boehnke2013_Zrc", s, {}), 10108 / (lnD + 1.16 * (M - 1) + 1.48), 1e-12, "Boehnke13");
  close(L.evaluate("T_Harrison1984_Ap", s, {}), (8400 + (0.72 - 0.5) * 2.64e4) / (Math.log(42 / 0.12) + 3.1 + 12.4 * (0.72 - 0.5)), 1e-12, "H&W84");
  assert.ok(Math.abs(L.evaluate("T_Boehnke2013_Zrc", s, {}) - 273.15 - 800) < 80); passed++; // sanity: granite ~ 750–850 °C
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
    Kfs: { SiO2: 64.8, Al2O3: 18.6, CaO: 0.1, Na2O: 1.5, K2O: 14.5 },
    Liq: { SiO2: 72.0, TiO2: 0.3, Al2O3: 14.0, FeOt: 2.0, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2 }
  };
  for (const [ph, comp] of Object.entries(A)) { assert.strictEqual(L.classifyMineral(comp).phase, ph, "classifyMineral " + ph); passed++; }
  assert.strictEqual(L.classifyMineral(A.Ms).supported, false, "muscovite has no equations"); passed++;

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

  // zero perturbation: no spread, so the correlation is undefined rather than a division by zero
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
{ // analysis equal to the calibration mean: finite share, not 0/0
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
  assert.strictEqual(blank.pairs[0].P, "P_Neave2017"); assert.strictEqual(blank.pairs[0].T, real.pairs[0].T); assert.strictEqual(blank.pairs.length, real.pairs.length);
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
console.log(`core.test.js: ${passed} assertions passed`);
