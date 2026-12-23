// Every equation must have a recorded kind of evidence, and the strongest kind is checked here:
//   author      reproduces a number computed or tabulated by the authors (worked example, spreadsheet, table, own calibration data)
//   independent agrees with an independent implementation on synthetic compositions (validation/CROSSCHECK.md), or with a published third-party calculation
//   experiments recovers the temperature or pressure of at least five published experiments or calibration samples; the mean difference and RMSE are recorded with the source
//   printed     no published number was found: coefficients compared with the printed equation, which is written out again in a unit test where practical
// Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>.  Run: node test/evidence.test.js [--write]  (--write updates docs/evidence.json)
const assert = require("assert"), fs = require("fs"), path = require("path");
const L = require("../lithopt-core.js");
const K = 273.15, author = {}, independent = {}, experiments = {};
let n = 0;
/** Engine result against a published value. tol in °C, kbar or wt%. */
function check(reg, id, sample, cond, ref, tol, source) {
  const e = L.EQ[id], s = sample.__prepared || L.prepare(sample);
  let v = L.evaluate(id, s, cond); if (e.kind === "T") v -= K;
  assert.ok(Math.abs(v - ref) <= tol, `${id}: ${v.toFixed(3)} against ${ref} (${source})`);
  (reg[id] = reg[id] || new Set()).add(source); n++;
}
/** The same for equations whose published inputs are components, not oxides: `parts` is what the equation reads. */
function direct(id, parts, x, ref, tol, source) {
  let v = L.EQ[id].fn(parts, x); if (L.EQ[id].kind === "T") v -= K;
  assert.ok(Math.abs(v - ref) <= tol, `${id}: ${v.toFixed(3)} against ${ref} (${source})`);
  (author[id] = author[id] || new Set()).add(source); n++;
}

/** Engine against experiments: rows of [known value, engine value]. Requires |mean difference| <= bias and RMSE <= rmse. */
function fit(id, rows, bias, rmse, source) {
  const d = rows.map(([known, v]) => v - known), m = d.reduce((a, b) => a + b, 0) / d.length, r = Math.sqrt(d.reduce((a, b) => a + b * b, 0) / d.length);
  assert.ok(Math.abs(m) <= bias && r <= rmse, `${id}: mean ${m.toFixed(2)}, RMSE ${r.toFixed(2)} (${source})`);
  const u = L.EQ[id].kind === "P" ? "kbar" : "°C", f = (x) => x.toFixed(u === "kbar" ? 1 : 0).replace(/^-(0(\.0)?)$/, "$1").replace("-", "−");
  if (rows.length >= 5) (experiments[id] = experiments[id] || new Set()).add(`${source} (n = ${rows.length}, mean difference ${f(m)}, RMSE ${f(r)} ${u})`); // fewer data: tested, but not counted as evidence
  n++;
}
/** Whitespace-separated numbers, one row per line. */
const table = (t) => t.trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));

