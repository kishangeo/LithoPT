// Produces every number quoted in the manuscript (paper/results.json).
// Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>
// Needs validation/_experiments.json, written by validation/make_domains.py from the supplements of Neave & Putirka (2017)
// and Wang et al. (2021).
// Usage: node paper/evaluate.js
const fs = require("fs");
const path = require("path");
const L = require("../lithopt-core.js");
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "validation", "_experiments.json"), "utf8"));

const rmse = (a) => (a.length ? Math.sqrt(a.reduce((p, q) => p + q * q, 0) / a.length) : null);
const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
const r2 = (x) => (x === null ? null : +x.toFixed(2));
const out = { version: L.VERSION, nEquations: L.EQUATIONS.length, nSystems: Object.keys(L.SYSTEMS).length,
  bySystem: Object.fromEntries(Object.entries(L.SYSTEMS).map(([k, s]) => [k, { name: s.name, n: L.EQUATIONS.filter((e) => e.system === k).length }])),
  byKind: ["T", "P", "H2O", "fO2"].map((k) => [k, L.EQUATIONS.filter((e) => e.kind === k).length]) };

// ---- 1. Calibration-domain check: Neave & Putirka (2017) barometer at the experimental temperature ----
out.domain = {};
for (const set of ["calibration", "global_test", "tholeiite_test"]) {
  const g = { inside: [], marginal: [], outside: [] }, pts = [];
  for (const r of D[set]) {
    const smp = { Liq: r.Liq, Cpx: r.Cpx };
    let v = NaN;
    try { v = L.evaluate("P_Neave2017", L.prepare(smp), { T_K: r.T_C + 273.15 }); } catch (e) { /* unusable analysis */ }
    if (!Number.isFinite(v)) continue;
    const a = L.applicability("P_Neave2017", smp);
    g[a.status].push(v - r.P_kbar);
    pts.push([+a.d2.toFixed(2), +(v - r.P_kbar).toFixed(2)]);
  }
  out.domain[set] = { n: pts.length, points: set === "calibration" ? undefined : pts,
    groups: Object.fromEntries(Object.entries(g).map(([k, a]) => [k, { n: a.length, rmse: r2(rmse(a)), medianAbs: r2(median(a.map(Math.abs))) }])) };
}
out.domain.p95 = L.DOMAINS().NeavePutirka2017.d2_p95; out.domain.p99 = L.DOMAINS().NeavePutirka2017.d2_p99;

// ---- 1b. A second calibration, clinopyroxene only: Wang et al. (2021) eqs 1 and 2 on the authors' own test experiments ----
// (508 runs that are not in their calibration and validation set). The thermometer takes the melt H2O of each run.
out.domainWang = {};
for (const [set, rows] of [["calibration", D.wang_calibration], ["test", D.wang_test], ["test_stated_P", D.wang_test.filter((r) => r.P_kbar <= 12)]]) {
  const gP = { inside: [], marginal: [], outside: [] }, gT = { inside: [], marginal: [], outside: [] }, pts = [];
  for (const r of rows) {
    const smp = { Cpx: r.Cpx };
    let s; try { s = L.prepare(smp); } catch (e) { continue; }
    const a = L.applicability("P_Wang2021_eq1", smp);
    let v = NaN, t = NaN;
    try { v = L.evaluate("P_Wang2021_eq1", s, {}); t = L.evaluate("T_Wang2021_eq2", s, { opt: { meltH2O: r.Liq.H2O } }) - 273.15; } catch (e) { /* unusable analysis */ }
    if (Number.isFinite(v)) { gP[a.status].push(v - r.P_kbar); pts.push([+a.d2.toFixed(2), +(v - r.P_kbar).toFixed(2)]); }
    if (Number.isFinite(t)) gT[a.status].push(t - r.T_C);
  }
  const grp = (g) => Object.fromEntries(Object.entries(g).map(([k, x]) => [k, { n: x.length, rmse: r2(rmse(x)), medianAbs: r2(median(x.map(Math.abs))) }]));
  out.domainWang[set] = { n: pts.length, points: set === "test" ? pts : undefined, groups: grp(gP), groupsT: grp(gT) };
}
out.domainWang.p95 = L.DOMAINS().Wang2021.d2_p95; out.domainWang.p99 = L.DOMAINS().Wang2021.d2_p99;

