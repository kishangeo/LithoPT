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
  const u = { P: "kbar", fO2: "log units", H2O: "wt% H₂O" }[L.EQ[id].kind] || "°C", f = (x) => x.toFixed(u === "kbar" ? 1 : u === "°C" ? 0 : 2).replace(/^-(0(\.0+)?)$/, "$1").replace("-", "−");
  if (rows.length >= 5 && source) (experiments[id] = experiments[id] || new Set()).add(`${source} (n = ${rows.length}, mean difference ${f(m)}, RMSE ${f(r)} ${u})`); // fewer data: tested, but not counted as evidence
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
// ---- Hollister et al. (1987), Tables 1, 3 and 4 and text: P (kbar) of plutons from garnet-bearing assemblages in their wall rocks, total Al of hornblende ----
{
  const plutons = [[4.85, 1.61], [5.5, 1.74], [5, 1.79], [6, 1.8], [7, 2.17], [8, 2.25], [4.7, 1.96], [3.2, 1.54], [2.5, 1.25], [2.3, 1.33]], src = "Hollister et al. (1987), plutons of known pressure, not used for the calibration";
  for (const [id, bias, rmse] of [["P_Schmidt1992", 0.6, 1], ["P_Johnson1989", 1.1, 1.4]]) fit(id, plutons.map(([P, Al]) => [P, L.EQ[id].fn({ Amp: { c23: { Al } } })]), bias, rmse, src);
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
  const dT = [], li = [];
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
    const q = { Ol: { Fo: fo }, Sp: { XFe2: f2 / (f2 + mg), XFe3: f3 / r3, cat: { Cr: cr, Al: al, Fe3: f3, Ti: 0 } } }; if (!L.EQ.T_Li1995.limit(q)) li.push([t, L.EQ.T_Li1995.fn(q) - K]);
    dT.push([t, L.EQ.T_Ballhaus1991.fn({ Ol: { Fo: fo }, Sp: { XFe2: f2 / (f2 + mg), XFe3: f3 / r3, cat: { Cr: cr, Al: al, Fe3: f3, Ti: 0 } } }, p * 10) - K]);
  }
  author.fO2_Ballhaus1991 = new Set(["Ballhaus et al. (1991), Table 4"]);
  assert.equal(li.length, 11); fit("T_Li1995", li, 132, 138, "experiments of Ballhaus et al. (1991) within its composition limits");
  fit("T_Ballhaus1991", dT, 12, 66, "Ballhaus et al. (1991), Table 4, the experiments the equation was adjusted to"); // with the bracket as printed: mean -87, RMSE 133 °C
}
{ // Bhattacharya et al. (1988), Table 1: assigned T °C and P kbar | cordierite X_Fe | garnet X_Fe X_Mg X_Ca X_Mn. Two printed X_Fe and X_Mg that do not add up to 1 are corrected (SN-175: 0.420 for 0.120; 46: X_Mg 0.726).
  const gc = (f, a, p, c, m) => ({ Crd: { XMg: 1 - f }, Grt: { XAlm: a, XPrp: p, XGrs: c, XSps: m, cat: { Fe: a, Mg: p, Ca: c, Mn: m } } });
  const R = table("710 6 .183 .492 .404 .046 .058\n710 6 .221 .586 .326 .030 .059\n710 6 .189 .576 .347 .041 .036\n710 6 .237 .643 .301 .030 .026\n710 6 .242 .638 .326 .023 .013\n710 6 .298 .664 .259 .053 .023\n710 6 .363 .747 .196 .037 .020\n710 6 .264 .661 .288 .031 .020\n710 6 .284 .673 .296 .020 .010\n710 5.5 .363 .760 .210 .030 0\n710 5.5 .285 .664 .274 .038 .025\n710 5.5 .269 .649 .254 .054 .043\n710 5.5 .379 .707 .236 .040 .017\n710 4 .498 .822 .155 0 .024\n710 4 .617 .899 .077 0 .024\n710 4 .548 .851 .137 0 .012\n710 4 .456 .831 .155 0 .014\n710 4 .533 .835 .155 0 .010\n710 4 .531 .831 .143 0 .026\n760 5 .270 .632 .323 .032 .013\n760 5 .233 .603 .358 .029 .010\n760 5 .260 .649 .319 .024 .008\n760 5 .233 .622 .350 .022 .006\n760 5 .270 .701 .263 .030 .006\n760 5 .226 .531 .427 .032 .010\n760 5 .271 .642 .298 .038 .020\n760 5 .289 .730 .217 .027 .023\n760 5 .228 .576 .374 .036 .014\n760 5 .206 .540 .426 .028 .006\n760 5 .244 .592 .374 .028 .006\n760 5.5 .349 .719 .224 .027 .031\n760 5.5 .356 .714 .222 .031 .033\n760 5.5 .346 .722 .218 .028 .032\n760 5.5 .501 .681 .079 .026 .212\n760 3.5 .605 .813 .069 .032 .067\n760 3.5 .555 .810 .140 .040 .010\n760 3.5 .492 .835 .147 .011 .008\n760 3.5 .436 .765 .188 .027 .019\n760 3.5 .406 .736 .207 .034 .024\n760 3.5 .404 .775 .172 .027 .026\n760 3.5 .386 .721 .244 .025 .009\n760 3.5 .362 .672 .292 .025 .011\n760 3.5 .360 .678 .285 .024 .012\n760 3.5 .330 .712 .224 .042 .021\n760 3.5 .315 .718 .231 .033 .016\n760 3.5 .311 .623 .335 .030 .013\n760 3.5 .296 .710 .213 .041 .035\n760 3.5 .241 .618 .347 .030 .004\n760 3.5 .506 .795 .163 .027 .015\n760 3.5 .425 .793 .165 .024 .017\n800 5.5 .478 .772 .154 .035 .039\n800 5.5 .499 .754 .149 .043 .053\n800 4 .420 .731 .230 0 .039\n800 7.5 .132 .593 .355 .039 .013\n800 7.5 .157 .586 .378 .027 .008\n800 7.5 .179 .644 .306 .037 .013\n800 7.5 .139 .550 .408 .029 .014\n800 7.7 .274 .610 .368 .006 .016\n800 7.7 .182 .585 .383 .018 .015\n800 7.7 .194 .637 .344 .018 0\n800 7.7 .184 .631 .349 .014 .006").map(([t, P, f, a, p, c, m]) => [t, ...["T_Bhattacharya1988", "T_Kaneko2004", "T_Dwivedi1998"].map((id) => L.EQ[id].fn(gc(f, a, p, c, m), P) - K)]);
  // Table 3: mean temperatures of the areas whose pairs are all in Table 1
  for (const [from, n_, ref, tol] of [[0, 9, 756, 7], [9, 4, 764, 11], [52, 1, 824, 4], [57, 4, 738, 5]]) { const m = R.slice(from, from + n_).reduce((a, r) => a + r[1], 0) / n_; assert.ok(Math.abs(m - ref) <= tol, `Bhattacharya 1988, rows from ${from}: ${m.toFixed(0)} against ${ref}`); n++; }
  author.T_Bhattacharya1988 = new Set(["Bhattacharya et al. (1988), Table 3, mean temperatures of four areas"]);
  fit("T_Bhattacharya1988", R, 2, 61, "temperatures assigned to the 61 rocks of its calibration, Bhattacharya et al. (1988), Table 1");
  fit("T_Kaneko2004", R.map((r) => [r[0], r[2]]), 6, 71, "temperatures assigned to 61 rocks, Bhattacharya et al. (1988), Table 1"); fit("T_Dwivedi1998", R.map((r) => [r[0], r[3]]), 30, 79, "temperatures assigned to 61 rocks, Bhattacharya et al. (1988), Table 1");
  for (const r of R) { const d = r[2] - r[3]; assert.ok(d > -43 && d < -4, `Kaneko & Miyano minus Dwivedi ${d}`); } author.T_Kaneko2004 = new Set(["Kaneko & Miyano (2004), Fig. 4: 10–40 °C below Dwivedi et al. (1998)"]); n++;
  // Dwivedi et al. (1998), Table 1, every third run: T °C, P kbar, garnet X_Mg, cordierite X_Fe − X_Mg (sign or digit corrected where it disagrees with ln K_D), ln K_D. Experiments of Perchuk & Lavrent'eva (1983), Aranovich & Podlesskii (1983), Hensen & Green (1971) and Bertrand et al. (1991)
  const X = table("650 6 0.573 -0.852 2.232\n650 6 0.31 -0.62 2.25\n700 6 0.29 -0.54 2.103\n700 6 0.23 -0.36 1.962\n700 6 0.26 -0.46 2.041\n700 6 0.39 -0.64 1.964\n700 6 0.12 -0.134 2.262\n700 6 0.33 -0.6 2.094\n700 6 0.331 -0.586 2.047\n700 6 0.44 -0.7 1.976\n700 6 0.515 -0.78 2.031\n700 6 0.322 -0.544 2.01\n700 6 0.565 -0.814 2.016\n700 6 0.56 -0.82 2.073\n700 6 0.31 -0.55 2.037\n700 6 0.11 0.04 2.011\n700 5 0.15 -0.1 1.935\n750 6 0.26 -0.38 1.846\n750 6 0.25 -0.36 1.852\n750 6 0.24 -0.32 1.816\n750 6 0.624 -0.818 1.794\n750 6 0.308 -0.464 1.814\n750 6 0.183 -0.172 1.843\n750 6 0.32 -0.48 1.799\n750 6 0.54 -0.76 1.832\n750 5 0.12 0.12 1.751\n800 6 0.335 -0.46 1.68\n800 6 0.18 -0.08 1.676\n800 6 0.669 -0.83 1.673\n800 6 0.184 -0.1 1.69\n850 6 0.222 -0.14 1.535\n850 6 0.26 -0.24 1.536\n850 6 0.254 -0.264 1.631\n850 6 0.463 -0.596 1.522\n850 6 0.289 -0.334 1.594\n850 6 0.275 -0.3 1.588\n850 6 0.177 0.006 1.524\n850 6 0.19 -0.044 1.538\n850 6 0.306 -0.386 1.618\n900 6 0.202 -0.038 1.466\n900 6 0.52 -0.656 1.535\n900 6 0.299 -0.27 1.406\n900 6 0.25 -0.16 1.425\n900 10 0.71 -0.82 1.418\n900 10 0.58 -0.68 1.335\n950 6 0.32 -0.24 1.243\n950 6 0.261 -0.074 1.189\n950 6 0.14 0.226 1.355\n950 6 0.217 0.002 1.283\n950 6 0.353 -0.306 1.238\n950 6 0.223 -0.014 1.242\n950 6 0.63 -0.718 1.274\n950 6 0.25 -0.04 1.179\n1000 6 0.383 -0.36 1.23\n1000 8.1 0.42 -0.6 1.429\n1000 10 0.57 -0.58 1.043\n1000 10 0.59 -0.64 1.152\n1000 11 0.59 -0.68 1.294").map(([t, P, x, d, k]) => { const a = Math.min(1 - x, Math.exp(k) * (1 + d) / (1 - d) * x), e = Math.abs(1 - x - a) < 0.03 ? 1 - x : a, s = gc((1 + d) / 2, e, x, 1 - x - e, 0); return [t, ...["T_Bhattacharya1988", "T_Kaneko2004", "T_Dwivedi1998"].map((id) => L.EQ[id].fn(s, P) - K)]; });
  const runs = "every third of the 174 experiments in Dwivedi et al. (1998), Table 1";
  fit("T_Bhattacharya1988", X, 70, 95, runs); fit("T_Kaneko2004", X.map((r) => [r[0], r[2]]), 33, 50, runs + ", without the Ca and Mn of the garnets, which the table does not give"); fit("T_Dwivedi1998", X.map((r) => [r[0], r[3]]), 5, 42, runs + ", part of the calibration data");
  for (const k of [1, 2, 3]) { const by = [710, 760, 800].map((t) => { const q = R.filter((r) => r[0] === t); return q.reduce((a, r) => a + r[k], 0) / q.length; }); assert.ok(by[2] < by[0], "no trend with the assigned temperature"); } n++; // 751, 762 and 729 °C: the warning in the app
}
{ // Anovitz & Essene (1987), Table 4, column 4: X(MgCO3), X(FeCO3) of calcite, T (K, printed to 10 K), T from metamorphic grade (±50)
  const R = table("0.052 0.164 910 950\n0.051 0.187 910 950\n0.066 0.098 930 950\n0.015 0.020 620 650\n0.042 0.029 800 850"), cal = (x, f) => ({ Cal: { XMg: x, XFe: f } });
  for (const [x, f, t] of R) direct("T_Anovitz1987", cal(x, f), 2, t - K, 7.5, "Anovitz & Essene (1987), Table 4");
  fit("T_Anovitz1987", R.map(([x, f, , g]) => [g - K, L.EQ.T_Anovitz1987.fn(cal(x, f)) - K]), 43, 44, "temperatures estimated from metamorphic grade, Anovitz & Essene (1987), Table 4");
}
{ // Gratz & Heinrich (1997), Table 1: P kbar, T °C, X(Y) of monazite next to xenotime from X-ray diffraction, then from the microprobe
  const t = (rows) => table(rows).map(([P, T, x]) => [T, L.EQ.T_Gratz1997_Mnz.fn({ Trace: { XY_mnz: x } }, P) - K]);
  fit("T_Gratz1997_Mnz", t("2 1000 .167\n2 900 .125\n2 800 .107\n2 700 .066\n2 700 .074\n2 700 .072\n2 700 .070\n2 600 .061\n2 600 .060\n2 500 .050\n2 400 .038\n2 300 .030\n5 800 .125\n10 800 .145\n15 900 .199\n15 800 .170\n15 700 .144\n15 600 .103\n15 500 .088\n15 400 .081"), 10, 38, "Gratz & Heinrich (1997), Table 1, X-ray diffraction, calibration data");
  fit("T_Gratz1997_Mnz", t("2 1000 .155\n2 900 .139\n2 800 .137\n2 700 .080\n2 700 .080\n2 600 .053\n2 500 .045"), 6, 66, "Gratz & Heinrich (1997), Table 1, seven of the runs analysed with the microprobe");
}
{ // Li et al. (1995), Table 1, the 14 runs of Falloon & Green (1987), Takahashi and Lehmann (1983), none with Fe3+: T °C | cations: olivine Mg Fe, spinel Mg Fe2+ Al Cr | T calculated by the authors. Ballhaus et al. (1991) did not use these runs
  const R = table(`
    1310 1.753 0.251 6.368 1.632 13.648 2.280 1364
    1400 1.760 0.220 6.232 1.800 9.584 6.048 1393
    1375 1.778 0.207 6.536 1.464 12.136 3.632 1404
    1300 1.782 0.215 6.600 1.504 13.200 2.416 1316
    1350 1.771 0.205 6.304 1.760 11.072 4.184 1222
    1350 1.805 0.188 6.600 1.432 11.080 4.624 1394
    1200 1.672 0.335 6.000 2.192 13.760 1.784 1296
    1325 1.793 0.200 6.776 1.456 13.288 2.256 1275
    1100 1.855 0.119 5.592 2.376 3.216 11.936 1096
    1100 1.879 0.103 5.328 2.616 3.184 12.000 986
    1200 1.761 0.211 5.216 2.792 3.176 12.024 1277
    1200 1.769 0.206 5.232 2.776 3.176 12.024 1267
    1200 1.793 0.185 5.432 2.592 3.456 11.904 1248
    1200 1.795 0.190 5.320 2.696 3.192 11.936 1241`).map(([T, mg, fe, smg, sfe, al, cr, ref]) => [T, { Ol: { Fo: mg / (mg + fe) }, Sp: { XFe2: sfe / (sfe + smg), XFe3: 0, cat: { Cr: cr / 8, Al: al / 8, Fe3: 0, Ti: 0 } } }, ref]);
  for (const [T, s, ref] of R) direct("T_Li1995", s, 10, ref, 6, "Li et al. (1995), Table 1");
  fit("T_Ballhaus1991", R.map(([T, s]) => [T, L.EQ.T_Ballhaus1991.fn(s, 10) - K]), 170, 185, "experiments of Falloon & Green (1987), Takahashi and Lehmann (1983), tabulated by Li et al. (1995)");
}
{ // The 16 spinel lherzolites of Witt-Eickschen & O'Neill (2005, Tables 2 and 3) at 15 kbar against their two-pyroxene temperature (Brey & Köhler, 1990); Al in olivine for the first six, with at least 0.05 wt% Al2O3 in olivine.
  // Columns: T (K) | olivine Al2O3 FeO MgO | spinel TiO2 Al2O3 Cr2O3 FeO MnO MgO. Fe–Mg exchange gives 190 °C less: it went on during cooling
  const R = table(`
    1508 0.05 8.04 51.20 0.36 29.71 37.58 14.16 0.17 17.65
    1500 0.07 8.11 50.51 0.26 32.35 34.59 14.23 0.13 17.97
    1513 0.05 7.78 50.79 0.15 30.43 37.27 13.78 0.18 17.34
    1519 0.06 8.96 49.86 1.03 37.46 28.91 13.32 0.16 18.67
    1508 0.06 8.24 50.26 0.26 35.55 31.22 12.83 0.11 18.37
    1473 0.05 8.61 50.77 0.19 54.51 12.61 11.16 0.10 21.07
    1484 0 8.17 50.16 0.75 32.63 33.97 13.76 0.16 18.18
    1442 0 8.09 50.41 0.52 45.42 21.33 12.31 0 20.45
    1407 0 10.05 48.8 0.2 57.85 10.4 10.68 0 21.38
    1289 0.01 8.26 49.53 0.09 31.05 35.79 15.22 0.21 16.14
    1301 0.01 8.08 50.04 0.05 42.69 24.47 13.07 0.19 18.8
    1179 0.01 8.35 50.66 0.02 48.89 17.76 12.98 0.12 19.74
    1223 0.01 7.87 51.08 0.03 42.52 24.9 13.48 0.15 18.87
    1243 0.01 8.56 50.9 0.03 48.75 17.86 13.26 0.12 19.53
    1183 0.01 8.17 50.68 0.03 47.48 18.17 13.06 0.11 19.66
    1230 0.01 8.19 50.1 0.08 28.42 38.09 17.21 0.18 15.91`).map(([T, al, fe, mg, TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO]) => [T, L.prepare({ Ol: { SiO2: 41, Al2O3: al, FeOt: fe, MgO: mg }, Sp: { TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO } })]);
  for (const id of ["T_Wan2008", "T_Coogan2014"]) fit(id, R.slice(0, 6).map(([T, s]) => [T, L.EQ[id].fn(s, 15)]), 12, 32, "two-pyroxene temperatures of six spinel lherzolites, Witt-Eickschen & O'Neill (2005)");
  for (const [id, m, r] of [["T_Li1995", 6, 76], ["T_Ballhaus1991", 119, 139]]) { assert.ok(R.every(([, s]) => !L.EQ[id].limit(s)), id); fit(id, R.map(([T, s]) => [T, L.EQ[id].fn(s, 15)]), m, r, "two-pyroxene temperatures of 16 spinel lherzolites, Witt-Eickschen & O'Neill (2005)"); }
  const d = R.slice(0, 6).map(([T, s]) => L.EQ.T_Ballhaus1991.fn(s, 15) - T); assert.ok(Math.abs(d.reduce((a, b) => a + b) / 6 + 193) < 3, "Fe–Mg closure"); n++;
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
  fit("T_Huang2012_TiQz", table("900 10 307\n800 15 38\n900 15 103\n700 15 18\n940 15 167\n875 15 96\n775 15 40\n750 15 28\n825 15 56\n900 20 63\n875 20 46\n940 20 100\n800 20 16\n775 20 21\n850 20 49\n825 20 24").map(([t, p, x]) => [t, tr("T_Huang2012_TiQz", { Ti_qz: x }, p)]), 60, 75, "experiments of Thomas et al. (2010) at 10–20 kbar, outside the pressures LithoPT uses it for");
  fit("T_Osborne2022_TiQz", table("800 5 380\n900 5 813\n725 5 274\n900 10 307\n800 15 38\n900 15 103\n700 15 18\n940 15 167\n875 15 96\n775 15 40\n750 15 28\n825 15 56\n900 20 63\n875 20 46\n940 20 100\n800 20 16\n775 20 21\n850 20 49\n825 20 24").map(([t, p, x]) => [t, tr("T_Osborne2022_TiQz", { Ti_qz: x }, p)]), 12, 25, "experiments of Thomas et al. (2010)");
  { // full papers: Table 1 of Osborne et al. (2022), 67 runs with rutile (their abstract and eq. 7 print the pressure term with the wrong sign), and Table 1 of Zhang et al. (2020)
    const osb = table("850 30 16\n900 30 33\n950 30 57\n1000 30 85\n1050 30 105\n700 25 8\n750 25 12\n800 25 22\n850 25 30\n900 25 45\n950 25 70\n1000 25 112\n700 20 11\n750 20 17\n800 20 30\n850 20 37\n900 20 62\n940 20 100\n700 15 21\n700 15 23\n700 15 18\n700 15 24\n750 15 28\n775 15 40\n800 15 38\n800 15 49\n800 15 49\n820 15 58\n825 15 56\n850 15 79\n875 15 96\n900 15 103\n900 15 114\n900 15 137\n940 15 167\n960 15 252\n700 12 33\n700 12 37\n800 12 72\n800 12 87\n800 12 90\n850 12 95\n900 12 184\n900 12 223\n925 12 209\n600 10 24\n625 10 25\n700 10 51\n700 10 53\n700 10 60\n720 10 89\n800 10 118\n850 10 255\n900 10 307\n900 10 330\n925 10 345\n925 10 411\n925 10 355\n650 8 61\n725 8 114\n800 8 208\n800 8 212\n850 8 317\n900 8 445\n725 5 274\n800 5 380\n900 5 813"), zha = table("800 .5 534 1\n800 1 391 1\n800 2 293 1\n800 3 242 1\n800 4 218 1\n700 .5 287 1\n700 1 208 1\n900 1 694 1\n900 4 347 1\n800 .5 428 .79\n800 1 282 .76\n800 2 269 1\n800 3 217 1\n800 4 175 .87\n700 .5 258 1\n700 2 142 1\n900 1 378 .52\n900 4 215 .66\n700 3 116 1\n700 3 113 1\n700 4 105 1\n700 4 97 1");
    const on = (id, rows) => rows.map(([t, p, x, a = 1]) => [t, tr(id, { Ti_qz: x, aTiO2: a }, p)]);
    fit("T_Osborne2022_TiQz", on("T_Osborne2022_TiQz", osb), 3, 20, "Osborne et al. (2022), Table 1");
    fit("T_Zhang2020_TiQz", on("T_Zhang2020_TiQz", zha), 3, 12, "Zhang et al. (2020), Table 1");
  }
  fit("T_Zhang2020_TiQz", table("700 1 118\n600 1 52\n800 2 188\n700 2 78\n800 1 266\n850 1 366").map(([t, p, x]) => [t, tr("T_Zhang2020_TiQz", { Ti_qz: x }, p)]), 75, 75, "independent experiments of Huang & Audétat (2012) at 1–2 kbar, which it reads about 65 °C too low");
  // Watson et al. (2006), Table 4: the seven quartz-saturated runs identified by Ferry & Watson (2007), Fig. 1 (56b, 62a, 68a, 69a, QTi13–15)
  const zr = table("925 3084\n1000 5406\n950 4670\n875 2772\n800 1697\n675 504\n725 711");
  for (const id of ["T_Watson2006_ZrRt", "T_FerryWatson2007_ZrRt"]) fit(id, zr.map(([t, x]) => [t, tr(id, { Zr_rt: x }, 10)]), 15, 30, "Watson et al. (2006), quartz-saturated " + cal);
  fit("T_Kohn2020_qtz", table("925 10 3084\n1000 14 5406\n950 10 4670\n875 10 2772\n800 10 1697\n675 10 504\n725 10 711").map(([t, p, x]) => [t, tr("T_Kohn2020_qtz", { Zr_rt: x }, p)]), 5, 18, "Watson et al. (2006), quartz-saturated experiments");
  // Thomas et al. (2015), abstract: quartz + rutile + zircon grown at 925 °C and 10 kbar, 392 ppm Ti in quartz and 4337 ppm Zr in rutile; not used by any of these equations except perhaps the last two
  for (const [id, o, tol] of [["T_Thomas2010_TiQz", { Ti_qz: 392 }, 12], ["T_Watson2006_ZrRt", { Zr_rt: 4337 }, 5], ["T_FerryWatson2007_ZrRt", { Zr_rt: 4337 }, 5], ["T_Tomkins2007_beta", { Zr_rt: 4337 }, 5], ["T_Kohn2020_qtz", { Zr_rt: 4337 }, 26], ["T_Osborne2022_TiQz", { Ti_qz: 392 }, 28]]) { const d = tr(id, o, 10) - 925; assert.ok(Math.abs(d) <= tol, `${id} on Thomas et al. (2015): ${d.toFixed(0)} °C`); n++; }
  // Ti in zircon: the 14 experiments of Table 2 with the means of the Stillup Tal (580 °C) and Adirondack (765 °C) zircons of Table 3;
  // for Ferry & Watson (2007), which needs the silica activity, only the quartz-saturated points (run 66 and the two rocks)
  const ti = table("1350 851\n1400 1353\n1200 250\n1100 242\n1250 343\n1150 217\n1225 466\n1280 676\n1350 860\n1450 1213\n1450 1120\n1025 112\n1225 311\n1050 108\n580 1.40\n765 10.03");
  const tz = (id, rows) => rows.map(([t, x]) => [t, tr(id, { Ti_zrc: x }, 10)]);
  fit("T_Watson2006_TiZrc", tz("T_Watson2006_TiZrc", ti), 10, 60, "Watson et al. (2006), calibration data");
  fit("T_FerryWatson2007_TiZrc", tz("T_FerryWatson2007_TiZrc", ti.slice(-3)), 15, 25, "Ferry & Watson (2007), quartz-saturated calibration data");
  fit("T_Crisp2023_TiZrc", tz("T_Crisp2023_TiZrc", ti.slice(-3)), 15, 25, "quartz-saturated run and rocks of Watson et al. (2006)");
  // Tomkins et al. (2007), Table 1: P, T, x(ZrO2) of the forward and reversal runs, below the coesite field
  const ppm = (x) => x * 91.224 / (x * 123.223 + (1 - x) * 79.866) * 1e6;
  fit("T_Tomkins2007_beta", table("0.001 1000 .009 .009\n0.001 1100 .020 .021\n0.001 1100 .019 .018\n0.001 1200 .033 .033\n0.001 1300 .057 .051\n0.001 1400 .079 .083\n0.001 1500 .114 .116\n10 1000 .008 .005\n10 1100 .014 .010\n10 1200 .022 .026\n10 1300 .036 .039\n10 1400 .055 .055\n20 1000 .004 .004\n20 1100 .009 .007\n20 1200 .013 .016\n20 1300 .027 .030\n20 1400 .035 .046")
    .map(([p, t, a, b]) => [t, tr("T_Tomkins2007_beta", { Zr_rt: ppm((a + b) / 2) }, p)]), 10, 20, "Tomkins et al. (2007), " + cal);
  fit("T_FerrySpear1978", table("799 -1.155\n799 -1.258\n738 -1.271\n749 -1.330\n698 -1.342\n698 -1.353\n651 -1.459\n651 -1.497\n599 -1.623\n599 -1.728\n550 -1.741\n550 -1.811")
    .map(([t, k]) => [t, L.EQ.T_FerrySpear1978.fn({ Grt: { XPrp: Math.exp(k), XAlm: 1 }, Bt: { XMg: 0.5 } }, 2.07) - K]), 1, 25, "Ferry & Spear (1978), " + cal);
  for (const [k, bias, rmse] of [["HW", 23, 50], ["GS", 14, 50]]) fit("T_Bhattacharya1992_" + k, table("799 -1.155 .1\n799 -1.258 .1\n738 -1.271 .1\n749 -1.330 .1\n698 -1.342 .1\n698 -1.353 .1\n651 -1.459 .1\n651 -1.497 .1\n599 -1.623 .1\n599 -1.728 .1\n550 -1.741 .1\n550 -1.811 .1\n697 -1.113 .2\n697 -1.486 .2\n601 -1.386 .2\n601 -1.806 .2")
    .map(([t, lnK, m]) => { const r = m / (1 - m) / Math.exp(lnK); return [t, L.EQ["T_Bhattacharya1992_" + k].fn({ Grt: { XPrp: m, XAlm: 1 - m, XGrs: 0, XSps: 0 }, Bt: { XMg: r / (1 + r) } }, 2.07) - K]; }), bias, rmse, "Ferry & Spear (1978), experiments at 2.07 kbar, part of the calibration data");
  { // Holdaway (2000). First the experiments: Fe is raised so that the built-in Fe3+ correction (11.6 % of biotite Fe) gives the 7 % he assumed for them, with 0.10 Al(VI) per 3 cations of biotite.
    // Then his own averages for three localities (Holdaway, 2001, Table 5: Yale 6.38 kbar, Augusta 4.03, west-central New Hampshire 4.93) against the mean analyses of the same rocks compiled by Wu (2019, CC BY): Bt Fe Mg Al(VI) Ti, Grt Fe Mg Ca Mn
    const gb = (bt, gr, P) => L.EQ.T_Holdaway2000.fn({ Bt: { cat: { Si: 8, Fe: bt[0], Mg: bt[1], Al: bt[2], Ti: bt[3] } }, Grt: { cat: { Fe: gr[0], Mg: gr[1], Ca: gr[2], Mn: gr[3] } } }, P) - K;
    fit("T_Holdaway2000", table("799 -1.155 .1\n799 -1.258 .1\n738 -1.271 .1\n749 -1.330 .1\n698 -1.342 .1\n698 -1.353 .1\n651 -1.459 .1\n651 -1.497 .1\n599 -1.623 .1\n599 -1.728 .1\n550 -1.741 .1\n550 -1.811 .1")
      .map(([t, lnK, m]) => { const r = m / (1 - m) / Math.exp(lnK), mg = r / (1 + r), fe = (1 - mg) * 0.93; return [t, gb([fe / 0.884, mg, (fe + mg) * 0.0333 / 0.9667, 0], [1 - m, m, 0, 0], 2.07)]; }), 12, 25, "Ferry & Spear (1978), experiments at 2.07 kbar, part of the calibration data");
    fit("T_Holdaway2000", table("601 6.38 1.046 1.132 .503 .106 2.227 .400 .292 .108\n608 4.03 1.142 1.202 .534 .122 1.955 .342 .144 .556\n629 4.93 1.202 1.099 .411 .126 2.003 .344 .117 .529").map((r) => [r[0], gb(r.slice(2, 6), r.slice(6), r[1])]), 7, 8, "Holdaway (2001), locality averages");
  }
  { // Fuhrman & Lindsley (1988), Tables 3 and 4: P, plagioclase Ab Or An, alkali feldspar Ab Or An, T(Ab) T(Or) T(An); 16 of 21 T(Ab) agree, the others by up to 37 °C
    const rows = table("1 .654 .073 .273 .379 .603 .018 849 821 832\n1 .632 .041 .326 .319 .653 .028 807 756 776\n1 .798 .061 .141 .362 .630 .008 676 676 671\n1 .702 .076 .222 .337 .650 .013 770 772 779\n.001 .253 .029 .718 .168 .791 .041 909 892 902\n.001 .477 .072 .451 .293 .675 .033 905 868 903\n3 .544 .286 .170 .417 .484 .100 984 984 989\n3 .553 .278 .181 .342 .612 .047 884 885 921\n1 .520 .260 .220 .330 .610 .060 932 932 970\n8 .743 .014 .242 .235 .751 .014 707 612 708\n8 .785 .017 .193 .348 .639 .006 764 604 750\n8 .762 .030 .205 .256 .700 .036 723 665 725\n8 .713 .010 .273 .314 .638 .031 763 598 766\n8 .722 .008 .270 .196 .800 .004 675 582 626\n8 .796 .014 .183 .355 .605 .037 770 583 704\n8 .808 .013 .178 .385 .586 .026 778 590 779\n7.2 .802 .012 .186 .317 .656 .027 736 580 668\n7.2 .697 .008 .295 .192 .798 .010 648 586 655\n7.2 .728 .013 .259 .235 .751 .014 703 613 699\n7.2 .735 .009 .256 .223 .760 .017 695 585 681\n7.2 .751 .013 .236 .191 .796 .013 643 593 649"), f = (a) => { const t = a[0] + a[1] + a[2]; return { Ab: a[0] / t, Or: a[1] / t, An: a[2] / t }; };
    const d = rows.map((r) => { const s = { Pl: f(r.slice(1, 4)), Kfs: f(r.slice(4, 7)) }; return [s, r, L.EQ.T_FL1988_Ab.fn(s, r[0]) - K - r[7], L.feldsparT(s, r[0])]; }), ok = d.filter((x) => Math.abs(x[2]) <= 3);
    assert.strictEqual(ok.length, 16); assert.ok(d.every((x) => Math.abs(x[2]) < 40)); n += 2;
    for (const [s, r, , t] of ok) direct("T_FL1988_Ab", s, r[0], r[7], 3, "Fuhrman & Lindsley (1988), Tables 3 and 4 (16 of 21 pairs within 3 °C)");
    // Elkins & Grove (1990), Table 6: T(Ab) of their model for the first 16 of these pairs
    const eg = [868, 813, 687, 769, 947, 952, 1049, 930, 998, 698, 763, 728, 786, 672, 783, 775], hit = eg.map((T, i) => [d[i][0], d[i][1][0], T]).filter(([s, P, T]) => Math.abs(L.EQ.T_EG1990_Ab.fn(s, P) - K - T) <= 10);
    assert.strictEqual(hit.length, 12, "Elkins & Grove: " + hit.length); n++;
    for (const [s, P, T] of hit) direct("T_EG1990_Ab", s, P, T, 10, "Elkins & Grove (1990), Table 6 (12 of 16 pairs within 10 °C)");
    assert.ok(ok.filter(([, r, , t]) => Math.abs(t.Or - K - r[8]) <= 3 && Math.abs(t.An - K - r[9]) <= 3).length >= 12); n++;
  }
  fit("T_Montierth1995", table("1310 13.1\n1300 12.5\n1260 10.9\n1240 9.9\n1230 9.6\n1220 8.9\n1210 8.5\n1200 8.3\n1190 7.6\n1180 7.1")
    .map(([t, m]) => [t, L.evaluate("T_Montierth1995", L.prepare({ Liq: { SiO2: 51, Al2O3: 13, FeOt: 10.5, CaO: 10, Na2O: 2, MgO: m } }), { P_kbar: 0.001 }) - K]), 1, 5, "Montierth et al. (1995), " + cal);
  fit("T_Harrison1984_Ap", table("1200 .8\n1300 1.6\n1400 4.05\n1200 .6\n1200 .5\n1200 .8\n1200 1.0\n1300 .9\n1100 .37\n1100 .28\n1100 .35\n1100 .35\n1500 4.25\n1300 1.0\n1300 1.7\n850 .03")
    .map(([t, p]) => [t, L.evaluate("T_Harrison1984_Ap", L.prepare({ Liq: { SiO2: 75, Al2O3: 13, FeOt: 0.7, CaO: 0.5, Na2O: 3.7, K2O: 4.8, P2O5: p } }), { P_kbar: 8 }) - K]), 10, 50, "Harrison & Watson (1984), " + cal);
  // Klein et al. (2026), Supplementary Table 1 (CC BY 4.0): every 24th of the 478 calibration melts, sorted by temperature. T (°C), P (kbar), oxides (wt%, anhydrous)
  const ap = table(`
    722 2 77.45 0.06 12.75 0.53 0.05 0.55 3.63 5 0.016
    775 20 64.84 0.1 14.71 0.35 0.22 1.88 4.63 1.53 0.03
    800 12 72.59 0.26 15.77 1.98 0.36 4.3 4.04 0.45 0.11
    825 7 73.8 0.2 14.4 1.76 0.47 2.55 2.75 3.97 0.07
    850 1.25 71.52 0.25 15.49 1.87 0.24 1.17 5.12 4.12 0.053
    850 7 71.3 0.33 15.5 2.39 0.64 2.98 2.92 3.72 0.07
    875 5 74.4 0.17 15.1 1.18 0.71 3.26 3.76 0.99 0.32
    900 14.6 69.2 0.38 17.1 2.6 0.68 3.48 4.66 1.72 0.18
    900 2 63.31 0.67 15.45 4.71 1.16 4.72 4.05 0.49 0.16
    900 10 64.88 0.67 18.05 4.81 0.91 6.02 3.84 0.38 0.34
    909 0.5 68.96 0.45 13.11 2.03 0.24 3.11 4.71 2.74 0.02
    925 1.5 60.81 0.74 19.18 4.82 0.92 2.78 6.77 3.47 0.33
    940 9.3 62.21 0.41 16.32 3.47 0.29 1.56 5.51 4.58 0.12
    950 4.1 69.69 0.55 15.01 2.84 0.81 2.86 3.37 4.55 0.19
    950 2 53.17 0.9 18.35 4.17 0.83 2.38 7.64 4.45 0.32
    960 2 62.3 0.67 14.3 10.5 1.97 7.33 1.82 0.41 0.55
    1000 3 49.58 2.75 18.14 8.99 2.81 8.53 5.57 2.55 0.845
    1000 20 64.66 1.15 17.63 3.36 1.53 5.34 4.02 1.26 0.68
    1040 9.3 52.25 1.24 17.8 8.29 2.53 5.63 4.6 2.42 1.1
    1100 10 48.57 4.94 9.49 16.72 1.69 10.95 1.31 0.44 1.3`).map(([t, P, SiO2, TiO2, Al2O3, FeOt, MgO, CaO, Na2O, K2O, P2O5]) => [t, P, L.prepare({ Liq: { SiO2, TiO2, Al2O3, FeOt, MgO, CaO, Na2O, K2O, P2O5 } })]);
  for (const [id, bias, rmse] of [["T_Klein2026_Ap", 10, 40], ["T_Harrison1984_Ap", 45, 95]]) fit(id, ap.map(([t, P, s]) => [t, L.evaluate(id, s, { P_kbar: P }) - K]), bias, rmse, "experiments compiled by Klein et al. (2026)" + (id === "T_Klein2026_Ap" ? ", " + cal : ""));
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
  const runs = `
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
    1020 57.0 0.8 16.0 2.4 2.6 5.1 3.7 1.6 1.81 2384`;
  sat("T_Boehnke2013_Zrc", runs, 5, 35, "Boehnke et al. (2013), calibration experiments");
  // Crisp & Berry (2022) on the same runs (part of their calibration data) up to 10 kbar; run pressures in kbar, water = 100 − sum of the oxides
  const kbar = [...Array(14).fill(6), 1.7, 1.7, 1.7, 1.2, 1.2, 1.2, 2.1, 2.1, 10, 10, 10, 10, 10, 10, ...Array(10).fill(24), 10, 10, 10], ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O", "K2O"];
  fit("T_Crisp2022_Zrc", table(runs).map((r, i) => {
    const liq = { Zr_ppm: r[10], H2O: 100 - r.slice(1, 9).reduce((a, b) => a + b, 0) }; ox.forEach((o, k) => { liq[o] = r[k + 1]; });
    return kbar[i] > 20 ? null : [r[0], L.evaluate("T_Crisp2022_Zrc", L.prepare({ Liq: liq }), { P_kbar: kbar[i] }) - K];
  }).filter(Boolean), 5, 50, "Boehnke et al. (2013), 31 experiments up to 10 kbar, part of the calibration data");
}
{ // Raman spectra of carbonaceous material: mean R2 of ten samples from two contact aureoles (Aoya et al., 2010, as listed by Kaneki et al., 2024, Table 1, doi 10.1186/s40645-024-00637-8, CC BY 4.0) and mean D1 widths of 13 samples (Kouketsu et al., 2014, Table 2)
  const run = (id, k, rows) => rows.map(([t, x]) => [t, L.evaluate(id, L.prepare({ Trace: { [k]: x } }), {}) - K]);
  const R2 = [[340, 0.689], [387, 0.616], [410, 0.504], [443, 0.407], [475, 0.336], [550, 0.222], [584, 0.137], [604, 0.123], [625, 0.094], [655, 0.011]];
  fit("T_Aoya2010_Raman", run("T_Aoya2010_Raman", "R2_Raman", R2), 5, 14, "Aoya et al. (2010), ten contact-metamorphic samples, calibration data");
  fit("T_Beyssac2002_Raman", run("T_Beyssac2002_Raman", "R2_Raman", R2), 10, 20, "Aoya et al. (2010), ten contact-metamorphic samples, not used in the calibration");
  fit("T_Kouketsu2014_Raman", run("T_Kouketsu2014_Raman", "FWHM_D1", [[165, 136.7], [200, 131.4], [230, 122], [233, 112.2], [270, 96.4], [277, 97], [283, 95.5], [301, 85.4], [305, 70.4], [330, 65.6], [340, 64.4], [380, 42.5], [387, 49.3]]), 3, 15, "Kouketsu et al. (2014), 13 samples, calibration data");
}
{ // Crisp & Berry (2022), table of 626 experiments as revised in their correction (2024, doi 10.1007/s00410-024-02145-w, CC BY 4.0): one run from each of 14 studies and the temperatures the authors calculate with the three equations.
  // kbar, SiO2, TiO2, Al2O3, FeO, MnO, MgO, CaO, Na2O, K2O, P2O5, H2O, Zr (ppm), T of Watson & Harrison, Boehnke et al., Crisp & Berry
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "P2O5", "H2O", "Zr_ppm"];
  for (const [P_kbar, ...r] of table(`
    2.1 68.9 0.1 12.4 0.9 0 0 1 3.5 4.4 0 8.8 206 807.3 763.9 800.5
    20 61.26 0 13.12 1.33 0 0.45 2.51 2.26 2.15 0 15 62 724.6 675.0 745.5
    10 65.1 0 13.8 0 0 0 2.3 2.5 3.4 0.1 12.7 109 764.7 719.4 768.2
    1.7 67.8 0.2 13 0.8 0 0.2 1.3 3.8 4.8 0 12 390 856.4 817.0 832.6
    2 78.11 0 13.37 0 0 0 0 4.75 4.23 0 10 67 722.1 668.8 722.1
    2 79.21 0 12.01 0 0 0 0 4.41 4.21 0 6 370 870.0 841.5 893.1
    20 61.63 0 12.99 1.55 0 0.57 2.63 1.94 2.58 0 14 120 776.0 734.0 798.7
    2 75.4 0.23 13.34 1.68 0.04 0.45 2.14 3.04 3.66 0 6 100 749.4 698.1 754.8
    2 66.92 0 16.58 0 0 0 0 3.07 5.71 3.59 10 593 947.9 950.9 916.5
    10 71.9 0.1 12.2 0.7 0 0.1 0.2 3.6 3.5 0 7.6 277 857.8 834.2 887.2
    2 61.09 0 15.28 0 0 0 0 2.67 5.27 3.55 6.12 297 874.9 859.7 863.4
    7 68.6 0 13.8 5 0 3 0 3.2 3.4 0 3.1 175 825.9 800.8 804.4
    5 76.62 0.13 13.71 0.88 0 0.11 0.9 3.64 4.54 0 5.06 614 928.3 915.2 947.4
    10 71.7 0 16.5 0 0 0 0.14 5.54 4.51 0.32 8.9 668 936.0 924.2 940.7`)) {
    const Liq = Object.fromEntries(ox.map((o, i) => [o, r[i]])), src = "Crisp & Berry (2022, correction 2024), revised table ST3: calculated temperatures of 14 experiments";
    ["T_Watson1983_Zrc", "T_Boehnke2013_Zrc", "T_Crisp2022_Zrc"].forEach((id, i) => check(author, id, { Liq }, { P_kbar }, r[12 + i], 1, src));
  }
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
    return { P: r[0], T: r[1], na: r[5] > 0, s: { Opx: px(r.slice(2, 8)), Cpx: px(r.slice(8, 14)), Grt: { XCa_FMC: Ca / (Ca + fm), cat: { Si: 3, Ca, Mn, Mg: fm * g[5] / 100, Fe: fm * (1 - g[5] / 100), Al: g[1], Cr: g[2], Ti: g[3] } } } };
  });
  const src = "Brey et al. (1990), experiments on natural lherzolites";
  fit("T_Nakamura2009", runs.map((r) => [r.T, L.EQ.T_Nakamura2009.fn(r.s, r.P) - K]), 21, 50, src);
  fit("T_Ganguly1996", runs.map((r) => [r.T, L.EQ.T_Ganguly1996.fn(r.s, r.P) - K]), 95, 110, src);
  fit("T_Sudholz2022_GrtCpx", runs.map((r) => [r.T, L.EQ.T_Sudholz2022_GrtCpx.fn(r.s, r.P) - K]), 20, 50, src);
  fit("T_Sudholz2022_GrtOpx", runs.map((r) => [r.T, L.EQ.T_Sudholz2022_GrtOpx.fn(r.s, r.P) - K]), 20, 95, src);
  fit("T_Nimis2010_GrtOpx", runs.map((r) => [r.T, L.EQ.T_Nimis2010_GrtOpx.fn(r.s, r.P) - K]), 31, 72, src);
  fit("T_Nimis2010_CaOpx", runs.map((r) => [r.T, L.EQ.T_Nimis2010_CaOpx.fn(r.s, r.P) - K]), 7, 21, src);
  fit("T_Brey1990_CaOpx", runs.map((r) => [r.T, L.EQ.T_Brey1990_CaOpx.fn(r.s, r.P) - K]), 15, 25, src);
  fit("T_Brey1990_Na", runs.filter((r) => r.na).map((r) => [r.T, L.EQ.T_Brey1990_Na.fn(r.s, r.P) - K]), 30, 56, src);
  fit("P_NimisTaylor2000", runs.map((r) => [r.P, L.EQ.P_NimisTaylor2000.fn(r.s, r.T + K)]), 1, 3.6, src);
  fit("P_NickelGreen1985", runs.map((r) => [r.P, L.EQ.P_NickelGreen1985.fn(r.s, r.T + K)]), 1, 3, src);
  fit("P_Taylor1998", runs.map((r) => [r.P, L.EQ.P_Taylor1998.fn(r.s, r.T + K)]), 1.2, 3.2, src);
}
{ // Taylor (1998), Tables 3 and 4, eight of 28 garnet-bearing runs: P, T; opx, cpx (SiO2 TiO2 Al2O3 Cr2O3 FeO MgO CaO Na2O); garnet (SiO2 TiO2 Al2O3 Cr2O3 FeO MnO MgO CaO);
  // his results: T(TA97), P(NG85m), P(NG85), T(BK90), P(BK90), T(KO88), T(HA84). Of all runs, two of 36 T(TA97) (T2163, T2305) and one of 28 P(NG85m) (T2305) do not follow from the printed analyses
  const px = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MgO", "CaO", "Na2O"], gt = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MnO", "MgO", "CaO"], src = "Taylor (1998), Tables 3 and 4";
  for (const r of table(`
    20 1100 54.36 0.53 4.33 0.46 7.69 31.34 1.29 0 51.02 1.54 7.49 1.56 4.05 15.64 16.99 1.71 41.6 0.8 22.16 1.38 8.91 0.31 19.5 5.35 1118 21 24.7 1206 22.9 1190 1100
    20 1175 53.4 0.69 5.94 0.75 7.28 30.75 1.19 0 50.9 1.88 7.92 1.17 4.26 16.69 15.39 1.79 41.58 1.02 22.67 1.31 8.27 0 19.94 5.2 1178 19.8 23.3 1263 21.9 1248 1154
    25 1050 54.51 0.41 3.94 0.46 7.68 31.12 1.88 0 51.73 1.38 6.52 1.12 3.59 15.08 18.77 1.81 41.72 1.1 21.86 1.35 8.52 0 19.25 5.91 1037 20.9 24 1116 21.9 1217 1175
    28 1075 55.39 0.35 2.78 0.34 7.86 32.35 0.93 0 52.61 1.21 5.64 1.14 3.6 16.29 17.69 1.82 41.3 1.18 22.05 1.41 9.23 0.34 18.14 6.36 1102 25.1 29 1182 27.6 1117 1072
    28 1170 55.55 0.52 2.8 0.38 7.49 32.07 1.19 0 53.27 1.69 5.18 1.29 3.93 17.07 15.32 2.25 40.93 1.86 22.34 1.48 8.33 0 19.9 5.15 1152 29.5 36.1 1269 35.9 1201 1191
    30 1150 55.92 0.33 2.23 0.37 7.5 32.45 1.2 0 53.95 0.99 4.82 1.17 3.68 16.86 16.02 2.52 41.55 0.8 21.79 1.94 9.19 0.27 19.45 5 1128 32.8 38.2 1234 37.8 1079 1089
    32 1125 56.59 0.35 1.73 0.33 7.51 32.61 0.88 0 54.08 1.11 5.14 1.23 3.58 16.68 15.46 2.73 41.67 0.93 22.36 1.18 9.21 0.24 19.69 4.72 1127 35.4 42.7 1248 43 1068 1105
    35 1100 56.93 0.26 1.42 0.3 7.46 32.91 0.72 0 54.81 0.86 4.11 1.2 3.57 16.94 16.21 2.3 41.44 1.51 22.01 1.17 8.96 0.26 19.57 5.09 1153 37 43.9 1248 44.9 1107 1132`)) {
    const at = (k, names) => Object.fromEntries(names.map((o, i) => [o, r[k + i]])), s = { Opx: at(2, px), Cpx: at(10, px), Grt: at(18, gt) }, P = { P_kbar: r[0] }, T = { T_K: r[1] + K };
    check(author, "T_Taylor1998", s, P, r[26], 2, src); check(author, "P_Taylor1998", s, T, r[27], 0.2, src);
    check(independent, "P_NickelGreen1985", s, T, r[28], 0.3, src); check(independent, "T_Brey1990", s, P, r[29], 3, src); check(independent, "P_Brey1990", s, T, r[30], 0.4, src);
    check(independent, "T_Krogh1988", s, P, r[31], 5, src); check(independent, "T_Harley1984", s, P, r[32], 5, src);
  }
}
{ // Liang et al. (2013), Figs 3 and 9: REE temperatures of four xenoliths; analyses of Witt-Eickschen & O'Neill (2005), Table 3: opx, cpx (wt%), then REE and Y of opx, cpx (ppb).
  // The same table gives T of the Ca-in-opx and two-pyroxene thermometers of Brey & Köhler (1990) at 15 kbar, in K
  const px = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O"], el = ["La", "Ce", "Nd", "Sm", "Eu", "Gd", "Dy", "Ho", "Er", "Yb", "Lu", "Y"], we = "Witt-Eickschen & O'Neill (2005), Table 2";
  for (const r of table(`
    1288 1491 1508 55.82 0.08 3.79 1.19 5.08 0.12 32.77 1.76 0.1 53.55 0.15 4.33 1.63 3.11 0.1 18.77 18.68 0.72 9 50 71 33 13 45 74 19 64 97 17 531 726 2644 2411 689 227 677 595 123 363 329 48 3470
    1244 1481 1500 54.55 0.06 4.1 1.13 5.22 0.12 32.5 1.69 0.09 52.08 0.12 4.61 1.55 3.24 0.1 18.41 18.49 0.66 2 13 21 15 9 43 99 26 98 135 24 806 219 749 854 370 164 635 862 187 546 484 73 5380
    959 1259 1289 55.64 0.02 2.44 0.53 5.28 0.15 33.46 0.74 0.09 52.84 0.09 4.34 1.49 2.6 0.1 15.79 19.98 1.59 31 170 215 84 33 116 161 39 138 199 36 1160 22081 68519 42661 8485 2364 6271 4134 715 1850 1460 205 20180
    933 1149 1183 55.57 0.02 3.29 0.34 5.48 0.14 34.51 0.45 0.03 53.55 0.06 3.82 0.75 2.39 0.08 16.45 22.17 0.92 21 74 36 12 6 16 51 13 65 121 26 440 15443 31703 10537 1517 436 1223 1298 286 889 883 136 8300`)) {
    const at = (k, names, end = "", div = 1) => Object.fromEntries(names.map((o, i) => [o + end, r[k + i] / div]));
    const s = { Opx: { ...at(3, px), ...at(21, el, "_ppm", 1000) }, Cpx: { ...at(12, px), ...at(33, el, "_ppm", 1000) } }, P = { P_kbar: 15 };
    check(author, "T_Liang2013", s, P, r[0], 3, "Liang et al. (2013), Figs 3 and 9");
    check(independent, "T_Brey1990_CaOpx", s, P, r[1] - K, 5, we); check(independent, "T_Brey1990", s, P, r[2] - K, 4, we);
  }
}
{ // Sun & Liang (2015), Fig. 3b and d: ln D − A of each element read from the figure (± 0.05); T ± 21 and 26 °C, P ± 3.8 and 2.6 kbar in the paper. The analyses are not in the paper, so garnet Ca and the
  // site radius of clinopyroxene (here through Al and Mg) are those that fit the plotted B values, rms below 0.07 of a range of 6.7–9.5 (10³ K). La and Ce of RV73-12 are left out, as in the paper
  const el = ["La", "Ce", "Pr", "Nd", "Sm", "Eu", "Gd", "Tb", "Dy", "Y", "Ho", "Er", "Tm", "Yb", "Lu"], src = "Sun & Liang (2015), Fig. 3b and d (elements read from the figure)";
  for (const [T, P, Ca, al, mg2, x] of [
    [846, 42.1, 0.339, 0.25, 0.0458, [-10.01, -9.02, -8.35, -7.85, -6.37, -5.5, -4.97, -4.25, -3.59, -2.84, -2.99, -2.62, -1.87, -1.94]],
    [809, 22.9, 0.348, 0.2, 0.1278, [null, null, null, -6.26, -5.62, -4.95, -4.42, -3.78, -3.16, -2.51, -2.5, -2.16, -1.66, -1.21, -1.4]]]) {
    const A = 5.13 - 1.04 * Ca - 1.98 * mg2, ree = (f) => Object.fromEntries(el.map((k, i) => [`${k}_ppm`, x[i] == null ? 0 : f(x[i])])); // eq. 9a, no Al(IV)
    const s = { raw: { Grt: ree((v) => Math.exp(v + A)), Cpx: ree(() => 1) }, Grt: { cat: { Si: 3, Al: 2, Fe: 1, Mn: 0, Mg: 2 - Ca, Ca, Na: 0 } }, Cpx: { cat: { Si: 2, Al: al, Fe: 0, Mn: 0, Mg: 1 - al + mg2, Ca: 0.7, Na: 0.3 - mg2 } } };
    direct("T_SunLiang2015", s, P, T, 12, src); direct("P_SunLiang2015", s, null, P, 2, src);
  }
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

{ // Beyer et al. (2015), Table 3, runs in graphite and Au80Pd20 capsules: P (kbar), T (°C); garnet SiO2 Al2O3 FeO MgO CaO; Cpx SiO2 TiO2 Al2O3 FeO MgO CaO Na2O. Rows 1–9 are calibration runs.
  // Shatskiy et al. (2023), Minerals 13, 82 (CC BY), Table 3, bulk N2 at 60 kbar: runs not used by Beyer et al., within the limits of the barometer
  const run = ([P, T, gS, gA, gF, gM, gC, S, Ti, A, F, M, C, N]) => [P, L.evaluate("P_Beyer2015", L.prepare({ Grt: { SiO2: gS, Al2O3: gA, FeOt: gF, MgO: gM, CaO: gC }, Cpx: { SiO2: S, TiO2: Ti, Al2O3: A, FeOt: F, MgO: M, CaO: C, Na2O: N } }), { T_K: T + K })];
  const own = table(`
    30 1430 40.0 22.3 11.3 12.8 11.0 49.0 .37 13 5.3 10.8 17.3 2.45
    40 1485 40.1 22.2 13.3 11.3 10.9 51.3 .32 13.7 5.5 9.1 14.6 3.9
    40 1460 39.9 21.8 14.2 10.7 10.8 51.8 .36 13.5 5.9 8.8 14.4 3.9
    60 1480 40.0 21.4 12.2 11.0 12.7 53.9 .16 12.4 4.6 8.7 13.0 5.6
    50 1445 41.1 22.9 9.2 12.8 13.0 53.8 .23 12.8 3.4 9.9 15.0 4.6
    60 1549 40.6 22.1 11.6 11.7 12.1 53.4 .19 13.8 4.4 8.7 12.8 5.4
    60 1518 40.5 21.5 13.4 10.4 11.8 53.7 .5 12.7 5.1 8.2 13.2 4.9
    60 1430 39.7 21.0 14.3 9.6 12.3 54.5 .35 12.9 5.0 8.2 12.9 5.2
    70 1480 40.1 21.6 14.1 9.9 12.0 54.9 .30 12.8 5.0 8.2 12.8 5.0`);
  fit("P_Beyer2015", own.map(run), 1.6, 2.2, "Beyer et al. (2015), Table 3, calibration experiments");
  for (const [id, bias, rmse] of [["T_EllisGreen1979", 10, 35], ["T_Powell1985", 10, 35], ["T_Krogh1988", 102, 108], ["T_Ravna2000", 100, 116], ["T_Sudholz2022_GrtCpx", 35, 58], ["T_Ganguly1996", 147, 148], ["T_Nakamura2009", 15, 35]])
    fit(id, own.map(([P, T, gS, gA, gF, gM, gC, S, Ti, A, F, M, C, N]) => [T, L.evaluate(id, L.prepare({ Grt: { SiO2: gS, Al2O3: gA, FeOt: gF, MgO: gM, CaO: gC }, Cpx: { SiO2: S, TiO2: Ti, Al2O3: A, FeOt: F, MgO: M, CaO: C, Na2O: N } }), { P_kbar: P }) - K]), bias, rmse, "Beyer et al. (2015), independent eclogite experiments");
  fit("P_Beyer2015", table(`
    60 900 38.9 19.2 12 4.33 24 54.6 0 5.08 4.42 13 18.5 4.26
    60 950 39.9 19.4 10.3 7.48 21.2 54.8 .05 4.82 3.89 13.8 18.9 3.43
    60 1300 41.3 21.1 9.83 15.2 10.8 54.7 .15 6.54 3.45 13.1 17.9 3.89
    60 1400 41.1 21.6 8.98 15.5 11.3 54.5 0 6.9 3.45 13.3 17.7 3.82
    60 1500 41.5 21.8 8.17 16.1 11 54.5 0 8.35 3.01 12.7 16.8 4.36`).map(run), 7, 9, "Shatskiy et al. (2023), independent experiments at 60 kbar");
}
{ // Pickles et al. (2016), Tables 1, 2, 4 and 5, their 12 experiments: P (kbar), T (°C), T of Ellis & Green (1979) printed for cpx with Fe2+ only (0: none), cpx Fe3+ per 6 O;
  // garnet SiO2 TiO2 Al2O3 Cr2O3 FeO MnO MgO CaO Na2O; Cpx the same and K2O; then La Ce Pr Nd Sm Eu Gd Tb Dy Y Ho Er Yb Lu (ppm) of garnet and of Cpx (0: not measured in both).
  // None of the equations was calibrated on them. Table 2 prints the same garnet analysis for the runs BL88 and G25 (rows 7 and 9), so one of the two is wrong.
  // Lu of the clinopyroxene in row 1 is printed as 67 ppm; 6.7 is used, the only single value that gives the T of the paper (1188 °C) and those of Abbott (2018; 1226 and 1275 °C), all within 9 °C.
  const ox = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O"], el = ["La", "Ce", "Pr", "Nd", "Sm", "Eu", "Gd", "Tb", "Dy", "Y", "Ho", "Er", "Yb", "Lu"].map((k) => k + "_ppm");
  const an = (k, v) => Object.fromEntries(k.map((x, i) => [x, v[i]]).filter((q) => q[1] > 0)), src = "Pickles et al. (2016), independent experiments";
  const X = table(`
    30 1200 966 .063 41.82 .16 21.38 2.24 6.56 .26 21.05 6.51 .03 53.07 .07 4.29 1.11 3.77 .1 17.79 17.87 1.54 0 .2 .04 0 .6 2 11 19 0 0 22 0 57 103.3 228 2.1 1.4 0 1.9 2.2 6.7 7.7 0 0 2.2 0 4.2 4.6 6.7
    34 1200 1051 .039 41.48 .27 20.71 4.35 7.81 .25 19.28 6.96 .03 54.75 .05 3.49 .94 4.06 .12 19.77 15.54 1.62 0 .09 .19 0 1 .0254 15 22 0 0 35 0 90 176 379 1 .8 0 1.1 .03 3.7 3.6 0 0 1.5 0 2.9 3.3 5.6
    60 1200 1427 .016 42.6 .24 22.6 1.21 8.03 .24 18.79 7.31 .14 56 .39 9.44 .44 3.17 .05 11.17 14.39 5.67 0 1.6 2 0 1.7 2.177 7 9.8 0 0 14 0 30 49 103 1 2.7 0 3.15 1.2 2.9 2.4 0 0 .8 0 2.3 1.3 1.8
    60 1400 886 .1 42.39 .11 21.91 1.23 6.63 .22 20.1 7.43 .18 54.21 .06 9.18 .02 4.07 .06 12.6 13.91 4.7 .66 .02 .11 0 .6 2 7.2 12.4 0 0 15 0 25 64 136 .15 .9 0 1 1.1 2.7 3.1 0 0 1.03 0 2.1 2.1 3.3
    80 1400 2165 0 42.74 .36 21.3 1.02 7.71 .22 18.52 8.67 .3 56.17 .17 9.39 .68 4.6 .04 10.69 13 5.52 .23 .1 .9 0 2.2 7.3 19.7 20 0 0 19.4 0 45 75 149 .4 2.7 0 2.6 3.1 5.9 3.9 0 0 1.11 0 1.8 1.9 3.1
    100 1400 1716 .067 43.45 .44 20.23 .89 7.45 .23 17.76 9.86 .56 56.55 .14 8.84 .68 4.77 .04 10.24 12.54 6.43 .35 .3 2 0 2.3 6 16 17 0 0 15.4 0 22 47 113 .8 3.4 0 3 2.1 4.2 4 0 0 .9 0 .77 1.6 3.1
    30 1100 1149 .063 39.56 .78 21.98 .19 12.26 .34 13.69 10.91 .15 51.12 .88 6.78 .07 6.06 .11 12.87 19.28 2.19 0 .19 1 .4 4.4 3.6 1.9 7 1.8 13 72 3 0 10 12 4.2 14 2.5 15 4 1.3 3.9 .48 2.8 4.8 .28 0 .4 .12
    30 1200 914 .133 40.58 .61 21.86 .26 12.65 .4 14.94 9.05 .11 50.27 .7 7.65 .08 6.66 .09 12.54 18.48 2.64 .01 .15 .8 .3 4 3.3 2.15 5 1.6 10 62 2.6 8 0 8 3.4 10.1 1.79 10.6 2.8 .78 1.9 .33 1.7 4.41 .21 .5 0 .03
    50 1200 0 .137 39.56 .78 21.98 .19 12.26 .34 13.69 10.91 .15 52.65 .35 6.07 .08 4.81 .07 13.66 18.32 3.25 0 .2 .7 .29 3.2 2.7 1.6 5.3 1 8 39 1.72 4.9 5 1 1.8 6 1.1 6 1.5 .7 2 .23 1.3 2.3 .17 .36 .5 .02
    30 1200 958 .117 40.24 .51 21.11 .92 13.15 .4 15.49 8.16 .04 51.01 .44 5.61 .5 6.97 .11 14.01 18.83 1.95 0 .3 1.69 .02 20 17 56 88 0 1.3 98 .2 252 445 767 11 30 .04 39 12.7 27 29 0 2.6 9 .08 22 28 43
    50 1120 1758 0 41.04 1.46 21.03 .91 7.97 .29 20 6.34 .12 53.8 .46 5.23 .03 5.45 .13 15.03 16.97 2.04 0 .3 1.1 0 4 5 16 26 0 0 50 0 128 269 491 5 17 0 27 11 26 27 0 0 10 0 20 19 24
    13 970 1275 .03 38.61 .94 21.29 0 19.4 1.07 11.77 6.45 .06 48.4 1.21 8.14 0 11.88 .29 10.91 16.64 1.5 .01 1 .6 0 5.3 29 67 146 0 0 1078 0 1131 0 1131 47.1 22.9 0 53 79 90 115 0 0 111 0 74 0 23.4`).map((r) => ({ P: r[0], T: r[1], eg: r[2], f3: r[3], s: { Grt: { ...an(ox, r.slice(4, 13)), ...an(el, r.slice(23, 37)) }, Cpx: { ...an([...ox, "K2O"], r.slice(13, 23)), ...an(el, r.slice(37, 51)) } } }));
  for (const [id, bias, rmse] of [["T_Pickles2016", 90, 133], ["T_SunLiang2015", 190, 260], ["P_SunLiang2015", 3, 29], ["P_Beyer2015", 2, 9]])
    fit(id, X.map(({ P, T, s }) => { const v = L.evaluate(id, L.prepare(s), { P_kbar: P, T_K: T + K }); return L.EQ[id].kind === "T" ? [T, v - K] : [P, v]; }).filter((q) => Number.isFinite(q[1])), bias, rmse, src);
  for (const { P, eg, f3, s } of X) if (eg) check(independent, "T_EllisGreen1979", { ...s, feMode: { Cpx: { mode: "fixed", ratio: f3 / L.prepare(s).Cpx.cat.Fe } } }, { P_kbar: P }, eg, 15, "Pickles et al. (2016), Table 5");
}
{ // Sudholz et al. (2022), Supplementary file 1 (CC BY), sheet "Green et al. (2014)": P; cations of garnet (Ca Fe Mg per 12 O), Cpx (Fe Mg Na Cr Ti) and Opx (Fe Mg per 6 O); the authors' T of Grt–Cpx and Grt–Opx. The coefficients printed in the paper are
  // cut off and give up to 35 °C less; with the full ones all 88 temperatures of the sheet are met within 0.1 °C
  const src = "Sudholz et al. (2022), Supplementary file 1: temperatures the authors calculate for experiments of Green et al. (2014)";
  for (const [P, Ca, Fe, Mg, cF, cM, Na, Cr, Ti, oF, oM, tc, to] of table(`
    20 .48319 .47764 2.1909 .05243 .97081 .03138 .0078746 .0068909 .11882 1.7746 788.5 733.2
    28 .64404 .38338 2.0271 .055219 1.0543 .027238 .016661 .0057375 .062494 1.7809 857.4 576.3
    25 .44068 .49583 2.0978 .092821 .92426 .078254 .017321 .009821 .18062 1.7564 1033.7 986.3
    40 .37909 .39855 2.2525 .10085 .99785 .10481 .021056 .0047188 .15967 1.7432 1266.8 1239.5
    30 .44816 .48208 2.1126 .10547 .92983 .10988 .028711 .010099 .16573 1.7526 1144.1 979.1
    40 .41965 .40539 2.2021 .090005 1.0035 .07132 .019326 .004642 .15683 1.7597 1165.7 1189.0
    60 .34274 .45548 2.2847 .14176 1.1196 .096905 .012302 .0065525 .16755 1.7114 1497.8 1327.5
    60 .37463 .41557 2.2619 .088447 1.0321 .070351 .018594 0 .14688 1.7817 1245.6 1237.3`)) {
    const Grt = { XCa_FMC: Ca / (Ca + Fe + Mg), cat: { Ca, Fe, Mg } };
    direct("T_Sudholz2022_GrtCpx", { Grt, Cpx: { cat: { Fe: cF, Mg: cM, Na, Cr, Ti } } }, P, tc, 0.2, src);
    direct("T_Sudholz2022_GrtOpx", { Grt, Opx: { cat: { Fe: oF, Mg: oM } } }, P, to, 0.2, src);
  }
}
{ // The same sheet: ten runs of Green et al. (2014) with all three minerals, P T, oxides of garnet (SiO2 TiO2 Al2O3 Cr2O3 FeO MgO CaO), orthopyroxene and clinopyroxene (the same and Na2O) recalculated from the cations
  const o = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MgO", "CaO", "Na2O"], an = (v) => Object.fromEntries(v.map((x, i) => [o[i], x])), X = table(`
    25 1000 42.06 0.21 21.93 2.29 7.39 19.95 6.17 56.73 0 2.4 0.55 5.47 34.09 0.75 0 53.38 0.25 3.41 1.08 2.73 17.31 20.73 1.11
    25 1025 42.17 0.29 22.07 1.79 7.9 19.62 6.17 56.35 0.17 2.28 0.52 6.01 33.93 0.74 0 53.59 0.38 3.26 0.98 2.87 17.29 20.71 0.9
    25 1050 42.23 0.3 22.31 1.47 7.81 20.33 5.37 55.75 0 3.1 0.37 5.86 33.69 0.96 0.28 53.7 0.41 4.65 0.93 2.94 17.22 18.32 1.82
    25 1050 42.2 0.22 22.59 1.42 7.79 19.84 5.93 56.15 0.17 2.78 0.46 5.88 33.71 0.85 0 53.25 0.3 3.78 0.95 2.94 17.59 20.35 0.82
    30 1000 42.78 0.69 22.7 0.9 5.27 21.73 5.94 57.43 0.21 1.78 0.36 3.65 35.63 0.67 0.27 54.48 0.48 4.03 1 2.08 16.96 19.06 1.91
    40 1100 42.39 0.34 22.08 1.57 7.44 20.69 5.49 57.46 0 1.26 0.35 5.67 34.41 0.85 0 54.87 0.23 2.14 0.74 2.91 18.14 19.97 1.02
    40 1150 42.36 0.3 22.78 1.26 6.75 21.03 5.52 57.38 0 1.4 0.28 5.5 34.39 1.06 0 54.8 0.12 1.85 0.56 3.02 19.17 19.8 0.69
    40 1150 42.47 0.29 21.99 2.11 6.59 20.85 5.69 57.43 0 1.48 0.3 5.1 34.69 1 0 54.78 0.23 2.2 0.71 2.95 18.63 19.58 0.91
    40 1175 42.28 0.28 22.32 2.01 6.74 21.36 5 57.36 0 1.67 0.25 5.56 34.05 1.11 0 54.92 0.17 3.04 0.74 3.36 18.66 17.6 1.51
    60 1350 42.59 0.49 20.87 1.84 7.89 21.11 5.21 57.17 0 1.31 0.25 6.09 33.4 1.56 0.22 55.4 0 1.85 0.56 4.54 20.35 16.21 1.1`).map((r) => ({ P: r[0], T: r[1], s: { Grt: an(r.slice(2, 9)), Opx: an(r.slice(9, 17)), Cpx: an(r.slice(17)) } }));
  const src = "Green et al. (2014), independent peridotite experiments (Sudholz et al., 2022, Supplementary file 1)";
  for (const [id, bias, rmse] of [["T_Harley1984", 40, 60], ["T_NimisTaylor2000", 60, 65], ["T_Taylor1998", 60, 65], ["P_Brey1990", 2, 4], ["P_Taylor1998", 3, 6], ["P_NickelGreen1985", 3, 6], ["P_NimisTaylor2000", 2, 4]])
    fit(id, X.map(({ P, T, s }) => { const v = L.evaluate(id, L.prepare(s), { P_kbar: P, T_K: T + K }); return L.EQ[id].kind === "T" ? [T, v - K] : [P, v]; }), bias, rmse, src);
  // garnet + orthopyroxene only: the automatic pair
  const d = X.map(({ P, T, s: { Grt, Opx } }) => { const q = L.recommendModels({ Grt, Opx }, { Pmin: 0, Pmax: 100, topOnly: true }).pairs[0]; assert.match(q.T, /Harley1984/); return [q.T_C - T, q.P_kbar - P]; }), rms = (i) => Math.sqrt(d.reduce((a, x) => a + x[i] ** 2, 0) / d.length);
  assert.ok(rms(0) < 80 && rms(1) < 7, `Grt + Opx pair: ${rms(0)}, ${rms(1)}`); n++;
}
{ // Shatskiy et al. (2023), Minerals 13, 82 (CC BY), Table 3: P (kbar), T (°C); garnet SiO2 TiO2 Al2O3 FeO MnO MgO CaO; Cpx the same and Na2O. Ten runs, published after Nakamura (2009)
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O"], an = (v) => Object.fromEntries(v.map((x, i) => [ox[i], x]));
  const X = table(`
    60 900 38.9 .39 19.2 12 .32 4.33 24 54.6 0 5.08 4.42 0 13 18.5 4.26
    60 950 39.9 .61 19.4 10.3 .38 7.48 21.2 54.8 .05 4.82 3.89 0 13.8 18.9 3.43
    60 1000 40.9 .3 22 11.4 .42 14.1 10.3 55.9 .23 8.86 2.68 0 11 15.2 5.79
    60 1300 41.3 .5 21.1 9.83 .37 15.2 10.8 54.7 .15 6.54 3.45 0 13.1 17.9 3.89
    60 1400 41.1 .43 21.6 8.98 .37 15.5 11.3 54.5 0 6.9 3.45 0 13.3 17.7 3.82
    60 1500 41.5 .34 21.8 8.17 .33 16.1 11 54.5 0 8.35 3.01 0 12.7 16.8 4.36
    60 900 39.8 .53 20 10.7 .42 6.84 21.1 55 .15 1.65 2.98 0 16.5 22.2 1.03
    60 950 40 .46 20 10.7 .37 8.24 19.7 54.8 0 1.55 2.62 .15 16.8 22.8 .84
    60 1300 41.2 .2 22 8.27 .27 15.2 12.3 54.2 0 2.64 3.32 0 16.6 22.3 .74
    60 1400 41.6 .21 21.8 7.59 .26 15.5 12.6 54 0 2.07 3.04 .09 16.9 22.9 .47`).map((r) => ({ P: r[0], T: r[1], s: L.prepare({ Grt: an(r.slice(2, 9)), Cpx: an(r.slice(9)) }) }));
  for (const [id, bias, rmse] of [["T_Nakamura2009", 20, 95], ["T_Ganguly1996", 41, 98]]) fit(id, X.map(({ P, T, s }) => [T, L.evaluate(id, s, { P_kbar: P }) - K]), bias, rmse, "Shatskiy et al. (2023), independent eclogite experiments at 60 kbar");
}
{ // Wu (2019), Minerals 9, 540 (CC BY), Table S1: Fe Mg Ca Mn of garnet, Fe Mg Al(VI) Ti of biotite, Ca Na K of plagioclase, T of Holdaway (2000), P of Wu et al. (2004), solved together. The tabulated pressure is the mean of
  // the Mg and Fe reactions. Rocks with the extremes of P, T, Ca, Mn and X(An) among those that fit; of all 682 rocks, 456 agree within 0.05 kbar and 68 % of the temperatures within about 0.2 °C
  const src = "Wu (2019), Table S1";
  for (const [gF, gM, gC, gN, bF, bM, bA, bT, An, Ab, Or, t, p] of table(`
    2.0465 .88027 .078661 0 1.0054 1.3978 .026758 .34183 .309 .686 .005 678.1 .691
    1.572 .697 .67 .121 .982 1.412 .251 .204 .254 .714 .013 789.4 15.120
    2.2042 .51484 .073663 .15912 1.0751 1.1901 .26264 .24176 .24265 .75358 .0096115 617.6 3.326
    1.7894 .080406 .85391 .30751 1.2396 1.0683 .40193 .077801 .20105 .77012 .0072709 455.1 8.197
    1.6175 .27024 .17819 1.0847 1.2798 .95821 .37534 .15434 .35377 .57043 .011178 676.0 4.286
    1.838 .181 .609 .352 .915 1.424 .421 .085 .176 .798 .004 493.3 8.249
    2.0938 .56659 .36056 .19181 .96877 1.5364 .30221 .08759 .81301 .17765 .0002937 622.8 6.183
    2.0309 .73625 .24773 .032639 1.3549 .98494 .40295 .11758 .30697 .68381 .0056667 859.4 10.038`)) {
    const z = An + Ab + Or, s = { Grt: { cat: { Fe: gF, Mg: gM, Ca: gC, Mn: gN } }, Bt: { cat: { Si: 8, Fe: bF, Mg: bM, Al: bA, Ti: bT } }, Pl: { An: An / z, Ab: Ab / z, Or: Or / z } };
    direct("T_Holdaway2000", s, p, t, 0.1, src);
    const a = L.EQ.P_Wu2004_Mg.fn(s, t + K), b = L.EQ.P_Wu2004_Fe.fn(s, t + K); assert.ok(Math.abs((a + b) / 2 - p) < 0.02, `GBPQ ${a} ${b} against ${p}`); n++;
    for (const id of ["P_Wu2004_Mg", "P_Wu2004_Fe"]) author[id] = new Set([src + ", mean of the two reactions"]);
  }
}
{ // Harley (1984), Table 2, runs up to 20 kbar, part of the calibration of Harley & Green (1982): P (kbar), T (K), X(Mg) and Al/2 of orthopyroxene, Mg/(Mg + Fe) and X(Ca) of garnet
  const X = table(`
    17.5 1323 .635 .091 .479 .031\n17.5 1323 .592 .097 .452 .01\n17.5 1323 .618 .082 .463 .037\n15 1323 .595 .112 .457 .029\n15 1323 .581 .1 .436 .059\n15 1323 .572 .084 .422 .122\n15 1248 .596 .074 .425 .042
    15 1248 .596 .086 .433 .015\n15 1248 .613 .082 .451 .035\n15 1248 .615 .067 .441 .063\n15 1248 .598 .058 .41 .14\n12.5 1248 .583 .109 .424 .011\n12.5 1248 .603 .107 .43 .015\n12.5 1248 .606 .105 .43 .031
    12.5 1248 .603 .1 .453 .029\n12.5 1248 .601 .09 .445 .07\n12.5 1248 .586 .081 .404 .134\n10 1248 .588 .135 .436 .04\n10 1248 .579 .109 .415 .06\n10 1248 .556 .088 .377 .091\n7.5 1173 .545 .083 .366 .052`)
    .map(([P, T, m, a, g, c]) => ({ P, T, s: { Opx: { cat: { Al: 2 * a, Mg: m, Fe: 1 - m } }, Grt: { cat: { Ca: c, Mg: (1 - c) * g, Fe: (1 - c) * (1 - g) } } } }));
  fit("T_AranovichBerman1997", X.map(({ P, T, s }) => { const c = s.Opx.cat.Al / 4, m = s.Opx.cat.Mg; return [T - K, L.EQ.T_AranovichBerman1997.fn({ ...s, Opx: { cat: { Al: s.Opx.cat.Al, Mg: (2 - 2 * c) * m, Fe: (2 - 2 * c) * (1 - m) } } }, P) - K]; }), 25, 32, "Harley (1984), Table 2, up to 20 kbar");
  // Aranovich & Berman (1997), Table 2: reversed experiments with almandine and Mg-free orthopyroxene, P (kbar), T (°C), X(Ok) = Al/2 per 3 O
  fit("T_AranovichBerman1997", table("15 950 .015\n15 950 .016\n15 1000 .019\n15 1000 .02\n15 900 .012\n15 900 .014\n15 850 .01\n15 850 .01\n12 950 .017\n12 950 .019\n12 850 .012\n12 850 .01\n20 1000 .014\n20 1000 .014\n20 900 .01\n20 900 .011\n20 1100 .024\n20 1100 .024")
    .map(([P, t, x]) => [t, L.EQ.T_AranovichBerman1997.fn({ Opx: { cat: { Al: 4 * x, Mg: 0, Fe: 1 } }, Grt: { cat: { Fe: 3, Mg: 0, Ca: 0 } } }, P) - K]), 20, 30, "Aranovich & Berman (1997), Table 2, reversed calibration runs");
  // Pattison et al. (2003), Table 6: Fe–Al temperature of granulite PCFM-1 (cations of Table 4) for different Al contents of orthopyroxene, from the same thermodynamic data
  for (const [a, P, t] of table(".15 9.6 920\n.13 8.9 880\n.11 8.1 840\n.09 7.3 790\n.07 6.4 730\n.05 5.5 670"))
    direct("T_AranovichBerman1997", { Opx: { cat: { Al: 2 * a, Mg: 1.23, Fe: 0.66 } }, Grt: { cat: { Fe: 1.55, Mg: 1.14, Ca: 0.11, Mn: 0.2 } } }, P, t, 20, "Pattison et al. (2003), Table 6");
  // the same rock corrected for late Fe–Mg exchange: Table 5 (equal amounts of garnet and orthopyroxene) and Table 6 (Al contents for which the correction raises T), from the authors' program
  for (const [a, P, t] of table(".1 7.63 868\n.15 9.7 1050\n.13 8.9 990\n.11 8.1 920\n.09 7.3 840"))
    direct("T_Pattison2003", { Opx: { cat: { Al: 2 * a, Mg: 1.23, Fe: 0.66 } }, Grt: { XCa_FMC: 0.11 / 2.8, XAlm: 1.55 / 3, XPrp: 1.14 / 3, cat: { Fe: 1.55, Mg: 1.14, Ca: 0.11, Mn: 0.2 } } }, P, t, 20, "Pattison et al. (2003), Tables 5 and 6");
  // experiments, as measured and after an artificial late exchange that lowers garnet Mg# by 0.04 (equal volumes): the correction must bring the temperature back
  for (const d of [0, 0.04]) fit("T_Pattison2003", X.map(({ P, T, s }) => { const f = 2 - s.Opx.cat.Al / 2, c = s.Grt.cat.Ca, n = 3 * (1 - c), g = s.Grt.cat.Mg / (s.Grt.cat.Mg + s.Grt.cat.Fe) - d, o = s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe) + d * n / f / 1.8;
    return [T - K, L.EQ.T_Pattison2003.fn({ Opx: { cat: { Al: s.Opx.cat.Al, Mg: f * o, Fe: f * (1 - o) } }, Grt: { XCa_FMC: c, XAlm: 1 - g, XPrp: g, cat: { Ca: 3 * c, Mg: n * g, Fe: n * (1 - g) } } }, P) - K]; }), 36, 44, d ? null : "Harley (1984), Table 2, up to 20 kbar");
  fit("P_HarleyGreen1982", X.map(({ P, T, s }) => [P, L.EQ.P_HarleyGreen1982.fn(s, T)]), 0.7, 1.2, "Harley (1984), Table 2, up to 20 kbar, calibration runs");
  fit("T_HarleyGreen1982", X.map(({ P, T, s }) => [T - K, L.EQ.T_HarleyGreen1982.fn(s, P) - K]), 20, 32, "Harley (1984), Table 2, up to 20 kbar, calibration runs");
}
{ // Kohn & Spear (1990), Tables 2 and 3: cations Mg Fe Mn Ca of garnet, An (mol%), Si Mg Fe of amphibole, T (°C), ln K (Mg), ln K (Fe). Rock D84-3F is left out: its printed ln K does not follow from its analysis (0.2–0.3 off)
  for (const [gM, gF, gN, gC, An, Si, Mg, Fe, t, kM, kF] of table(`
    .505 1.872 .223 .399 34.5 6.142 1.927 1.693 575 -3.42 .42
    .382 1.872 .186 .585 26.8 6.435 1.976 2.068 600 -1.20 2.76
    .441 1.930 .154 .513 30.2 6.194 2.003 1.760 565 -1.87 2.33
    .410 1.900 .215 .490 33.9 6.265 1.991 1.699 565 -3.30 1.18
    .281 2.043 .229 .385 59.8 6.284 1.556 2.163 520 -8.82 -4.38`)) {
    const n = gM + gF + gN + gC, s = { Grt: { XPrp: gM / n, XAlm: gF / n, XSps: gN / n, XGrs: gC / n }, Pl: { An: An / 100 }, Amp: { c23: { Si, Mg, Fe } } }, T = t + K;
    direct("P_KohnSpear1990_Mg", s, T, (79507 + T * (29.14 + 8.3144 * kM)) / 10988, 0.02, "Kohn & Spear (1990), Tables 2 and 3"); direct("P_KohnSpear1990_Fe", s, T, (35327 + T * (56.09 + 8.3144 * kF)) / 11906, 0.02, "Kohn & Spear (1990), Tables 2 and 3");
  }
}
{ // Wu (2019), Minerals 9, 540 (CC BY), Table S1: Fe Mg Ca Mn of garnet, T (°C), P (kbar) of the garnet barometer. The highest and lowest Mn-, Ca- and P-values of the table and two ordinary rocks
  for (const [Fe, Mg, Ca, Mn, T, P] of table(`
    1.6175 .2702 .1782 1.0847 679 6.553
    1.2634 .0478 .7385 .9089 449 7.612
    2.5717 .3503 .0912 .1019 556 1.452
    1.6515 .5498 .8127 .0661 782 15.123
    1.7894 .0804 .8539 .3075 433 7.239
    2.2930 .3580 .2600 .1030 569 5.475
    2.1570 .6240 .1680 .0510 691 6.309`)) direct("P_Wu2019", { Grt: { cat: { Fe, Mg, Ca, Mn } } }, T + K, P, 0.005, "Wu (2019), Table S1");
}
{ // Wu (2020), Lithos 372–373, 105668 (CC BY), Table S1. Al2SiO5 mineral (0 andalusite, 1 sillimanite, 2 kyanite); Si Ti Al Fe Mg Na K of biotite, then of muscovite (11 O); garnet–biotite T and the biotite–muscovite P at it;
  // T of Ti in biotite (Wu & Chen, 2015) and its pressure. Lowest, middle and highest pressure for each mineral. The author's spreadsheet (Table S3) leaves out the K ratio that the paper prints: up to 0.1 kbar
  for (const [al, bSi, bTi, bAl, bFe, bMg, bNa, bK, Si, Ti, Al, Fe, Mg, Na, K_, T, P, Tt, Pt] of table(`
    0 2.6716 0.1383 1.7178 1.2006 1.1179 0.0497 0.9134 2.9868 0.0455 2.8292 0.1563 0.0471 0.1479 0.8285 537.0 1.035 567.5 1.848
    0 2.6813 0.1058 1.7908 1.2816 1.0107 0.0267 0.8590 3.0293 0.0298 2.8890 0.0435 0.0436 0.1324 0.7897 572.0 3.513 561.8 3.229
    0 2.7248 0.0892 1.7305 1.1655 1.1272 0.0448 0.8999 3.0439 0.0222 2.8338 0.0695 0.0615 0.1142 0.8541 594.0 4.120 518.1 2.066
    1 2.6925 0.0725 1.7610 1.2897 1.1147 0.0282 0.8074 3.0713 0.0252 2.8257 0.0516 0.0480 0.1604 0.7724 546.0 3.178 489.7 2.036
    1 2.6852 0.1481 1.7562 1.2155 1.0125 0.0552 0.8645 3.2888 0.0289 2.4505 0.0807 0.1489 0.1128 0.7947 613.0 4.684 625.3 4.947
    1 2.7735 0.0736 1.7601 1.3621 0.7911 0.0148 1.0028 3.1530 0.0406 2.6921 0.0611 0.0658 0.0306 0.8579 724.0 7.347 562.4 4.081
    2 2.7667 0.0910 1.6187 0.9192 1.4944 0.0597 0.8204 3.0641 0.0250 2.8155 0.0444 0.0752 0.2600 0.6937 471.0 4.731 532.1 6.411
    2 2.7650 0.0765 1.6049 0.9886 1.4824 0.0475 0.8265 3.1098 0.0198 2.6704 0.1431 0.1054 0.2547 0.7166 602.0 7.596 496.1 5.261
    2 2.7920 0.2120 1.5170 0.7710 1.4640 0.0130 0.3920 3.1830 0.0810 2.5090 0.0680 0.1650 0.0420 0.8990 617.0 11.323 745.4 13.734`)) {
    const s = { Bt: { cat: { Si: 2 * bSi, Ti: 2 * bTi, Al: 2 * bAl, Fe: 2 * bFe, Mg: 2 * bMg, Na: 2 * bNa, K: 2 * bK } }, Ms: { cat: { Si, Ti, Al, Fe, Mg, Na, K: K_ } } };
    direct("P_Wu2020_" + ["And", "Sil", "Ky"][al], s, T + K, P, 0.01, "Wu (2020), Table S1"); direct("T_WuChen2015_Bt", s, Pt, Tt, 0.1, "Wu (2020), Table S1");
  }
}
{ // Wu & Zhao (2006). Sample Mag310 (Engi et al., 1995; analyses in Table S1 of Wu, 2020): the three lines of Fig. 3a, read to about 5 °C and 0.1 kbar. Maine, grade 8, sample 11 (Holdaway et al., 1988): Fig. 4e
  const s = (g, m, An) => ({ Grt: { cat: { Fe: g[0], Mg: g[1], Ca: g[2], Mn: g[3] }, XGrs: g[2] / (g[0] + g[1] + g[2] + g[3]) }, Ms: { cat: { Si: m[0], Al: m[1], Fe: m[2], Mg: m[3] } }, Pl: { An, Ab: 0.995 - An, Or: 0.005 } });
  const a = s([2.1216, 0.4858, 0.2092, 0.1394], [3.0929, 2.7437, 0.05823, 0.10163], 0.3218);
  direct("T_WuZhao2006", a, 6.1, 621, 5, "Wu & Zhao (2006), Fig. 3a");
  for (const [t, mg, fe] of [[450, 3.75, 2.5], [600, 5.85, 5.7], [800, 8.65, 9.9]]) { direct("P_WuZhao2006_Mg", a, t + K, mg, 0.15, "Wu & Zhao (2006), Fig. 3a"); direct("P_WuZhao2006_Fe", a, t + K, fe, 0.15, "Wu & Zhao (2006), Fig. 3a"); }
  direct("T_WuZhao2006", s([2.106, 0.54, 0.189, 0.165], [3.019, 2.8265, 0.059, 0.0625], 0.2), 5.295, 642, 5, "Wu & Zhao (2006), Fig. 4e");
}
{ // Wu & Chen (2015), supplementary tables: calibration rocks, then rocks not used in the calibration. Biotite Fe Mg Al(VI) Ti (11 O), GPa, T; muscovite Si Ti Al Fe Mg (11 O), bar, T
  for (const [Fe, Mg, A, Ti, P, T] of table(`
    1.12161 1.32542 0.39971 0.07935 0.7487 523.6\n1.05460 1.12577 0.50845 0.09927 0.6734 582.0\n1.24495 1.02146 0.38689 0.17563 0.5644 650.3\n1.00022 1.39437 0.06467 0.33145 0.53 689.4
    1.18000 1.12000 0.52000 0.09000 0.4031 541.8\n1.58700 0.70800 0.48100 0.10150 0.5 627.5\n1.21250 1.03200 0.44350 0.12850 0.4677 598.7\n1.16400 1.02500 0.43200 0.16550 0.5295 645.8`))
    direct("T_WuChen2015_Bt", { Bt: { cat: { Fe: 2 * Fe, Mg: 2 * Mg, Ti: 2 * Ti, Si: 5.5, Al: 2.5 + 2 * A } } }, 10 * P, T, 1, "Wu & Chen (2015, Science Bulletin), supplementary tables");
  for (const [Si, Ti, Al, Fe, Mg, P, T] of table(`
    3.02657 0.01498 2.87083 0.05551 0.05937 7487 486.8\n3.06050 0.03203 2.84641 0.06677 0.01984 5195 572.9\n3.08984 0.04512 2.75406 0.05562 0.07290 6114 670.7\n3.18435 0.05593 2.63797 0.06486 0.13664 14012 745.2
    3.15530 0.01051 2.74261 0.06454 0.04760 6000 430.1\n3.04000 0.02150 2.85200 0.05100 0.05250 5000 532.9\n3.05323 0.02315 2.81772 0.08058 0.04888 7825 540.9\n3.01900 0.05550 2.82650 0.05900 0.06250 5295 703.0`))
    direct("T_WuChen2015_Ms", { Ms: { cat: { Si, Ti, Al, Fe, Mg } } }, P / 1000, T, 0.5, "Wu & Chen (2015, Lithos), supplementary tables");
}
{ // Bourdelle et al. (2013), Table 2: chlorite of Gulf Coast sandstones (analytical electron microscope), not used in the calibration. Well temperature, Si Al Fe Mn Mg (14 O, all Fe as Fe2+)
  const X = table(`
    102 2.98 2.76 2.18 0 1.65\n102 2.95 2.76 2.20 .01 1.71\n102 2.95 2.75 2.34 .02 1.60\n102 2.91 2.86 2.46 0 1.39\n121 3.08 2.55 2.81 .02 1.15\n121 3.19 2.60 2.55 .02 1.11\n121 3.01 2.77 2.53 .01 1.22\n129 2.96 2.90 2.45 0 1.18
    129 2.90 2.98 2.37 .01 1.31\n129 2.91 2.86 2.53 0 1.29\n135 2.96 2.85 2.45 0 1.34\n135 3.05 2.83 2.38 .02 1.18\n135 3.02 2.91 2.38 0 1.20\n135 3.02 2.81 2.39 .01 1.30\n149 2.88 2.91 3.28 .01 .53\n149 2.86 2.92 3.36 0 .48
    149 2.83 2.95 3.41 0 .47\n149 2.78 3.07 3.28 .03 .49\n166 2.84 2.85 2.05 0 1.96\n166 2.71 3.00 2.07 0 1.98\n191 2.68 3.38 2.68 .20 .82\n191 2.68 3.22 2.98 0 .79\n191 2.65 3.24 3.00 0 .80\n191 2.63 3.21 3.01 0 .85
    191 2.98 3.00 2.38 0 1.08\n191 2.97 2.91 2.39 0 1.26\n191 2.90 2.95 2.48 .01 1.28\n204 2.88 2.64 2.01 .01 2.24\n204 2.87 2.62 2.08 .01 2.19\n204 2.87 2.60 2.07 0 2.23\n204 2.84 2.64 2.15 0 2.11\n216 2.66 3.21 2.47 .02 1.38
    216 2.64 3.21 2.53 0 1.32\n216 2.66 3.13 2.43 0 1.49\n216 2.61 3.16 2.44 0 1.55\n232 2.94 2.52 2.74 0 1.50\n232 2.88 2.60 2.95 0 1.36\n232 2.85 2.64 2.93 0 1.36`).map(([T, Si, Al, Fe, Mn, Mg]) => {
    const c = { SiO2: 60.084 * Si, Al2O3: 50.981 * Al, FeOt: 71.844 * Fe, MnO: 70.937 * Mn, MgO: 40.304 * Mg }, k = 88 / Object.values(c).reduce((a, b) => a + b);
    return [T, L.evaluate("T_Bourdelle2013", L.prepare({ Chl: Object.fromEntries(Object.entries(c).map(([o, v]) => [o, v * k])) })) - K]; });
  fit("T_Bourdelle2013", X, 15, 35, "Bourdelle et al. (2013), Table 2, chlorite from wells of known temperature, not used in the calibration");
}
{ // Ganguly et al. (1996), Fig. 10a: 12 granulites of the Ruby Range at 6 kbar. X(Ca), X(Mn) of garnet and Kd from the Ellis & Green and Krogh temperatures of their Fig. 10b; garnet Mg/(Mg + Fe) set to 0.2 (0.15–0.3 changes T by 5 °C).
  // With the sign of W(FeCa) as printed in their eq. 8 the last sample would be 60 °C too high
  for (const [Ca, Mn, kd, T] of table(`
    .228 .010 6.77 765\n.257 .013 6.46 782\n.186 .088 7.19 743\n.245 .030 7.02 757\n.264 .031 6.78 771\n.196 .100 7.56 734\n.173 .180 8.40 715\n.338 .019 7.27 763\n.350 .096 11.19 673\n.350 .104 11.19 675\n.161 .319 8.87 709\n.540 .077 11.45 675`)) {
    const fm = 1 - Ca - Mn; direct("T_Ganguly1996", { Grt: { cat: { Ca, Mn, Mg: 0.2 * fm, Fe: 0.8 * fm } }, Cpx: { cat: { Fe: 4 / kd, Mg: 1 } } }, 6, T, 8, "Ganguly et al. (1996), Fig. 10a"); }
}
{ // Musselwhite et al. (2006), experiments on the shergottite Yamato-980459 (runs Y5-24, Y5-25, Y5-27, Y12-31, Y12-29); part of the calibration or test data of Lessel & Putirka (2015)
  const src = "Musselwhite et al. (2006), experiments on Yamato-980459", ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"], an = (v) => Object.fromEntries(ox.map((o, i) => [o, v[i] || 0]));
  const G = table("49.98 .49 6.00 15.68 .50 18.73 6.59 .78 .02\n50.20 .55 7.31 15.08 .49 14.73 7.52 1.22 .04\n50.83 .61 6.19 15.58 .51 14.37 7.96 .92 .03\n49.73 .52 5.55 16.78 .50 17.06 7.18 .68 .02\n47.90 .71 7.11 18.17 .51 14.14 8.79 .98 .03").map(an);
  const O = table("40.03 .01 .03 13.36 .34 44.94 .21\n39.57 .01 .03 15.59 .40 43.40 .22\n39.44 .01 .02 16.48 .41 42.72 .22\n39.86 .01 .04 14.79 .34 43.90 .22").map(an), X = table("56.78 .03 .58 9.55 .35 30.26 1.34 .07\n55.18 .05 1.21 11.37 .37 29.53 1.60 .05").map(an);
  fit("T_Lessel2015_eq5", [1465, 1440, 1410, 1525].map((T, i) => [T, L.evaluate("T_Lessel2015_eq5", L.prepare({ Ol: O[i], Liq: G[i] })) - K]), 15, 50, src);
  fit("P_Lessel2015_eq3", [0, 1].map((i) => [12, L.evaluate("P_Lessel2015_eq3", L.prepare({ Opx: X[i], Liq: G[3 + i] }), { T_K: 1800 })]), 1.5, 1.6, src);
}

// ---- independent calculations ----
{ // Sudholz et al. (2021), supplement, clinopyroxenes U64 and U29: Nimis & Taylor (2000) thermometer
  const src = "Sudholz et al. (2021), supplement";
  check(independent, "T_NimisTaylor2000", { Cpx: { SiO2: 55.11855, TiO2: 0.17955, Al2O3: 1.4266, FeOt: 2.95505, MnO: 0.1126, MgO: 17.65545, CaO: 17.9717, Na2O: 1.90005, K2O: 0.05195, Cr2O3: 2.46645 } }, { P_kbar: 60.969 }, 1198.65, 1, src);
  check(independent, "T_NimisTaylor2000", { Cpx: { SiO2: 54.46759, Al2O3: 1.78304, FeOt: 2.1001, MnO: 0.09064, MgO: 16.19784, CaO: 20.71293, Na2O: 1.72797, Cr2O3: 2.09967 } }, { P_kbar: 41.432 }, 879.76, 1, src);
}
{ // Molina et al. (2015): Appendix A lists Al(IV), X_Ab and RT ln D for these runs (experiments of Alonso-Perez et al.); expected P is their barometer with those printed values
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"], o = (v) => Object.fromEntries(ox.map((k, i) => [k, v[i]]));
  for (const [T, amp, pl, a4, ab, rtd] of [
    [900, [40.7, 1.46, 14.2, 19.9, 0.48, 7.7, 9.94, 2.12, 0.61], [48.4, 0.03, 32.6, 0.71, 0.03, 0.04, 15.6, 2.17, 0.13], 1.92, 0.20, 6639],
    [950, [41.4, 1.97, 14.1, 16.9, 0.41, 10.1, 10, 2.09, 0.57], [48.3, 0.05, 31.9, 0.82, 0.04, 0.18, 16.1, 1.93, 0.16], 1.96, 0.18, 7385],
    [900, [42.1, 1.91, 13.9, 17.3, 0.39, 10.4, 10.1, 1.84, 0.58], [47.4, 0.05, 33.9, 0.4, 0.03, 0.09, 17.3, 1.39, 0.12], 1.93, 0.13, 7906],
    [900, [41.9, 1.61, 13.1, 17.5, 0.41, 9.9, 10.3, 1.86, 0.65], [46.2, 0.02, 33.6, 0.71, 0.03, 0.09, 16.9, 1.61, 0.1], 1.83, 0.15, 8252]])
    check(author, "P_Molina2015", { Amp: o(amp), Pl: o(pl) }, { T_K: T + K }, (rtd - 8.7 * (T + K) + 23377 * a4 / 4 + 7579 * ab - 11302) / -274, 0.3, "Molina et al. (2015), Appendix A");
  // the spreadsheet counts the 0.61 wt% F and 0.08 wt% Cl of this amphibole as cations, which LithoPT does not: 2.4 °C
  check(author, "T_Molina2015", { Amp: { SiO2: 42.0017, TiO2: 3.9002, Al2O3: 10.8848, Cr2O3: 0.0042, FeOt: 12.5011, MnO: 0.288, MgO: 12.9093, CaO: 11.0147, Na2O: 2.7259, K2O: 0.8727 },
    Liq: { SiO2: 65.98, TiO2: 0.72, Al2O3: 15.59, FeOt: 3.7881579, MnO: 0.12, MgO: 1.18, CaO: 2.85, Na2O: 3.9, K2O: 3.82, P2O5: 0.27 } }, {}, 951.29, 2.5, "Molina et al. (2015), supplementary spreadsheet");
}
{ // Médard & Le Pennec (2022) calibrated with these runs of Mutch et al. (2016, Table 5), piston-cylinder runs left out as they did; SEE stated: 0.72 kbar up to 4 kbar, 0.86 overall
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"], rows = `1.0 50.04 0.67 4.31 17.48 0.44 12.68 11.06 0.92 0.39
2.0 48.42 0.91 4.71 18.31 0.37 11.41 10.88 1.02 0.46
4.3 44.14 1.41 9.60 19.18 0.35 10.04 10.42 1.57 1.02
1.0 50.51 0.61 3.85 17.59 0.40 12.69 10.73 0.87 0.37
2.0 48.72 0.65 6.14 18.04 0.51 11.74 11.33 0.63 0.36
1.5 49.59 0.53 4.50 19.42 0.60 11.89 9.76 0.80 0.42
4.3 43.95 0.65 9.83 24.38 0.65 6.46 10.09 0.96 0.56
4.3 44.59 0.81 9.97 22.94 0.68 6.43 10.46 1.00 0.76
2.5 47.08 1.05 8.26 16.49 0.39 12.23 10.65 1.34 0.62
3.0 46.00 1.35 9.50 15.72 0.36 12.02 10.23 1.55 0.71
0.8 53.55 0.25 1.63 14.59 0.52 17.42 10.61 0.22 0.22
1.5 49.25 0.66 5.11 17.21 0.80 12.54 10.54 0.80 0.32
4.3 44.93 1.92 9.33 14.74 0.27 13.78 10.14 1.84 0.51
1.0 52.82 0.97 4.00 7.63 0.12 18.56 12.11 0.76 0.46`.split("\n").map((r) => r.split(" ").map(Number));
  fit("P_Medard2022", rows.map(([P, ...v]) => [P, L.EQ.P_Medard2022.fn(L.prepare({ Amp: Object.fromEntries(ox.map((k, i) => [k, v[i]])) }))]), 0.5, 1.1, "Mutch et al. (2016), Table 5, part of the calibration data"); // sum of squares 14 of the 32 kbar² that the stated SEE allows for all 43 runs
  const t = L.EQ.T_Liao2021.fn({ Amp: { c23: { Ti: 0.3 } } }) - K; assert.ok(Math.abs(t - 902) < 1.5, "Liao " + t); (independent.T_Liao2021 ??= new Set()).add("902 °C for 0.30 Ti per formula unit, calculated by Bartoli et al. (2024), https://doi.org/10.1007/s00410-024-02149-6"); n++;
}
{ // Molina et al. (2015, supplement): every sixth amphibole–plagioclase pair with full analyses that lies within the limits of the 2021 equations. T (°C), P (kbar), amphibole, plagioclase
  const am = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"], pl = ["SiO2", "Al2O3", "CaO", "Na2O", "K2O"], o = (k, v) => Object.fromEntries(k.map((x, i) => [x, v[i]]));
  const R = `900 8 40.7 1.46 14.2 19.9 0.48 7.7 9.94 2.12 0.61 48.4 32.6 15.6 2.17 0.13
925 1.324 43.85 2.39 11.1 8.64 0.13 16.11 11.12 2.26 0.38 53.59 27.42 11.17 4.83 0.18
700 8 43.96 1.19 11.93 16.78 0.2 9.67 11.52 1.71 0.14 58.85 23.43 9.3 4.55 0.14
965 2 43.5 2.79 11.3 13.4 0.16 13.8 10.8 2.31 0.41 49.8 31.8 15.4 2.7 0.11
915 2.01 44.7 2.7 9.94 9.5 0.11 15.7 11.26 2.17 0.28 54.5 29.1 11.75 4.44 0.14
1000 4.27 42.8 2.32 13.1 11.5 0.18 13.6 10.8 2.33 0.38 47.2 32.7 16.5 1.72 0.08
850 2 43.4 2.6 10.1 13.1 0.2 13.1 11.2 1.6 0.8 47.2 33.1 16.5 1.9 0.2
950 4 44.13 1.44 10.45 8.39 0.29 16.32 11.44 2.11 0.32 52.57 28.04 12.3 4.03 0.12
866 2.088 45.58 1.97 9.89 13.48 0.29 14.23 10.4 1.99 0.24 56.72 27.53 9.96 5.58 0.24
925 2 41.1 2.71 13.4 13 0.19 13.4 11.6 2.76 0.46 50.9 31 14.2 3.38 0.07`.split("\n").map((r) => r.split(" ").map(Number)).map(([T, P, ...v]) => ({ T, P, s: L.prepare({ Amp: o(am, v), Pl: o(pl, v.slice(9)) }) }));
  for (const id of ["T_Molina2021_A2", "T_Molina2021_B2"]) fit(id, R.map((r) => [r.T, L.EQ[id].fn(r.s, r.P) - K]), 5, 25, "Experiments compiled by Molina et al. (2015)");
}
{ // Wlotzka (2005): olivine–chromite temperatures of his Tables 3, 4 and 6 from the chromites of Table 1. He does not list olivine, so the usual group values Fa18.5 (H), 24.5 (L) and 29.5 (LL) are used: 1 mol% Fa changes T by about 16 °C
  const e = [];
  for (const [fa, MgO, Al2O3, TiO2, Cr2O3, FeOt, MnO, ref] of table(`
    18.5 3.45 6.65 2.11 55.6 29.9 0.85 694
    18.5 3.74 6.89 1.83 57.1 28.4 0.93 711
    18.5 3.44 6.86 2.19 57.0 28.7 0.81 711
    18.5 3.44 6.58 2.14 57.1 29.1 0.90 703
    18.5 3.36 6.57 2.31 56.7 29.4 0.84 710
    18.5 3.34 6.68 2.21 56.8 29.8 0.78 704
    24.5 2.61 5.94 3.28 55.3 31.3 0.65 724
    24.5 2.35 6.16 2.04 57.3 30.7 0.74 685
    24.5 2.46 5.58 2.76 54.9 32.1 0.83 710
    24.5 5.53 6.32 2.58 57.1 27.1 0.58 888
    24.5 3.80 5.29 3.05 58.7 26.9 0.66 841
    29.5 2.09 5.77 3.12 56.6 30.6 0.46 697
    29.5 1.77 5.31 4.29 55.0 31.9 0.51 686
    29.5 1.72 5.44 2.75 55.7 32.3 0.57 676`)) {
    const s = L.prepare({ Ol: { SiO2: 38.5, MgO: 40.304 * (100 - fa) / 100, FeOt: 71.844 * fa / 100 }, Sp: { TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO } }), d = L.EQ.T_Wlotzka2005.fn(s) - K - ref;
    assert.ok(Math.abs(d) <= 35, `Wlotzka ${ref} °C: ${d.toFixed(0)}`); assert.strictEqual(L.limitWarning("T_Wlotzka2005", s), null); e.push(d); n++;
  }
  assert.ok(Math.abs(e.reduce((a, b) => a + b) / e.length) < 12, "Wlotzka mean"); n++;
  // Julesburg (L3.7): Cr spinels with the lowest and highest Cr# (Table 2) and his Fa 22.6; mean of all grains 683 ± 25 °C
  const T = (fe, y) => L.EQ.T_Wlotzka2005.fn({ Ol: { Fo: 0.774 }, Sp: { CrNo: y, cat: { Fe2: fe, Fe3: 0, Mg: 1 - fe } } }) - K;
  assert.ok(Math.abs((T(0.465, 0.166) + T(0.852, 0.737)) / 2 - 683) < 15, "Julesburg"); n++;
  author.T_Wlotzka2005 = new Set(["Wlotzka (2005), Tables 1–4 and 6"]);
}
// ---- Fe–Ti oxides: Evans et al. (2006, Contrib. Mineral. Petrol. 152, 149–167), Tables 2 and 5, composition III; two runs whose fO2 the authors call unreliable are left out ----
{
  const src = "Evans et al. (2006), Table 5, part of the calibration data", T = [], F = [], hot = [];
  for (const [t, nno, a, b, c, d, e, g, h, i, j, k, l, m] of table(`800 -0.27 13.13 4.07 38.9 39.66 4.11 0.1 47.64 0.32 9.12 35.88 6.63 0.14
    798 0.01 9.78 4.94 43.68 36.4 4.06 0.11 46.35 0.33 11.2 33.98 7.32 0.16
    800 0.45 7.28 4.94 48.36 33.71 4.39 0.1 44.3 0.4 14.4 32.04 7.42 0.16
    800 0.51 9.9 5.29 43.31 36.22 4.52 0.12 46.16 0.49 10.63 33.68 7.45 0.16
    800 0.57 7.24 4.84 48.65 33.84 4.24 0.12 42.61 0.45 17.5 30.73 7.28 0.13
    800 1.34 6.53 3.47 50.17 33.34 3.29 0.05 37.33 0.57 28.3 28.94 4.4 0.04
    800 1.39 6.3 3.26 52.2 33.23 3.58 0.14 40.28 0.45 23.12 30.38 5.52 0.14
    900 -0.41 17.17 3.63 30.75 42.8 4.26 0.09 47.41 0.38 9.14 36.68 5.69 0.1
    900 -0.02 14.9 3.99 34.74 40.63 4.39 0.09 45.45 0.35 11.1 34.75 5.84 0.12
    900 0.47 13.38 4.3 37.19 39.17 4.39 0.12 45.44 0.31 12.25 34.3 6.22 0.15
    900 0.73 11.71 3.94 40.54 37.77 4.14 0.08 44.63 0.34 13.9 33.89 5.87 0.15
    900 1.16 10.21 4.35 43.48 36.15 4.59 0.12 40.76 0.5 20.93 30.8 5.53 0.14
    900 1.38 8.98 3.65 46.3 35.53 3.81 0.1 40.05 0.52 22.27 30.91 4.83 0.12
    900 1.59 7.59 4.77 48.11 33.57 4.79 0.13 33.79 0.8 35.85 26.15 3.96 0.13
    900 1.88 7.34 4.24 48.55 33.09 4.68 0.12 29.26 0.83 42.21 23.66 2.46 0.09
    900 1.91 7.76 4.86 47.54 33.53 4.95 0.14 30.5 0.74 40.32 24.39 2.84 0.09
    909 2.5 4.1 4.52 54.45 29.5 5.28 0.12 22.71 0.93 53.54 18.17 2.09 0.07`)) {
    const ox = (Ti, Al, f3, f2, Mn, Mg) => ({ TiO2: Ti, Al2O3: Al, FeOt: f2 + 0.89981 * f3, MnO: Mn, MgO: Mg }), s = L.prepare({ Sp: ox(a, b, c, d, e, g), Ilm: ox(h, i, j, k, l, m) }), TK = t + K;
    const known = nno + (-478967 + 248.514 * TK - 9.7961 * TK * Math.log(TK)) / (8.314511 * TK * Math.LN10) + 25096.3 / TK - 8.735; // NNO of O'Neill & Pownceby (1993) to FMQ of Frost (1991)
    F.push([known, L.evaluate("fO2_GhiorsoEvans2008", s, { T_K: TK })]);
    (L.limitWarning("T_GhiorsoEvans2008", s) ? hot : T).push([t, L.evaluate("T_GhiorsoEvans2008", s, { P_kbar: 1 }) - K]);
  }
  assert.strictEqual(hot.length, 4); assert.ok(Math.max(...hot.map(([x, y]) => Math.abs(y - x))) > 100, "oxidised pairs are flagged for a reason"); n += 2;
  fit("T_GhiorsoEvans2008", T, 12, 20, src); fit("fO2_GhiorsoEvans2008", F, 0.25, 0.4, src);
}
// ---- Arató & Audétat (2017), Table S-1: values of their own FeTiMM column, and oxide pairs of Gardner et al. (1995) grown at a known temperature ----
for (const [a, b, c, d, SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO, Na2O, K2O, q] of table(`0.01405 99.238 0.747 0.365 77.284 0.005769 9.523 3.861 0.024 0.032 0.24 5.298 3.996 4.729
    18.73 64.66 0.52 1.83 64.44 0.83 14.72 6.9 0.27 1.43 4.21 4.83 2.09 -0.737
    13.96 78.4 0.77 2.9 69.11 0.62 15.42 3.36 0.07 0.78 3.04 4.76 2.56 0.781
    19.64 69.08 0 3.56 47.56 4.72 9.61 16.2 0 4.23 9.73 2.45 0.65 1.105`))
  check(author, "fO2_Arato2017", { Sp: { TiO2: a, FeOt: b, MnO: c, MgO: d }, Liq: { SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO, Na2O, K2O } }, {}, q, 0.05, "Arató & Audétat (2017), Table S-1");
fit("T_GhiorsoEvans2008", table(`825 7.96 2.07 0.08 81.449 0.43 1.28 43.25 0.21 0.04 49.312 0.63 2.41
    875 8.63 2.16 0.12 81.026 0.48 1.41 43.43 0.2 0.02 49.715 0.6 2.48
    825 8.53 2.31 0.08 80.226 0.42 1.46 43.04 0.25 0.02 49.154 0.59 2.61
    875 8.61 2.32 0.08 81.353 0.41 1.47 42.91 0.24 0.04 49.425 0.58 2.54
    825 8.16 2.62 0.06 80.944 0.37 1.53 41.76 0.31 0.03 50.448 0.52 2.51
    825 6.83 2.63 0.09 81.175 0.41 1.62 41.91 0.27 0.03 49.459 0.57 3.01`).map(([t, ...v]) => {
  const ox = ([TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO]) => ({ TiO2, Al2O3, Cr2O3, FeOt, MnO, MgO });
  return [t, L.evaluate("T_GhiorsoEvans2008", L.prepare({ Sp: ox(v.slice(0, 6)), Ilm: ox(v.slice(6)) }), { P_kbar: 2 }) - K];
}), 30, 40, "Gardner et al. (1995), independent experiments compiled by Arató & Audétat (2017)");
// ---- Kress & Carmichael (1991), Table 5: basalt melts equilibrated at a known T (°C) and log fO2, wet-chemical Fe2O3 and FeO ----
fit("fO2_Kress1991", table(`1437 -0.68 50.46 1.88 13.87 9.54 3.42 0.17 6.84 10.65 2.68 0.19
1388 -0.68 50.64 1.89 13.93 10.01 2.83 0.17 6.76 10.66 2.66 0.19
1485 -0.68 50.61 1.90 14.03 8.39 4.45 0.17 6.66 10.61 2.43 0.17
1535 -0.68 51.09 1.89 13.94 8.41 4.43 0.17 6.77 10.67 2.43 0.17
1584 -0.68 51.00 1.92 13.96 7.59 5.13 0.17 6.86 10.69 2.32 0.16
1635 -0.68 50.85 1.89 13.73 6.82 5.56 0.17 6.75 10.78 2.20 0.16
1342 -2.88 51.24 1.91 13.81 7.56 5.14 0.17 6.78 10.52 2.67 0.21
1296 -3.06 50.90 1.91 13.85 8.18 4.71 0.17 6.82 10.61 2.69 0.20
1249 -3.26 50.38 1.93 13.70 8.91 3.99 0.17 6.93 10.54 2.70 0.20
1636 -6.29 52.41 2.00 14.26 0.52 10.89 0.22 6.79 11.17 0.56 0.13
1548 -5.40 50.19 1.89 13.50 2.11 12.61 0.22 6.54 10.53 1.48 0.15
1544 -5.42 52.27 1.95 13.95 1.82 10.39 0.21 6.69 10.90 1.23 0.14
1632 -4.74 52.83 1.95 13.95 1.80 10.38 0.23 6.87 10.93 0.87 0.13`).map(([t, lg, SiO2, TiO2, Al2O3, Fe2O3, FeO, MnO, MgO, CaO, Na2O, K2O]) => {
  const g = Fe2O3 * 0.89981, T_K = t + K, FeOt = FeO + g; // FMQ of Frost (1991), as in the engine
  return [lg - (8.735 - 25096.3 / T_K), L.evaluate("fO2_Kress1991", L.prepare({ Liq: { SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO, Na2O, K2O, Fe3Fet: g / FeOt } }), { T_K, P_kbar: 0.001 })];
}), 0.5, 0.7, "Kress & Carmichael (1991), Table 5, part of the calibration data");
// ---- Crisp et al. (2023), Table 4: T from Ti in zircon by Ferry & Watson (2007), their eq. 10, and by their eq. 13; Bishop Tuff, N. Qaidam, Bohemian Massif, Dabie, Kokchetav.
//      Two localities are left out because the table contradicts itself: Sulu (5.08 ppm Ti gives a lower T than 3.60 ppm in Dabie at the same P) and NE Greenland (8.31 ppm: 672 °C by eq. 10, but 8.18 ppm: 727 °C) ----
for (const [Ti_zrc, P_kbar, aSiO2, aTiO2, fw, cr] of table(`1.3 2 .95 1 580 564\n4.3 2 .95 1 669 650\n2.6 2 .95 .6 670 651\n2.6 2 .95 .3 729 707\n2.83 30 1 1 639 704\n11.5 30 1 1 759 842\n19 30 1 1 810 902\n3.6 35 1 1 658 747\n26.35 45 1 1 846 1017\n39.53 45 1 1 894 1081`)) {
  const s = { Trace: { Ti_zrc, aSiO2, aTiO2 } }, src = "Crisp et al. (2023), Table 4";
  check(independent, "T_FerryWatson2007_TiZrc", s, { P_kbar }, fw, 1.6, src); check(author, "T_Crisp2023_TiZrc", s, { P_kbar }, cr, 1.6, src);
}
// ---- zircon: Bishop Tuff spots of Reid et al. (2011) as calculated by Loucks et al. (2020), Electronic Appendix 3 (175 MPa, a(TiO2) 0.54) ----
for (const [Ti_zrc, U_zrc, Ce_zrc, t, q] of [[2.778778, 2658.726, 33.409465, 765.29, 0.6432], [2.545572, 2857.1131, 35.828815, 757.44, 0.7783], [2.362538, 3101.6784, 39.766515, 750.85, 0.9528], [2.685648, 2698.6168, 32.314904, 762.22, 0.6021]]) {
  const s = { Trace: { Ti_zrc, U_zrc, Ce_zrc, aTiO2: 0.54, aSiO2: 1 } }, src = "Loucks et al. (2020), Electronic Appendix 3";
  check(author, "T_Loucks2020_TiZrc", s, { P_kbar: 1.75 }, t, 0.02, src); check(author, "fO2_Loucks2020", s, { T_K: 1000, P_kbar: 1.75 }, q, 0.001, src);
}
independent.T_HB1994_A = new Set(["Thermobar 1.0.73"]); independent.T_HB1994_B = new Set(["Thermobar 1.0.73 (core.test.js)"]);
for (const l of fs.readFileSync(path.join(__dirname, "..", "validation", "CROSSCHECK.md"), "utf8").split(/\r?\n/)) {
  const c = l.split("|").map((x) => x.trim());
  if (L.EQ[c[1]] && c[4] === "ok") (independent[c[1]] = independent[c[1]] || new Set()).add("Thermobar 1.0.73");
}

{ // Sugawara (2000): hydrous melts with olivine, T (°C), P (kbar), SiO2 TiO2 Al2O3 FeOt MgO CaO Na2O K2O H2O. The run of middle temperature of each of the 18 studies with at least seven such runs in Wieser et al. (2023), without those behind his water term
  const r = table(`1060 2 61.5 1.09 15.7 5.47 2.06 4.9 3.6 2.87 1.9\n1035 2.21 52.01 .94 16.01 5.6 2.9 4.8 5.51 3.2 5.36\n1200 9 48.66 1.1 15.68 7.63 12.37 11.38 2.42 .53 1.8\n1300 17 47.66 .98 14.96 6.91 11.34 8.44 3.43 1.16 5.1\n1140 2.019 52.84 .56 16.59 7.81 6.65 10.86 3.67 .07 1.7\n1075 .607 58.5 .91 16.9 5.03 2.8 5.35 2.2 1.74 2.5\n1120 2 51.5 .73 17.7 9.28 7.81 10.7 1.83 .33 2.7\n1000 4.76 49.4 .58 17.8 5.8 5 8.74 2.61 .39 9.44\n1040 2 50.38 .76 17.09 8.18 4.5 9.53 1.95 .44 5.1\n1140 1.008 53.43 .5 18.53 4.57 7.39 11.28 3.67 0 .98\n1092 4.015 54.6 1.22 17.7 9.26 4.59 8.81 2.9 .67 3.5\n1100 7 50.6 1.37 19.4 9.36 5.5 8.63 3.66 .64 1.6\n1100 10 45.27 .79 15.98 7.9 8.57 11.03 2.49 .16 5.34\n1170 10 44.61 .71 16.53 9.07 8.92 11.33 1.53 .74 5.2\n1075 1.02 56.19 1.17 16.52 8.86 4.82 8.26 2.91 1.04 .9\n1000 2 53.08 1.04 19 8.66 4.55 9.85 2.82 .63 6.3\n1050 6 49.31 1.12 19.52 10.43 5.5 10.15 2.18 1.27 4.6\n1071 .98 59.64 .66 16.6 3.92 3.43 5.16 4.3 1.83 3.42`).map(([t, P_kbar, SiO2, TiO2, Al2O3, FeOt, MgO, CaO, Na2O, K2O, H2O]) => [t, { P_kbar }, L.prepare({ Liq: { SiO2, TiO2, Al2O3, FeOt, MgO, CaO, Na2O, K2O, H2O } })]), at = (id) => r.map(([t, c, s]) => [t, L.evaluate(id, s, c) - K]);
  fit("T_Sug2000_eq3", at("T_Sug2000_eq3"), 12, 41, "18 hydrous experiments of 18 studies (Wieser et al., 2023), not used in the calibration");
  assert.ok(at("T_Montierth1995").reduce((a, [t, v]) => a + v - t, 0) / r.length > 45); n++; // glass thermometers made for dry melts read too high
}

{ // Plagioclase hygrometers: T (°C), P (kbar), melt SiO2 TiO2 Al2O3 FeOt MnO MgO CaO Na2O K2O H2O, plagioclase SiO2 Al2O3 CaO Na2O K2O. The run of middle temperature of each of the studies in Wieser et al. (2023) that Waters & Lange (2015) did not use, up to 3.5 kbar
  const L10 = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "H2O"], P5 = ["SiO2", "Al2O3", "CaO", "Na2O", "K2O"];
  const r = table(`950 0.593 66.91 0.75 15.5 3.1 0.03 1.06 2.83 4.75 2.69 2.76 52.67 28.66 11.95 4.54 0.22\n1020 2 58.8 1.19 16.2 4.32 0.2 2.5 4.85 3.91 2.64 1.8 52.5 29.3 12.8 3.78 0.28\n975 0.54 60.54 0.55 18.22 2.16 0.05 0.92 2.03 6.62 4.5 2.53 55.73 25.67 7.96 6.2 0.73\n1100 1.022 53.86 0.88 16.08 8.16 0.16 5.42 9.16 3.93 0.1 1.9 52.32 29.1 13.17 3.88 0.02\n1130 2 52.9 0.94 16.1 11.3 0.18 6.55 9.71 2.01 0.36 1.6 48.6 31.7 16.2 1.78 0.05\n930 2.08 61.1 0.73 15.04 3.8 0.06 2.3 5.61 2.7 0.68 5.98 50.2 31.66 14.48 3.09 0.06\n985 2 57.43 0.58 17.26 10.3 0.18 3.31 8.81 1.42 0.52 5 46.13 33.81 17.72 0.92 0.06\n1100 0.995 53.98 0.82 17.45 6.74 0 5.15 9.03 4.18 0 2.25 51.45 29.3 13.16 3.82 0\n935 1 67.2 0.68 16.5 3.9 0.11 0.96 2.68 5.9 1.83 3 56.5 27.5 9.6 6.11 0.16\n1075 1.02 56.41 1.41 15.59 9.55 0.22 4.26 8.14 3.12 1.3 0.7 51.9 29 13 3.4 0.44\n1000 2 53.08 1.04 19 8.66 0.14 4.55 9.85 2.82 0.63 6.3 45.75 33.08 18.06 1.26 0.01\n850 2.004 74.6 0.27 13.81 2.02 0.17 0.2 1.21 4.07 3.59 4.1 61.96 22.27 5.02 7.48 0.78\n1000 2 53.26 0.77 17.1 5.97 0.21 4.28 8.26 1.54 0.71 6.25 47.28 32.81 16.97 1.41 0.08\n900 2 63.31 0.67 15.45 4.71 0.2 1.16 4.72 4.05 0.49 5.1 52.84 27.7 12.05 3.92 0.08\n1135 1.05 48.39 1.33 15.33 12.23 0.23 6.94 12.14 3.22 0.18 0.54 48.3 32.18 16.31 2.3 0\n950 2 71.54 0.63 12.4 4.82 0.13 0.44 1.86 4.19 2.8 0.5 64.8 19.03 4.19 6.62 1.28\n850 1.7 70.67 0.35 11.9 1.47 0.08 0.41 2.25 3.92 1.36 5.67 57.08 26.46 9.67 5.91 0.13\n923 1.65 65.5 0.62 16.1 3.33 0.03 1.25 3.81 4.49 1.3 3.57 54.5 28.6 11.38 4.95 0.12\n885 1.5 77.21 0.2 12.87 1.05 0.05 0.54 1.21 4.12 2.69 4.46 57.98 23.85 7.12 6.66 0.42\n850 2.75 75.91 0.24 13.21 2.1 0.08 0.31 2.45 2.63 2.91 5.8 56.05 26.75 10.34 4.6 0.43`), at = (id) => r.map((x) => [x[11], L.evaluate(id, L.prepare({ Liq: Object.fromEntries(L10.map((o, i) => [o, x[2 + i]])), Pl: Object.fromEntries(P5.map((o, i) => [o, x[12 + i]])) }), { T_K: x[0] + K, P_kbar: x[1] })]);
  fit("H_Waters2015", at("H_Waters2015"), 0.5, 1.2, `${r.length} experiments of ${r.length} studies (Wieser et al., 2023), not used in the calibration`); fit("H_Put2008_eq25b", at("H_Put2008_eq25b"), 0.7, 1.3, `${r.length} experiments of ${r.length} studies (Wieser et al., 2023)`);
}

{ // Higgins & Stock (2024): melts with olivine, plagioclase and clinopyroxene (no orthopyroxene or amphibole), T (°C), P (kbar), SiO2 TiO2 Al2O3 FeOt MnO MgO CaO Na2O K2O H2O. The run of middle temperature of each of 17 studies in Wieser et al. (2023), 43–64 wt% SiO2; their Supplementary Table 1 may hold some of them
  const r = table(`1012 2 51.5 1.19 19.2 8.7 0.19 4.98 10 3.72 0.42 6\n1050 1 53.2 1.18 17.7 8.12 0.14 5.03 10 3.53 0.87 3.76\n1120 2 56.3 2.43 14 6.87 0.31 4.19 7.49 3.75 1.49 1.8\n1260 10 48.1 0.89 17.4 10.7 0.19 8.33 10.7 3.12 0.15 0\n1125 5 49.5 1.19 17.4 10.53 0 7.36 10.2 2.28 0.26 0\n985 1.5 59.9 1.12 17.6 6.31 0.08 2.64 5.98 4.43 1.61 4.77\n1100 1.022 53.96 1.11 15.98 8.57 0.15 5.25 8.57 4.23 0.14 1.7\n1050 0.989 56.1 0.88 17 5.04 0 3.1 5.4 5.1 1.81 3.5\n1090 4 53.2 0.84 17.9 9.86 0.13 5.57 9.96 2.14 0.39 3.6\n1040 1.6 49.04 0.57 16.33 10.45 0.24 4.93 10.47 1.35 0.48 4.38\n1100 0.995 53.98 0.82 17.45 6.74 0 5.15 9.03 4.18 0 2.25\n1050 4.002 53.9 1 19.1 8.17 0.16 4.96 9.32 2.96 0.46 3.9\n1100 7 50.6 1.37 19.4 9.36 0.17 5.5 8.63 3.66 0.64 1.6\n1000 2 53.58 1.14 18.4 8.62 0.13 4.49 9.3 3.24 0.75 6.1\n1000 2 55.95 0.85 16.67 5.74 0.16 3.71 7.36 2.12 0.92 5.2\n1140 3 48.54 3.09 12.48 17.65 0.31 5.35 9.89 2.5 0.34 0\n1020 8 51.17 1.16 20.2 9.7 0.33 4.74 8.8 2.33 1.35 5.1`), at = (id, k) => r.map(([T, P, SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO, Na2O, K2O, H2O]) => { const v = L.evaluate(id, L.prepare({ Liq: { SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO, Na2O, K2O, H2O } }), { P_kbar: P }); return k === "P" ? [P, v] : [T + K, v]; });
  const src = "17 experiments of 17 studies (Wieser et al., 2023), some perhaps used in the calibration";
  fit("P_HigginsStock2024", at("P_HigginsStock2024", "P"), 0.5, 1.3, src); fit("T_HigginsStock2024", at("T_HigginsStock2024", "T"), 20, 42, src);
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

// ---- the register: one entry per equation, strongest evidence first; tests: the comparison with experiments or rocks, where the strongest evidence is another ----
const reg = Object.fromEntries(L.EQUATIONS.map((e) => [e.id, author[e.id] ? { level: "author", source: [...author[e.id]] } : independent[e.id] ? { level: "independent", source: [...independent[e.id]] } : experiments[e.id] ? { level: "experiments", source: [...experiments[e.id]] } : { level: "printed", source: ["printed equation"] }]));
for (const i in experiments) if (reg[i].level !== "experiments") reg[i].tests = [...experiments[i]];
const count = Object.values(reg).reduce((m, r) => { m[r.level] = (m[r.level] || 0) + 1; return m; }, {});
const file = path.join(__dirname, "..", "docs", "evidence.json"), text = JSON.stringify({ count, equations: reg }, null, 1) + "\n";
if (process.argv.includes("--write")) fs.writeFileSync(file, text);
assert.strictEqual(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"), text, "docs/evidence.json is out of date: run node test/evidence.test.js --write");
console.log(`evidence.test.js: ${n} checks passed; ${L.EQUATIONS.length} equations: ${JSON.stringify(count)}`);
if (process.argv.includes("--list")) for (const k of ["independent", "experiments", "printed"]) console.log(k + ":", Object.keys(reg).filter((i) => reg[i].level === k).join(" "));