// ---- Putirka (2008), Rev. Mineral. Geochem. 69: Tables 4–7 ----
{
  const src = "Putirka (2008), Table 4", T3 = { T_K: 1214 + K }, P5 = { P_kbar: 5 }, a = (...x) => check(author, ...x, src);
  const s = { Liq: { SiO2: 50.2, TiO2: 2.83, Al2O3: 13.74, FeOt: 11.07, MnO: 0.17, MgO: 6.6, CaO: 10.48, Na2O: 2.49, K2O: 0.57, Cr2O3: 0.202 },
    Cpx: { SiO2: 52.9, TiO2: 0.7, Al2O3: 2.1, FeOt: 7.6, MgO: 17.9, CaO: 18.7, Na2O: 0.27, Cr2O3: 0.2 } };
  a("T_Put1996_eqT2", s, { P_kbar: 5.3 }, 1194, 0.6); a("P_Put1996_eqP1", s, { T_K: 1194 + K }, 5.3, 0.06);
  a("T_Put2003", s, { P_kbar: 5.1 }, 1214, 0.6); a("P_Put2003", s, T3, 5.1, 0.2);
  a("P_Put2008_eq30", s, T3, 4.9, 0.06); a("P_Put2008_eq31", s, T3, 6.3, 0.06); a("P_Put2008_eq32a", s, T3, 4.0, 0.06);
  a("T_Put2008_eq32d", s, P5, 1199, 0.6); a("T_Put2008_eq33", s, P5, 1198, 3); a("T_Put2008_eq34_cpx_sat", s, P5, 1198, 1.5); // the table does not state the P used for eqs 32d–34
}
{
  const src = "Putirka (2008), Table 5", a = (...x) => check(author, ...x, src);
  const s = { Cpx: { SiO2: 52.3, TiO2: 0.7, Al2O3: 3, FeOt: 5.1, MnO: 0.11, MgO: 16.6, CaO: 21.5, Na2O: 0.33, Cr2O3: 0.58 },
    Opx: { SiO2: 55, TiO2: 0.34, Al2O3: 1.5, FeOt: 11.3, MnO: 0.24, MgO: 30.7, CaO: 0.9, Na2O: 0.01, Cr2O3: 0.19 } };
  a("P_Put2008_eq38", s, {}, 2.2, 0.06); a("P_Put2008_eq39", s, { T_K: 985 + K }, 3.4, 0.06);
  a("T_Put2008_eq36", s, { P_kbar: 3.4 }, 985, 0.6); a("T_Put2008_eq37", s, { P_kbar: 2.2 }, 964, 0.6); // fixes X_Di(cpx), which the text does not define
}
{
  const src = "Putirka (2008), Table 6 (MORB, 15.6 kbar)", P = { P_kbar: 15.6 }, a = (...x) => check(author, ...x, src);
  const s = { Liq: { SiO2: 48.5, TiO2: 0.9, Al2O3: 15.9, FeOt: 8, MnO: 0.1, MgO: 13.2, CaO: 11.1, Na2O: 2.3, H2O: 0.11 } };
  a("T_Put2008_eq13", s, P, 1342, 0.6); a("T_Put2008_eq14", s, P, 1343, 0.6); a("T_Put2008_eq15", s, P, 1359, 1.5); a("T_Put2008_eq16", s, P, 1375, 3.5);
  const q = L.prepare(Object.assign({ Ol: { SiO2: 40, FeOt: 10, MgO: 49 } }, s)); // olivine enters eqs 19 and 22 only through D_Mg = 3.39
  q.Ol.cf = Object.assign({}, q.Ol.cf, { Mg: 3.39 * q.Liq.p.Mg });
  direct("T_Put2008_eq19", q, 15.6, 1390, 3, src); direct("T_Put2008_eq22", q, 15.6, 1374, 2, src);
}
{
  const src = "Putirka (2008), Table 7 (Toba)", P = { P_kbar: 1 }, a = (...x) => check(author, ...x, src);
  const fsp = (an, ab, or) => ({ SiO2: (2 * an + 3 * ab + 3 * or) * 60.083, Al2O3: (an + ab / 2 + or / 2) * 101.961, CaO: an * 56.077, Na2O: (ab / 2) * 61.979, K2O: (or / 2) * 94.195 });
  const s = { Pl: fsp(0.372, 0.586, 0.042), Kfs: fsp(0.012, 0.276, 0.712), Liq: { SiO2: 73.78, TiO2: 0.08, Al2O3: 12.56, FeOt: 1, MnO: 0.04, MgO: 0.02, CaO: 0.89, Na2O: 3.01, K2O: 4.47, H2O: 4 } };
  a("T_Put2008_eq27b", s, P, 818, 0.6); a("T_Put2008_eq23", s, P, 846, 0.6); a("T_Put2008_eq24a", s, P, 815, 0.6); a("T_Put2008_eq24b", s, P, 794, 0.6);
  a("T_Put2008_eq24c_kspar_sat", s, P, 815, 3); a("T_Put2008_eq26_plag_sat", s, P, 843, 0.6); a("P_Put2008_eq25", s, { T_K: 846 + K }, 4.03, 0.2); a("H_Put2008_eq25b", s, { T_K: 846 + K, P_kbar: 1 }, 3.2, 0.06);
  // The table gives 743 °C for eq. 27a. The printed equation gives 813 °C for the same feldspars, so it is NOT counted as reproduced (documented discrepancy).
  const v = L.evaluate("T_Put2008_eq27a", L.prepare(s), P) - K; assert.ok(Math.abs(v - 812.9) < 0.5, "eq. 27a as printed: " + v); n++;
}
// ---- Masotta et al. (2013), authors' spreadsheet, pair MB-22 (850 °C, 1 kbar); barometers at the temperature of the matching thermometer ----
{
  const src = "Masotta et al. (2013), spreadsheet", P = { P_kbar: 1 }, a = (...x) => check(author, ...x, src);
  const s = { Cpx: { SiO2: 52.3, TiO2: 0.86, Al2O3: 0.85, FeOt: 11.3, MnO: 1.14, MgO: 11.9, CaO: 20.8, Na2O: 0.92 },
    Liq: { SiO2: 60.7, TiO2: 0.67, Al2O3: 19.4, FeOt: 3.1, MnO: 0.16, MgO: 0.28, CaO: 0.6, Na2O: 9.8, K2O: 5.34, H2O: 3.12 } };
  const o = (...x) => check(independent, ...x, src); // equations of Putirka and co-workers, calculated by Masotta et al.
  o("T_Put1996_eqT1", s, P, 947.422, 0.05); o("T_Put1996_eqT2", s, P, 950.156, 0.05); o("P_Put1996_eqP1", s, { T_K: 947.422 + K }, -3.539, 0.01); o("P_Put1996_eqP2", s, { T_K: 947.422 + K }, -8.965, 0.01);
  a("T_Mas2013_eqTalk1", s, P, 824.011, 0.05); a("T_Mas2013_eqTalk2", s, P, 828.613, 0.05); a("P_Mas2013_eqPalk1", s, { T_K: 824.011 + K }, 0.6797, 0.005); a("P_Mas2013_eqPalk2", s, { T_K: 824.011 + K }, 0.6453, 0.005);
  a("T_Mas2013_eqalk33", s, P, 854.538, 0.05); o("P_Put2008_eq32c", s, { T_K: 853.683 + K }, -2.357, 0.005); a("P_Mas2013_eqalk32c", s, { T_K: 854.538 + K }, 0.4072, 0.005);
  a("T_Mas2013_Talk2012", s, P, 854.010, 0.05); a("P_Mas2013_Palk2012", s, {}, 1.0059, 0.002);
}
// ---- Masotta & Mollo (2019), supplementary Table S1, run CA-4 (1000 °C, 1.5 kbar) ----
{
  const src = "Masotta & Mollo (2019), Table S1", c = { T_K: 1000 + K, P_kbar: 1.5 }, a = (...x) => check(author, ...x, src);
  const s = { Liq: { SiO2: 64.34105, TiO2: 0.28681, Al2O3: 17.98553, FeOt: 1.71067, MnO: 0.01735, MgO: 0.46747, CaO: 1.73619, Na2O: 4.49204, K2O: 7.54288, H2O: 1.37 }, Pl: { SiO2: 58.9575, TiO2: 0.04625, Al2O3: 25.242, FeOt: 0.66775, MnO: 0.01375, MgO: 0.0475, CaO: 6.799, Na2O: 6.10525, K2O: 1.9845 } };
  a("H_Masotta2019", s, c, 1.6518, 0.02);
  const o = (...x) => check(independent, ...x, src);
  o("T_Put2008_eq23", s, c, 1012.3276, 1.5); o("T_Put2008_eq24a", s, c, 964.5972, 1.5); o("H_Put2008_eq25b", s, c, 1.2152, 0.05); o("T_Put2008_eq26_plag_sat", s, c, 955.7041, 1.5);
}
// ---- garnet–clinopyroxene: Ravna (2000), Table 5, run C7 at 3.2 GPa, and Krogh (1988), Table 1 ----
{
  const s = { Grt: { SiO2: 40.28, TiO2: 0.42, Al2O3: 23.67, Cr2O3: 2.46, FeOt: 8.68, MgO: 17.48, CaO: 7.01 }, Cpx: { SiO2: 54.93, TiO2: 0.14, Al2O3: 2.69, Cr2O3: 0.69, FeOt: 2.72, MgO: 17.32, CaO: 19.77, Na2O: 1.49 } };
  for (const [id, ref] of [["T_Ravna2000", 921], ["T_Krogh1988", 996], ["T_Powell1985", 1004], ["T_EllisGreen1979", 1019]]) check(id === "T_Ravna2000" ? author : independent, id, s, { P_kbar: 32 }, ref, 0.6, "Ravna (2000), Table 5");
  // the authors' own tables list X_Ca (grt) and ln K_D: a garnet and clinopyroxene with that K_D is built from them
  const px = { cat: { Fe: 1, Mg: 1 } }, grt = (x, lnK) => ({ XCa_FMC: x, XGrs: x, cat: { Fe: Math.exp(lnK), Mg: 1 } });
  for (const [x, lnK, ref] of [[0.355, 2.934, 603], [0.22, 1.936, 737], [0.15, 0.936, 1036], [0.454, 1.308, 1194]]) direct("T_Krogh1988", { Grt: grt(x, lnK), Cpx: px }, 30, ref, 1, "Krogh (1988), Table 1");
  for (const [x, lnK, ref] of [[0.304, 1.985, 747], [0.212, 1.748, 734], [0.236, 1.788, 743]]) direct("T_Powell1985", { Grt: grt(x, lnK), Cpx: px }, 5, ref, 1, "Powell (1985), Table 4");
}
// ---- Harley (1984), Table 2: X_Mg(opx), X_Mg(grt), X_Ca(grt), P → T (K); K_D recomputed from the tabulated X_Mg ----
for (const [P, xo, xg, ca, ref] of [[25, 0.608, 0.484, 0.068, 1491.3], [17.5, 0.635, 0.479, 0.031, 1297.2], [15, 0.572, 0.422, 0.122, 1345.8], [12.5, 0.586, 0.404, 0.134, 1233.7], [7.5, 0.545, 0.366, 0.052, 1166.6]])
  direct("T_Harley1984", { Grt: { XAlm: 1 - xg, XPrp: xg, XCa_FMC: ca }, Opx: { cat: { Fe: 1 - xo, Mg: xo } } }, P, ref - K, 3, "Harley (1984), Table 2");