// ---- 1c. Sensitivity of the domain classes to the shrinkage intensity (the shipped summaries use 0.05) ----
// The summary is rebuilt here from the calibration experiments for each intensity; 0.05 must reproduce the shipped one
// (to within two analyses: the shipped numbers are rounded, so an analysis on a threshold can change class).
const feat = (r, f) => f.map((k) => { const [ph, ox] = k.split("_"); return r[ph][ox] || 0; });
const inv = (A) => { // Gauss–Jordan with partial pivoting
  const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((r) => r.slice(n));
};
const pct = (a, q) => { const b = a.slice().sort((x, y) => x - y), h = (b.length - 1) * q, i = Math.floor(h); return b[i] + (h - i) * ((b[i + 1] ?? b[i]) - b[i]); };
const sensitivity = (cal, test, f, eq, smp, args) => [0.01, 0.02, 0.05, 0.1, 0.2].map((lam) => {
  const X = cal.map((r) => feat(r, f)), n = X.length, m = f.map((_, j) => X.reduce((p, x) => p + x[j], 0) / n);
  const S = f.map((_, i) => f.map((_, j) => X.reduce((p, x) => p + (x[i] - m[i]) * (x[j] - m[j]), 0) / (n - 1)));
  const Pm = inv(S.map((r, i) => r.map((v, j) => (i === j ? v : (1 - lam) * v))));
  const d2 = (x) => { const d = x.map((v, i) => v - m[i]); return d.reduce((p, di, i) => p + di * Pm[i].reduce((q, v, j) => q + v * d[j], 0), 0); };
  const cd = X.map(d2), p95 = pct(cd, 0.95), p99 = pct(cd, 0.99), g = { inside: [], marginal: [], outside: [] };
  for (const r of test) {
    let v = NaN; try { v = L.evaluate(eq, L.prepare(smp(r)), args(r)); } catch (e) { /* unusable analysis */ }
    if (!Number.isFinite(v)) continue;
    const d = d2(feat(r, f)); g[d <= p95 ? "inside" : d <= p99 ? "marginal" : "outside"].push(v - r.P_kbar);
  }
  return { lambda: lam, inside: { n: g.inside.length, rmse: r2(rmse(g.inside)) }, marginal: { n: g.marginal.length, rmse: r2(rmse(g.marginal)) }, outside: { n: g.outside.length, rmse: r2(rmse(g.outside)) } };
});
out.domain.sensitivity = sensitivity(D.calibration, D.global_test, L.DOMAINS().NeavePutirka2017.features, "P_Neave2017", (r) => ({ Liq: r.Liq, Cpx: r.Cpx }), (r) => ({ T_K: r.T_C + 273.15 }));
out.domainWang.sensitivity = sensitivity(D.wang_calibration, D.wang_test, L.DOMAINS().Wang2021.features, "P_Wang2021_eq1", (r) => ({ Cpx: r.Cpx }), () => ({}));
for (const [sens, ref] of [[out.domain.sensitivity, out.domain.global_test.groups], [out.domainWang.sensitivity, out.domainWang.test.groups]]) {
  const s5 = sens.find((x) => x.lambda === 0.05);
  for (const k of ["inside", "marginal", "outside"]) if (Math.abs(s5[k].n - ref[k].n) > 2) throw new Error(`sensitivity at 0.05 does not reproduce the shipped summary (${k}: ${s5[k].n} vs ${ref[k].n})`);
}