// ---- Koziol & Newton (1988) eqs 5a and 5b: P (bar) of the end-member reactions, printed as functions of T (°C) ----
{
  const s = { Grt: { SiO2: 38.4, Al2O3: 21.8, CaO: 37.3 }, Pl: { SiO2: 43.2, Al2O3: 36.7, CaO: 20.1 } }, src = "Koziol & Newton (1988), eqs 5a, 5b";
  for (const t of [600, 800]) { check(author, "P_Koziol1988_GASP", s, { T_K: t + K }, (22.80 * t - 1093) / 1000, 0.02, src); check(author, "P_Koziol1988_GASP_sil", s, { T_K: t + K }, (-0.00018727 * t * t + 23.41 * t - 25) / 1000, 0.02, src); }
}
// ---- Mutch et al. (2016), Table 5: runs used in their calibration (the two 10 kbar runs were excluded by the authors); average deviation 0.60 kbar stated ----
{
  const runs = [[1, 0.745], [2, 0.833], [4.3, 1.692], [8, 2.184], [1, 0.667], [2, 1.063], [1.5, 0.785], [4.3, 1.764], [4.3, 1.79], [2.5, 1.426], [3, 1.646], [0.8, 0.271], [1.5, 0.885], [4.3, 1.607], [1, 0.665]];
  const aad = runs.reduce((p, [P, al]) => p + Math.abs(L.EQ.P_Mutch2016.fn({ Amp: { c13: { Al: al } } }) - P), 0) / runs.length;
  assert.ok(aad < 0.6, "Mutch aad " + aad); author.P_Mutch2016 = new Set(["Mutch et al. (2016), Table 5 (calibration runs)"]); n++;
}
// ---- Putirka (2016), Table 4 (Merapi amphibole) ----
{
  const src = "Putirka (2016), Table 4", a = (...x) => check(author, ...x, src);
  const s = { Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 },
    Liq: { SiO2: 62.317, TiO2: 0.593, Al2O3: 17.015, FeOt: 5.579, MnO: 0.147, MgO: 1.494, CaO: 5.199, Na2O: 3.8, K2O: 3.84, P2O5: 0.321, H2O: 5 } };
  a("T_Put2016_eq5", s, {}, 956, 0.6); a("T_Put2016_eq6", s, { P_kbar: 6.2 }, 952, 0.6); a("T_Put2016_SiHbl", s, {}, 972, 0.6); a("T_Put2016_eq9", s, {}, 963, 0.6);
  a("P_Put2016_eq7a", s, {}, 6.2, 0.06); a("P_Put2016_eq7b", s, {}, 4.3, 0.06);
  const o = (...x) => check(independent, ...x, src); // barometers of other authors, calculated by Putirka
  o("P_Hammarstrom1986_eq1", s, {}, 7.5, 0.06); o("P_Hollister1987", s, {}, 8.0, 0.06); o("P_Johnson1989", s, {}, 6.1, 0.06); o("P_Schmidt1992", s, {}, 7.8, 0.06);
}
check(author, "P_Ridolfi2010", { Amp: { SiO2: 45.474, TiO2: 2.529, Al2O3: 9.07, Cr2O3: 0.026, FeOt: 12.682, MnO: 0.235, MgO: 14.214, CaO: 11.315, Na2O: 2.038, K2O: 0.62 } }, {}, 1.766, 0.003, "Ridolfi et al. (2010), Amp-TB spreadsheet");
{
  const s = { Cpx: { SiO2: 52.45, TiO2: 0.25, Al2O3: 5.08, Cr2O3: 1.02, FeOt: 5.64, MnO: 0.22, MgO: 19.86, CaO: 16.53, Na2O: 0.31 } }, src = "Wang et al. (2021), Table S2";
  check(author, "P_Wang2021_eq1", s, {}, 8.01644, 0.001, src); check(author, "T_Wang2021_eq2", s, { opt: { meltH2O: 0 } }, 1252.992, 0.01, src);
}
{
  const s = { Ol: { SiO2: 41.25, Al2O3: 0.09, Cr2O3: 0.06, FeOt: 10.98, MnO: 0.17, MgO: 46.7, CaO: 0.22, NiO: 0.52 }, Liq: { SiO2: 52.29, TiO2: 0.76, Al2O3: 17.53, FeOt: 7.47, MnO: 0.13, MgO: 9.0, CaO: 8.72, Na2O: 3.34, K2O: 0.63, P2O5: 0.13, Ni_ppm: 283 } };
  check(author, "T_Pu2017_Mg", s, { P_kbar: 0.001 }, 1234, 0.6, "Pu et al. (2021), Table 5"); check(author, "T_Pu2017_Ni", s, {}, 1201, 0.6, "Pu et al. (2021), Table 5");
}
{ // Waters & Lange (2015), Appendix C, run 41: measured 4.78 wt% H2O, within 2 SEE of the model
  const an = 0.877, ab = 0.123, Pl = { CaO: an * 56.077, Na2O: (ab / 2) * 61.979, Al2O3: (an + ab / 2) * 101.961, SiO2: (2 * an + 3 * ab) * 60.083 };
  check(author, "H_Waters2015", { Pl, Liq: { SiO2: 51.13, TiO2: 0.98, Al2O3: 18.17, FeOt: 8.62, MgO: 6.03, CaO: 12.19, Na2O: 2.43, K2O: 0.07 } }, { T_K: 1323.15, P_kbar: 2.02 }, 4.78, 0.7, "Waters & Lange (2015), calibration run 41");
}
{ // Neave & Putirka (2017), Appendix 1, first calibration experiment (Blatter & Carmichael, 2001): 0.548 kbar at 1000 °C, SEE 1.4 kbar; all 113 give RMSE 1.4 kbar
  const s = { Liq: { SiO2: 64.58, TiO2: 0.68, Al2O3: 16.98, FeOt: 3.628798, MnO: 0.06, MgO: 1.65, CaO: 4.25, Na2O: 4.64, K2O: 2.26, Cr2O3: 0.03, H2O: 2.53 }, Cpx: { SiO2: 51.51, TiO2: 0.7, Al2O3: 2.76, FeOt: 7.5, MnO: 0.2, MgO: 15.73, CaO: 20.49, Na2O: 0.29, Cr2O3: 0.03 } };
  check(author, "P_Neave2017", s, { T_K: 1273.15 }, 0.548, 2.8, "Neave & Putirka (2017), calibration data");
}

// ---- values calculated by the authors: Ballhaus et al. (1991), Gavrilenko et al. (2016), Hayden et al. (2008) ----
{ // Ballhaus et al. (1991), Table 4: T °C, P GPa, spinel Al Cr Fe3+ Fe2+ Mg, olivine X_Mg, their calculated ΔFMQ. Run 2923 is left out: its divalent cations sum to 0.969, not 1.
  for (const [t, p, al, cr, f3, f2, mg, fo, ref] of table(`
    1200 0.5 1.449 0.557 0.002 0.370 0.663 0.795 -7.34
    1250 0.4 0.500 1.468 0.020 0.537 0.400 0.765 -4.08
    1050 0.9 1.359 0.626 0.013 0.136 0.864 0.940 -2.48
    1050 1.0 0.419 1.541 0.037 0.373 0.628 0.903 -1.73
    1260 1.0 1.396 0.583 0.018 0.158 0.844 0.921 -2.46
    1230 2.2 1.395 0.579 0.023 0.127 0.874 0.936 -2.05
    1100 2.5 1.170 0.787 0.024 0.224 0.786 0.917 -2.44
    1280 2.5 1.472 0.504 0.020 0.176 0.826 0.904 -2.93
    1240 2.7 1.327 0.641 0.029 0.167 0.835 0.924 -2.02
    1100 0.3 1.285 0.596 0.114 0.189 0.811 0.923 1.09
    1100 1.0 0.653 1.158 0.173 0.346 0.662 0.895 0.84
    1060 1.0 0.615 1.226 0.144 0.328 0.679 0.911 0.81
    1060 1.0 1.247 0.619 0.128 0.199 0.804 0.920 0.98
    1300 1.0 0.201 1.651 0.146 0.276 0.725 0.923 0.91
    1220 1.0 0.211 1.677 0.109 0.316 0.685 0.927 0.62
    1060 2.5 0.514 1.342 0.140 0.384 0.617 0.893 0.00
    1080 2.5 0.364 1.488 0.145 0.383 0.612 0.913 0.45
    1100 2.5 1.407 0.479 0.111 0.204 0.798 0.910 0.26
    1150 2.5 0.265 1.607 0.125 0.347 0.640 0.917 0.20
    1250 2.5 1.206 0.715 0.079 0.155 0.846 0.930 -0.23
    1250 2.5 1.334 0.592 0.075 0.151 0.849 0.926 -0.34
    1050 1.0 0.956 0.539 0.500 0.124 0.878 0.970 4.95
    1040 1.0 0.326 1.143 0.527 0.151 0.851 0.971 4.95
    1080 1.0 0.347 0.977 0.666 0.180 0.825 0.966 5.12
    1150 1.0 0.629 0.548 0.823 0.177 0.823 0.961 5.27
    1220 1.0 0.094 1.267 0.638 0.194 0.806 0.961 4.75
    1150 2.5 0.300 1.202 0.496 0.175 0.823 0.969 4.36
    1150 2.5 1.137 0.570 0.289 0.097 0.905 0.971 3.62`)) {
    const r3 = al + cr + f3, v = L.EQ.fO2_Ballhaus1991.fn({ Ol: { Fo: fo }, Sp: { XFe2: f2 / (f2 + mg), XFe3: f3 / r3, XAl: al / r3 } }, t + K, p * 10);
    assert.ok(Math.abs(v - ref) <= 0.08, `Ballhaus ${t} °C: ${v.toFixed(2)} against ${ref}`); n++;
  }
  author.fO2_Ballhaus1991 = new Set(["Ballhaus et al. (1991), Table 4"]);
}
for (const [mgo, cao, ol, ref] of [[14.39, 8.82, 0.14, 3.9], [14.49, 7.7, 0.073, 6.4], [8.94, 8.97, 0.16, 3.0], [7.94, 9.2, 0.16, 3.8], [7.31, 8.85, 0.23, 2.7], [9.87, 11.62, 0.217, 2.0], [10.2, 8.73, 0.132, 3.5], [17.88, 7.84, 0.181, 1.6]])
  check(author, "H_Gavr2016", { Liq: { SiO2: 100 - mgo - cao, MgO: mgo, CaO: cao }, Ol: { SiO2: 41, FeOt: 9.8, MgO: 49, CaO: ol } }, { T_K: 1500, P_kbar: 5 }, ref, 0.1, "Gavrilenko et al. (2016), Table A3");