// ---- 2. Model choice: every Cpx–liquid thermometer × barometer pair on the independent global test data ----
// Masotta et al. (2013) equations are excluded: they are calibrated for alkaline differentiated magmas only.
const use = (e) => (e.system === "cpx_liq") && !e.id.includes("Mas2013") && e.src !== "Pending";
const Ts = L.EQUATIONS.filter((e) => e.kind === "T" && use(e)), Ps = L.EQUATIONS.filter((e) => e.kind === "P" && use(e));
const pairErr = {}, ensAll = { T: [], P: [] }, ensIn = { T: [], P: [] }, spreadT = [], spreadP = [];
let nUsed = 0, nHighP = 0, nFewPairs = 0;
for (const r of D.global_test) {
  if (r.P_kbar > 30) { nHighP++; continue; } // above the range of most of these barometers
  const smp = { Liq: r.Liq, Cpx: r.Cpx };
  let s; try { s = L.prepare(smp); } catch (e) { continue; }
  const sol = [];
  for (const t of Ts) for (const p of Ps) {
    let q; try { q = L.solvePT(t.id, p.id, s, { Pmin: -5, Pmax: 60 }); } catch (e) { q = { converged: false }; }
    if (!q.converged || !L.plausible(t.id, q.T_K) || !L.plausible(p.id, q.P_kbar)) continue;
    const k = `${t.id}+${p.id}`;
    (pairErr[k] = pairErr[k] || { T: [], P: [] }).T.push(q.T_K - 273.15 - r.T_C); pairErr[k].P.push(q.P_kbar - r.P_kbar);
    sol.push({ T: q.T_K - 273.15, P: q.P_kbar });
  }
  if (sol.length < 4) { nFewPairs++; continue; }
  nUsed++;
  const mT = median(sol.map((x) => x.T)), mP = median(sol.map((x) => x.P));
  ensAll.T.push(mT - r.T_C); ensAll.P.push(mP - r.P_kbar);
  const sd = (a) => { const m = a.reduce((p, q) => p + q, 0) / a.length; return Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / (a.length - 1)); };
  spreadT.push(sd(sol.map((x) => x.T))); spreadP.push(sd(sol.map((x) => x.P)));
  if (L.applicability("P_Neave2017", smp).status !== "outside") { ensIn.T.push(mT - r.T_C); ensIn.P.push(mP - r.P_kbar); }
}
const pairs = Object.entries(pairErr).filter(([, v]) => v.P.length > 0.8 * nUsed).map(([k, v]) => ({ pair: k, n: v.P.length, rmseT: r2(rmse(v.T)), rmseP: r2(rmse(v.P)) })).sort((a, b) => a.rmseP - b.rmseP);
out.ensemble = { nExperiments: nUsed, nTotal: D.global_test.length, nAbove30kbar: nHighP, nFewerThan4Pairs: nFewPairs, nThermometers: Ts.length, nBarometers: Ps.length,
  ensembleMedian: { rmseT: r2(rmse(ensAll.T)), rmseP: r2(rmse(ensAll.P)) },
  ensembleMedianNotOutsideDomain: { n: ensIn.P.length, rmseT: r2(rmse(ensIn.T)), rmseP: r2(rmse(ensIn.P)) },
  pairRange: { rmseP: [pairs[0].rmseP, pairs[pairs.length - 1].rmseP], rmseT: [Math.min(...pairs.map((p) => p.rmseT)), Math.max(...pairs.map((p) => p.rmseT))] },
  medianSpread: { T: r2(median(spreadT)), P: r2(median(spreadP)) }, pairs };

// ---- 3. Worked example: metapelite, garnet–biotite + GASP with Monte Carlo ----
const pelite = { Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, Cr2O3: 0.02, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5, Na2O: 0.03, K2O: 0.01 },
  Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, CaO: 0.08, Na2O: 0.25, K2O: 9.4 }, Pl: { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 } };
const det = L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", L.prepare(pelite), { Pmax: 30 });
const mc = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", pelite, { N: 2000, seed: 42, Pmax: 30 });
const mcCal = L.monteCarloPT("T_FerrySpear1978", "P_Koziol1988_GASP", pelite, { N: 2000, seed: 42, Pmax: 30, calibration: true });
out.pelite = { T_C: r2(det.T_K - 273.15), P_kbar: r2(det.P_kbar), sdT: r2(mc.T_C.sd), sdP: r2(mc.P_kbar.sd), rho: r2(mc.rho), sdT_cal: r2(mcCal.T_C.sd), sdP_cal: r2(mcCal.P_kbar.sd), rho_cal: r2(mcCal.rho),
  ellipse: mc.points.slice(0, 600).map((p) => [+(p.T_K - 273.15).toFixed(1), +p.P_kbar.toFixed(2)]) };

fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out));
const { points, ...short } = out.domain.global_test;
console.log(JSON.stringify({ domain: { cal: out.domain.calibration.groups, global: short.groups, thol: out.domain.tholeiite_test.groups }, wang: Object.fromEntries(Object.entries(out.domainWang).filter(([, v]) => v.groups).map(([k, v]) => [k, { P: v.groups, T: v.groupsT }])), ensemble: { ...out.ensemble, pairs: out.ensemble.pairs.length + " pairs; best " + JSON.stringify(out.ensemble.pairs[0]) }, pelite: { ...out.pelite, ellipse: undefined } }, null, 1));