for (const [zr, p, ref] of [[112, 10, 750], [129, 10, 758], [59, 10, 718], [60, 10, 719], [83, 10, 735], [64, 10, 722], [8, 10, 628], [453, 2, 732], [382, 2, 722], [572, 2, 745], [670, 2, 754], [308, 2, 711], [764, 2, 761]])
  direct("T_Hayden2008_ZrTtn", { Trace: { Zr_ttn: zr, aTiO2: 1, aSiO2: 1 } }, p, ref, 1, "Hayden et al. (2008), Table 4");

// ---- experiments ----
{
  const tr = (id, o, P) => L.EQ[id].fn({ Trace: Object.assign({ aTiO2: 1, aSiO2: 1 }, o) }, P) - K, cal = "calibration experiments";
  fit("T_Thomas2010_TiQz", table("800 5 380\n900 5 813\n725 5 274\n900 10 307\n800 15 38\n900 15 103\n700 15 18\n940 15 167\n875 15 96\n775 15 40\n750 15 28\n825 15 56\n900 20 63\n875 20 46\n940 20 100\n800 20 16\n775 20 21\n850 20 49\n825 20 24")
    .map(([t, p, x]) => [t, tr("T_Thomas2010_TiQz", { Ti_qz: x }, p)]), 1, 25, "Thomas et al. (2010), " + cal);
  fit("T_Huang2012_TiQz", table("700 1 118\n600 1 52\n800 2 188\n800 10 49\n700 2 78\n800 1 266\n850 1 366\n700 10 17").map(([t, p, x]) => [t, tr("T_Huang2012_TiQz", { Ti_qz: x }, p)]), 1, 7, "Huang & Audétat (2012), " + cal);
  // Watson et al. (2006), Table 4: the seven quartz-saturated runs identified by Ferry & Watson (2007), Fig. 1 (56b, 62a, 68a, 69a, QTi13–15)
  const zr = table("925 3084\n1000 5406\n950 4670\n875 2772\n800 1697\n675 504\n725 711");
  for (const id of ["T_Watson2006_ZrRt", "T_FerryWatson2007_ZrRt"]) fit(id, zr.map(([t, x]) => [t, tr(id, { Zr_rt: x }, 10)]), 15, 30, "Watson et al. (2006), quartz-saturated " + cal);
  // Ti in zircon: the 14 experiments of Table 2 with the means of the Stillup Tal (580 °C) and Adirondack (765 °C) zircons of Table 3;
  // for Ferry & Watson (2007), which needs the silica activity, only the quartz-saturated points (run 66 and the two rocks)
  const ti = table("1350 851\n1400 1353\n1200 250\n1100 242\n1250 343\n1150 217\n1225 466\n1280 676\n1350 860\n1450 1213\n1450 1120\n1025 112\n1225 311\n1050 108\n580 1.40\n765 10.03");
  const tz = (id, rows) => rows.map(([t, x]) => [t, tr(id, { Ti_zrc: x }, 10)]);
  fit("T_Watson2006_TiZrc", tz("T_Watson2006_TiZrc", ti), 10, 60, "Watson et al. (2006), calibration data");
  fit("T_FerryWatson2007_TiZrc", tz("T_FerryWatson2007_TiZrc", ti.slice(-3)), 15, 25, "Ferry & Watson (2007), quartz-saturated calibration data");
  // Tomkins et al. (2007), Table 1: P, T, x(ZrO2) of the forward and reversal runs, below the coesite field
  const ppm = (x) => x * 91.224 / (x * 123.223 + (1 - x) * 79.866) * 1e6;
  fit("T_Tomkins2007_beta", table("0.001 1000 .009 .009\n0.001 1100 .020 .021\n0.001 1100 .019 .018\n0.001 1200 .033 .033\n0.001 1300 .057 .051\n0.001 1400 .079 .083\n0.001 1500 .114 .116\n10 1000 .008 .005\n10 1100 .014 .010\n10 1200 .022 .026\n10 1300 .036 .039\n10 1400 .055 .055\n20 1000 .004 .004\n20 1100 .009 .007\n20 1200 .013 .016\n20 1300 .027 .030\n20 1400 .035 .046")
    .map(([p, t, a, b]) => [t, tr("T_Tomkins2007_beta", { Zr_rt: ppm((a + b) / 2) }, p)]), 10, 20, "Tomkins et al. (2007), " + cal);
  fit("T_FerrySpear1978", table("799 -1.155\n799 -1.258\n738 -1.271\n749 -1.330\n698 -1.342\n698 -1.353\n651 -1.459\n651 -1.497\n599 -1.623\n599 -1.728\n550 -1.741\n550 -1.811")
    .map(([t, k]) => [t, L.EQ.T_FerrySpear1978.fn({ Grt: { XPrp: Math.exp(k), XAlm: 1 }, Bt: { XMg: 0.5 } }, 2.07) - K]), 1, 25, "Ferry & Spear (1978), " + cal);
  fit("T_Montierth1995", table("1310 13.1\n1300 12.5\n1260 10.9\n1240 9.9\n1230 9.6\n1220 8.9\n1210 8.5\n1200 8.3\n1190 7.6\n1180 7.1")
    .map(([t, m]) => [t, L.evaluate("T_Montierth1995", L.prepare({ Liq: { SiO2: 51, Al2O3: 13, FeOt: 10.5, CaO: 10, Na2O: 2, MgO: m } }), { P_kbar: 0.001 }) - K]), 1, 5, "Montierth et al. (1995), " + cal);
  fit("T_Harrison1984_Ap", table("1200 .8\n1300 1.6\n1400 4.05\n1200 .6\n1200 .5\n1200 .8\n1200 1.0\n1300 .9\n1100 .37\n1100 .28\n1100 .35\n1100 .35\n1500 4.25\n1300 1.0\n1300 1.7\n850 .03")
    .map(([t, p]) => [t, L.evaluate("T_Harrison1984_Ap", L.prepare({ Liq: { SiO2: 75, Al2O3: 13, FeOt: 0.7, CaO: 0.5, Na2O: 3.7, K2O: 4.8, P2O5: p } }), { P_kbar: 8 }) - K]), 10, 50, "Harrison & Watson (1984), " + cal);
}
{ // zircon saturation: T, SiO2, TiO2, Al2O3, FeO, MgO, CaO, Na2O, K2O, M and Zr. M = (Na + K + 2Ca)/(Al·Si) is calculated by the authors and checked as well (run 11 is printed as 1.55, recalculated as 1.50 by Boehnke et al.)
  const sat = (id, rows, bias, rmse, src) => fit(id, table(rows).map(([t, Si, Ti, Al, Fe, Mg, Ca, Na, Kk, M, Zr]) => {
    const s = L.prepare({ Liq: { SiO2: Si, TiO2: Ti, Al2O3: Al, FeOt: Fe, MgO: Mg, CaO: Ca, Na2O: Na, K2O: Kk, Zr_ppm: Zr } }), c = s.Liq.cf;
    assert.ok(Math.abs((c.Na + c.K + 2 * c.Ca) / (c.Al * c.Si) - M) < 0.06, `${src}: M ${M}`); n++;
    return [t, L.evaluate(id, s, { P_kbar: 5 }) - K];
  }), bias, rmse, src);
  sat("T_Watson1983_Zrc", `
    930 54.2 0.5 16.9 4.1 2.0 7.6 2.3 0.8 1.89 1320
    930 56.2 0.6 16.8 3.1 1.6 5.9 3.3 1.4 1.81 1340
    930 57.4 0.7 16.8 2.6 1.2 4.8 3.7 3.0 1.83 1260
    930 58.8 0.6 17.1 3.6 1.4 2.6 1.5 3.3 1.01 600
    1020 56.5 0.5 16.8 3.4 2.4 8.4 2.5 0.8 2.09 3150
    1020 58.2 0.7 16.6 2.6 2.4 6.8 3.4 1.5 2.03 2780
    1020 58.4 0.7 16.1 2.2 1.5 5.6 3.7 3.0 2.06 3420
    1020 61.6 0.8 17.7 2.8 1.4 2.8 1.4 3.6 1.03 1070
    930 66.6 0.4 13.6 1.2 0.6 2.1 3.5 4.0 1.53 940
    930 63.8 0.4 14.2 1.6 0.8 3.0 3.5 3.6 1.64 1180
    930 58.9 0.7 15.8 4.1 1.4 5.6 2.2 0.9 1.55 870
    930 59.4 0.7 16.5 3.2 1.5 4.7 3.4 1.8 1.61 980
    930 59.4 0.6 17.2 2.3 0.8 4.4 3.6 3.3 1.72 880
    930 64.2 0.6 17.8 3.7 1.6 1.8 1.6 3.8 0.88 460`, 25, 35, "Watson & Harrison (1983), calibration experiments 1–14");
  sat("T_Boehnke2013_Zrc", `
    930 54.2 0.5 16.9 4.1 2.0 7.6 2.3 0.8 1.90 1442
    930 56.2 0.6 16.8 3.1 1.6 5.9 3.3 1.4 1.79 1339
    930 57.4 0.7 16.8 2.6 1.2 4.8 3.7 3.0 1.83 1405
    930 58.8 0.6 17.1 3.6 1.4 2.6 1.5 3.3 1.01 367
    1020 56.5 0.5 16.8 3.4 2.4 8.4 2.5 0.8 2.09 3178
    1020 58.2 0.7 16.6 2.6 2.4 6.8 3.4 1.5 2.02 2801
    1020 58.4 0.7 16.1 2.2 1.5 5.6 3.7 3.0 2.05 3452
    1020 61.6 0.8 17.7 2.8 1.4 2.8 1.4 3.6 1.01 864
    930 66.6 0.4 13.6 1.2 0.6 2.1 3.5 4.0 1.52 701
    930 63.8 0.4 14.2 1.6 0.8 3.0 3.5 3.6 1.63 852
    930 58.9 0.7 15.8 4.1 1.4 5.6 2.2 0.9 1.50 917
    930 59.4 0.7 16.5 3.2 1.5 4.7 3.4 1.8 1.61 995
    930 59.4 0.6 17.2 2.3 0.8 4.4 3.6 3.3 1.70 1183
    930 64.2 0.6 17.8 3.7 1.6 1.8 1.6 3.8 0.88 300
    800 68.1 0.1 13.0 1.1 0.1 1.2 3.4 4.2 1.36 155
    800 68.1 0.2 13.0 1.0 0.1 1.2 3.6 4.5 1.44 223
    800 69.5 0.2 13.2 1.4 0.7 1.5 1.6 4.2 1.05 226
    800 66.6 0.2 13.7 1.4 0 0.8 4.6 5.2 1.61 748
    800 66.4 0.2 14.2 1.2 0 1.4 3.8 4.8 1.47 452
    800 68.5 0.4 13.3 1.9 0.8 1.6 1.7 4.2 1.10 178
    750 68.9 0.1 12.4 0.9 0 1.0 3.5 4.4 1.41 206
    750 69.0 0.1 12.6 1.0 0 1.0 3.0 4.6 1.32 265
    850 71.9 0.1 12.2 0.7 0.1 0.2 3.6 3.5 1.15 277
    925 71.7 0.1 12.1 0.8 0.1 0.2 4.1 3.5 1.24 666
    925 70.4 0.2 12.4 1.3 0.7 1.3 4.1 3.3 1.46 742
    925 68.3 0.4 13.2 1.9 0.9 2.0 4.2 3.0 1.55 849
    925 64.1 0.4 15.0 3.0 0.9 3.3 4.3 2.3 1.63 1000
    925 65.3 0.5 15.7 2.9 0.8 3.2 3.4 2.7 1.42 755
    930 68.3 0.8 15.2 0.8 0.1 0.3 4.9 4.6 1.34 968
    930 67.9 0.5 15.0 0.7 0.3 1.0 4.6 4.5 1.43 1084
    930 68.1 0.3 14.6 0.7 0.3 1.1 4.6 4.0 1.42 842
    930 66.7 0.3 15.6 0.7 0.3 2.0 5.0 2.4 1.39 749
    930 68.0 0.3 15.3 0.7 0.2 1.3 3.8 4.8 1.35 933
    1000 70.4 0.1 13.9 0.9 0.2 0.3 5.0 4.3 1.42 1396
    1000 69.3 0.2 14.6 0.3 0.9 1.0 4.9 4.3 1.49 1060
    1000 69.1 0.4 14.7 0.9 0.4 1.4 4.7 3.7 1.45 1333
    1000 65.9 0.5 15.8 1.1 0.4 2.5 5.1 2.1 1.49 1358
    1000 68.1 0.4 14.8 0.9 0.2 1.7 3.7 4.5 1.42 2318
    1020 71.0 0.2 13.6 0.4 1.0 1.7 4.3 3.2 1.45 996
    1020 66.7 0.5 13.4 1.1 1.9 2.8 4.0 2.7 1.64 1692
    1020 57.0 0.8 16.0 2.4 2.6 5.1 3.7 1.6 1.81 2384`, 5, 35, "Boehnke et al. (2013), calibration experiments");
}
{ // Brey, Köhler & Nickel (1990), Table 2, natural lherzolites: P, T; opx and cpx (Ca Al Cr Na Ti per 6 O, 100 Mg#); garnet (Ca/3, Al, Cr, Ti, Mn/3, 100 Mg#)
  const px = ([Ca, Al, Cr, Na, Ti, mg]) => { const Si = 2 - Math.max(0, (Al + Na - Cr - 2 * Ti) / 2), fm = 4 - Si - Ca - Al - Cr - Na - Ti; return { cat: { Si, Ca, Al, Cr, Na, Ti, Mn: 0, Mg: fm * mg / 100, Fe: fm * (1 - mg / 100) } }; };
  const runs = table(`
    28 1000 .023 .080 .012 0 0 90.3 .825 .129 .031 .079 0 92.0 .137 1.815 .124 .009 .020 81.3
    28 1150 .040 .128 .017 0 0 90.8 .776 .154 .034 .065 0 90.8 .147 1.795 .145 .011 .013 82.8
    30 1200 .045 .130 .017 0 0 91.0 .750 .160 .030 .063 .006 90.8 .140 1.870 .125 .014 .019 85.2
    30 1300 .065 .162 .020 .010 0 90.0 .640 .195 .025 .065 0 89.0 .137 1.850 .120 .010 .015 83.5
    40 900 .010 .020 .003 0 0 89.5 .860 .055 .017 .070 .012 90.8 .143 1.825 .125 0 0 75.5
    40 1300 .057 .095 .017 0 0 90.4 .690 .110 .020 .058 0 89.0 .127 1.864 .123 .013 .018 83.2
    50 900 .011 .016 .004 .0016 .0017 91.5 .885 .043 .017 .050 .002 93.5 .150 1.805 .125 .024 .016 79.0
    50 1000 .014 .025 .004 0 0 91.3 .830 .065 .020 .080 0 92.2 .135 1.850 .130 .015 .020 79.0
    50 1400 .070 .080 .009 .010 .001 92.5 .540 .105 .016 .050 .001 91.6 .118 1.830 .110 .011 .0105 87.7
    60 1300 .040 .037 .006 0 0 91.0 .710 .075 .016 .089 0 90.8 .124 1.820 .125 .026 .016 82.5
    60 1300 .037 .039 .006 0 0 91.3 .700 .075 .016 .080 0 90.8 .124 1.820 .125 .022 .020 82.3`).map((r) => {
    const g = r.slice(14), Ca = 3 * g[0], Mn = 3 * g[4], fm = 3 - Ca - Mn;
    return { P: r[0], T: r[1], na: r[5] > 0, s: { Opx: px(r.slice(2, 8)), Cpx: px(r.slice(8, 14)), Grt: { cat: { Si: 3, Ca, Mn, Mg: fm * g[5] / 100, Fe: fm * (1 - g[5] / 100), Al: g[1], Cr: g[2], Ti: g[3] } } } };
  });
  const src = "Brey et al. (1990), experiments on natural lherzolites";
  fit("T_Brey1990_CaOpx", runs.map((r) => [r.T, L.EQ.T_Brey1990_CaOpx.fn(r.s, r.P) - K]), 15, 25, src);
  fit("T_Brey1990_Na", runs.filter((r) => r.na).map((r) => [r.T, L.EQ.T_Brey1990_Na.fn(r.s, r.P) - K]), 30, 56, src);
  fit("P_NimisTaylor2000", runs.map((r) => [r.P, L.EQ.P_NimisTaylor2000.fn(r.s, r.T + K)]), 1, 3.6, src);
  fit("P_NickelGreen1985", runs.map((r) => [r.P, L.EQ.P_NickelGreen1985.fn(r.s, r.T + K)]), 1, 3, src);
}
{ // Unit of ln P in Ridolfi & Renzulli (2012) eq. 2: with MPa the equation agrees with the authors' 2010 spreadsheet (T and P of its nine examples), with kbar it is about 100 °C low
  const ex = table(`
    45.474 2.529 9.07 0.026 12.682 0.235 14.214 11.315 2.038 0.620 876.5 1.766
    45.398 2.282 9.106 0 12.799 0.203 14.602 11.151 1.874 0.562 873.9 1.763
    44.386 2.446 10.11 0.029 12.841 0.151 14.042 11.083 2.008 0.593 898.1 2.284
    43.142 2.222 11.54 0.033 12.051 0.338 14.255 11.186 2.334 0.579 941.6 3.233
    43.922 1.988 11.104 0.037 12.157 0.222 14.558 11.130 2.166 0.550 922.6 2.860`);
  const m = ex.reduce((a, [Si, Ti, Al, Cr, Fe, Mn, Mg, Ca, Na, Kk, T, P]) => a + L.evaluate("T_Ridolfi2012", L.prepare({ Amp: { SiO2: Si, TiO2: Ti, Al2O3: Al, Cr2O3: Cr, FeOt: Fe, MnO: Mn, MgO: Mg, CaO: Ca, Na2O: Na, K2O: Kk } }), { P_kbar: P }) - K - T, 0) / ex.length;
  assert.ok(Math.abs(m) < 15, "Ridolfi & Renzulli (2012) against Ridolfi et al. (2010): mean " + m); n++;
}

// ---- independent calculations ----
{ // Sudholz et al. (2021), supplement, clinopyroxenes U64 and U29: Nimis & Taylor (2000) thermometer
  const src = "Sudholz et al. (2021), supplement";
  check(independent, "T_NimisTaylor2000", { Cpx: { SiO2: 55.11855, TiO2: 0.17955, Al2O3: 1.4266, FeOt: 2.95505, MnO: 0.1126, MgO: 17.65545, CaO: 17.9717, Na2O: 1.90005, K2O: 0.05195, Cr2O3: 2.46645 } }, { P_kbar: 60.969 }, 1198.65, 1, src);
  check(independent, "T_NimisTaylor2000", { Cpx: { SiO2: 54.46759, Al2O3: 1.78304, FeOt: 2.1001, MnO: 0.09064, MgO: 16.19784, CaO: 20.71293, Na2O: 1.72797, Cr2O3: 2.09967 } }, { P_kbar: 41.432 }, 879.76, 1, src);
}
independent.T_HB1994_A = new Set(["Thermobar 1.0.73"]); independent.T_HB1994_B = new Set(["Thermobar 1.0.73 (core.test.js)"]);
for (const l of fs.readFileSync(path.join(__dirname, "..", "validation", "CROSSCHECK.md"), "utf8").split(/\r?\n/)) {
  const c = l.split("|").map((x) => x.trim());
  if (L.EQ[c[1]] && c[4] === "ok") (independent[c[1]] = independent[c[1]] || new Set()).add("Thermobar 1.0.73");
}

// ---- printed forms, written out again, for equations without any published number ----
{
  const s = L.prepare({ Liq: { SiO2: 50.2, TiO2: 1.2, Al2O3: 14.5, FeOt: 9.5, MnO: 0.17, MgO: 8.1, CaO: 11.2, Na2O: 2.4, K2O: 0.3, H2O: 0.5 } }), l = s.Liq.p, ln = Math.log, P = 8, Pg = P / 10, fm = l.Fe + l.Mg;
  const near = (id, v) => { assert.ok(Math.abs(L.evaluate(id, s, { P_kbar: P }) - v) < 1e-6 * v, id); n++; };
  near("T_Put2008_eq28b_opx_sat", (5573.8 + 587.9 * Pg - 61 * Pg ** 2) / (5.3 - 0.633 * ln(l.Mg / fm) - 3.97 * (l.Mg + l.Fe + l.Ca + l.Mn) + 0.06 * (3.5 * ln(1 - l.Al) + 7 * ln(1 - l.Ti)) + 24.7 * l.Ca ** 2 + 0.081 * 0.5 + 0.156 * Pg) + K);
  near("T_Put1999", 1e4 / (3.12 - 0.0259 * P - 0.37 * ln(l.Mg / fm) + 0.47 * ln(l.Ca * fm * l.Si ** 2) - 0.78 * ln(fm ** 2 * l.Si ** 2) - 0.34 * ln(l.Ca * l.Al ** 2 * l.Si)));
  const o = L.prepare({ Opx: { SiO2: 56.8, Al2O3: 0.9, FeOt: 6.1, MgO: 34.1, CaO: 0.85 }, Cpx: { SiO2: 52.4, Al2O3: 4.1, FeOt: 3.1, MgO: 16.2, CaO: 20.3, Na2O: 1.2 } });
  assert.ok(Math.abs(L.evaluate("T_Brey1990_CaOpx", o, { P_kbar: 30 }) - (6425 + 26.4 * 30) / (1.843 - ln(o.Opx.cat.Ca))) < 1e-6); n++;
  const q = L.prepare({ Ol: { SiO2: 40.8, FeOt: 9.6, MgO: 49 }, Sp: { Al2O3: 40, Cr2O3: 28, FeOt: 13.5, MgO: 18 } }), x = 1 - q.Ol.Fo, T = 1373.15, lg = Math.log10;
  assert.ok(Math.abs(L.evaluate("fO2_Ballhaus1991", q, { T_K: T, P_kbar: 15 }) - (0.27 + 2505 / T - 400 * 1.5 / T - 6 * lg(x) - 3200 * (1 - x) ** 2 / T + 2 * lg(q.Sp.XFe2) + 4 * lg(q.Sp.XFe3) + 2630 * q.Sp.XAl ** 2 / T)) < 1e-9); n++;
}

// ---- the register: one entry per equation, strongest evidence first ----
const reg = Object.fromEntries(L.EQUATIONS.map((e) => [e.id, author[e.id] ? { level: "author", source: [...author[e.id]] } : independent[e.id] ? { level: "independent", source: [...independent[e.id]] } : experiments[e.id] ? { level: "experiments", source: [...experiments[e.id]] } : { level: "printed", source: ["printed equation"] }]));
const count = Object.values(reg).reduce((m, r) => { m[r.level] = (m[r.level] || 0) + 1; return m; }, {});
const file = path.join(__dirname, "..", "docs", "evidence.json"), text = JSON.stringify({ count, equations: reg }, null, 1) + "\n";
if (process.argv.includes("--write")) fs.writeFileSync(file, text);
assert.strictEqual(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"), text, "docs/evidence.json is out of date: run node test/evidence.test.js --write");
console.log(`evidence.test.js: ${n} checks passed; ${L.EQUATIONS.length} equations: ${JSON.stringify(count)}`);
if (process.argv.includes("--list")) for (const k of ["independent", "experiments", "printed"]) console.log(k + ":", Object.keys(reg).filter((i) => reg[i].level === k).join(" "));
