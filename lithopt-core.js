/**
 * LithoPT core engine v4.16.0
 * Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>
 *
 * Pure, DOM-free calculation library: stoichiometry, mineral components, thermobarometric
 * equations, coupled P–T solver, Monte Carlo propagation and model-choice ensembles.
 * Runs unchanged in browsers (window.LithoPT) and Node.js (module.exports).
 *
 * Every equation is implemented directly from its original publication (see each entry's
 * DOI or reference) and checked against the printed equation; no third-party thermobarometry
 * code or data is included. Molar masses are computed from IUPAC standard atomic weights.
 * Conventions: T in kelvin and P in kbar inside all equations; oxide inputs in wt%;
 * total iron reported as FeOt.
 * License: MIT
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LithoPT = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const VERSION = "4.16.0";
  const R = 8.314462618; // J mol⁻¹ K⁻¹ (CODATA 2018)
  const ln = Math.log, log10 = Math.log10;

  // ---------------------------------------------------------------------------
  // 1. Oxides. Molar masses from IUPAC (CIAAW 2021) conventional/standard atomic weights.
  // ---------------------------------------------------------------------------
  const ATOMIC_WEIGHT = { O: 15.999, Si: 28.085, Ti: 47.867, Al: 26.9815384, Cr: 51.9961, Fe: 55.845, Mn: 54.938043, Mg: 24.305, Ca: 40.078, Na: 22.98976928, K: 39.0983, P: 30.973761998, Ni: 58.6934 };
  const OXIDE_FORMULA = { SiO2: ["Si", 1, 2], TiO2: ["Ti", 1, 2], Al2O3: ["Al", 2, 3], Cr2O3: ["Cr", 2, 3], FeOt: ["Fe", 1, 1], MnO: ["Mn", 1, 1], MgO: ["Mg", 1, 1], CaO: ["Ca", 1, 1], Na2O: ["Na", 2, 1], K2O: ["K", 2, 1], P2O5: ["P", 2, 5], NiO: ["Ni", 1, 1] };
  const OX = {};
  for (const [o, [el, cat, ox]] of Object.entries(OXIDE_FORMULA)) OX[o] = { el, cat, ox, mw: cat * ATOMIC_WEIGHT[el] + ox * ATOMIC_WEIGHT.O };
  const MINERAL_OXIDES = ["SiO2", "TiO2", "Al2O3", "Cr2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"];
  const LIQUID_OXIDES = MINERAL_OXIDES.concat(["P2O5"]);

  const num = (v) => { const x = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(x) ? x : 0; };

  /** Moles of each cation per 100 g, and moles of oxygen. */
  function molar(comp, oxides) {
    const cat = {}; let oxygen = 0;
    for (const o of oxides) {
      const n = num(comp[o]) / OX[o].mw;
      cat[OX[o].el] = n * OX[o].cat;
      oxygen += n * OX[o].ox;
    }
    return { cat, oxygen };
  }
  /** Cations per formula unit on a basis of nOx oxygens. Returns {Si, Ti, …, sum}. */
  function cationsPerOxygen(comp, nOx, oxides = MINERAL_OXIDES) {
    const m = molar(comp, oxides);
    if (!(m.oxygen > 0)) throw new Error("Composition has no oxygen-bearing oxides");
    const out = { sum: 0 };
    for (const el in m.cat) { out[el] = (m.cat[el] * nOx) / m.oxygen; out.sum += out[el]; }
    return out;
  }
  /** Anhydrous cation fractions (cations sum to 1). */
  function cationFractions(comp, oxides = LIQUID_OXIDES) {
    const { cat } = molar(comp, oxides);
    const total = Object.values(cat).reduce((a, b) => a + b, 0);
    if (!(total > 0)) throw new Error("Composition is empty");
    for (const el in cat) cat[el] /= total;
    return cat;
  }
  /**
   * Droop (1987, Mineral. Mag. 51, 431–435) Fe3+ estimate. With S cations per X oxygens
   * (all Fe as Fe2+) and an ideal cation total T: F = 2X(1 − T/S); all cations are rescaled
   * by T/S and Fe2+ = Fe − F. No Fe3+ when S ≤ T.
   */
  function droopRecalc(comp, nOx, nCat) {
    const c = cationsPerOxygen(comp, nOx), S = c.sum;
    const scale = S > nCat ? nCat / S : 1, out = {};
    for (const k in c) if (k !== "sum") out[k] = c[k] * scale;
    out.Fe3 = S > nCat ? Math.min(out.Fe, 2 * nOx * (1 - nCat / S)) : 0;
    out.Fe2 = out.Fe - out.Fe3;
    out.sum = Math.min(S, nCat);
    return { cat: out, observedSum: S, rescaled: S > nCat };
  }

  // ---------------------------------------------------------------------------
  // 2. Mineral and melt components
  // ---------------------------------------------------------------------------
  function garnet(comp) { // 12 O
    const c = cationsPerOxygen(comp, 12), x = c.Fe + c.Mg + c.Ca + c.Mn, fmc = c.Fe + c.Mg + c.Ca;
    return {
      cat: c, XAlm: c.Fe / x, XPrp: c.Mg / x, XGrs: c.Ca / x, XSps: c.Mn / x,
      XCa_FMC: c.Ca / fmc, MgNo: c.Mg / (c.Mg + c.Fe), XAl: c.Al / (c.Al + c.Cr), XCr: c.Cr / (c.Al + c.Cr)
    };
  }
  function muscovite(comp) { return { cat: cationsPerOxygen(comp, 11) }; }
  function cordierite(comp) { const c = cationsPerOxygen(comp, 18); return { cat: c, XMg: c.Mg / (c.Mg + c.Fe) }; } // all Fe as Fe2+
  /** Chlorite, 14 O, all Fe as Fe2+, with the site scheme of Bourdelle et al. (2013, Table 4): tetrahedral T2 (2 sites), M2 + M3 (4), M1 + M4 (2). Vacancies: half of Al(VI) − Al(IV). */
  function chlorite(comp) {
    const c = cationsPerOxygen(comp, 14), Al_IV = 4 - c.Si, Al_VI = c.Al - Al_IV, vac = (Al_VI - Al_IV) / 2, XMg = c.Mg / (c.Mg + c.Fe), mg1 = (2 - Al_IV - vac) * XMg;
    return { cat: c, Al_IV, Al_VI, vac, XMg, SiT2: (2 - Al_IV) / 2, AlT2: Al_IV / 2, Al14: Al_IV / 2, V14: vac / 2, Mg14: mg1 / 2, Al23: vac / 2, Mg23: (c.Mg - mg1) / 4 };
  }
  function biotite(comp) { const c = cationsPerOxygen(comp, 22); return { cat: c, XMg: c.Mg / (c.Mg + c.Fe) }; }
  function pyroxene(comp) { // 6 O; tetrahedral Al fills Si to 2
    const c = cationsPerOxygen(comp, 6);
    c.Al_IV = Math.min(c.Al, Math.max(0, 2 - c.Si));
    c.Al_VI = c.Al - c.Al_IV;
    return c;
  }
  /** Clinopyroxene; optional Fe3+ by charge balance, Lindsley (1983, Am. Mineral. 68, 477–493). */
  function clinopyroxene(comp) {
    const c = pyroxene(comp);
    const Fe3 = Math.min(c.Fe, Math.max(0, c.Al_IV + c.Na + (c.K || 0) - c.Al_VI - c.Cr - 2 * c.Ti));
    return { cat: c, Fe3_Lindsley: Fe3, Fe2_Lindsley: c.Fe - Fe3, P: putirkaCpx(c) };
  }
  function orthopyroxene(comp) { const c = pyroxene(comp); return { cat: c, P: putirkaOpx(c) }; }
  function feldspar(comp) {
    const c = cationsPerOxygen(comp, 8), s = c.Ca + c.Na + c.K;
    return { cat: c, cf: cationFractions(comp, MINERAL_OXIDES), An: c.Ca / s, Ab: c.Na / s, Or: c.K / s };
  }
  function olivine(comp) { const c = cationsPerOxygen(comp, 4); return { cat: c, cf: cationFractions(comp, PUT_OX), Fo: c.Mg / (c.Mg + c.Fe) }; }

  // Putirka (2008, Rev. Mineral. Geochem. 69, 61–120) components. Table 1: melt (and olivine) cation fractions on an
  // anhydrous basis over nine oxides, total Fe as FeO, no P2O5 or Cr2O3; oxide mole fractions over the same oxides.
  const PUT_OX = ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O"];
  /** Table 3: clinopyroxene components from cations on 6 O (Al(IV) = 2 − Si is not limited, as in the table). */
  function putirkaCpx(c) {
    const AlIV = 2 - c.Si, AlVI = c.Al - AlIV;
    const Jd = Math.min(AlVI, c.Na);
    const CaTs = AlVI - Jd > 0 ? AlVI - Jd : 0;
    const CaTi = AlIV > CaTs ? (AlIV - CaTs) / 2 : 0;
    const CrCaTs = c.Cr / 2, DiHd = c.Ca - CaTi - CaTs - CrCaTs;
    return { AlIV, AlVI, Fe3: c.Na + AlIV - AlVI - 2 * c.Ti - c.Cr, Jd, CaTs, CaTi, CrCaTs, DiHd, EnFs: (c.Fe + c.Mg - DiHd) / 2 };
  }
  /** Table 2: orthopyroxene components from cations on 6 O; En and Di as defined with eq. 36. */
  function putirkaOpx(o) {
    const AlIV = 2 - o.Si, AlVI = o.Al - AlIV;
    const NaAlSi2O6 = Math.min(AlVI, o.Na), FmAl2SiO6 = AlVI - NaAlSi2O6 - o.Cr;
    const Fm2Si2O6 = (o.Fe + o.Mn + o.Mg - o.Ti - FmAl2SiO6 - o.Ca) / 2, m = o.Mg / (o.Mg + o.Fe + o.Mn);
    return { AlIV, AlVI, NaAlSi2O6, FmTiAlSiO6: o.Ti, CrAl2SiO6: o.Cr, FmAl2SiO6, CaFmSi2O6: o.Ca, Fm2Si2O6, En: Fm2Si2O6 * m, Di: o.Ca * m };
  }
  function spinel(comp) { // 4 O, 3 cations, Droop Fe3+
    const c = droopRecalc(comp, 4, 3).cat, r3 = c.Al + c.Cr + c.Fe3;
    const o = droopRecalc(oxideOnly(comp), 4, 3).cat, e = 1e-6; // X: (Mg + Mn), Cr, Ti and Fe3+ end members of the Fe–Ti oxide equations
    return { cat: c, CrNo: c.Cr / (c.Cr + c.Al), XFe2: c.Fe2 / (c.Fe2 + c.Mg), XFe3: c.Fe3 / r3, XAl: c.Al / r3, XUsp: o.Ti, Fe3: o.Fe3, Mg: o.Mg, Mn: o.Mn, X: [Math.max(e, o.Mg + o.Mn), Math.max(e, o.Cr / 2), Math.max(e, o.Ti), Math.min(o.Fe3 / 2, 1 - o.Cr / 2 - o.Ti - 4 * e)] }; // the rest, Al, must stay above zero
  }
  /** Si, Ca, Na and K in an oxide analysis come from its surroundings and are left out. */
  const oxideOnly = (c) => ({ TiO2: c.TiO2, Al2O3: c.Al2O3, Cr2O3: c.Cr2O3, FeOt: c.FeOt, MnO: c.MnO, MgO: c.MgO });
  function ilmenite(comp) { // 3 O, 2 cations, Droop Fe3+; X: Fe2+, Mg, Mn (ilmenite, geikielite, pyrophanite) and (Al + Cr)/2
    const c = droopRecalc(oxideOnly(comp), 3, 2).cat, e = 1e-6;
    return { cat: c, XIlm: c.Fe2 + c.Mg + c.Mn, Fe3: c.Fe3, Mg: c.Mg, Mn: c.Mn, X: [c.Fe2, Math.max(e, c.Mg), Math.max(e, c.Mn), Math.max(e, (c.Al + c.Cr) / 2)] };
  }
  function liquid(comp) {
    const p = cationFractions(comp, PUT_OX), mf = {};
    let n = 0;
    for (const o of PUT_OX) { mf[o] = num(comp[o]) / OX[o].mw; n += mf[o]; }
    for (const o of PUT_OX) mf[o] /= n;
    return {
      cf: cationFractions(comp, LIQUID_OXIDES), // all oxides, for zircon saturation
      p, mf, mfAll: (() => { const m = {}; let t = 0; for (const o of LIQUID_OXIDES) { m[o] = num(comp[o]) / OX[o].mw; t += m[o]; } for (const o in m) m[o] /= t; return m; })(),
      H2O: num(comp.H2O), MgNo: p.Mg / (p.Mg + p.Fe),
      CNM: p.Fe + p.Mn + p.Mg + p.Ca, NF: 3.5 * ln(1 - p.Al) + 7 * ln(1 - p.Ti) // Beattie (1993) terms, Putirka Table 1
    };
  }

  const MINERAL_BASIS = {
    Garnet: { nOx: 12, nCat: 8 }, Clinopyroxene: { nOx: 6, nCat: 4 }, Orthopyroxene: { nOx: 6, nCat: 4 },
    Olivine: { nOx: 4, nCat: 3 }, Spinel: { nOx: 4, nCat: 3 }, Ilmenite: { nOx: 3, nCat: 2 }, Plagioclase: { nOx: 8, nCat: 5 },
    "Alkali feldspar": { nOx: 8, nCat: 5 }, Biotite: { nOx: 22, nCat: null }, Muscovite: { nOx: 11, nCat: null }, Chlorite: { nOx: 14, nCat: null }, Cordierite: { nOx: 18, nCat: null }, Calcite: { nOx: 1, nCat: null }, Amphibole: { nOx: 23, nCat: null }
  };
  /** Structural formula; Droop Fe3+ only where the ideal cation total is fixed. */
  function structuralFormula(mineral, comp) {
    const b = MINERAL_BASIS[mineral];
    if (!b) throw new Error("Unknown mineral " + mineral);
    if (b.nCat) { const r = droopRecalc(comp, b.nOx, b.nCat); return { basis: b, cat: r.cat, observedSum: r.observedSum, fe3Method: "Droop (1987)" }; }
    const c = cationsPerOxygen(comp, b.nOx);
    return { basis: b, cat: Object.assign({}, c, { Fe2: c.Fe, Fe3: 0 }), observedSum: c.sum, fe3Method: "none (all Fe as Fe2+)" };
  }

  // ---------------------------------------------------------------------------
  // 3. Equation registry
  //    kind "T" returns K (needs P, kbar); "P" returns kbar (needs T, K); "fO2" returns ΔFMQ (needs T, P).
  //    Papers that print T in °C with −273 are reproduced exactly (+0.15 K).
  // ---------------------------------------------------------------------------
  const SYSTEMS = {
    grt_bt: { name: "Garnet–biotite (metapelite)", phases: ["Grt", "Bt"] },
    grt_crd: { name: "Garnet–cordierite (metapelite, granulite)", phases: ["Grt", "Crd"] },
    grt_cpx: { name: "Garnet–clinopyroxene", phases: ["Grt", "Cpx"] },
    grt_opx: { name: "Garnet–orthopyroxene", phases: ["Grt", "Opx"] },
    gasp: { name: "GASP (garnet–Al2SiO5–plagioclase–quartz)", phases: ["Grt", "Pl"] },
    grt_bt_pl: { name: "Garnet–biotite–plagioclase–quartz (metapelite)", phases: ["Grt", "Bt", "Pl"] },
    grt_ms: { name: "Garnet–muscovite (metapelite without biotite)", phases: ["Grt", "Ms"] },
    grt_ms_pl: { name: "Garnet–muscovite–plagioclase–quartz (metapelite)", phases: ["Grt", "Ms", "Pl"] },
    bt_ms: { name: "Biotite–muscovite–Al2SiO5–quartz (metapelite)", phases: ["Bt", "Ms"] },
    bt_only: { name: "Biotite-only (metapelite: Ti)", phases: ["Bt"] },
    ms_only: { name: "Muscovite-only (metapelite: Ti)", phases: ["Ms"] },
    chl_qz: { name: "Chlorite–quartz (diagenetic, hydrothermal and low-grade rocks)", phases: ["Chl"] },
    cal_dol: { name: "Calcite with dolomite (marble, carbonatite)", phases: ["Cal"] },
    grt_opx_pl: { name: "Garnet–orthopyroxene–plagioclase–quartz (granulite)", phases: ["Grt", "Opx", "Pl"] },
    grt_cpx_pl: { name: "Garnet–clinopyroxene–plagioclase–quartz (granulite)", phases: ["Grt", "Cpx", "Pl"] },
    grt_amp_pl: { name: "Garnet–hornblende–plagioclase–quartz (garnet amphibolite)", phases: ["Grt", "Amp", "Pl"] },
    two_px: { name: "Two-pyroxene", phases: ["Cpx", "Opx"] },
    ol_sp: { name: "Olivine–spinel (chromite)", phases: ["Ol", "Sp"] },
    fe_ti: { name: "Magnetite–ilmenite (Fe–Ti oxides)", phases: ["Sp", "Ilm"] },
    mt_liq: { name: "Magnetite–liquid", phases: ["Sp", "Liq"] },
    trace: { name: "Zircon, rutile, titanite, quartz, graphite (trace elements, Raman)", phases: ["Trace"] },
    liq_only: { name: "Liquid-only (saturation thermometry)", phases: ["Liq"] },
    cpx_liq: { name: "Clinopyroxene–liquid", phases: ["Cpx", "Liq"] },
    cpx_only: { name: "Clinopyroxene-only", phases: ["Cpx"] },
    opx_liq: { name: "Orthopyroxene–liquid", phases: ["Opx", "Liq"] },
    opx_only: { name: "Orthopyroxene-only", phases: ["Opx"] },
    ol_liq: { name: "Olivine–liquid", phases: ["Ol", "Liq"] },
    plag_liq: { name: "Plagioclase–liquid", phases: ["Pl", "Liq"] },
    kfs_liq: { name: "Alkali feldspar–liquid", phases: ["Kfs", "Liq"] },
    two_fsp: { name: "Two-feldspar", phases: ["Pl", "Kfs"] },
    amp_only: { name: "Amphibole-only", phases: ["Amp"] },
    amp_liq: { name: "Amphibole–liquid", phases: ["Amp", "Liq"] },
    amp_plag: { name: "Amphibole–plagioclase", phases: ["Amp", "Pl"] },
    grt_only: { name: "Garnet-only (mantle xenocrysts: Ni)", phases: ["Grt"] }
  };
  /** Calcic amphibole on 13 cations, Si + Ti + Al + Cr + Fe + Mn + Mg = 13 (Leake et al., 1997), as used by Ridolfi & Renzulli (2012). */
  function amphibole(comp) {
    const { cat } = molar(comp, MINERAL_OXIDES);
    const s = cat.Si + cat.Ti + cat.Al + cat.Cr + cat.Fe + cat.Mn + cat.Mg;
    if (!(s > 0)) throw new Error("Composition is empty");
    const c13 = {};
    for (const el in cat) c13[el] = (13 * cat[el]) / s;
    c13.sum = 13 + c13.Ca + c13.Na + c13.K;
    return { c13, c23: cationsPerOxygen(comp, 23), MgNo: cat.Mg / (cat.Mg + cat.Fe) };
  }
  /** Calcite (Ca,Mg,Fe)CO3: mole fractions of the three carbonates; cations on 1 oxygen, CO2 left out. */
  function calcite(comp) { const c = cationsPerOxygen(comp, 1), z = c.Ca + c.Mg + c.Fe; return { cat: c, XMg: c.Mg / z, XFe: c.Fe / z, XMn: c.Mn / c.sum }; }
  const PHASE_MODEL = {
    Grt: garnet, Bt: biotite, Ms: muscovite, Chl: chlorite, Crd: cordierite, Cal: calcite, Cpx: clinopyroxene, Opx: orthopyroxene, Pl: feldspar, Kfs: feldspar, Ol: olivine, Sp: spinel, Ilm: ilmenite, Liq: liquid, Amp: amphibole,
    Trace: (t) => Object.assign({}, t)
  };

  // helpers shared by several equations
  const pos = (x) => (x > 0 ? x : NaN);
  const liqWt = (s, o) => num(s.raw.Liq[o]);
  function kdGrtCpx(s) { // (Fe/Mg)Grt / (Fe2+/Mg)Cpx
    const fe = s.cpxFe2 === "lindsley" ? s.Cpx.Fe2_Lindsley : s.Cpx.cat.Fe;
    return (s.Grt.cat.Fe / s.Grt.cat.Mg) / (fe / s.Cpx.cat.Mg);
  }
  /** GASP: 3 An = Grs + 2 Al2SiO5 + Qz; ΔG°(J, T in °C) + RT ln K + ΔV·P = 0 with ΔV < 0. */
  function gaspP(s, T, opt, dG0, dV) {
    const gG = (opt && opt.gammaGrs) || 1, at = (gA) => (dG0(T - 273.15) + R * T * ln((gG * s.Grt.XGrs) ** 3 / (gA * s.Pl.An) ** 3)) / dV / 1000;
    if (opt && opt.gammaAn) return at(opt.gammaAn);
    let P = 6; for (let i = 0; i < 12; i++) P = at(gammaAn(s.Pl, T, P)); // P enters only through small excess volumes
    return P;
  }
  // ---- Fe–Ti oxides: Ghiorso & Evans (2008) ----------------------------------------------------
  // Exchange Fe2O3 + Fe2TiO4 = FeTiO3 + Fe3O4 gives T, 6 Fe2O3 = 4 Fe3O4 + O2 gives fO2. Spinel: Sack & Ghiorso (1991, Am. Mineral. 76, 827–847; Mn counted as Mg);
  // rhombohedral oxide: Ghiorso & Evans (2008), Table 2, "super-system"; end members: Berman (1988), ulvöspinel their eq. 138; O2: NIST-JANAF (Chase, 1998). kJ, K, 1 bar.
  // Both minerals are at their equilibrium cation order at every T, found by minimising G with analytic derivatives.
  const feti = (() => {
    const Rk = R / 1000;
  /** Damped Newton minimiser over ordering variables; f(q) returns [G, gradient, Hessian] or null outside the feasible region. */
  function order(f,q){
    let c=f(q); if(!c)return null;
    for(let it=0;it<100;it++){
      const [G,g,H]=c,n=q.length; let lam=0,d=null;
      for(let k=0;k<30;k++){ // shift the Hessian until it is positive definite (Cholesky)
        const L=H.map((r,i)=>r.map((v,j)=>v+(i===j?lam*(1+Math.abs(H[i][i])):0))); let ok=true;
        for(let i=0;i<n&&ok;i++)for(let j=0;j<=i;j++){let s=L[i][j];for(let m=0;m<j;m++)s-=L[i][m]*L[j][m];if(i===j){if(!(s>0)){ok=false;break;}L[i][i]=Math.sqrt(s);}else L[i][j]=s/L[j][j];}
        if(ok){d=g.map(v=>-v);for(let i=0;i<n;i++){for(let m=0;m<i;m++)d[i]-=L[i][m]*d[m];d[i]/=L[i][i];}for(let i=n-1;i>=0;i--){for(let m=i+1;m<n;m++)d[i]-=L[m][i]*d[m];d[i]/=L[i][i];}break;}
        lam=lam?lam*4:1e-3;}
      if(!d)return null;
      let k=1,nx=null; for(let m=0;m<60;m++,k/=2){const p=q.map((v,i)=>v+k*d[i]),r=f(p);if(r&&r[0]<=G+1e-12){nx=r;q=p;break;}}
      if(!nx)break; c=nx; if(Math.max(...d.map(Math.abs))<1e-10)break;}
    return {q,G:c[0]};}
  const SP={W11:18.828,W22:15.062,W55:0,d11:-36.401,d55:26.150,G24:27.405,G25:33.681,GEX:-15.062,GX:10.042,Wo:8.368,Wt:8.368,W13:47.279,W14:87.027,W15:41.840,W15p:48.953,W1p3:24.686,W1p4:51.882,W1p5:60.250,W1p5p:29.288,W23:40.585,W24:52.718,W25p:64.015,W2p4:45.606,W2p5:60.250,W34:41.840,W34m:43.514,W35:41.840,W35p:0,W45:25.104,W45p:8.368,W45pm:7.531};
  function spModel(p){const {W11,W22,W55,d11,d55,G24,G25,GEX,GX,Wo,Wt,W14,W15,W15p,W1p4,W1p5,W1p5p,W24,W25p,W2p4,W2p5,W45,W45p,W45pm,W13,W1p3,W23,W34,W34m,W35,W35p}=p;
    // v = [X2, X3, X4, X5, s1, s2, s4]
    const L=[(Wo+W24-W14+G24)/2+(GX+GEX)/4,W13,W14,W15,(W24-W14-Wo+G24)/2+(GX+GEX)/4,W11+d11,W15p-W15+d55];
    const Q=[[0,0,-(Wt+Wo+GX)/4],[1,1,-W13],[2,2,-W14],[3,3,-W15],[4,4,-(Wt+Wo-GX)/4],[5,5,-W11],[6,6,-W55],
     [0,1,(Wt-Wo+W13-W23-GEX)/2+W34m-W34+G24],[0,2,(Wt+W14-W24+G24)/2+(GX-GEX)/4],[0,3,(W2p5-W1p5+W11-W22)/2+G25],
     [0,4,(Wo-Wt)/2],[0,5,(Wt-Wo+W11-W22-GEX)/2+W2p4-W1p4+G24],[0,6,(Wt-Wo+W1p5-W2p5+W15p-W25p+W22-W11-GEX)/2+W45pm-W45p+G24-G25],
     [1,2,W34-W13-W14],[1,3,W35-W13-W15],[1,4,(Wt+Wo+W13-W23-GX)/2],[1,5,W1p3-W13-W11],[1,6,W35p-W35+W15-W15p],[2,3,W45-W14-W15],
     [2,4,(Wt+W14-W24-G24)/2+(GEX-GX)/4],[2,5,W1p4-W14-W11],[2,6,W45p-W45+W15-W15p],[3,4,(W2p5-W1p5+W11-W22)/2],[3,5,W1p5-W15-W11],[3,6,W15-W15p+W55],
     [4,5,(Wt+Wo+W11-W22-GX)/2],[4,6,(Wt+Wo+W15p-W25p+W1p5-W2p5+W22-W11-GX)/2],[5,6,W15-W15p+W1p5p-W1p5]];
    const h=.5,q=.25; // site fractions (Table 1): [sites per formula, constant, coefficients of v]
    const S=[[1,0,[h,0,0,0,h,0,0]],[1,0,[-h,1,1,0,-h,1,1]],[1,0,[0,0,0,1,0,0,-1]],[1,1,[0,-1,-1,-1,0,-1,0]],[2,0,[0,1,0,0,0,0,0]],[2,0,[q,0,0,0,-q,0,0]],
     [2,h,[-q,-h,0,0,q,-h,-h]],[2,0,[0,0,0,h,0,0,h]],[2,h,[0,-h,-h,-h,0,h,0]],[2,0,[0,0,h,0,0,0,0]]];
    return (T,v)=>{let G=0;const g=L.slice(),H=[0,1,2].map(()=>[0,0,0]);for(let i=0;i<7;i++)G+=L[i]*v[i];
      for(const [i,j,w] of Q){G+=w*v[i]*v[j];g[i]+=w*v[j];g[j]+=w*v[i];if(i>3){H[i-4][j-4]+=w;H[j-4][i-4]+=w;}}
      for(const [n,b,a] of S){let x=b;for(let i=0;i<7;i++)x+=a[i]*v[i];if(!(x>0))return null;const r=n*Rk*T,l=ln(x);G+=r*x*l;for(let i=0;i<7;i++)if(a[i])g[i]+=r*a[i]*(l+1);for(let i=4;i<7;i++)if(a[i])for(let j=4;j<7;j++)H[i-4][j-4]+=r*a[i]*a[j]/x;}
      return [G,g,H];};}
  const RH={W:22.536,dW:-5.627,Wii:69.908,d2:12.756,Whii:-0.833,Whc:69,a:0.073021,c:[[2.6,88.1],[2.2,30.244],[2.6,2.6]]}; // c: Il-Gk, Il-Py, Gk-Py [W, W^T]
  const rhModel=(M)=>(T,v)=>{ // v = [X Il, Y Gk, Z Py, C Cr, s, t, u]
    const C=v[3],n=v[0]+v[1]+v[2],h=1-n-C,o=v[4]+v[5]+v[6],r=Rk*T,k=M.dW/2+M.Whii/4,g=[0,0,0,0,0,0,0],H=[0,1,2].map(()=>[0,0,0]);if(!(h>0&&C>0))return null;
    let G=M.Whc*h*C,gh=M.Whc*C,b=1-M.a;g[3]=M.Whc*h;
    G+=2*b*r*(h*ln(h)+C*ln(C));gh+=2*b*r*(ln(h)+1);g[3]+=2*b*r*(ln(C)+1);
    for(let i=0;i<3;i++){const p=v[i],q=v[4+i],B=M.Wii/4+h*k-C*M.dW/2,e=p*p-q*q;if(!(p>Math.abs(q)))return null;
      G+=(M.W+(h-p)*M.dW)*h*p+(M.W+(p-C)*M.dW)*p*C+B*e+M.d2/4*e*q*q;
      g[i]+=(M.W+(h-2*p)*M.dW)*h+(M.W+(2*p-C)*M.dW)*C+2*p*B+M.d2/2*p*q*q;g[4+i]+=-2*q*B+M.d2/2*q*(p*p-2*q*q);
      gh+=(M.W+(2*h-p)*M.dW)*p+k*e;g[3]+=(M.W+(p-2*C)*M.dW)*p-M.dW/2*e;H[i][i]+=-2*B+M.d2/2*(p*p-6*q*q);}
    [[0,1],[0,2],[1,2]].forEach(([i,j],m)=>{const [w,z]=M.c[m],A=(w+z)/2,D=(w-z)/2;G+=A*v[i]*v[j]+D*v[4+i]*v[4+j];g[i]+=A*v[j];g[j]+=A*v[i];g[4+i]+=D*v[5+j-1];g[4+j]+=D*v[4+i];H[i][j]+=D;H[j][i]+=D;});
    for(let i=0;i<4;i++){const p=i<3?v[i]:n,q=i<3?v[4+i]:o,a=(p+q)/2,d=(p-q)/2;if(!(a>0&&d>0))return null;const la=ln(a),ld=ln(d),lp=ln(p/2);
      G+=r*(a*la+d*ld-M.a*p*lp);const gp=r*((la+ld)/2+1-M.a*(lp+1)),gq=r*(la-ld)/2,hq=r*(1/a+1/d)/4;
      for(let j=0;j<3;j++)if(i===3||i===j){g[j]+=gp;g[4+j]+=gq;for(let m=0;m<3;m++)if(i===3||m===i)H[j][m]+=hq;}}
    for(let i=0;i<4;i++)g[i]-=gh;
    return [G,g,H];};
    const spF = spModel(SP), rhF = rhModel(RH);
    /** Equilibrium order, then G and its composition derivatives. */
    function eq(f, T, x, starts) {
      let best = null; const F = (q) => { const r = f(T, x.concat(q)); return r && [r[0], r[1].slice(4), r[2]]; };
      for (const s of starts) { const r = order(F, s); if (r && (!best || r.G < best.G - 1e-9)) best = r; }
      if (!best) return null; const r = f(T, x.concat(best.q)); return { G: r[0], g: r[1], q: best.q };
    }
    const spEq = (T, x, q) => { if (q) return eq(spF, T, x, [q]); const al = 1 - x[1] - x[2] - x[3]; return eq(spF, T, x, [[0, 0.3 * al, 0], [0, 0.6 * al, 0.5 * x[3] * Math.min(1, (1 - x[1]) / (x[3] + al))]]); };
    // the second start leaves the disordered state, a saddle point below the ordering temperature
    const rhEq = (T, x, q) => eq(rhF, T, x, [q || x.slice(0, 3).map((v) => 0.97 * v), x.slice(0, 3).map((v) => 0.2 * v)]);
    /** ∫Cp dT and ∫Cp/T dT for Cp = Σ c·T^n. */
    const cpInt = (terms, a, b) => terms.reduce((m, [c, n]) => [m[0] + (n === -1 ? c * ln(b / a) : c * (b ** (n + 1) - a ** (n + 1)) / (n + 1)), m[1] + (n === 0 ? c * ln(b / a) : c * (b ** n - a ** n) / n)], [0, 0]);
    /** G (kJ) from H298 (kJ), S298 and Cp of Berman (1988); lam: [T of transition, l1·100, l2·10⁵, ΔH of transition (J)]. */
    function gibbs(H, S, k, lam, T) {
      const base = cpInt([[k[0], 0], [k[1] * 100, -0.5], [k[2] * 1e5, -2], [k[3] * 1e7, -3]], 298.15, T), top = Math.min(T, lam[0]), l1 = lam[1] * 1e-2, l2 = lam[2] * 1e-5;
      const l = cpInt([[l1 * l1, 1], [2 * l1 * l2, 2], [l2 * l2, 3]], 298.15, top), past = T > lam[0] ? lam[3] : 0;
      return H + (base[0] + l[0] + past) / 1000 - T * (S + base[1] + l[1] + past / lam[0]) / 1000;
    }
    const g0 = (T) => ({
      hm: gibbs(-825.627, 87.437, [146.86, 0, -55.768, 52.563], [955, -7.403, 27.921, 1287], T), il: gibbs(-1231.947, 108.628, [150, -4.416, -33.237, 34.815], [1e9, 0, 0, 0], T),
      us: gibbs(-1488.5, 173.921, [249.63, -18.174, 0, -5.453], [1e9, -3.9452, 7.54197, 0], T),
      mt: gibbs(-1117.403, 146.114, [207.93, 0, -72.433, 66.436], [848, -19.502, 61.037, 1565], T) - spEq(T, [1e-9, 1e-9, 1e-9, 1 - 4e-9]).G }); // pure magnetite at its own cation order
    function o2(T) {
      const t = T / 1000, [a, b, c, d, e, f, g] = T < 700 ? [31.32234, -20.23531, 57.86644, -36.50624, -0.007374, -8.903471, 246.7945] : [30.03235, 8.772972, -3.988133, 0.788313, -0.741599, -11.32468, 236.1663];
      return a * t + b * t * t / 2 + c * t ** 3 / 3 + d * t ** 4 / 4 - e / t + f - t * (a * ln(t) + b * t + c * t * t / 2 + d * t ** 3 / 3 - e / 2 / t / t + g);
    }
    const g0s = new Map(); // end members on the fixed temperature grid of temperature()
    const ends = (T) => { if (T % 50) return g0(T); let v = g0s.get(T); if (!v) g0s.set(T, v = g0(T)); return v; };
    /** { ex: Gibbs energy of the exchange (kJ, zero at equilibrium), lf: log10 fO2 }, or null outside the composition space. */
    function at(s, T, near) { // near: result at a temperature close by, whose cation order is the starting point
      const x = s.Sp.X, y = s.Ilm.X, a = spEq(T, x, near && near.a), b = rhEq(T, y, near && near.b); if (!a || !b) return null;
      const g = ends(T), A = a.G - x.reduce((m, v, i) => m + v * a.g[i], 0), B = b.G - y.reduce((m, v, i) => m + v * b.g[i], 0);
      const mt = g.mt + A + a.g[3], us = g.us + A + a.g[2], hm = g.hm + B, il = g.il + B + b.g[0];
      return { ex: il + mt - hm - us - 2.039 - T * -1.248e-3, lf: (6 * hm - 4 * mt - o2(T)) / (Rk * T * Math.LN10), a: a.q, b: b.q };
    }
    const cache = new WeakMap();
    /** T (K) between 500 and 1400 °C at which the exchange is at equilibrium; independent of pressure. */
    function temperature(s) {
      const c = cache.get(s.Ilm); if (c && c.Sp === s.Sp) return c.T;
      let r = null; const f = (T, near) => { r = at(s, T, near); return r ? r.ex : NaN; };
      let T = NaN, a = 1100, fa = f(a); const step = fa < 0 ? 100 : -100; // likelier side first, then the other
      for (const d of [step, -step]) {
        let u = a, fu = fa;
        for (let v = a + d; v >= 750 && v <= 1700 && !(T > 0); v += d) {
          const fv = f(v);
          if (fu * fv <= 0) { // regula falsi (Illinois)
            let p = u, fp = fu, q = v, fq = fv, m = p, side = 0;
            for (let i = 0; i < 40; i++) { m = (p * fq - q * fp) / (fq - fp); const fm = f(m, r); if (!(Math.abs(fm) > 1e-4)) break; // 0.0001 kJ is about 0.002 °C
              if (fm * fq > 0) { q = m; fq = fm; if (side === 1) fp /= 2; side = 1; } else { p = m; fp = fm; if (side === -1) fq /= 2; side = -1; } }
            T = m;
          }
          u = v; fu = fv;
        }
        if (T > 0) break;
      }
      if (T > 1673.15) T = NaN;
      cache.set(s.Ilm, { Sp: s.Sp, T }); return T;
    }
    return { at, temperature };
  })();
  // ---- Ternary feldspars, Fuhrman & Lindsley (1988): W = W_H − T·W_S + P·W_V (J, K, bar) for OrAb, AbOr, OrAn, AnOr, AbAn, AnAb, OrAbAn.
  // Their Table 1 prints W_H(AnOr) = 52468 and W_H(OrAn) = 47396; only the reverse assignment returns the temperatures of their Tables 3 and 4 (test/evidence.test.js).
  const FSP_W = [[27320, 10.3, 0.394], [18810, 10.3, 0.394], [52468, 0, 0], [47396, 0, -0.12], [28226, 0, 0], [8471, 0, 0], [8700, 0, -1.094]];
  /** Elkins & Grove (1990), Table 4: same equations with single-site ideal mixing. */
  const FSP_EG = [[27320, 10.3, 0.3264], [18810, 10.3, 0.4602], [40317, 0, 0], [38974, 0, -0.1037], [7924, 0, 0], [0, 0, 0], [12545, 0, -1.095]];
  /** For Ab, Or, An: [ln ideal activity (F&L: Al avoidance), and H, S, V parts of RT ln γ]: partial molar quantities (∂G/∂X_i − 2G) of the cubic excess energy, their eq. 6. */
  function fspMix({ Ab: a, Or: o, An: n }, W = FSP_W) {
    const G = [o * a * (a + n / 2), o * a * (o + n / 2), o * n * (n + a / 2), o * n * (o + a / 2), a * n * (n + o / 2), a * n * (a + o / 2), a * o * n];
    const D = [[o * (2 * a + n / 2), o * (o + n / 2), o * n / 2, o * n / 2, n * (n + o / 2), n * (2 * a + o / 2), o * n],
      [a * (a + n / 2), a * (2 * o + n / 2), n * (n + a / 2), n * (2 * o + a / 2), a * n / 2, a * n / 2, a * n],
      [o * a / 2, o * a / 2, o * (2 * n + a / 2), o * (o + a / 2), a * (2 * n + o / 2), a * (a + o / 2), a * o]];
    const id = W === FSP_EG ? [ln(a), ln(o), ln(n)] : [ln(a * (1 - n * n)), ln(o * (1 - n * n)), ln((n * (1 + n) ** 2) / 4)];
    return D.map((d, i) => [id[i], ...[0, 1, 2].map((q) => W.reduce((m, w, k) => m + w[q] * (d[k] - 2 * G[k]), 0))]);
  }
  /** Activity coefficient a_An/X_An of anorthite in feldspar. T in K, P in kbar. */
  function gammaAn(pl, T, P) { const [, h, s, v] = fspMix(pl)[2]; return (1 + pl.An) ** 2 / 4 * Math.exp((h - T * s + 1000 * P * v) / (R * T)); }
  /** T (K) from Ab, Or and An exchange between two feldspars. As in the authors' program, both compositions may move by up to 2 mol% (steps of
   *  0.5, one component held) and the most concordant set is returned; analysed compositions alone rarely give three similar temperatures. */
  const fspCache = new Map([[FSP_W, new WeakMap()], [FSP_EG, new WeakMap()]]), FSP_STEPS = [[0, 0, 0]];
  for (let r = 1; r <= 4; r++) for (const [x, y, z] of [[1, -1, 0], [-1, 1, 0], [1, 0, -1], [-1, 0, 1], [0, 1, -1], [0, -1, 1]]) FSP_STEPS.push([x * r * 0.005, y * r * 0.005, z * r * 0.005]);
  function feldsparT(s, P, W = FSP_W) {
    const near = (f) => { const m = fspCache.get(W); let c = m.get(f); if (!c) m.set(f, c = FSP_STEPS.map(([x, y, z]) => ({ Ab: f.Ab + x, Or: f.Or + y, An: f.An + z })).filter((q) => q.Ab > 0 && q.Or > 0 && q.An > 0).map((q) => fspMix(q, W))); return c; };
    const p = 1000 * P, pls = near(s.Pl); let best = null, least = Infinity;
    const temp = (a, b) => (b[1] - a[1] + p * (b[3] - a[3])) / (R * (a[0] - b[0]) + b[2] - a[2]), ok = (x) => x > 0 && x < 3273;
    for (const af of near(s.Kfs)) for (const pl of pls) {
      const x = temp(af[0], pl[0]), y = temp(af[1], pl[1]), z = temp(af[2], pl[2]), spread = Math.max(x, y, z) - Math.min(x, y, z);
      if (spread < least && ok(x) && ok(y) && ok(z)) { least = spread; best = [x, y, z]; }
    }
    return best && { Ab: best[0], Or: best[1], An: best[2], spread: least };
  }
  /** Ferry & Spear (1978): no correction needed up to ~0.15 (Al(VI) + Ti)/(Al(VI) + Ti + Fe + Mg) in biotite. */
  const btAlTi = (s) => { const c = s.Bt.cat, a = Math.max(0, c.Al - Math.max(0, 8 - c.Si)) + c.Ti, x = a / (a + c.Fe + c.Mg); return x > 0.155 ? `biotite (Al(VI) + Ti) share ${x.toFixed(2)}: above the 0.15 up to which Ferry & Spear (1978) expect no correction` : null; };
  /** GASP pressures are erroneous for Ca-poor garnet or plagioclase: limits used by Wu (2017, 10.1111/jmg.12264) after Todd (1998) and Holdaway (2001). */
  const gaspLimit = (s) => (s.Grt.XGrs < 0.03 ? `garnet X(Grs) ${s.Grt.XGrs.toFixed(3)}: below 0.03, GASP pressures are unreliable` : s.Pl.An < 0.17 ? `plagioclase X(An) ${s.Pl.An.toFixed(2)}: below 0.17, GASP pressures are unreliable` : null);
  /** Text when a value of [name, x, lo, hi] lies outside the calibration range [lo, hi], else null. */
  const outOf = (rows) => { const r = rows.find(([, x, lo, hi]) => x < lo || x > hi); return r ? `${r[0]} ${r[1].toFixed(2)}: outside the calibration data (${r[2] === -Infinity ? "≤ " + r[3] : r[3] === Infinity ? "≥ " + r[2] : r[2] + "–" + r[3]})` : null; };
  /**
   * ln activities of Newton & Perkins (1982): garnet as a Ca–Mg–Fe solution with W(CaMg) only; anorthite after Newton et al. (1980), with the constants of Eckert et al. (1991).
   * Their eq. 7 is printed without the factor (1 − X_An)² of Newton & Perkins, eq. 9; without it pure anorthite would have an activity of 278 at 750 °C instead of 1.
   */
  function npActivity(s, T) {
    const g = s.Grt.cat, n = g.Ca + g.Mg + g.Fe, C = g.Ca / n, M = g.Mg / n, F = g.Fe / n, w = (13807 - 6.3 * T) / (R * T), x = s.Pl.An;
    return { Ca: ln(C) + w * (M * M + M * F), Mg: ln(M) + w * (C * C + C * F), An: ln(x * (1 + x) ** 2 / 4) + (1 - x) ** 2 * (1032 + 4726 * x) / T };
  }
  /** RT ln γ of Fe, Mg, Ca and Mn (12 O) in garnet as [H, S, V], G = H − T·S + P·V (J, K, bar): the average model of Holdaway (2000), as printed by Wu et al. (2004), eqs A1–A9.
   *  GRT_W: [i, j, coefficient of Xj² for i, coefficient of Xi² for j]; GRT_C: ternary Fe–Mg–Ca term beyond the binaries (their 31326.5 J against half the sum of the six binary parameters). */
  const GRT_W = [[0, 1, [-5672, -5.993, -0.034], [11622, 5.503, 0.05]], [0, 2, [19932, 9.67, 0.135], [-1304, -0.337, 0.04]], [2, 1, [66114, 18.983, 0.068], [25759, 12.873, 0.14]],
    [3, 1, [41249, 23.01, 0.038], [41249, 23.01, 0.038]], [0, 3, [1617, 0, 0.024], [1617, 0, 0.024]], [2, 3, [1425, 0, 0.065], [1425, 0, 0.065]]], GRT_C = [-26899, -10.777, -0.251];
  function garnetExcess(x) {
    return [0, 1, 2].map((q) => {
      const c = GRT_C[q], [f, m, k] = x, d = [c * m * k, c * f * k, c * f * m, 0]; let g = c * f * m * k;
      for (const [i, j, A, E] of GRT_W) {
        const X = x[i], Y = x[j], a = A[q], e = E[q], w = a * (1 + Y - X) / 2 + e * (1 + X - Y) / 2; // the third components count half to each side
        g += X * Y * w; d[i] += Y * w + X * Y * (e - a) / 2; d[j] += X * w + X * Y * (a - e) / 2;
      }
      const sum = x.reduce((t, X, i) => t + X * d[i], 0);
      return d.map((v) => g + v - sum);
    });
  }
  /** Garnet X(Fe, Mg, Ca, Mn) and biotite X(Fe, Mg, Al(VI), Ti) with the ferric iron assumed by Holdaway (2000): 3 % of Fe in garnet, 11.6 % in biotite. */
  function holdawaySites(s) {
    return { g: garnetSites(s), b: biotiteSites(s) };
  }
  const garnetSites = (s) => { const c = s.Grt.cat; return shares([0.97 * c.Fe, c.Mg, c.Ca, c.Mn]); };
  const shares = (a) => { const z = a.reduce((p, v) => p + v, 0); return a.map((v) => v / z); };
  const biotiteSites = (s) => { const b = s.Bt.cat; return shares([0.884 * b.Fe, b.Mg, Math.max(0, b.Al - Math.max(0, 8 - b.Si)), b.Ti]); };
  /** Biotite–muscovite barometer, Wu (2020) eqs 6–8 (bar, K): annite + 3 rutile + Al2SiO5 = 3 ilmenite + quartz + muscovite. */
  function btMs(s, T, [a, b, c, d, e, g]) {
    const [F, M, A, Ti] = biotiteSites(s), t = s.Bt.cat, m = s.Ms.cat, q = 1 - F, bSi = t.Si / 2;
    const lnK = ln(m.K * ((m.Si + m.Al - 4) / 2) ** 2 * (4 - m.Si) * m.Si ** 3) - ln(t.K / 2 * F ** 3 * (4 - bSi) * bSi ** 3);
    return (a + b * T + (A + Ti) * (c * A + d * Ti) + e * A * Ti + g * (T * (-8.314 * lnK - q * (3.68 * M + 238.585 * A + 370.39 * Ti)) + q * (5333 * M + 209850 * A + 310990 * Ti))) / 1000;
  }
  /** Garnet–biotite–plagioclase–quartz barometer, Wu et al. (2004) eq. 16 (Mg) or 17 (Fe). P (bar) enters the right side through small excess volumes. */
  function gbpq(s, T, fe) {
    const { g, b: [F, M, A, Ti] } = holdawaySites(s), [h, S, v] = garnetExcess(g), k = fe ? 0 : 1, ex = (q) => q[k] + 2 * q[2], pl = s.Pl;
    // ln K without the plagioclase excess term, which gammaAn (Fuhrman & Lindsley, 1988, the same model) supplies: a_An = γ X_An, with X(1 + X)²/4 in γ
    const lnK = 3 * ln(fe ? F : M) - 3 * ln(g[k]) - 6 * ln(g[2]) - 3 * ln(27 / 4 * A);
    const lin = fe ? -19871 + 30.75 * T + 66622.5 * (F - A) + 1363.1 * M - 74704.2 * Ti + 0.081 * T * (-840.9 * F + 52.2 * M + 840.9 * A + 1111.2 * Ti)
      : -24450.7 + 40.238 * T + 59256.2 * F + 5173.9 * (M - A) + 6393.4 * Ti - 0.081 * T * 788.7 * F;
    let P = 5; for (let i = 0; i < 12; i++) P = (lin + 0.081 * (-R * T * (lnK + 6 * ln(gammaAn(pl, T, P) * pl.An)) + ex(h) - T * ex(S) + 1000 * P * ex(v))) / 1000;
    return P;
  }
  /** Muscovite X(Fe, Mg, Al VI), 11 O, all Fe as Fe2+ (Model A of Wu & Zhao, 2006, the one they recommend). */
  const muscoviteSites = (s) => { const m = s.Ms.cat; return shares([m.Fe, m.Mg, m.Si + m.Al - 4]); };
  /** Garnet–muscovite–plagioclase–quartz barometer, Wu & Zhao (2006) eq. 12a (Mg) or 12c (Fe): pyrope (almandine) + 2 grossular + 3 muscovite + 6 quartz = 6 anorthite + 3 Mg(Fe)-celadonite. Built like gbpq. */
  function gmpq(s, T, fe) {
    const [F, M, A] = muscoviteSites(s), g = garnetSites(s), [h, S, v] = garnetExcess(g), k = fe ? 0 : 1, ex = (q) => q[k] + 2 * q[2], pl = s.Pl;
    const lnK = ln(64) + 3 * ln((fe ? F : M) / A / g[k]) - 6 * ln(g[2]), lin = fe ? 7097.2 + 20.51 * T + 17165.7 * (F - A) - 10308.3 * M : 13418.8 + 17.735 * T + 17999.1 * (M - A) - 23800.2 * F;
    let P = 5; for (let i = 0; i < 12; i++) P = (lin + 0.083 * (-R * T * (lnK + 6 * ln(gammaAn(pl, T, P) * pl.An)) + ex(h) - T * ex(S) + 1000 * P * ex(v))) / 1000;
    return P;
  }
  const gmLimit = (s) => { const g = garnetSites(s), m = s.Ms.cat; return outOf([["garnet X(Fe)", g[0], 0.53, 0.81], ["garnet X(Mg)", g[1], 0.05, 0.24], ["garnet X(Ca)", g[2], 0.03, 0.23], ["muscovite Fe (11 O)", m.Fe, 0.04, 0.16], ["muscovite Mg (11 O)", m.Mg, 0.04, 0.13], ["muscovite Al(VI) (11 O)", m.Si + m.Al - 4, 1.74, 1.96]].concat(s.Pl ? [["plagioclase X(An)", s.Pl.An, 0.17, 0.74]] : [])); };
  /** Harley & Green (1982) eq. 5: Al in orthopyroxene with garnet, −P·v = T·k + h (R = 1.987 cal). In their eq. 4 the garnet Ca term has the wrong sign: with it the runs of Harley (1984) are missed by 3.1 instead of 1.1 kbar. */
  function harleyGreen(s) {
    const o = s.Opx.cat, g = s.Grt.cat, a = o.Al / 2, x = a * (1 - a), n = g.Ca + g.Mg + g.Fe, c = g.Ca / n;
    return { v: 183.3 + 178.98 * x, k: 1.987 * ln(x / (1 - c) ** 3) - 2.93, h: 5650 + 5157 * (1 - a) * (1 - 2 * a) * o.Fe / (o.Mg + o.Fe) - 6300 * (c * g.Fe / n + c * c) };
  }
  /** Aranovich & Berman (1997) eq. 2: almandine = 3 ferrosilite + orthocorundum (Al2O3 in orthopyroxene). The volume terms of the minerals carry the sign of the enthalpy terms; as printed (opposite sign) the
   *  18 experiments of their Table 2 come out 300 °C too high instead of 16 °C too low. Mn is not part of the calibration; garnet fractions over Fe + Mg + Ca give Table 6 of Pattison et al. (2003). */
  function aranovichBerman(s, P) {
    const o = s.Opx.cat, g = s.Grt.cat, n = g.Fe + g.Mg + g.Ca, A = g.Fe / n, Y = g.Mg / n, G = g.Ca / n, O = o.Al / 4, q = o.Fe / (o.Fe + o.Mg), F = (1 - O) * q, E = (1 - O) * (1 - q);
    const fs = [-2600 * E * E - 32398.4 * O * O - 13120.4 * E * O, -1.342 * E * E - 1.342 * E * O, -0.883 * O * O - 0.497 * E * O];
    const ok = [-21878.4 * E * E - 32398.4 * F * F - 51676.4 * E * F + 26534.9 * q, 1.342 * E * F + 16.111 * q, -0.386 * E * E - 0.883 * F * F - 1.269 * E * F + 0.175 * q];
    const alm = [[5064.5, 6249.1, -66940, -136560, 21951, 11581.5, 73298], [4.11, 4.11, -18.79, -18.79, 9.43, 9.43, 32.33], [0.01, 0.06, -0.346, -0.072, 0.17, 0.09, 0.281]]
      .map((c) => c[0] * Y * Y * (1 - 2 * A) + c[1] * A * Y * (1 - 2 * A) + c[2] * G * G * Y + c[3] * G * Y * Y + c[4] * G * G * (1 - 2 * A) + c[5] * G * A * (1 - 2 * A) + c[6] * G * Y * (1 - 2 * A));
    const [h, e, v] = [0, 1, 2].map((i) => 3 * fs[i] + ok[i] - alm[i]);
    return (-72767 - h - 1000 * P * (1.58 + v)) / (R * ln((F / A) ** 3 * O) - 16.79 - e);
  }
  /** Pattison et al. (2003), p. 876: garnet and orthopyroxene get back the Fe and Mg they exchanged during cooling, at constant bulk composition, until Fe–Mg exchange (Harley, 1984) gives the temperature of
   *  Al in orthopyroxene (Aranovich & Berman, 1997). No correction where exchange gives the higher temperature, as the authors advise.
   *  ponytail: garnet and orthopyroxene in equal volumes (molar volumes 11.5 and 6.4 J/bar, Berman, 1988); 10:1 and 1:10 change T by +13 and −11 °C (their Table 5), add a mode input if that matters. */
  function lateExchange(s, P) {
    const g = s.Grt.cat, o = s.Opx.cat, nG = g.Fe + g.Mg, nO = o.Fe + o.Mg, r = nG / nO / 1.8, c = o.Mg / nO + r * g.Mg / nG;
    const next = (T) => {
      const K = Math.exp(((3740 + 1400 * s.Grt.XCa_FMC + 22.86 * P) / (T - 0.15) - 1.96) / 1.987), a = r * (1 - K), b = r + c + K * (1 - c); // K = (Fe/Mg) garnet / (Fe/Mg) orthopyroxene
      const x = 2 * c / (b + Math.sqrt(b * b - 4 * a * c)), y = c - r * x; // Mg/(Mg + Fe) of garnet and orthopyroxene
      return aranovichBerman({ Grt: { cat: { Ca: g.Ca, Mg: nG * x, Fe: nG * (1 - x) } }, Opx: { cat: { Al: o.Al, Mg: nO * y, Fe: nO * (1 - y) } } }, P);
    };
    const T0 = aranovichBerman(s, P);
    let T = T0;
    const ex = EQ.T_Harley1984.fn(s, P);
    if (!(ex > 0 && ex < T)) return T; // below zero: beyond the pole of the exchange equation, hotter than any temperature
    for (let i = 0; i < 100; i++) {
      const a = next(T), b = next(a), jump = -((b - a) ** 2) / (b - 2 * a + T);
      if (Math.abs(b - a) < 1e-7) return b >= T0 ? b : NaN; // lower than without correction: a false solution
      T = Math.abs(jump) < 100 ? b + jump : b; // Aitken step, unless it leaves the neighbourhood
    }
    return NaN;
  }
  /** Equations based on Al in orthopyroxene coexisting with garnet: never a pair of their own. */
  const OPX_AL = /^(T_(AranovichBerman1997|Pattison2003|HarleyGreen1982)|P_(HarleyGreen1982|Brey1990|NickelGreen1985|Taylor1998))$/;
  const HG_LIMIT = (s) => outOf([["orthopyroxene Al/2 (6 O)", s.Opx.cat.Al / 2, 0.05, 0.21], ["garnet X(Ca)", s.Grt.XCa_FMC, 0, 0.14]]);
  const GRANULITE = { trange: [690, 950], tnote: "the temperatures of the granulites Newton & Perkins (1982) applied it to",
    // garnet: the range for which they justify the mixing model, and their exclusion of Mn ≥ Mg/3; plagioclase: anorthite activity probably too low below An20 (Eckert et al., 1991)
    limit: (s) => outOf([["garnet X(Mg)", s.Grt.XPrp, 0.05, 0.4], ["garnet X(Ca)", s.Grt.XGrs, 0.05, 0.4], ["garnet Mn/Mg", s.Grt.cat.Mn / s.Grt.cat.Mg, -Infinity, 0.33], ["plagioclase X(An)", s.Pl.An, 0.2, Infinity]]) };
  /** Stable Al2SiO5 mineral after Pattison (1992), the lines drawn on the P–T diagram. */
  const al2sio5Field = (T_K, P) => { const d = T_K - 823.15; return P > 4.5 + (d < 0 ? 0.0115 : 0.0207) * d ? "ky" : d > 0 && P > 4.5 - 0.016 * d ? "sil" : "and"; };
  /** Does a P–T point lie in the field of the Al2SiO5 mineral entered for the rock? null if none is entered; `far`: more than 1 kbar (or 25 °C) outside. */
  function mineralCheck(al, T_K, P, pId) {
    if (!["ky", "sil", "and"].includes(al)) return null;
    const f = al2sio5Field(T_K, P), n = AL2SIO5; if (f === al) return { ok: true, far: false, text: `the P–T lies in the ${n[al]} field, like the mineral entered` + (/^P_Wu2020/.test(pId) ? "; this is no test here, because the barometer was fitted to rocks with this mineral" : "") };
    const d = T_K - 823.15, up = 4.5 + (d < 0 ? 0.0115 : 0.0207) * d, low = 4.5 - 0.016 * d;
    let far, by;
    if (al === "sil" && d <= 0) { const need = P > 4.5 ? (P - 4.5) / 0.0207 : (4.5 - P) / 0.016; far = need - d > 25; by = `${(need - d).toFixed(0)} °C below`; } // no sillimanite at this T
    else if (al === "and" && low <= 0) { far = true; by = "too hot for"; }
    else { const x = al === "ky" ? P - up : al === "and" ? P - (d < 0 ? up : low) : f === "ky" ? P - up : P - low; far = Math.abs(x) > 1; by = `${Math.abs(x).toFixed(1)} kbar ${x > 0 ? "above" : "below"}`; }
    return { ok: false, far, text: `the P–T lies in the ${n[f]} field, ${by} the ${n[al]} field; ` + (far ? "of 575 metapelites with known mineral, only 1–3 % miss by that much. Check the analyses, equilibrium and the thermometer, or whether the mineral outlived a change of conditions" : "a miss of up to 1 kbar or 25 °C is within the usual error") };
  }
  /** Why a GASP solution contradicts the Al2SiO5 polymorph its equation assumes (kyanite–sillimanite line of Pattison, 1992), else null. */
  function polymorphWarning(pId, T_K, P) {
    const w = /^P_Wu2020_(\w+)$/.exec(pId);
    if (w) { // the lines drawn on the P–T diagram
      const f = al2sio5Field(T_K, P), a = w[1].toLowerCase();
      return f === a ? null : `the solution lies in the ${AL2SIO5[f]} field, but this equation is for rocks with ${AL2SIO5[a]}`;
    }
    if (!/^P_Koziol1988_GASP/.test(pId)) return null;
    const ky = P > 4.5 + 0.0207 * (T_K - 273.15 - 550), assumed = pId === "P_Koziol1988_GASP";
    return ky === assumed ? null : `the solution lies in the ${ky ? "kyanite" : "sillimanite (or andalusite)"} field, but this equation assumes ${assumed ? "kyanite" : "sillimanite"}`;
  }
  /** Zircon saturation parameter M = (Na + K + 2Ca)/(Al·Si), melt cation fractions (Watson & Harrison, 1983). */
  const zirconM = (l) => (l.Na + l.K + 2 * l.Ca) / (l.Al * l.Si);
  /** Warning for equations without the activity term `k` (aTiO2 or aSiO2). With a(TiO2) below 1 they read too low, with a(SiO2) below 1 too high. */
  const noActivity = (k) => (s) => s.Trace[k] < 0.95 ? `${k === "aTiO2" ? "a(TiO₂)" : "a(SiO₂)"} is ${s.Trace[k]}, but this equation has no activity term and assumes 1` : null;
  /** Mole fraction of TiO2 in quartz with x ppm Ti. */
  const xTiO2qz = (x) => { const m = x / ATOMIC_WEIGHT.Ti; return m / (m + (1e6 - m * OX.TiO2.mw) / OX.SiO2.mw); };
  /** Aluminium saturation index as defined by Klein et al. (2026): molar Al/(2Ca + Na + K), without a correction for apatite. */
  const meltASI = (l) => l.Al / (2 * l.Ca + l.Na + l.K);
  /** Optical basicity of a melt after Lebouteiller & Courtine (1998), as used by Crisp & Berry (2022); reproduces the five glasses of their Table 1. */
  const BASICITY = { SiO2: [2, 0.48], TiO2: [2, 0.75], Al2O3: [3, 0.60], FeOt: [1, 1.00], MnO: [1, 0.96], MgO: [1, 0.78], CaO: [1, 1.00], Na2O: [1, 1.15], K2O: [1, 1.40], P2O5: [5, 0.33] };
  const meltBasicity = (s) => {
    let sum = 0, oxygen = 0, moles = 0;
    for (const [o, [nO, b]] of Object.entries(BASICITY)) { const m = liqWt(s, o) / OX[o].mw; sum += m * nO * b; oxygen += m * nO; moles += m; }
    const h = liqWt(s, "H2O") / 18.015;
    return { L: sum / oxygen, xH2O: h / (h + moles) };
  };
  /** wt% of an oxide in the melt, normalised to 100 % without H2O (Zr, a trace element in ppm, is not part of the sum). */
  const liqDry = (s, o) => 100 * liqWt(s, o) / Object.keys(OX).reduce((a, k) => a + (k === "H2O" ? 0 : liqWt(s, k)), 0);
  /** Klein et al. (2026) exclude these melts; no calibration melt has molar CaO/P2O5 < 5.65 (apatite: 3.33). */
  const kleinLimit = (s) => {
    const q = liqWt(s, "CaO") / OX.CaO.mw / (liqWt(s, "P2O5") / OX.P2O5.mw);
    if (q < 5.6) return `melt has too little Ca for its P (molar CaO/P₂O₅ ${q.toFixed(1)}; calibration data above 5.6): the temperature can be wrong by 100–300 °C`;
    if (liqDry(s, "SiO2") < 45) return `melt SiO₂ ${liqDry(s, "SiO2").toFixed(1)} wt% (anhydrous): below 45, outside the calibration data`;
    if (Math.max(liqDry(s, "Na2O"), liqDry(s, "K2O")) > 10) return "melt Na₂O or K₂O above 10 wt%: outside the calibration data";
    return liqWt(s, "P2O5") > 3 ? "melt P₂O₅ above 3 wt%: the authors advise caution" : null;
  };
  /**
   * Brey & Köhler (1990) Table 3 site occupancies for orthopyroxene (6 O) and garnet.
   * Fe3+ in orthopyroxene is taken as zero (all Fe as Fe2+).
   */
  function breyOpxGrt(o, gc) {
    const fe3 = 0;
    const jd = o.Na - o.Cr - fe3 - 2 * o.Ti;
    const xAlM1 = (o.Al + o.Na - o.Cr - fe3 - 2 * o.Ti) / 2;
    const xAlTS = jd < 0 ? (o.Al + jd) / 2 : (o.Al - jd) / 2;
    const xMF = o.Mg / (o.Mg + o.Fe);
    const xMFM1 = 1 - xAlM1 - o.Cr - fe3 - o.Ti, xMFM2 = 1 - o.Ca - o.Na - o.Mn;
    const g = gc.Ca + gc.Mg + gc.Fe + gc.Mn;
    return {
      xAlTS, xMFM1, xMFM2, xMgM1: xMFM1 * xMF, xFeM1: xMFM1 * (1 - xMF),
      gCa: gc.Ca / g, gFe: gc.Fe / g, gAl: gc.Al / (gc.Al + gc.Cr), gCr: gc.Cr / (gc.Al + gc.Cr)
    };
  }

  const PUB = "Published";
  const EQUATIONS = [
    // ---- Metamorphic exchange and net-transfer ---------------------------------------------
    { id: "T_FerrySpear1978", system: "grt_bt", kind: "T", src: PUB, name: "Ferry & Spear (1978)", doi: "10.1007/BF00372150", see: "±50 °C",
      range: "Grt with X(Ca+Mn) up to about 0.2, Bt with (Al(VI) + Ti)/(Al(VI) + Ti + Fe + Mg) up to about 0.15; 550–800 °C",
      limit: (s) => { const x = s.Grt.XGrs + s.Grt.XSps; return x > 0.205 ? `garnet X(Ca+Mn) ${x.toFixed(2)}: above the 0.2 up to which the authors use it without a correction` : btAlTi(s); },
      // 12,454 − 4.662 T + 0.057 P(bar) + 3RT ln K = 0, K = (Mg/Fe)Grt/(Mg/Fe)Bt
      fn: (s, P) => { const K = (s.Grt.XPrp / s.Grt.XAlm) / (s.Bt.XMg / (1 - s.Bt.XMg)); return (2089 + 9.56 * P) / (0.782 - ln(K)); } },
    // T = [A + 0.0193 P(bar) − {…garnet mixing…} + W(2 X_Mg^Bt − 1)] / [B + 8.3143 ln K_D + 6.276 X_Ca(1 − X_Mn)]; K_D = (Fe/Mg)Grt/(Fe/Mg)Bt is the only
    // reading that reproduces the experiments of Ferry & Spear (1978)
    ...[["HW", 51, 20286, 2080, 6350, 8540, 4215, 4441, 13.138, "Hackler & Wood"], ["GS", 48, 13538, 837, 10460, 19246, 5649, 7972, 6.778, "Ganguly & Saxena"]].map(([k, err, A, a, b, c, d, W, B, mix]) => (
      { id: "T_Bhattacharya1992_" + k, system: "grt_bt", kind: "T", src: PUB, name: `Bhattacharya et al. (1992) ${k}`, doi: "10.1007/BF00296580", see: `±${err} °C`,
        range: `550–950 °C; corrects for Ca and Mn in garnet (garnet mixing after ${mix}, 1984) but not for Al(VI) and Ti in biotite; ±${err} °C is the misfit (68 %) to the experiments of Ferry & Spear (1978)`,
        limit: (s) => btAlTi(s),
        fn: (s, P) => {
          const { XPrp: m, XAlm: f, XGrs: x, XSps: n } = s.Grt, y = s.Bt.XMg, lnKD = ln((f / m) / ((1 - y) / y));
          return (A + 19.3 * P - (a * m * m - b * f * f - 13807 * x * (1 - n) + c * f * m * (1 - n) + d * x * (m - f)) + W * (2 * y - 1)) / (B + 8.3143 * lnKD + 6.276 * x * (1 - n));
        } })),
    // Model 5AV: T = [40198 + 0.295 P(bar) + G + B] / (7.802 − 3R ln K_D), J per 3 cations; Fe3+ = 3 % (garnet) and 11.6 % (biotite) of total Fe. W(FeMn), W(CaMn) and the volume terms, which he calls
    // nearly ideal or trivial and does not print, are left out: on 660 metapelites the result does not depend on garnet Mn. Gex = Σ XiXj[Wij(Xj + Xk/2) + Wji(Xi + Xk/2)], Xk = 1 − Xi − Xj
    { id: "T_Holdaway2000", system: "grt_bt", kind: "T", src: PUB, name: "Holdaway (2000), average garnet model", doi: "10.2138/am-2000-0701", see: "±25 °C",
      range: "Metapelites with ilmenite and graphite, without hematite or magnetite; 550–950 °C experiments; corrects for Ca and Mn in garnet and for Al(VI) and Ti in biotite; with GASP it puts andalusite rocks close to the andalusite–sillimanite boundary",
      trange: [550, 950], tnote: "the temperatures of its calibration data",
      fn: (s, P) => {
        // Everything is linear in T at fixed composition, so T = numerator (H and V terms) / denominator (S terms)
        const { g, b: [F, M, A, Ti] } = holdawaySites(s), [h, e, v] = garnetExcess(g).map((q) => q[1] - q[0]), lnKD = ln(g[1] / g[0] / (M / F));
        const bt = (fm, a, t) => fm * (M - F) + a * A + t * Ti;
        return (40198 + 295 * P + h + 1000 * P * v + bt(22998, 245559, 310990)) / (7.802 - 3 * R * lnKD + e + bt(17.396, 280.306, 370.39));
      } },
    { id: "T_EllisGreen1979", system: "grt_cpx", kind: "T", src: PUB, name: "Ellis & Green (1979)", doi: "10.1007/BF00371878", see: "±50–99 °C",
      // X(Mn) limit of the thermometers without an Mn term: the 311 experiments behind them have garnet X(Mn) 0–0.042 (Ravna, 2000, Table 2)
      range: "750–1300 °C, 24–30 kbar experiments with garnet X(Ca) 0.11–0.47; no term for Mn in garnet. Error: the authors' value, then RMSE on about 200 eclogite experiments compiled by Sudholz et al. (2022)", limit: (s) => outOf([["garnet X(Ca)", s.Grt.XCa_FMC, 0, 0.5], ["garnet X(Mn)", s.Grt.XSps, 0, 0.05]]), fn: (s, P) => (3104 * s.Grt.XCa_FMC + 3030 + 10.86 * P) / (ln(kdGrtCpx(s)) + 1.9034) },
    { id: "T_Powell1985", system: "grt_cpx", kind: "T", src: PUB, name: "Powell (1985)", doi: "10.1111/j.1525-1314.1985.tb00319.x", see: "±50–101 °C",
      range: "Recalibration of Ellis & Green (1979). Error: the authors' value, then RMSE on about 200 eclogite experiments compiled by Sudholz et al. (2022)", limit: (s) => outOf([["garnet X(Ca)", s.Grt.XCa_FMC, 0, 0.5], ["garnet X(Mn)", s.Grt.XSps, 0, 0.05]]), fn: (s, P) => (2790 + 10 * P + 3140 * s.Grt.XCa_FMC) / (ln(kdGrtCpx(s)) + 1.735) },
    { id: "T_Krogh1988", system: "grt_cpx", kind: "T", src: PUB, name: "Krogh (1988)", doi: "10.1007/BF00399364", see: "±50–121 °C",
      range: "Eclogites, X_Grs < 0.5. Error: the authors' value, then RMSE on about 200 eclogite experiments compiled by Sudholz et al. (2022)",
      limit: (s) => outOf([["garnet X(Grs)", s.Grt.XGrs, 0, 0.5], ["garnet X(Mn)", s.Grt.XSps, 0, 0.05]]),
      fn: (s, P) => { const x = s.Grt.XGrs; return (-6173 * x * x + 6731 * x + 1879 + 10 * P) / (ln(kdGrtCpx(s)) + 1.393) + 0.15; } },
    { id: "T_Ravna2000", system: "grt_cpx", kind: "T", src: PUB, name: "Ravna (2000)", doi: "10.1046/j.1525-1314.2000.00247.x", see: "±65–138 °C",
      range: "600–1400 °C, 0–60 kbar; includes natural granulites with garnet X(Mn) up to 0.53. Error: the authors' value, then RMSE on about 200 eclogite experiments compiled by Sudholz et al. (2022)",
      limit: (s) => outOf([["garnet X(Ca)", s.Grt.XGrs, 0, 0.5], ["garnet X(Mn)", s.Grt.XSps, 0, 0.53], ["garnet Mg#", s.Grt.MgNo, 0.03, 0.9]]),
      fn: (s, P) => {
        const g = s.Grt, m = g.MgNo;
        return (1939.9 + 3270 * g.XGrs - 1396 * g.XGrs ** 2 + 3319 * g.XSps - 3535 * g.XSps ** 2 + 1105 * m - 3561 * m ** 2 + 2324 * m ** 3 + 169.4 * P / 10)
          / (ln(kdGrtCpx(s)) + 1.223) + 0.15;
      } },
    // Eqs 1 and 2 with the coefficients of the authors' own calculation. The paper prints them cut off after two or three digits (−0.008 for −0.008657), which makes T 8 °C too low at 25 kbar and about 30 °C at 60 kbar.
    // The full values follow exactly from the 44 temperatures printed in their Supplementary file 1 (CC BY). The Kd of eq. 2 is printed "grt-cpx" but defined for grt-opx. Fe2+ = total Fe.
    { id: "T_Sudholz2022_GrtCpx", system: "grt_cpx", kind: "T", src: PUB, name: "Sudholz et al. (2022) Grt–Cpx", doi: "10.1007/s00410-022-01944-3", see: "±75–109 °C",
      range: "Eclogite, pyroxenite and peridotite, 850–1750 °C, 15–70 kbar; all Fe as Fe2+. Error: the authors' value, then RMSE on their independent eclogite experiments (93 °C for peridotites)",
      limit: (s) => outOf([["garnet X(Ca)", s.Grt.XCa_FMC, 0.08, 0.37], ["garnet X(Mg)", s.Grt.cat.Mg / (s.Grt.cat.Ca + s.Grt.cat.Fe + s.Grt.cat.Mg), 0.25, 0.82], ["ln Kd", ln(s.Grt.cat.Fe * s.Cpx.cat.Mg / s.Grt.cat.Mg / s.Cpx.cat.Fe), 0.24, 1.84], ["Cpx Fe per 6 O", s.Cpx.cat.Fe, 0, 0.35], ["garnet X(Mn)", s.Grt.XSps, 0, 0.05]]),
      fn: (s, P) => {
        const g = s.Grt.cat, c = s.Cpx.cat, m = g.Ca + g.Fe + g.Mg;
        return 3356.3414 / (-0.008657 * P + 0.2598 * g.Ca / m + 0.914946 * g.Mg / m - 0.159633 * (c.Na - c.Cr - 2 * c.Ti) + ln(g.Fe * c.Mg / (c.Fe * g.Mg)) + 1.265291) + 0.15;
      } },
    // Eqs 8, 12 and 15 with Table 4 (preferred model, 1 bar, no Fe–Mg terms as the authors say). Eq. 8 is printed with −W(FeCa); eq. 10 and the excess energy need +W(FeCa), and only that sign
    // gives their Fig. 6 and all 12 temperatures of their Fig. 10a (within 5 °C). The term for each W is A or B plus the binary part, exactly as in Nakamura (2009) below.
    { id: "T_Ganguly1996", system: "grt_cpx", kind: "T", src: PUB, name: "Ganguly et al. (1996)", doi: "10.1007/s004100050240", see: "±109–131 °C",
      range: "Granulite, also with Mn-rich garnet; clinopyroxene Ca/(Ca + Mg + Fe) 0.40–0.45. The authors exclude eclogites formed below 1000 °C. No calibration error is given: the values are RMSE on 37 lherzolite experiments (Brey et al., 1990), where it reads about 90 °C too high, and on 20 eclogite experiments (Beyer et al., 2015; Shatskiy et al., 2023), where it reads about 70 °C too low",
      limit: (s) => { const c = s.Cpx.cat; return outOf([["clinopyroxene Ca/(Ca + Mg + Fe)", c.Ca / (c.Ca + c.Mg + c.Fe), 0.395, 0.455], ["garnet X(Ca)", s.Grt.XGrs, 0, 0.54], ["garnet X(Mn)", s.Grt.XSps, 0, 0.44]]); },
      fn: (s, P) => {
        const g = s.Grt.cat, n = g.Fe + g.Mn + g.Mg + g.Ca, x = g.Ca / n, p = g.Mg / n, a = g.Fe / n, m = g.Mn / n, A = 0.5 * x * (p - a - m), B = 0.5 * x * (p - a + m);
        const cm = A - 2 * x * p, mc = A - x * x, cf = B + 2 * x * a, fc = B + x * x; // factors of W(CaMg), W(MgCa), W(CaFe), W(FeCa)
        return (4100 + 11.07 * P - (21627 * cm + 9834 * mc + 873 * cf + 6773 * fc - (12083 - 539) * m) / 8.314) / (ln(kdGrtCpx(s)) + 2.4 - (5.78 * (cm + mc) + 1.69 * (cf + fc) - 7.67 * m) / 8.314);
      } },
    // The Fe–Ca garnet term, (814.6 + 3.61P)(…) and 0.203(…), has the opposite sign to the excess-energy model: it was taken over from eq. 8 of Ganguly et al. (1996), which has a printing error there (see above).
    // The author's constants were fitted with it, so it must stay as printed: that gives the author's Fig. 13 within about 30 °C (the other sign is 70–140 °C too low) and RMSE 94 against 121 °C on independent eclogite runs.
    // Garnet excess terms of Ganguly et al. (1996), clinopyroxene W(FeMg) = −3843 J (all divided by R); X(Mg), X(Fe) of clinopyroxene over Al + Fe(total) + Mg
    { id: "T_Nakamura2009", system: "grt_cpx", kind: "T", src: PUB, name: "Nakamura (2009)", doi: "10.1111/j.1525-1314.2009.00828.x", see: "±74–91 °C",
      range: "Eclogite, pyroxenite and peridotite, 800–1820 °C, 15–75 kbar; made from 333 experiments in graphite capsules, so for iron that is mostly Fe2+. Error: the author's value, then RMSE on 20 younger eclogite experiments (Beyer et al., 2015; Shatskiy et al., 2023)",
      limit: (s) => { const c = s.Cpx.cat; return outOf([["garnet X(Grs)", s.Grt.XGrs, 0, 0.5], ["clinopyroxene Al/(Al + Fe + Mg)", c.Al / (c.Al + c.Fe + c.Mg), 0, 0.5]]); },
      fn: (s, P) => {
        const g = s.Grt.cat, c = s.Cpx.cat, n = g.Fe + g.Mn + g.Mg + g.Ca, x = g.Ca / n, p = g.Mg / n, a = g.Fe / n, m = g.Mn / n;
        const A = 0.5 * x * (p - a - m), B = 0.5 * x * (p - a + m), C = 0.5 * (x + m) * (p - a), kd = kdGrtCpx(s), fe2 = (g.Fe / g.Mg) * c.Mg / kd;
        return (2784 + 14.52 * P + (2601 + 1.44 * P) * (2 * x * p - A) + (1183 + 6.98 * P) * (x * x - A) - 105 * (2 * x * a + B) + (814.6 + 3.61 * P) * (x * x + B) - (254.6 + 8.42 * P) * (2 * p * a - a * a + C)
          - 83.6 * (p * p - 2 * p * a + C) + 1388 * m - 462 * (c.Mg - fe2) / (c.Al + c.Fe + c.Mg)) / (ln(kd) + 1.431 + 0.695 * (2 * x * p + x * x - 2 * A) + 0.203 * (x * x - 2 * x * a) + 0.922 * m) + 0.15; // printed with − 273 for °C
      } },
    { id: "T_Sudholz2022_GrtOpx", system: "grt_opx", kind: "T", src: PUB, name: "Sudholz et al. (2022) Grt–Opx", doi: "10.1007/s00410-022-01944-3", see: "±100 °C",
      range: "Garnet peridotite and pyroxenite, 850–1525 °C, 16–70 kbar; all Fe as Fe2+",
      limit: (s) => outOf([["ln Kd", ln(s.Grt.cat.Fe * s.Opx.cat.Mg / s.Grt.cat.Mg / s.Opx.cat.Fe), 0.52, 1.29]]),
      fn: (s, P) => 1851.8584 / (-0.007281 * P - 1.834262 * s.Grt.XCa_FMC + ln(s.Grt.cat.Fe * s.Opx.cat.Mg / (s.Grt.cat.Mg * s.Opx.cat.Fe)) + 1.086683) + 0.15 }, // full coefficients, see T_Sudholz2022_GrtCpx
    { id: "T_Harley1984", system: "grt_opx", kind: "T", src: PUB, name: "Harley (1984)", doi: "10.1007/BF01187140", see: "±60–93 °C",
      range: "Tested at 800–1400 °C, 5–60 kbar: RMSE 62 °C on 105 mantle experiments (Brey et al., 1990; Taylor, 1998; Green et al., 2014); made from experiments at 800–1200 °C and 5–30 kbar (FMAS–CFMAS). Error: the author's value, then RMSE on 137 peridotite experiments compiled by Sudholz et al. (2022)",
      fn: (s, P) => { const K = (s.Grt.XAlm / s.Grt.XPrp) / (s.Opx.cat.Fe / s.Opx.cat.Mg); return (3740 + 1400 * s.Grt.XCa_FMC + 22.86 * P) / (1.987 * ln(K) + 1.96) + 0.15; } },
    { id: "T_Nimis2010_GrtOpx", system: "grt_opx", kind: "T", src: PUB, name: "Nimis & Grütter (2010) (T_NG09)", doi: "10.1007/s00410-009-0455-9", see: "±35–105 °C",
      range: "Garnet peridotites and pyroxenites, 700–1400 °C; fitted to natural xenoliths to agree with the two-pyroxene thermometer of Taylor (1998); total Fe. With the barometer of Nickel & Green (1985) it places natural samples along the mantle geotherm, which Harley (1984) does not (their Fig. 14); in experiments Harley (1984) is the better one. Error: the authors' value, then RMSE on 130 peridotite experiments compiled by Sudholz et al. (2022)",
      limit: (s) => { const g = s.Grt.cat; return outOf([["garnet X(Ca) + X(Mn)", (g.Ca + g.Mn) / (g.Ca + g.Fe + g.Mg + g.Mn), 0.08, 0.21]]); },
      fn: (s, P) => { const g = s.Grt.cat, o = s.Opx.cat; return (1215 + 17.4 * P + 1495 * (g.Ca + g.Mn) / (g.Ca + g.Fe + g.Mg + g.Mn)) / (ln(g.Fe * o.Mg / (g.Mg * o.Fe)) + 0.732); } },
    { id: "T_AranovichBerman1997", system: "grt_opx", kind: "T", src: PUB, name: "Aranovich & Berman (1997) Al-in-Opx", doi: "10.2138/am-1997-3-413", see: "±31–64 °C",
      range: "Granulites and other crustal rocks, 600–1100 °C, 2–20 kbar; reversed experiments on almandine + ferrosilite. In slowly cooled rocks Al records an earlier, higher temperature than Fe–Mg exchange. Error: RMSE on 80 runs of Harley (1984) up to 20 kbar, then on six independent runs of Nair and Chacko (2002), after Pattison et al. (2003, Table 2)",
      trange: [600, 1100], tnote: "the range the authors recommend", prange: [2, 20], pnote: "the authors recommend it for 2–20 kbar",
      limit: (s) => outOf([["orthopyroxene Mg#", s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe), 0, 0.75], ["garnet X(Ca)", s.Grt.XCa_FMC, 0, 0.14], ["garnet X(Mn)", s.Grt.XSps, 0, 0.1]]),
      fn: (s, P) => aranovichBerman(s, P) },
    { id: "T_Pattison2003", system: "grt_opx", kind: "T", src: PUB, name: "Al-in-Opx corrected for late Fe–Mg exchange (Pattison et al., 2003)", doi: "10.1093/petrology/44.5.867", see: "±39–80 °C",
      range: "Granulites, 600–1100 °C, 2–20 kbar. Method of the authors with the equations of Aranovich & Berman (1997) and Harley (1984), garnet and orthopyroxene in equal amounts: Fe and Mg are put back until both equations agree; no correction where Fe–Mg exchange gives the higher temperature. Error: RMSE on 80 runs of Harley (1984) up to 20 kbar, then enlarged in proportion to the independent error of Aranovich & Berman (1997)",
      trange: [600, 1100], tnote: "the range recommended for the Al thermometer", prange: [2, 20], pnote: "the Al thermometer is recommended for 2–20 kbar",
      limit: (s) => EQ.T_AranovichBerman1997.limit(s),
      fn: (s, P) => lateExchange(s, P) },
    { id: "T_HarleyGreen1982", system: "grt_opx", kind: "T", src: PUB, name: "Harley & Green (1982) Al-in-Opx, solved for T", doi: "10.1038/300697a0", see: "±32–83 °C",
      range: "Granulite, garnet pyroxenite and lherzolite; experiments at 800–1200 °C, 5–20 kbar (FMAS–CFMAS). The barometer of the authors, solved for temperature. In slowly cooled rocks Al records an earlier, higher temperature than Fe–Mg exchange. Error: RMSE on 80 of their runs up to 20 kbar, then on 28 independent runs with mantle compositions (Taylor, 1998)",
      prange: [5, 20], pnote: "reads about 50 °C too high on mantle rocks at higher pressure", limit: HG_LIMIT,
      fn: (s, P) => { const q = harleyGreen(s); return -(q.h + P * q.v) / q.k; } },
    { id: "P_HarleyGreen1982", system: "grt_opx", kind: "P", src: PUB, name: "Harley & Green (1982) Al-in-Opx", doi: "10.1038/300697a0", see: "±1–3.1 kbar",
      range: "Granulite, garnet pyroxenite and lherzolite; experiments at 800–1200 °C, 5–20 kbar (FMAS–CFMAS). Error: the authors' value, then RMSE on 28 independent runs with mantle compositions (Taylor, 1998); 1.2 kbar on 80 of their own runs up to 20 kbar",
      trange: [800, 1200], tnote: "the temperatures of its experiments", prange: [5, 20], pnote: "reads about 3 kbar too low on mantle rocks at higher pressure", limit: HG_LIMIT,
      fn: (s, T) => { const q = harleyGreen(s); return -(T * q.k + q.h) / q.v; } },
    { id: "P_Brey1990", system: "grt_opx", kind: "P", src: PUB, name: "Brey & Köhler (1990) Al-in-Opx (P_BKN)", doi: "10.1093/petrology/31.6.1353", see: "±2.2–2.8 kbar",
      range: "Garnet peridotites, 900–1400 °C, 10–60 kbar; Opx Fe3+ taken as 0; reads high for orthopyroxene rich in Ti (Taylor, 1998). Error: the authors' value, then RMSE on 45 later experiments with at most 0.25 wt% TiO₂ in orthopyroxene (Green et al., 2014; Taylor, 1998)",
      // Table 3: P = [−C2 − √(C2² + 4·C3·C1/1000)] / (2·C3), R = 8.3143 J/(K mol)
      fn: (s, T) => {
        const b = breyOpxGrt(s.Opx.cat, s.Grt.cat);
        const KD = ((1 - b.gCa) ** 3 * b.gAl ** 2) / (b.xMFM1 * b.xMFM2 ** 2 * b.xAlTS);
        const C1 = -8.3143 * T * ln(KD) - 5510 + 88.91 * T - 19 * T ** 1.2 + 3 * b.gCa ** 2 * 82458
          + b.xMgM1 * b.xFeM1 * (80942 - 46.7 * T) - 3 * b.gFe * b.gCa * 17793
          - b.gCa * b.gCr * (1.164e6 - 420.4 * T) - b.gFe * b.gCr * (-1.25e6 + 565 * T);
        const C2 = -0.832 - 8.78e-5 * (T - 298) + 3 * b.gCa ** 2 * 3.305 - b.gCa * b.gCr * 13.45 + b.gFe * b.gCr * 10.5;
        const C3 = 16.6e-4;
        return (-C2 - Math.sqrt(C2 * C2 + (4 * C3 * C1) / 1000)) / (2 * C3);
      } },
    { id: "P_Koziol1988_GASP", system: "gasp", kind: "P", src: PUB, name: "Koziol & Newton (1988) GASP, kyanite", doi: null, ref: "Am. Mineral. 73, 216–223",
      see: "±1–2 kbar (activity-model dependent)", range: "Kyanite + quartz present; a_Grs = (γ·X_Grs)³, a_An = γ·X_An; γ An after Fuhrman & Lindsley (1988) unless entered, γ Grs = 1 unless entered", needs: ["gammaGrs", "gammaAn"], limit: gaspLimit,
      // ΔG°(J; T in °C) = 141.59 T − 6788, ΔV = −6.210 J/bar (their Appendix B)
      fn: (s, T, opt = {}) => gaspP(s, T, opt, (t) => 141.59 * t - 6788, 6.210) },
    { id: "P_Koziol1988_GASP_sil", system: "gasp", kind: "P", src: PUB, name: "Koziol & Newton (1988) GASP, sillimanite", doi: null, ref: "Am. Mineral. 73, 216–223",
      see: "±1–2 kbar (activity-model dependent)", range: "Sillimanite + quartz present; Ky–Sil after Holdaway (1971)", needs: ["gammaGrs", "gammaAn"], limit: gaspLimit,
      // ΔG°(J; T in °C) = −0.0009648 T² + 120.67 T − 130, ΔV = −5.154 J/bar (their eqs B5, 5b)
      fn: (s, T, opt = {}) => gaspP(s, T, opt, (t) => -0.0009648 * t * t + 120.67 * t - 130, 5.154) },
    ...[["Fe", true, "17"], ["Mg", false, "16"]].map(([m, fe, eq]) => ({ id: "P_Wu2004_" + m, system: "grt_bt_pl", kind: "P", src: PUB, name: `Wu et al. (2004) garnet–biotite–plagioclase–quartz, ${m} reaction`, doi: "10.1093/petrology/egh038", see: "±1.2–2.1 kbar",
      range: `Metapelites with quartz, 515–878 °C, 1–11.4 kbar; needs no kyanite or sillimanite. Eq. ${eq}, fitted to GASP pressures of 224 rocks`,
      trange: [515, 878], tnote: "the temperatures of its calibration data", prange: [1, 11.4],
      limit: (s) => outOf([["garnet X(Ca)", s.Grt.XGrs, 0.03, 0.23], ["plagioclase X(An)", s.Pl.An, 0.17, 0.93], ["biotite X(Al VI)", holdawaySites(s).b[2], 0.03, 0.32]]),
      fn: (s, T) => gbpq(s, T, fe) })),
    // Eqs 5–7 and 9: almandine + 3 titanite = grossular + 3 ilmenite + 3 quartz, fitted to the GASP pressures of 640 natural metapelites; P in bar. With garnet Fe3+ = 3 % of total Fe, as in Holdaway (2000), it gives
    // the pressures of the author's Table S1 to 0.1 bar (644 rocks); with all Fe as Fe2+ it is 0.12 kbar too low. The −5.19 X(Mn)² of eq. 6 is confirmed by the same table
    { id: "P_Wu2019", system: "grt_bt", kind: "P", src: PUB, name: "Wu (2019) garnet barometer", doi: "10.3390/min9090540", see: "±1.3–2.3 kbar",
      range: "Metapelites, 430–895 °C, 1–15 kbar; needs no plagioclase. Assumes quartz, ilmenite and titanite: with ilmenite but no titanite the result is a lower limit, with titanite but no ilmenite an upper limit. Fitted to GASP pressures, so prefer GASP where it can be used. Error: the author's value, then the scatter against GASP (1.1 kbar on 625 rocks) combined with the 2 kbar of GASP itself",
      trange: [430, 895], tnote: "the temperatures of its calibration data", prange: [1, 15],
      limit: (s) => outOf([["garnet X(Ca)", s.Grt.XGrs, 0.02, 0.29], ["garnet X(Fe)", s.Grt.XAlm, 0.42, 0.92]]),
      fn: (s, T) => {
        const g = s.Grt.cat, n = 0.97 * g.Fe + g.Mg + g.Ca + g.Mn, F = 0.97 * g.Fe / n, M = g.Mg / n, C = g.Ca / n, N = g.Mn / n;
        const q = (ff, mm, cc, nn, fm, fc, fn, mc, mn, cn) => ff * F * F + mm * M * M + cc * C * C + nn * N * N + fm * F * M + fc * F * C + fn * F * N + mc * M * C + mn * M * N + cn * C * N;
        const a = q(0.337, -24.976, 9.67, -5.07, 1.4335, -20.014, -4.6665, -16.1735, -16.173, -5.4735), b = q(0.04, 0.102, -0.135, -5.19, -0.1515, 0.19, 0.1165, 0.3315, 0.137, 0.0035);
        const c = q(-1304, 71786, -19932, 1002, 8082.5, 42472, 9122, 20191.5, 42769.5, 28282);
        return (-8904.5 + 24.542 * T + 0.45 * 8.3144 * T * ln(C / F) + 0.15 * (a * T + c)) / (1 - 0.15 * b) / 1000;
      } },

    // ---- Micas of metapelites. Formulas on 11 O with all Fe as FeO, then 11.6 % of the Fe of biotite as Fe3+ ----
    // Error: the author's value, then the scatter against GASP (author's Table S1; andalusite: 11 rocks only, so each study was left out in turn) combined with the 2 kbar of GASP itself
    ...[["Sil", "sillimanite", 7, "±1.6–2.2 kbar", [-14151.6, 19.402, 34932.2, -61027.8, 85560.6, -0.019]], ["Ky", "kyanite", 8, "±1.6–2.3 kbar", [-8474.4, 14.218, 25533.6, 537299.4, -810677.0, -0.165]],
      ["And", "andalusite", 6, "±1.6–2.8 kbar", [-22195.5, 27.819, 112956.5, -393690.1, 227396.2, 0.015]]].map(([k, al, eq, see, c]) => ({ id: "P_Wu2020_" + k, system: "bt_ms", kind: "P", src: PUB, name: `Wu (2020) biotite–muscovite, ${al}`, doi: "10.1016/j.lithos.2020.105668", see,
      range: `Metapelites with quartz, ilmenite, rutile and ${al}, 470–760 °C, 1–12 kbar; without rutile the result is an upper limit. Eq. ${eq}, fitted to GASP pressures. The pressure follows mainly from the temperature and from the Al₂SiO₅ mineral, little from the micas: for rocks without garnet or plagioclase`,
      trange: [470, 760], tnote: "the temperatures of its calibration data", prange: [1, 12],
      limit: (s) => { const b = s.Bt.cat, m = s.Ms.cat; return outOf([["muscovite Si (11 O)", m.Si, 2.94, 3.33], ["muscovite Al(VI) (11 O)", m.Si + m.Al - 4, 1.35, 1.98], ["muscovite K (11 O)", m.K, 0.53, 0.99], ["biotite Ti (11 O)", b.Ti / 2, 0.02, 0.28], ["biotite Al(VI) (11 O)", (b.Si + b.Al) / 2 - 4, 0.25, 0.64], ["biotite Fe (11 O)", b.Fe / 2, 0.75, 1.86], ["biotite Mg (11 O)", b.Mg / 2, 0.38, 1.67]]); },
      fn: (s, T) => btMs(s, T, c) })),
    { id: "T_WuChen2015_Bt", system: "bt_only", kind: "T", src: PUB, name: "Ti-in-biotite, Wu & Chen (2015)", doi: "10.1007/s11434-014-0674-y", see: "±65 °C", prange: [1, 19],
      range: "Metapelites with ilmenite or rutile, 450–840 °C, 1–19 kbar; biotite X(Ti) 0.02–0.14. Error: the authors’ value; against garnet–biotite temperatures the scatter is 44 °C on their 309 calibration rocks and 41 °C on 88 other rocks of their tables. Below 1 kbar biotite takes up more Ti and the result is too high (Ariza-Acero et al., 2026)",
      limit: (s) => { const b = biotiteSites(s); return outOf([["biotite X(Fe)", b[0], 0.18, 0.55], ["biotite X(Mg)", b[1], 0.23, 0.68], ["biotite X(Ti)", b[3], 0.02, 0.14]]); },
      fn: (s, P) => { const [F, M, , Ti] = biotiteSites(s); return Math.exp(6.313 + 0.224 * ln(Ti) - 0.288 * ln(F) - 0.449 * ln(M) + 0.015 * P) + 273.15; } },
    { id: "T_WuChen2015_Ms", system: "ms_only", kind: "T", src: PUB, name: "Ti-in-muscovite, Wu & Chen (2015)", doi: "10.1016/j.lithos.2014.11.008", see: "±65–75 °C", prange: [1, 14],
      range: "Metapelites with ilmenite and kyanite, sillimanite or andalusite, 450–800 °C, 1–14 kbar; not for rocks without ilmenite. Error: the authors’ value, then the scatter against garnet–biotite temperatures (70 °C, 256 rocks) combined with the 25 °C of those temperatures",
      limit: (s) => { const m = s.Ms.cat; return outOf([["muscovite Ti (11 O)", m.Ti, 0.01, 0.07], ["muscovite Fe (11 O)", m.Fe, 0.03, 0.16], ["muscovite Mg (11 O)", m.Mg, 0.01, 0.32], ["muscovite Mg/(Mg + Fe)", m.Mg / (m.Mg + m.Fe), 0.05, 0.73]]); },
      fn: (s, P) => { const m = s.Ms.cat; return Math.exp(7.258 + 0.289 * ln(m.Ti) + 0.158 * m.Mg / (m.Fe + m.Mg) + 0.031 * ln(pos(P))) + 273.15; } },

    // Al-free Mg-chlorite + 3 Mg-sudoite = 3 Mg-amesite + 7 quartz + 4 H2O, ideal site mixing, a(SiO2) = a(H2O) = 1; eq. 7 and Tables 3–4. Gives 93–234 °C for the 38 analyses of their Table 2 (paper: 91–231)
    { id: "T_Bourdelle2013", system: "chl_qz", kind: "T", src: PUB, name: "Chlorite + quartz, Bourdelle et al. (2013)", doi: "10.1007/s00410-012-0832-7", see: "±30–60 °C", prange: [0, 4], tmin: 273.15,
      range: "Rocks with quartz, 50–350 °C, below 4 kbar; no Fe³⁺ needed. Error: the authors’ estimate, about 30 °C at low temperature and 50–60 °C above 300 °C; on 38 analyses from Gulf Coast wells at 102–232 °C, not used in the calibration, it is 30 °C",
      nan: "this analysis has no or almost no octahedral vacancies (Al(VI) is not clearly above Al(IV)), so the equation has no solution: usual for chlorite formed above its limit of 350 °C or rich in Fe³⁺",
      limit: (s) => { const c = s.raw.Chl; return outOf([["chlorite K₂O + Na₂O + CaO (wt%; more points to mica or smectite layers)", num(c.K2O) + num(c.Na2O) + num(c.CaO), -Infinity, 1]]); },
      fn: (s) => {
        const c = s.Chl, am = c.AlT2 ** 2 * c.Mg23 ** 4 * c.Al14 ** 2, af = c.SiT2 ** 2 * c.Mg23 ** 4 * c.Mg14 ** 2, su = 256 * c.SiT2 * c.AlT2 * c.Al14 * pos(c.V14) * c.Mg23 ** 2 * c.Al23 ** 2;
        return 9400 / pos(23.40 - log10(am ** 3 / (af * su ** 3))) + 0.15; // no root when the vacancies are close to zero
      } },

    // Almandine + 3 Mg-celadonite = pyrope + 3 Fe-celadonite, fitted to garnet–biotite temperatures. Checked on Figs 3a and 4e of the paper
    // Anovitz & Essene (1987), eqs 23 and 31 with Table 3 (T in K): the calcite side of the calcite–dolomite solvus and its shift with FeCO3
    { id: "T_Anovitz1987", system: "cal_dol", kind: "T", src: PUB, name: "Anovitz & Essene (1987), calcite–dolomite", doi: "10.1093/petrology/28.2.389", see: "±10–43 °C", trange: [200, 900], tnote: "the temperatures of its fit", tmin: 273.15,
      range: "Calcite that grew next to dolomite or ankerite; solvus from experiments corrected to 2 kbar, well known only at 500–800 °C. No pressure term. Error: the authors' value for 500–800 °C, then RMSE on five iron-bearing calcites whose temperatures (±50 °C) were estimated from metamorphic grade",
      limit: (s) => outOf([["X(MgCO3) of calcite", s.Cal.XMg, 0.012, 0.2], ["X(FeCO3) of calcite", s.Cal.XFe, 0, 0.2], ["X(MnCO3) of calcite", s.Cal.XMn, 0, 0.06]]),
      fn: (s) => { const x = s.Cal.XMg, f = s.Cal.XFe; return pos(-2360 * x - 0.01345 / x ** 2 + 2620 * x * x + 2608 * Math.sqrt(x) + 334 + 1718 * f - 10610 * f * f + 22.49 * f / x - 26260 * f * x + 1.333 * (f / x) ** 2 + 3283700 * (f * x) ** 2); } },
    // Kaneko & Miyano (2004), eq. 13 with A5–A7: one Fe–Mg exchange, garnet after Berman (1990) with averaged parameters (those of Holdaway, 2000), J and bar. Fe2+ = 0.97 (garnet) and 0.985 (cordierite) of all Fe. Their erratum (2006) concerns garnet–biotite only
    { id: "T_Kaneko2004", system: "grt_crd", kind: "T", src: PUB, name: "Kaneko & Miyano (2004), garnet–cordierite", doi: "10.1016/j.lithos.2003.12.009", see: "±45–70 °C", trange: [500, 1050], tnote: "its experiments (650–1050 °C) and the rocks it was applied to (500–750 °C)",
      range: "Metapelites and granulites; experiments at 650–1050 °C and 4–12 kbar; with terms for Ca and Mn in garnet. Error: the authors' value, then RMSE on 61 rocks with assigned temperatures (Bhattacharya et al., 1988)",
      limit: (s) => { const g = garnetSites(s); return outOf([["cordierite Mg/(Mg + Fe)", s.Crd.XMg, 0.4, 0.95], ["garnet X(Mg)", g[1], 0.09, 0.75], ["garnet X(Ca)", g[2], 0, 0.08], ["garnet X(Mn)", g[3], 0, 0.28]]); },
      fn: (s, P) => {
        const [f, m, c, n] = garnetSites(s), x = s.Crd.XMg, y = 0.985 * (1 - x), d = x - y;
        const H = -1891 * m * m - 3874 * f * f - 1942 * c * c - 13211 * n * n + 11529 * m * f - 20278 * f * c - 24668 * m * c - 14202 * f * n - 12219 * m * n - 25418 * c * n;
        const E = -2 * m * m - 1.83 * f * f - 1.07 * c * c - 7.67 * n * n + 7.66 * m * f - 7.01 * f * c - 5.87 * m * c - 7.59 * f * n - 7.75 * m * n - 11.42 * c * n;
        const V = -0.009 * c * c - 0.005 * n * n - 0.009 * f * c + 0.067 * m * c - 0.005 * f * n - 0.005 * m * n + 0.005 * c * n;
        return (26144.7 + (0.122 - V) * (1000 * P - 1) - H + 80.44 * d) / pos(12.7094 + R * ln(f / m * (x / y)) - E - 1.642 * d);
      } },
    // Dwivedi et al. (1998), eq. 8 (T1). Their eq. 9 (T2) counts the Fe–Mg–Ca term of garnet twice (Kaneko & Miyano, 2004) and is left out; it differs by less than 30 °C
    { id: "T_Dwivedi1998", system: "grt_crd", kind: "T", src: PUB, name: "Dwivedi et al. (1998), garnet–cordierite T1", doi: "10.1127/ejm/10/2/0281", see: "±39–78 °C", trange: [650, 1000], tnote: "the temperatures of its experiments",
      range: "Experiments at 650–1000 °C and 4–12 kbar; no term for Mn in garnet; all Fe as Fe2+. Error: RMSE on its 174 experiments (22 °C without three runs that had probably not reached equilibrium), then on 61 rocks with assigned temperatures (Bhattacharya et al., 1988)",
      limit: (s) => outOf([["cordierite Mg/(Mg + Fe)", s.Crd.XMg, 0.37, 0.95], ["garnet Mg/(Mg + Fe)", s.Grt.MgNo, 0.1, 0.8], ["garnet X(Mn)", s.Grt.XSps, 0, 0.05]]),
      fn: (s, P) => {
        const { Fe, Mg, Ca } = s.Grt.cat, [f, m, c] = shares([Fe, Mg, Ca]), x = s.Crd.XMg;
        const A = -8055 * m * m - 7422 * f * f + 30954 * f * m + 1073 * c * c - 12076 * c * f - 43454 * c * m + 10464 * c * (m - f), B = 7.36 * m * m + 4.13 * f * f - 22.98 * f * m - 4.01 * c * c + 10.34 * c * f + 13.88 * c * m - 2.11 * c * (m - f);
        return (27018 + 0.13 * (1000 * P - 1) + 2024 * (2 * x - 1) - A) / pos(R * ln(f / m * (x / (1 - x))) + 12.8 + B);
      } },
    // Bhattacharya et al. (1988), eq. 6 (P in bar there). The factors are their 9.34 kJ (cordierite), 2500 and 3000 cal (garnet, Ganguly & Saxena, 1984) over R
    { id: "T_Bhattacharya1988", system: "grt_crd", kind: "T", src: PUB, name: "Bhattacharya et al. (1988), garnet–cordierite", doi: null, ref: "Am. Mineral. 73, 338–344", see: "±65–88 °C", trange: [685, 875], tnote: "the temperatures of its calibration rocks",
      range: "Granulites and contact aureoles; fitted to natural pairs assigned 685–875 °C and 3.5–7.7 kbar; all Fe as Fe2+. Error: the authors' value (60 °C in 61 of their rocks), then RMSE on 174 experiments: too low by 20 °C at 650–750 °C and by 160 °C at 1000 °C",
      limit: (s) => outOf([["cordierite Mg/(Mg + Fe)", s.Crd.XMg, 0.38, 0.92], ["garnet X_Grs + X_Sps", s.Grt.XGrs + s.Grt.XSps, -Infinity, 0.24]]),
      fn: (s, P) => { const g = s.Grt, x = s.Crd.XMg; return (1814 + 15.2 * P + 1122 * (2 * x - 1) - 1258 * (g.XPrp - g.XAlm) + 1510 * (g.XGrs + g.XSps)) / pos(1.028 - ln((1 - x) / x / (g.XAlm / g.XPrp))); } },
    { id: "T_WuZhao2006", system: "grt_ms", kind: "T", src: PUB, name: "Garnet–muscovite, Wu & Zhao (2006)", doi: "10.1093/petrology/egl047", see: "±70 °C", prange: [0.8, 11.1],
      range: "Metapelites, 452–758 °C, 0.8–11.1 kbar; for rocks without biotite. Error: the absolute error expected by the authors; the scatter against garnet–biotite temperatures of 209 rocks (58 °C) combined with the 25 °C of those temperatures gives 63 °C",
      limit: (s) => gmLimit(Object.assign({}, s, { Pl: null })),
      fn: (s, P) => {
        const g = garnetSites(s), [F, M, A] = muscoviteSites(s), [h, S, v] = garnetExcess(g).map((q) => q[0] - q[1]);
        return (2325.8 - P * (0.1 + 13.5 * v) - 0.0135 * h - 6541.2 * (F - M) - 1127.7 * A) / (1 + 0.0135 * (3 * R * ln(g[0] / g[1] * M / F) - S));
      } },
    ...[["Fe", true, "12c"], ["Mg", false, "12a"]].map(([m, fe, eq]) => ({ id: "P_WuZhao2006_" + m, system: "grt_ms_pl", kind: "P", src: PUB, name: `Wu & Zhao (2006) garnet–muscovite–plagioclase–quartz, ${m} reaction`, doi: "10.1093/petrology/egl047", see: "±1.5–2.1 kbar",
      range: `Metapelites with quartz, 452–758 °C, 0.8–11.1 kbar; needs no biotite and no Al₂SiO₅ mineral. Eq. ${eq}, fitted to GASP pressures of 103 rocks. Error: the authors’ value, then the scatter against GASP combined with the 2 kbar of GASP itself`,
      trange: [452, 758], tnote: "the temperatures of its calibration data", prange: [0.8, 11.1], limit: gmLimit, fn: (s, T) => gmpq(s, T, fe) })),

    // ---- Granulites: anorthite + pyroxene = garnet + quartz (Eckert et al., 1991, eqs 8 and 9, with the activities of Newton & Perkins, 1982, eqs 7–11) ----
    { id: "P_Eckert1991_Opx", system: "grt_opx_pl", kind: "P", src: PUB, name: "Eckert et al. (1991) garnet–orthopyroxene–plagioclase–quartz", doi: null, ref: "Am. Mineral. 76, 148–160", see: "±1.55 kbar",
      range: "Granulites and charnockites with quartz. The error covers enthalpy and entropy only, not the activity models. All Fe as Fe²⁺", ...GRANULITE,
      fn: (s, T) => { const a = npActivity(s, T), c = s.Opx.cat, m = c.Mg / (c.Mg + c.Fe); return 3.47 + 0.01307 * T + 0.003504 * T * (a.Ca + 2 * a.Mg - a.An - ln(m * m * pos(1 - c.Al_VI - c.Ti - c.Cr) * pos(1 - c.Ca - c.Na - c.Mn))); } },
    { id: "P_Eckert1991_Cpx", system: "grt_cpx_pl", kind: "P", src: PUB, name: "Eckert et al. (1991) garnet–clinopyroxene–plagioclase–quartz", doi: null, ref: "Am. Mineral. 76, 148–160", see: "±1.9 kbar",
      range: "Mafic granulites with quartz. The error covers enthalpy and entropy only, not the activity models. All Fe as Fe²⁺", ...GRANULITE,
      fn: (s, T) => { const a = npActivity(s, T), c = s.Cpx.cat; return 2.60 + 0.01718 * T + 0.003596 * T * (2 * a.Ca + a.Mg - a.An - ln(c.Ca * c.Mg)); } }, // Ca in M2, Mg in M1
    // ---- Garnet amphibolites: 6 anorthite + 3 tremolite = 2 grossular + pyrope + 3 tschermakite + 6 quartz, and its Fe equivalent (Kohn & Spear, 1990) ----
    ...["Mg", "Fe"].map((M) => ({ id: "P_KohnSpear1990_" + M, system: "grt_amp_pl", kind: "P", src: PUB, name: `Kohn & Spear (1990) garnet–hornblende–plagioclase–quartz, ${M} reaction`, doi: null, ref: "Am. Mineral. 75, 89–96", see: "±0.8–1.3 kbar",
      range: "Garnet amphibolites with quartz, 520–800 °C. Error: the scatter over the 37 calibration rocks, then combined with the error of their own pressures (1 kbar)",
      trange: [520, 800], tnote: "the temperatures of its calibration rocks", prange: [2.75, 13.1],
      limit: (s) => { const c = s.Amp.c23; return outOf([["amphibole Al (23 O)", c.Al, 1.9, 3.75], ["amphibole Ti (23 O)", c.Ti, -Infinity, 0.275], ["amphibole Ca (23 O)", c.Ca, 1.5, Infinity], ["amphibole Na (23 O)", c.Na, 0.3, 0.6], ["amphibole K (23 O)", c.K, -Infinity, 0.4], ["amphibole Fe/(Fe + Mg)", c.Fe / (c.Fe + c.Mg), 0.4, 0.6], ["garnet X(Mn)", s.Grt.XSps, -Infinity, 0.15], ["plagioclase X(An)", s.Pl.An, 0.15, 0.7]]); }, // their Table 5
      fn: (s, T) => {
        const { XAlm: A, XPrp: P, XGrs: G, XSps: S } = s.Grt, c = s.Amp.c23, w = (13800 - 6.28 * T) / (R * T), Si = (c.Si - 4) / 4, x = M === "Mg" ? c.Mg / (c.Fe + c.Mg) : c.Fe / (c.Fe + c.Mg);
        const grs = 3 * (ln(G) + w * (P * P + A * P + P * S)), py = 3 * (M === "Mg" ? ln(P) + w * (G * G + A * G + G * S) : ln(A) - w * P * G), an = ln(s.Pl.An) + 610.34 / T - 0.3837;
        const lnK = 2 * grs + py + 3 * (ln(256 / 27 * pos(1 - Si)) - ln(Si) - ln(x)) - 6 * an; // tschermakite 256/27 X(Al)X(Si)³x, tremolite X(Si)⁴x²
        return (M === "Mg" ? (79507 + T * (29.14 + R * lnK)) / 10.988 : (35327 + T * (56.09 + R * lnK)) / 11.906) / 1000;
      } })),

    // ---- Two pyroxenes (Brey & Köhler, 1990) ----------------------------------------------
    { id: "T_Brey1990", system: "two_px", kind: "T", src: PUB, name: "Brey & Köhler (1990) two-pyroxene (T_BKN)", doi: "10.1093/petrology/31.6.1353", see: "±15–89 °C",
      range: "Four-phase lherzolites, 900–1400 °C, 10–60 kbar; reads high for clinopyroxene rich in Na (Taylor, 1998)",
      // eq. (9): T = [23 664 + (24.9 + 126.3 X_Fe^cpx)P] / [13.38 + (ln K_D*)² + 11.59 X_Fe^opx];
      // eqs (7)–(8): Ca* = Ca/(1 − Na), K_D* = (1 − Ca*)cpx/(1 − Ca*)opx; X_Fe = Fe/(Fe + Mg)
      fn: (s, P) => {
        const c = s.Cpx.cat, o = s.Opx.cat, caStar = (x) => x.Ca / (1 - x.Na);
        const KD = (1 - caStar(c)) / (1 - caStar(o));
        return (23664 + (24.9 + 126.3 * c.Fe / (c.Fe + c.Mg)) * P) / (13.38 + ln(KD) ** 2 + 11.59 * o.Fe / (o.Fe + o.Mg));
      } },
    { id: "T_Brey1990_CaOpx", system: "two_px", kind: "T", src: PUB, name: "Brey & Köhler (1990) Ca-in-Opx", doi: "10.1093/petrology/31.6.1353", see: "±19–77 °C",
      range: "Opx coexisting with Cpx; 900–1400 °C", fn: (s, P) => (6425 + 26.4 * P) / (-ln(s.Opx.cat.Ca) + 1.843) },
    { id: "T_Nimis2010_CaOpx", system: "two_px", kind: "T", src: PUB, name: "Ca-in-Opx, corrected by Nimis & Grütter (2010)", doi: "10.1007/s00410-009-0455-9", see: "±25–77 °C",
      range: "Opx coexisting with Cpx in mantle rocks, 700–1400 °C; Brey & Köhler (1990) adjusted to the two-pyroxene thermometer of Taylor (1998)", fn: (s, P) => { const t = (6425 + 26.4 * P) / (1.843 - ln(s.Opx.cat.Ca)) - 273.15; return -628.7 + 2.069 * t - 4.53e-4 * t * t + 273.15; } },
    { id: "T_Brey1990_Na", system: "two_px", kind: "T", src: PUB, name: "Brey & Köhler (1990) Na partitioning", doi: "10.1093/petrology/31.6.1353", see: "±56 °C",
      range: "Natural lherzolites; D_Na = Na(opx)/Na(cpx); ±56 °C is the agreement with T_BKN (eq. 11)", fn: (s, P) => (35000 + 61.5 * P) / (ln(s.Opx.cat.Na / s.Cpx.cat.Na) ** 2 + 19.8) },

    // ---- Olivine–spinel oxybarometry ---------------------------------------------------------
    { id: "fO2_Ballhaus1991", system: "ol_sp", kind: "fO2", src: PUB, name: "Ballhaus et al. (1991) ΔFMQ", doi: "10.1007/BF00311183", see: "±0.4 log units",
      range: "Spinel peridotites; Opx-saturated; Fe3+ from spinel stoichiometry",
      fn: (s, T, P) => {
        const xFe = 1 - s.Ol.Fo, sp = s.Sp;
        return 0.27 + 2505 / T - 400 * (P / 10) / T - 6 * log10(xFe) - 3200 * (1 - xFe) ** 2 / T
          + 2 * log10(sp.XFe2) + 4 * log10(sp.XFe3) + 2630 * sp.XAl ** 2 / T;
      } },

    // ---- Trace-element thermometers (ppm and activities) --------------------------------------
    { id: "T_Watson2006_TiZrc", system: "trace", kind: "T", src: PUB, name: "Ti-in-zircon, Watson et al. (2006)", doi: "10.1007/s00410-006-0068-5", see: "±10–43 °C", prange: [5, 20], pnote: "has no pressure term",
      range: "a_TiO2 ≈ 1, a_SiO2 = 1; about 10 kbar", inputs: ["Ti_zrc"], limit: (s) => noActivity("aTiO2")(s) || noActivity("aSiO2")(s), fn: (s) => 5080 / (6.01 - log10(s.Trace.Ti_zrc)) },
    { id: "T_FerryWatson2007_TiZrc", system: "trace", kind: "T", src: PUB, name: "Ti-in-zircon, Ferry & Watson (2007)", doi: "10.1007/s00410-007-0201-0", see: "±10–43 °C", prange: [5, 20], pnote: "has no pressure term",
      range: "Activity-corrected; about 10 kbar", inputs: ["Ti_zrc", "aTiO2", "aSiO2"],
      fn: (s) => { const t = s.Trace; return 4800 / (5.711 - log10(t.Ti_zrc) - log10(t.aSiO2) + log10(t.aTiO2)); } },
    // f = share of Ti on the Si site; only that share follows TiO2 + SiO2 = TiSiO4. Eq. as in the paper, checked against the full text
    { id: "T_Crisp2023_TiZrc", system: "trace", kind: "T", src: PUB, name: "Ti-in-zircon, Crisp et al. (2023)", doi: "10.1016/j.gca.2023.04.031", see: "±40 °C", prange: [0, 65],
      range: "Activity-corrected and pressure-dependent; 0.001–65 kbar", inputs: ["Ti_zrc", "aTiO2", "aSiO2"],
      fn: (s, P) => { const t = s.Trace, p = P / 10, f = 1 / (1 + 10 ** -(3.37 - 0.77 * p)); return 4800 / (5.84 - 0.12 * p - 0.0056 * p ** 3 - log10(t.aSiO2) + log10(t.aTiO2) - log10(t.Ti_zrc * f)); } },
    { id: "T_Watson2006_ZrRt", system: "trace", kind: "T", src: PUB, name: "Zr-in-rutile, Watson et al. (2006)", doi: "10.1007/s00410-006-0068-5", see: "±10–25 °C", prange: [5, 15], pnote: "has no pressure term",
      range: "Rutile + zircon + quartz; about 10 kbar", inputs: ["Zr_rt"], limit: noActivity("aSiO2"), fn: (s) => 4470 / (7.36 - log10(s.Trace.Zr_rt)) },
    { id: "T_FerryWatson2007_ZrRt", system: "trace", kind: "T", src: PUB, name: "Zr-in-rutile, Ferry & Watson (2007)", doi: "10.1007/s00410-007-0201-0", see: "±10–25 °C", prange: [5, 15], pnote: "has no pressure term",
      range: "Activity-corrected; about 10 kbar", inputs: ["Zr_rt", "aSiO2"], fn: (s) => 4530 / (7.420 - log10(s.Trace.aSiO2) - log10(s.Trace.Zr_rt)) },
    ...[["alpha", "α-quartz", 83.9, 0.410, 0.1428], ["beta", "β-quartz", 85.7, 0.473, 0.1453], ["coe", "coesite", 88.1, 0.206, 0.1412]].map(([k, lbl, a, b, c]) => ({
      id: "T_Tomkins2007_" + k, system: "trace", kind: "T", src: PUB, name: `Zr-in-rutile, Tomkins et al. (2007), ${lbl} field`, doi: "10.1111/j.1525-1314.2007.00724.x", see: "±20 °C", field: k,
      range: `Rutile + zircon + ${lbl}; α/β-quartz boundary ≈ T(°C) = 430 + 25P(kbar)`, inputs: ["Zr_rt"], limit: noActivity("aSiO2"),
      fn: (s, P) => (a + b * P) / (c - 0.0083144 * ln(s.Trace.Zr_rt)) + 0.15 })),
    // Kohn (2020), calibrations on experiments + natural rocks, his "combined model", eqs 9 and 11 (P in bar, ppm Zr, R in J/mol/K)
    ...[["qtz", "quartz", 71360, 0.378, 130.66], ["coe", "coesite", 73910, 0.247, 129.65]].map(([k, lbl, a, b, c]) => ({
      id: "T_Kohn2020_" + k, system: "trace", kind: "T", src: PUB, name: `Zr-in-rutile, Kohn (2020), ${lbl} field`, doi: "10.2138/am-2020-7091", see: "±15–24 °C", field: k,
      range: `Rutile + zircon + ${lbl}; fitted to experiments and natural rocks; reads higher than the others above about 1000 °C`, inputs: ["Zr_rt"], limit: noActivity("aSiO2"),
      fn: (s, P) => { const x = s.Trace.Zr_rt; return (a + b * 1000 * P - 0.130 * x) / (c - 8.314462618 * ln(x)); } })),
    { id: "T_Hayden2008_ZrTtn", system: "trace", kind: "T", src: PUB, name: "Zr-in-titanite, Hayden et al. (2008)", doi: "10.1007/s00410-007-0256-y", see: "±20 °C", prange: [2, 24],
      range: "Titanite + rutile/zircon/quartz buffered; 2–24 kbar", inputs: ["Zr_ttn", "aTiO2", "aSiO2"],
      fn: (s, P) => { const t = s.Trace; return (7708 + 960 * P / 10) / (10.52 - log10(t.Zr_ttn) - log10(t.aTiO2) - log10(t.aSiO2)) + 0.15; } },
    { id: "T_Henry2005_TiBt", system: "trace", kind: "T", src: PUB, name: "Ti-in-biotite, Henry et al. (2005)", doi: "10.2138/am.2005.1498", see: "±24–62 °C", prange: [3, 6], pnote: "has no pressure term", limit: (s) => outOf([["biotite Ti (22 O)", s.Trace.Ti_bt_apfu, 0.04, 0.6], ["biotite X(Mg)", s.Trace.XMg_bt, 0.275, 1]]),
      range: "Graphitic peraluminous metapelites with ilmenite/rutile, 3–6 kbar, 480–800 °C; Ti 0.04–0.6 apfu, X_Mg 0.275–1 (22 O). Error: the authors’ value, then the scatter against garnet–biotite temperatures of 224 metapelites, not all graphitic. Results above 700 °C are on average 100 °C higher than garnet–biotite", inputs: ["Ti_bt_apfu", "XMg_bt"],
      fn: (s) => { const t = s.Trace; return Math.pow((ln(t.Ti_bt_apfu) + 2.3594 + 1.7283 * t.XMg_bt ** 3) / 4.6482e-9, 0.333) + 273.15; } },
    // Ti-in-quartz: second error and pressure range = the runs of the other studies each equation agrees with (119 runs of four studies); below 5 kbar Zhang and Huang & Audétat, above it Thomas and Osborne
    { id: "T_Thomas2010_TiQz", system: "trace", kind: "T", src: PUB, name: "Ti-in-quartz, Thomas et al. (2010)", doi: "10.1007/s00410-010-0505-3", see: "±20–30 °C", prange: [5, 20], pnote: "reads 100–145 °C too low on 28 experiments of others at 0.5–4 kbar",
      range: "5–20 kbar, 700–940 °C experiments", inputs: ["Ti_qz", "aTiO2"],
      fn: (s, P) => {
        const t = s.Trace; return (60952 + 1741 * P) / (1.520 - R * ln(xTiO2qz(t.Ti_qz)) + R * ln(t.aTiO2)); } },
    // The abstract and eq. 7 print −[P(−2.625 + 0.0403P)], with which Ti would increase with P; the sign used here fits the 67 runs of their Table 1 to 18 °C (as printed: hundreds of °C)
    { id: "T_Osborne2022_TiQz", system: "trace", kind: "T", src: PUB, name: "Ti-in-quartz, Osborne et al. (2022)", doi: "10.1007/s00410-022-01896-8", see: "±22–40 °C", prange: [5, 30], pnote: "reads 140–190 °C too low on 28 experiments of others at 0.5–4 kbar",
      range: "2–30 kbar, 550–1050 °C experiments", inputs: ["Ti_qz", "aTiO2"],
      fn: (s, P) => { const t = s.Trace; return 1000 * (55.287 + P * (2.625 - 0.0403 * P)) / (R * (ln(t.aTiO2) - ln(xTiO2qz(t.Ti_qz)))); } },
    { id: "T_Zhang2020_TiQz", system: "trace", kind: "T", src: PUB, name: "Ti-in-quartz, Zhang et al. (2020)", doi: "10.1016/j.epsl.2020.116213", see: "±70–80 °C", prange: [0.5, 4],
      range: "Quartz grown from silicic melt; 0.5–4 kbar, 700–900 °C experiments", inputs: ["Ti_qz", "aTiO2"],
      fn: (s, P) => { const t = s.Trace; return (1948.4 + 981.4 * P ** 0.2) / (5.3226 - log10(t.Ti_qz) + log10(t.aTiO2)); } },
    { id: "T_Huang2012_TiQz", system: "trace", kind: "T", src: PUB, name: "Ti-in-quartz, Huang & Audétat (2012)", doi: "10.1016/j.gca.2012.01.009", see: "±30–68 °C", prange: [1, 5], pnote: "reads 100 °C too high on average on 86 experiments of others at 5–30 kbar",
      range: "Rutile-saturated; 1–10 kbar, 600–850 °C experiments", inputs: ["Ti_qz"], limit: noActivity("aTiO2"), fn: (s, P) => (2794.3 + 660.53 * Math.pow(P, 0.35)) / (5.6459 - log10(s.Trace.Ti_qz)) },

    // ---- Raman spectrum of carbonaceous material (graphite): R2 = D1/(G + D1 + D2) peak areas, FWHM_D1 = width of the D1 band in cm⁻¹. Peak temperature, no pressure term ----
    { id: "T_Beyssac2002_Raman", system: "trace", kind: "T", src: PUB, name: "Raman of graphite (R2), Beyssac et al. (2002)", doi: "10.1046/j.1525-1314.2002.00408.x", see: "±50 °C", trange: [330, 650], tnote: "the temperatures of its calibration samples",
      range: "Regional metamorphism of sedimentary rocks, 330–650 °C; mean R2 of many spectra; not for meteorites", inputs: ["R2_Raman"], limit: (s) => outOf([["R2", s.Trace.R2_Raman, 0, 0.7]]), fn: (s) => 641 - 445 * s.Trace.R2_Raman + 273.15 },
    { id: "T_Aoya2010_Raman", system: "trace", kind: "T", src: PUB, name: "Raman of graphite (R2), Aoya et al. (2010)", doi: "10.1111/j.1525-1314.2010.00896.x", see: "±30–50 °C", prange: [0, 3], pnote: "was made for contact metamorphism", trange: [340, 655], tnote: "the temperatures of its calibration samples",
      range: "Contact metamorphism of sedimentary rocks, 340–655 °C, below 3 kbar; 532 nm laser; mean R2 of about 50 spectra; not for meteorites", inputs: ["R2_Raman"], limit: (s) => outOf([["R2", s.Trace.R2_Raman, 0, 0.7]]),
      fn: (s) => { const r = s.Trace.R2_Raman; return 672.3 - 637.1 * r + 221.0 * r * r + 273.15; } },
    // Their Table 2: all samples metamorphosed at 410–655 °C have widths of 32–44 cm⁻¹, as the one at 380 °C (42.5)
    { id: "T_Kouketsu2014_Raman", system: "trace", kind: "T", src: PUB, name: "Raman of graphite (D1 width), Kouketsu et al. (2014)", doi: "10.1111/iar.12057", see: "±30 °C", trange: [150, 400], tnote: "the temperatures of its calibration samples", tmin: 273.15,
      range: "Low-grade metamorphism of sedimentary rocks, 150–400 °C; mean width of many spectra; not for meteorites", inputs: ["FWHM_D1"], fn: (s) => 478 - 2.15 * s.Trace.FWHM_D1 + 273.15 },

    // ---- Monazite next to xenotime: Gratz & Heinrich (1997), eq. 1, X = (1.459 + 0.0852 P) exp(0.002274 t) / 100 with t in °C, solved for t ----
    { id: "T_Gratz1997_Mnz", system: "trace", kind: "T", src: PUB, name: "Monazite–xenotime, Gratz & Heinrich (1997)", doi: "10.2138/am-1997-7-816", see: "±37–65 °C", trange: [300, 1000], tnote: "the temperatures of its experiments", tmin: 273.15, prange: [2, 15],
      range: "Experiments with (Ce,Y)PO4, 300–1000 °C, 2–15 kbar; natural metapelites of 400–700 °C follow the same curve when Y + Gd to Lu are added up. Only for monazite that grew next to xenotime; without xenotime the result is a minimum. Error: RMSE on 20 experiments with compositions from X-ray diffraction, then on 7 with the microprobe",
      inputs: ["XY_mnz"], limit: (s) => outOf([["X(Y + Gd to Lu) of monazite", s.Trace.XY_mnz, 0.03, 0.2]]), fn: (s, P) => ln(pos(100 * s.Trace.XY_mnz / (1.459 + 0.0852 * P))) / 0.002274 + 273.15 },

    // ---- Accessory-mineral saturation; D_Zr = 497,644 ppm (stoichiometric Zr in zircon) / Zr_melt; apatite 42 wt% P2O5 ----
    { id: "T_Watson1983_Zrc", system: "liq_only", kind: "T", src: PUB, name: "Zircon saturation, Watson & Harrison (1983)", doi: "10.1016/0012-821X(83)90211-X", see: "±30–70 °C",
      range: "Zircon-saturated crustal melts, 750–1020 °C, M = (Na + K + 2Ca)/(Al·Si) 0.9–1.7; requires Zr (ppm) in melt", limit: (s) => outOf([["melt M", zirconM(s.Liq.cf), 0.9, 1.7]]),
      fn: (s) => 12900 / (ln(497644 / pos(liqWt(s, "Zr_ppm"))) + 3.80 + 0.85 * (zirconM(s.Liq.cf) - 1)) },
    { id: "T_Boehnke2013_Zrc", system: "liq_only", kind: "T", src: PUB, name: "Zircon saturation, Boehnke et al. (2013)", doi: "10.1016/j.chemgeo.2013.05.028", see: "±30–90 °C",
      range: "Zircon-saturated crustal melts, 700–1020 °C, M = (Na + K + 2Ca)/(Al·Si) 0.9–2.1; requires Zr (ppm) in melt", limit: (s) => outOf([["melt M", zirconM(s.Liq.cf), 0.88, 2.1]]),
      fn: (s) => 10108 / (ln(497644 / pos(liqWt(s, "Zr_ppm"))) + 1.48 + 1.16 * (zirconM(s.Liq.cf) - 1)) },
    // log Zr = 0.96 − 5790/T − 1.28P + 12.39Λ + 0.83x(H2O) + 2.06PΛ, P in GPa. Λ: water-free optical basicity weighted by oxygen; x(H2O): mole fraction among the oxides
    // (both as in the authors' table of 626 experiments, reproduced to 0.1 °C). Errors of the three zircon equations: RMSE on that table inside the stated limits, own calibration runs left out for the older two
    { id: "T_Crisp2022_Zrc", system: "liq_only", kind: "T", src: PUB, name: "Zircon saturation, Crisp & Berry (2022)", doi: "10.1007/s00410-022-01925-6", see: "±70 °C", prange: [0, 20], pnote: "reads about 120 °C too high on ten experiments at 24–25 kbar",
      trange: [750, 1620], tnote: "the temperatures of its calibration data",
      range: "Zircon-saturated melts from basalt to rhyolite, 40–80 wt% SiO2, 0–17 wt% H2O, 750–1620 °C; requires Zr (ppm) and H2O in melt (without H2O a wet granite reads about 25 °C too high)",
      limit: (s) => outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), 40, 80], ["melt optical basicity", meltBasicity(s).L, 0.513, 0.611], ["melt H2O (wt%)", liqWt(s, "H2O"), 0, 17]]),
      fn: (s, P) => { const { L, xH2O } = meltBasicity(s), p = P / 10; return 5790 / (0.96 - 1.28 * p + 12.39 * L + 0.83 * xH2O + 2.06 * p * L - log10(pos(liqWt(s, "Zr_ppm")))); } },
    { id: "T_Harrison1984_Ap", system: "liq_only", kind: "T", src: PUB, name: "Apatite saturation, Harrison & Watson (1984)", doi: "10.1016/0016-7037(84)90403-4", see: "±50–75 °C",
      range: "Apatite-saturated melts that are not peraluminous, 850–1500 °C, 45–75 wt% SiO2, 0–10 wt% H2O",
      limit: (s) => { const a = meltASI(s.Liq.cf); return a > 1.1 ? `peraluminous melt, Al/(2Ca + Na + K) = ${a.toFixed(2)}: this equation gives too high temperatures above about 1.1` : null; },
      fn: (s) => { const x = liqWt(s, "SiO2") / 100 - 0.5; return (8400 + x * 2.64e4) / (ln(42 / pos(liqWt(s, "P2O5"))) + 3.1 + 12.4 * x); } },
    { id: "T_Klein2026_Ap", system: "liq_only", kind: "T", src: PUB, name: "Apatite saturation, Klein et al. (2026)", doi: "10.1007/s00410-026-02300-5", see: "±32 °C", prange: [0, 20],
      range: "Apatite-saturated melts, 680–1150 °C, up to 20 kbar, SiO2 ≥ 45 wt% (anhydrous); not for whitlockite or merrillite", limit: kleinLimit,
      fn: (s) => { const w = liqDry(s, "SiO2") / 100; return 1e4 * (6.71 - 7.15 * w) / (50.15 - 55.6 * w + 2.50 * meltASI(s.Liq.cf) - log10(pos(liqWt(s, "P2O5")))); } }
  ];

  // ---- Putirka (2008), Rev. Mineral. Geochem. 69, 61–120; equation numbers are the paper's ----------------------
  // l = melt cation fractions (Table 1); X_Al^cpx etc. are cations on 6 O; Mg# = Mg/(Mg + Fe) with total Fe.
  const P08 = "10.2138/rmg.2008.69.3", K = 273.15;
  const p08 = (id, system, kind, name, see, range, fn) => ({ id, system, kind, src: PUB, name: `Putirka (2008) ${name}`, doi: P08, see, range, fn });
  const dMg = (s) => s.Ol.cf.Mg / s.Liq.p.Mg; // D_Mg(ol/liq), cation fractions
  const anCaAlSi = (s) => { const l = s.Liq.p; return ln(s.Pl.An / (l.Ca * l.Al ** 2 * l.Si ** 2)); };
  /** Fe3+ by charge balance after Papike et al. (1974), limited to 0 ≤ Fe3+ ≤ Fe (eqs 38–39). */
  const papikeFe2 = (c, P) => c.Fe - Math.min(c.Fe, Math.max(0, P.AlIV + c.Na - P.AlVI - c.Cr - 2 * c.Ti));
  function aEnOpxWB(o, P) { // eq. 38: enstatite activity in opx after Wood & Banno (1973), 6 O
    const fe2 = papikeFe2(o, P), fe3 = o.Fe - fe2;
    return (0.5 * o.Mg / (o.Ca + 0.5 * o.Mg + 0.5 * fe2 + o.Mn + o.Na)) * (0.5 * o.Mg / (0.5 * fe2 + fe3 + P.AlVI + o.Ti + o.Cr + 0.5 * o.Mg));
  }
  const twoPxTerms = (s) => {
    const c = s.Cpx.cat, o = s.Opx.cat, cp = s.Cpx.P, op = s.Opx.P;
    return { c, o, cp, op, Kf: o.Ca / (1 - c.Ca), lnEnFs: ln(cp.EnFs / op.Fm2Si2O6) };
  };
  EQUATIONS.push(
    // Liquid-only (saturation) thermometers
    p08("T_Put2008_eq13", "liq_only", "T", "eq. 13, olivine-saturated MgO", "±71 °C", "Olivine-saturated liquids; MgO in wt%", (s) => 26.3 * liqWt(s, "MgO") + 994.4 + K),
    p08("T_Put2008_eq14", "liq_only", "T", "eq. 14, olivine-saturated (P-independent)", "±51 °C", "Olivine-saturated liquids, 0.0001–14.4 GPa, 729–2000 °C; oxides in wt%",
      (s) => 754 + 190.6 * s.Liq.MgNo + 25.52 * liqWt(s, "MgO") + 9.585 * liqWt(s, "FeOt") + 14.87 * (liqWt(s, "Na2O") + liqWt(s, "K2O")) - 9.176 * s.Liq.H2O + K),
    p08("T_Put2008_eq15", "liq_only", "T", "eq. 15, olivine-saturated (P-dependent)", "±60 °C", "Olivine-saturated liquids, 0.0001–14.4 GPa, 729–2000 °C; oxides in wt%",
      (s, P) => 815.3 + 265.5 * s.Liq.MgNo + 15.37 * liqWt(s, "MgO") + 8.61 * liqWt(s, "FeOt") + 6.646 * (liqWt(s, "Na2O") + liqWt(s, "K2O")) + 39.16 * (P / 10) - 12.83 * s.Liq.H2O + K),
    p08("T_Put2008_eq16", "liq_only", "T", "eq. 16, Ol + Pl + Cpx saturated", "±19–26 °C", "Liquids saturated in olivine + plagioclase + clinopyroxene; oxide mole fractions",
      (s, P) => { const m = s.Liq.mf; return -583 + 3141 * m.SiO2 + 15779 * m.Al2O3 + 1338.6 * m.MgO - 31440 * m.SiO2 * m.Al2O3 + 77.67 * (P / 10) + K; }),
    p08("T_Put2008_eq28b_opx_sat", "liq_only", "T", "eq. 28b, orthopyroxene saturation", "±48 °C", "Orthopyroxene-saturated liquids, 750–1600 °C",
      (s, P) => { const l = s.Liq, Pg = P / 10; return (5573.8 + 587.9 * Pg - 61 * Pg ** 2) / (5.3 - 0.633 * ln(l.MgNo) - 3.97 * l.CNM + 0.06 * l.NF + 24.7 * l.p.Ca ** 2 + 0.081 * l.H2O + 0.156 * Pg) + K; }),
    p08("T_Put2008_eq34_cpx_sat", "liq_only", "T", "eq. 34, clinopyroxene saturation", "±45 °C", "Clinopyroxene-saturated liquids, P < 70 kbar",
      (s, P) => { const l = s.Liq.p; return 1e4 / (6.39 + 0.076 * s.Liq.H2O - 5.55 * l.Ca * l.Si - 0.386 * ln(l.Mg) - 0.046 * P + 2.2e-4 * P ** 2); }),
    p08("T_Put2008_eq26_plag_sat", "liq_only", "T", "eq. 26, plagioclase saturation", "±37 °C", "Plagioclase-saturated liquids",
      (s, P) => { const l = s.Liq.p; return 1e4 / (10.86 - 9.7654 * l.Si + 4.241 * l.Ca - 55.56 * l.Ca * l.Al + 37.50 * l.K * l.Al + 11.206 * l.Si ** 3 - 3.151e-2 * P + 0.1709 * s.Liq.H2O); }),
    p08("T_Put2008_eq24c_kspar_sat", "liq_only", "T", "eq. 24c, alkali feldspar saturation", "not stated", "Alkali feldspar-saturated liquids",
      (s, P) => { const l = s.Liq.p; return 1e4 / (14.6 + 0.055 * s.Liq.H2O - 0.06 * P - 99.6 * l.Na * l.Al - 2313 * l.Ca * l.Al + 395 * l.K * l.Al - 151 * l.K * l.Si + 15037 * l.Ca ** 2); }),

    // Olivine–liquid
    p08("T_Put2008_eq19", "ol_liq", "T", "eq. 19 (Beattie, 1993, recast)", "±53 °C", "Anhydrous systems; D_Mg = X_Mg(ol)/X_Mg(liq), cation fractions",
      // printed "(P(GPa)·10⁹ − 10⁻⁵)": the 1-bar reference is 10⁵ Pa (the printed exponent is a typesetting slip; effect < 0.01 K)
      (s, P) => { const l = s.Liq; return (13603 + 4.943e-7 * ((P / 10) * 1e9 - 1e5)) / (6.26 + 2 * ln(dMg(s)) + 2 * ln(1.5 * l.CNM) + 2 * ln(3 * l.p.Si) - l.NF); }),
    p08("T_Put2008_eq21", "ol_liq", "T", "eq. 21", "±52 °C", "Hydrous and anhydrous; H2O and Na2O + K2O in wt%",
      (s, P) => (55.09 * (P / 10) + 4430) / (ln(dMg(s)) + 2.158 + 6.213e-2 * s.Liq.H2O - 5.115e-2 * (liqWt(s, "Na2O") + liqWt(s, "K2O"))) + K),
    p08("T_Put2008_eq22", "ol_liq", "T", "eq. 22", "±43 °C", "Hydrous and anhydrous; best when H2O is present",
      (s, P) => { const l = s.Liq, Pg = P / 10; return (15294.6 + 1318.8 * Pg + 2.4834 * Pg ** 2) / (8.048 + 2.8352 * ln(dMg(s)) + 2.097 * ln(1.5 * l.CNM) + 2.575 * ln(3 * l.p.Si) - 1.41 * l.NF + 0.222 * l.H2O + 0.5 * Pg) + K; }),

    // Plagioclase–liquid, alkali feldspar–liquid, two feldspars
    p08("T_Put2008_eq23", "plag_liq", "T", "eq. 23", "±43 °C", "Plagioclase–liquid; H2O in wt%",
      (s, P) => { const l = s.Liq.p; return 1e4 / (6.12 + 0.257 * anCaAlSi(s) - 3.166 * l.Ca - 3.137 * (l.Al / (l.Al + l.Si)) + 1.216 * s.Pl.Ab ** 2 - 2.475e-2 * P + 0.2166 * s.Liq.H2O); }),
    p08("T_Put2008_eq24a", "plag_liq", "T", "eq. 24a", "±36 °C", "Plagioclase–liquid, global calibration; H2O in wt%",
      (s, P) => { const l = s.Liq.p; return 1e4 / (6.4706 + 0.3128 * anCaAlSi(s) - 8.103 * l.Si + 4.872 * l.K + 1.5346 * s.Pl.Ab ** 2 + 8.661 * l.Si ** 2 - 3.341e-2 * P + 0.18047 * s.Liq.H2O); }),
    p08("P_Put2008_eq25", "plag_liq", "P", "eq. 25a (Putirka, 2005)", "±3.8 kbar", "Plagioclase–liquid barometer; not recommended outside well-studied natural compositions",
      (s, T) => { const l = s.Liq.p, pl = s.Pl; return -42.2 + 4.94e-2 * T + 1.16e-2 * T * ln((pl.Ab * l.Al * l.Ca) / (pl.An * l.Na * l.Si)) - 382.3 * l.Si ** 2 + 514.2 * l.Si ** 3 - 19.6 * ln(pl.Ab) - 139.8 * l.Ca + 287.2 * l.Na + 163.9 * l.K; }),
    p08("H_Put2008_eq25b", "plag_liq", "H2O", "eq. 25b hygrometer", "±1.1 wt%", "Plagioclase–liquid; very sensitive to T (±38 °C ≈ ±1 wt%)",
      (s, T, P) => { const l = s.Liq.p; return 25.95 - 0.0032 * (T - K) * anCaAlSi(s) - 18.9 * l.K + 14.5 * l.Mg - 40.3 * l.Ca + 5.7 * s.Pl.An ** 2 + 0.108 * P; }),
    p08("T_Put2008_eq24b", "kfs_liq", "T", "eq. 24b", "±23 °C", "Alkali feldspar–liquid, natural compositions, T < 1050 °C",
      (s, P) => { const l = s.Liq.p; return 1e4 / (17.3 - 1.03 * ln(s.Kfs.Ab / (l.Na * l.Al * l.Si ** 3)) - 200 * l.Ca - 2.42 * l.Na - 29.8 * l.K + 13500 * (l.Ca - 0.0037) ** 2 - 550 * (l.K - 0.056) * (l.Na - 0.089) - 0.078 * P); }),
    { id: "T_FL1988_Ab", system: "two_fsp", kind: "T", src: PUB, name: "Fuhrman & Lindsley (1988) T(Ab)", doi: null, ref: "Am. Mineral. 73, 201–215", see: "±40–59 °C",
      range: "Ternary feldspars; calibrated at 750–900 °C and 0.5–1 kbar. Compositions may move by up to 2 mol% to the most concordant T(Ab), T(Or) and T(An), as in the authors' program; see the equilibrium test for their spread. ±40 °C after the authors; RMSE 59 °C, mean −31 °C on the 20 experiments of Elkins & Grove (1990), 650–900 °C, 1–3 kbar",
      fn: (s, P) => { const t = feldsparT(s, P); return t ? t.Ab : NaN; } },
    { id: "T_EG1990_Ab", system: "two_fsp", kind: "T", src: PUB, name: "Elkins & Grove (1990) T(Ab)", doi: null, ref: "Am. Mineral. 75, 544–559", see: "±20–41 °C",
      range: "Ternary feldspars; calibrated at 650–900 °C and 1–3 kbar, same search as Fuhrman & Lindsley (1988). ±20 °C for most calibration data with adjusted compositions, RMSE 41 °C with the compositions as analysed",
      fn: (s, P) => { const t = feldsparT(s, P, FSP_EG); return t ? t.Ab : NaN; } },
    p08("T_Put2008_eq27a", "two_fsp", "T", "eq. 27a", "±23–44 °C", "Plagioclase + alkali feldspar; ±23 °C calibration, ±44 °C test data",
      (s, P) => { const a = s.Kfs, pl = s.Pl; return 1e4 / (9.8 - 0.098 * P - 2.46 * ln(a.Ab / pl.Ab) - 14.2 * a.cf.Si + 423 * a.cf.Ca - 2.42 * ln(a.An) - 11.4 * pl.An * pl.Ab) + K; }),
    p08("T_Put2008_eq27b", "two_fsp", "T", "eq. 27b", "±30 °C", "Plagioclase + alkali feldspar, global calibration",
      (s, P) => { const a = s.Kfs, pl = s.Pl; return (-442 - 3.72 * P) / (-0.11 + 0.1 * ln(a.Ab / pl.Ab) - 3.27 * a.An + 0.098 * ln(a.An) + 0.52 * pl.An * pl.Ab) + K; }),

    // Orthopyroxene–liquid and orthopyroxene-only
    p08("T_Put2008_eq28a", "opx_liq", "T", "eq. 28a", "±26–41 °C", "750–1600 °C, 0.0001–11 GPa, 33–77 wt% SiO2, 0–14.2 wt% H2O; Fm = Fe + Mn + Mg",
      (s, P) => { const l = s.Liq.p, o = s.Opx; return 1e4 / (4.07 - 0.329 * (P / 10) + 0.12 * s.Liq.H2O + 0.567 * ln(o.P.Fm2Si2O6 / (l.Si ** 2 * (l.Fe + l.Mn + l.Mg) ** 2)) - 3.06 * l.Mg - 6.17 * l.K + 1.89 * s.Liq.MgNo + 2.57 * o.cat.Fe) + K; }),
    p08("P_Put2008_eq29a", "opx_liq", "P", "eq. 29a", "±2.6 kbar", "Opx–liquid; underestimates P above 30 kbar",
      (s, T) => { const l = s.Liq.p, o = s.Opx, Tc = T - K; return -13.97 + 0.0129 * Tc + 0.001416 * Tc * ln(o.P.NaAlSi2O6 / (l.Na * l.Al * l.Si ** 2)) - 19.64 * l.Si + 47.49 * l.Mg + 6.99 * o.cat.Fe + 37.37 * o.P.FmAl2SiO6 + 0.748 * s.Liq.H2O + 79.67 * (l.Na + l.K); }),
    p08("P_Put2008_eq29b", "opx_liq", "P", "eq. 29b", "±2.6 kbar", "Opx–liquid; SEE not stated separately (±2.6 kbar given for eq. 29a); Fm = Fe + Mn + Mg",
      (s, T) => { const l = s.Liq.p, o = s.Opx, Tc = T - K; return 1.788 + 0.0375 * Tc + 1.295e-3 * Tc * ln(o.P.FmAl2SiO6 / ((l.Fe + l.Mn + l.Mg) * l.Al ** 2 * l.Si)) - 33.42 * l.Al + 9.795 * s.Liq.MgNo + 36.08 * (l.Na + l.K) + 0.784 * s.Liq.H2O - 26.2 * o.cat.Si + 14.21 * o.cat.Fe; }),
    p08("P_Put2008_eq29c", "opx_only", "P", "eq. 29c", "±2.5–3.6 kbar", "Opx-only; requires Cr in opx; ±2.5 kbar calibration, ±3.6 kbar global data",
      (s, T) => { const o = s.Opx.cat, Tc = T - K; return 2064 + 0.321 * Tc - 343.4 * ln(Tc) + 31.52 * o.Al - 12.28 * o.Ca - 290 * o.Cr + 1.54 * ln(o.Cr) - 177.2 * (o.Al - 0.1715) ** 2 - 372 * (o.Al - 0.1715) * (o.Ca - 0.0736); }),

    // Clinopyroxene–liquid and clinopyroxene-only
    p08("T_Put2008_eq33", "cpx_liq", "T", "eq. 33", "±45 °C", "Global calibration, P < 70 kbar; hydrous and anhydrous; Fm = Fe + Mn + Mg",
      (s, P) => { const l = s.Liq.p, c = s.Cpx; return 1e4 / (7.53 - 0.14 * ln((c.P.Jd * l.Ca * (l.Fe + l.Mn + l.Mg)) / (c.P.DiHd * l.Na * l.Al)) + 0.07 * s.Liq.H2O - 14.9 * l.Ca * l.Si - 0.08 * ln(l.Ti) - 3.62 * (l.Na + l.K) - 1.1 * s.Liq.MgNo - 0.18 * ln(c.P.EnFs) - 0.027 * P); }),
    p08("P_Put2008_eq30", "cpx_liq", "P", "eq. 30", "±3.6 kbar", "Cpx–liquid, P < 40 kbar (±1.6 kbar on calibration data)",
      (s, T) => { const l = s.Liq.p, c = s.Cpx; return -48.7 + 271 * T / 1e4 + 32 * (T / 1e4) * ln(c.P.Jd / (l.Na * l.Al * l.Si ** 2)) - 8.2 * ln(l.Fe) + 4.6 * ln(l.Mg) - 0.96 * ln(l.K) - 2.2 * ln(c.P.DiHd) - 31 * s.Liq.MgNo + 56 * (l.Na + l.K) + 0.76 * s.Liq.H2O; }),
    p08("P_Put2008_eq31", "cpx_liq", "P", "eq. 31", "±2.9 kbar", "Cpx–liquid, global calibration, P < 40 kbar, excluding 1-atm data",
      (s, T) => { const l = s.Liq.p, c = s.Cpx; return -40.73 + 358 * T / 1e4 + 21.69 * (T / 1e4) * ln(c.P.Jd / (l.Na * l.Al * l.Si ** 2)) - 105.7 * l.Ca - 165.5 * (l.Na + l.K) ** 2 - 50.15 * l.Si * (l.Fe + l.Mg) - 3.178 * ln(c.P.DiHd) - 2.205 * ln(c.P.EnFs) + 0.864 * ln(c.cat.Al) + 0.3962 * s.Liq.H2O; }),
    p08("P_Put2008_eq32c", "cpx_liq", "P", "eq. 32c (Al partitioning)", "±1.5–5 kbar", "Cpx–liquid; ±1.5 kbar on calibration data, ±5 kbar on all data",
      (s, T) => { const l = s.Liq.p, c = s.Cpx; return -57.9 + 0.0475 * T - 40.6 * l.Fe - 47.7 * c.P.CaTs + 0.676 * s.Liq.H2O - 153 * l.Ca * l.Si + 6.89 * (c.cat.Al / l.Al); }),
    p08("P_Put2008_eq32a", "cpx_only", "P", "eq. 32a", "±3.1 kbar", "Cpx-only, 0.001–80 kbar; systematic error for hydrous compositions",
      (s, T) => { const c = s.Cpx.cat, p = s.Cpx.P; return 3205 + 0.384 * T - 518 * ln(T) - 5.62 * c.Mg + 83.2 * c.Na + 68.2 * p.DiHd + 2.52 * ln(p.AlVI) - 51.1 * p.DiHd ** 2 + 34.8 * p.EnFs ** 2; }),
    p08("T_Put2008_eq32d", "cpx_only", "T", "eq. 32d", "±58 °C", "Cpx-only (±58 °C anhydrous, ±87 °C hydrous); a_En after Nimis & Taylor (2000)",
      (s, P) => { const c = s.Cpx.cat, aEn = (1 - c.Ca - c.Na - c.K) * (1 - 0.5 * (c.Al + c.Cr + c.Na + c.K)); return (93100 + 544 * P) / (61.1 + 36.6 * c.Ti + 10.9 * c.Fe - 0.95 * (c.Al + c.Cr - c.Na - c.K) + 0.395 * ln(aEn) ** 2); }),

    // Two pyroxenes (eqs 36, 37 are printed as 10⁴/T(°C); eq. 39 uses T in °C)
    p08("T_Put2008_eq36", "two_px", "T", "eq. 36", "±56 °C", "Cpx–Opx, global calibration (±45 °C for Mg#cpx > 0.75)",
      (s, P) => { const t = twoPxTerms(s); return 1e4 / (11.2 - 1.96 * t.lnEnFs - 3.3 * t.c.Ca - 25.8 * t.cp.CrCaTs + 33.2 * t.o.Mn - 23.6 * t.o.Na - 2.08 * t.op.En - 8.33 * t.op.Di - 0.05 * P) + K; }),
    p08("T_Put2008_eq37", "two_px", "T", "eq. 37", "±38 °C", "Cpx–Opx with Mg#cpx > 0.75; X_Di(cpx) taken as DiHd·Mg/(Mg + Fe + Mn), by analogy with X_Di(opx)",
      (s, P) => { const t = twoPxTerms(s), mgno = t.c.Mg / (t.c.Mg + t.c.Fe), diCpx = t.cp.DiHd * t.c.Mg / (t.c.Mg + t.c.Fe + t.c.Mn); return 1e4 / (13.4 - 3.4 * t.lnEnFs + 5.59 * ln(t.c.Mg) - 8.8 * mgno + 23.85 * t.o.Mn + 6.48 * t.op.FmAl2SiO6 - 2.38 * diCpx - 0.044 * P) + K; }),
    p08("P_Put2008_eq38", "two_px", "P", "eq. 38", "±3.7 kbar", "Cpx–Opx with Mg#cpx > 0.75; T-independent; K_f = Ca(opx)/(1 − Ca(cpx))",
      (s) => { const t = twoPxTerms(s); return -279.8 + 293 * t.op.AlVI + 455 * t.o.Na + 229 * t.o.Cr + 519 * t.op.Fm2Si2O6 - 563 * t.op.En + 371 * t.op.Di + 327 * aEnOpxWB(t.o, t.op) + 1.19 / t.Kf; }),
    p08("P_Put2008_eq39", "two_px", "P", "eq. 39", "±2.8 kbar", "Cpx–Opx with Mg#cpx > 0.75",
      (s, T) => {
        const t = twoPxTerms(s), fe2 = papikeFe2(t.c, t.cp), aDi = t.c.Ca / (t.c.Ca + 0.5 * t.c.Mg + 0.5 * fe2 + t.c.Mn + t.c.Na);
        return -94.25 + 0.045 * (T - K) + 187.7 * t.op.AlVI + 246.8 * t.op.Fm2Si2O6 - 212.5 * t.op.En + 127.5 * aEnOpxWB(t.o, t.op) - 1.66 / t.Kf - 69.4 * t.cp.EnFs - 133.9 * aDi;
      })
  );

  // ---- Putirka et al. (1996), Contrib. Mineral. Petrol. 123, 92–108, Table 5 (T in K, Fm = FeO + MgO) -----------------
  // DiHd: Ca left after forming CaTs and CaTiAl2O6 (their normative scheme; no CrCaTs term).
  const P96 = "10.1007/s004100050145";
  const p96 = (s) => {
    const l = s.Liq.p, c = s.Cpx.P, DiHd = c.DiHd + c.CrCaTs;
    return { l, lnKJd: ln(c.Jd / (l.Si ** 2 * l.Na * l.Al)), lnKex: ln((c.Jd * l.Ca * (l.Fe + l.Mg)) / (DiHd * l.Na * l.Al)), mgLiq: l.Mg / (l.Mg + l.Fe) };
  };
  EQUATIONS.push(
    { id: "P_Put1996_eqP1", system: "cpx_liq", kind: "P", src: PUB, name: "Putirka et al. (1996) P1", doi: P96, see: "±1.36 kbar", range: "Cpx–liquid, 8–30 kbar, anhydrous mafic melts",
      fn: (s, T) => { const t = p96(s); return -54.3 + 299 * T / 1e4 + 36.4 * (T / 1e4) * t.lnKJd + 367 * t.l.Na * t.l.Al; } },
    { id: "P_Put1996_eqP2", system: "cpx_liq", kind: "P", src: PUB, name: "Putirka et al. (1996) P2", doi: P96, see: "±1.51 kbar", range: "Cpx–liquid, 8–30 kbar, anhydrous mafic melts",
      fn: (s, T) => { const t = p96(s); return -50.7 + 394 * T / 1e4 + 36.4 * (T / 1e4) * t.lnKJd - 20.0 * (T / 1e4) * ln(1 / (t.l.Na * t.l.Al)); } },
    { id: "T_Put1996_eqT1", system: "cpx_liq", kind: "T", src: PUB, name: "Putirka et al. (1996) T1", doi: P96, see: "±40 °C", range: "Cpx–liquid, anhydrous; P-independent",
      fn: (s) => { const t = p96(s); return 1e4 / (6.73 - 0.26 * t.lnKex - 0.86 * ln(t.mgLiq) + 0.52 * ln(t.l.Ca)); } },
    { id: "T_Put1996_eqT2", system: "cpx_liq", kind: "T", src: PUB, name: "Putirka et al. (1996) T2", doi: P96, see: "±30 °C", range: "Cpx–liquid, anhydrous",
      fn: (s, P) => { const t = p96(s); return 1e4 / (6.59 - 0.16 * t.lnKex - 0.65 * ln(t.mgLiq) + 0.23 * ln(t.l.Ca) - 0.02 * P); } }
  );

  // ---- Masotta et al. (2013), Contrib. Mineral. Petrol. 166, 1545–1561 -------------------------------------------------
  // Recalibrations of Putirka et al. (1996) T1, T2, P1, P2 and Putirka (2008) eqs 33, 32c with the coefficients of their Table 3,
  // and the new Talk2012 / Palk2012. Coefficients at full precision from the authors' supplementary spreadsheet (rounded in their Table 3).
  const MAS = "10.1007/s00410-013-0927-9", MAS_RANGE = "Alkaline differentiated (trachytic–phonolitic) magmas only; barometers calibrated with experiments at 0.5–15 kbar";
  const kdFeMg = (s) => (s.Cpx.cat.Fe / s.Cpx.cat.Mg) / (s.Liq.p.Fe / s.Liq.p.Mg);
  const mas = (id, kind, name, see, fn) => ({ id, system: "cpx_liq", kind, src: PUB, name: `Masotta et al. (2013) ${name}`, doi: MAS, see, range: MAS_RANGE, restricted: true, fn,
    // bounds stated in the paper (p. 1549): SiO2 53–69 and Na2O + K2O 10–17 wt%
    limit: (s) => { const alk = liqWt(s, "Na2O") + liqWt(s, "K2O"), si = liqWt(s, "SiO2"); return alk < 10 || alk > 17 || si < 53 || si > 69 ? `melt SiO₂ ${si.toFixed(1)}, Na₂O + K₂O ${alk.toFixed(1)} wt%: outside the trachytic–phonolitic melts of the calibration (53–69 and 10–17 wt%)` : null; } });
  EQUATIONS.push(
    mas("T_Mas2013_eqTalk1", "T", "Talk1", "±31.6 °C", (s) => { const t = p96(s); return 1e4 / (6.742313 - 0.023237 * t.lnKex - 0.688394 * ln(t.mgLiq) - 0.153193 * ln(t.l.Ca)); }),
    mas("T_Mas2013_eqTalk2", "T", "Talk2", "±31.2 °C", (s, P) => { const t = p96(s); return 1e4 / (6.523963 - 0.039654 * t.lnKex - 0.680639 * ln(t.mgLiq) - 0.145757 * ln(t.l.Ca) + 0.079058 * P); }),
    mas("T_Mas2013_eqalk33", "T", "Talk33", "±24.0 °C", (s, P) => {
      const l = s.Liq.p, c = s.Cpx;
      return 1e4 / (6.807289 + 0.002683 * ln((c.P.Jd * l.Ca * (l.Fe + l.Mg)) / (c.P.DiHd * l.Na * l.Al)) + 0.050099 * s.Liq.H2O - 25.042979 * l.Ca * l.Si - 0.304201 * ln(l.Ti) + 2.254442 * (l.Na + l.K) - 1.914496 * s.Liq.MgNo - 0.021073 * ln(c.P.EnFs) + 0.061473 * P);
    }),
    mas("T_Mas2013_Talk2012", "T", "Talk2012", "±18.2 °C", (s) => {
      const l = s.Liq.p, c = s.Cpx.P;
      return 1e4 / (2.908156 - 0.400828 * ln((c.Jd * l.Ca * (l.Fe + l.Mg)) / (c.DiHd * l.Na * l.Al)) + 0.037572 * s.Liq.H2O - 1.638328 * (l.Mg / (l.Mg + l.Fe)) / c.DiHd
        + 1.011298 * l.Na / (l.Na + l.K) - 0.217667 * ln(l.Ti) + 0.46615 * ln(c.Jd / (l.Na * l.Al * l.Si ** 2)) + 1.616268 * kdFeMg(s) + 23.385505 * l.Ca * l.Si);
    }),
    mas("P_Mas2013_eqPalk1", "P", "Palk1", "±1.71 kbar", (s, T) => { const t = p96(s); return -8.837635 + 79.049772 * T / 1e4 + 11.647441 * (T / 1e4) * t.lnKJd + 8.633126 * t.l.Na * t.l.Al; }),
    mas("P_Mas2013_eqPalk2", "P", "Palk2", "±1.70 kbar", (s, T) => { const t = p96(s); return -6.283323 + 38.179622 * T / 1e4 + 9.421053 * (T / 1e4) * t.lnKJd + 6.156419 * (T / 1e4) * ln(1 / (t.l.Na * t.l.Al)); }), // P2 form: d·(T/10⁴)·ln[1/(Na·Al)]
    mas("P_Mas2013_eqalk32c", "P", "Palk32c", "±1.67 kbar", (s, T) => {
      const l = s.Liq.p, c = s.Cpx; return -16.344654 + 0.014144 * T - 12.390951 * l.Fe - 9.192207 * c.P.CaTs + 0.214042 * s.Liq.H2O + 38.734046 * l.Ca * l.Si + 1.59442 * (c.cat.Al / l.Al);
    }),
    mas("P_Mas2013_Palk2012", "P", "Palk2012", "±1.15 kbar", (s) => {
      const l = s.Liq.p; return -3.88904 + 0.277651 * (s.Cpx.P.Jd / (l.Na * l.Al * l.Si ** 2)) + 0.074029 * s.Liq.H2O + 5.009121 * l.Na / (l.Na + l.K) + 6.394514 * kdFeMg(s);
    })
  );

  // ---- Ridolfi & Renzulli (2012), Contrib. Mineral. Petrol. 163, 877–895, Table 3 -----------------------------------------
  // Amphibole cations on 13 cations; P in MPa (converted to kbar here). Coefficients: constant, Si, Ti, Al, Fe, Mg, Ca, Na, K.
  const RR12 = "10.1007/s00410-011-0704-6", RR_RANGE = "Mg-rich calcic amphibole, Mg/(Mg + Fe²⁺) > 0.5 (13 cations), in calc-alkaline and alkaline magmas, 800–1130 °C, 130–2200 MPa; phenocrysts or euhedral homogeneous crystals only, not hydrothermal veins, microlites or quenched zones (Ridolfi & Renzulli, 2012, abstract and Instructions)";
  // stated limit (abstract): Mg-rich calcic amphibole, Mg/(Mg + Fe2+) > 0.5; Fe is Fe2+ after any per-phase Fe3+ choice
  const rrLimit = (s) => s.Amp && s.Amp.MgNo <= 0.5 ? `Mg/(Mg + Fe²⁺) = ${s.Amp.MgNo.toFixed(2)} ≤ 0.5: outside the Mg-rich amphibole the equations were calibrated for (Ridolfi & Renzulli, 2012)` : null;
  const rr = (a, c) => a[0] + a[1] * c.Si + a[2] * c.Ti + a[3] * c.Al + a[4] * c.Fe + a[5] * c.Mg + a[6] * c.Ca + a[7] * c.Na + a[8] * c.K;
  const RR_P = {
    "1a": [true, "±19.3 %", "130–2200 MPa", [125.93, -9.5876, -10.116, -8.1735, -9.2261, -8.7934, -1.6659, 2.4835, 2.5192]],
    "1b": [true, "±13.1 %", "130–500 MPa", [38.723, -2.6957, -2.3565, -1.3006, -2.7780, -2.4838, -0.6614, -0.2705, 0.1117]],
    "1c": [false, "±14.9 %", "130–500 MPa", [24023, -1925.3, -1720.6, -1478.5, -1843.2, -1746.9, -158.28, -40.444, 253.52]],
    "1d": [false, "±17.3 %", "400–1500 MPa", [26106, -1991.9, -3035.0, -1472.2, -2454.8, -2125.8, -830.64, 2708.8, 2204.1]],
    "1e": [true, "±11.4 %", "930–2200 MPa", [26.543, -1.2085, -3.8593, -1.1054, -2.9068, -2.6483, 0.5134, 2.9752, 1.8147]]
  };
  for (const [k, [isLn, see, prange, a]] of Object.entries(RR_P)) EQUATIONS.push({
    id: `P_Ridolfi2012_${k}`, system: "amp_only", kind: "P", src: PUB, name: `Ridolfi & Renzulli (2012) eq. ${k}`, doi: RR12, see,
    limit: rrLimit, range: `${RR_RANGE}; calibrated for ${prange}; T-independent. For a single pressure use Ridolfi (2021), which chooses among eqs 1a–1e.`,
    fn: (s) => { const v = rr(a, s.Amp.c13); return (isLn ? Math.exp(v) : v) / 100; }
  });
  // Ridolfi (2021), Minerals 11, 324, conditions (i)–(xi), first match wins; P in MPa. XPae is printed "P1a − P1e/P1a", read as (P1a − P1e)/P1a
  EQUATIONS.push({ id: "P_Ridolfi2021", system: "amp_only", kind: "P", src: PUB, name: "Ridolfi (2021) Amp-TB2", doi: "10.3390/min11030324", see: "±12 %",
    limit: rrLimit, range: `${RR_RANGE}; T-independent. Chooses among or averages the five equations of Ridolfi & Renzulli (2012)`,
    fn: (s) => {
      const [a, b, c, d, e] = Object.values(RR_P).map(([isLn, , , k]) => { const v = rr(k, s.Amp.c13); return isLn ? Math.exp(v) : v; }), X = (a - e) / a, db = d - b;
      return (b < 335 ? b : b < 399 ? (b + c) / 2 : c < 415 ? c : d < 470 ? c : X > 0.22 ? (c + d) / 2 : db > 350 ? e : db > 210 ? d : db < 75 ? c : X > -0.2 ? (b + c) / 2 : a) / 100; // (x) can never apply: X > 0.05 implies (ix)
    } });
  EQUATIONS.push({ id: "T_Ridolfi2012", system: "amp_only", kind: "T", src: PUB, name: "Ridolfi & Renzulli (2012) eq. 2", doi: RR12, see: "±23.5 °C", range: RR_RANGE, limit: rrLimit,
    // T(°C) = Table 3 sum + 24.410·ln P(MPa)
    fn: (s, P) => rr([17098, -1322.3, -1035.1, -1208.2, -1230.4, -1152.9, -130.40, 200.54, 29.408], s.Amp.c13) + 24.410 * ln(P * 100) + K });

  // ======================= Equations added from their original papers (see each DOI/reference) =======================
  const add = (id, system, kind, name, doi, see, range, fn, ref) => EQUATIONS.push({ id, system, kind, src: PUB, name, doi: doi || null, ref, see, range, fn });

  // ---- Al-in-hornblende barometers: Al_T = total Al per 23 O. Valid only for the buffering granitoid assemblage
  //      quartz + plagioclase + K-feldspar + biotite + hornblende + titanite + Fe–Ti oxide + melt + fluid.
  const AL_HBL = "Granitoids with qz + pl + kfs + bt + hbl + ttn + Fe–Ti oxide, near the solidus; Al_T per 23 O";
  const alT = (s) => s.Amp.c23.Al;
  // Mutch et al. (2016) comes first because the program takes the first of two equally good ones: same error as Johnson & Rutherford (1989) on hot magmas, smaller near the granite solidus, and calibrated down to 0.8 kbar
  add("P_Mutch2016", "amp_only", "P", "Mutch et al. (2016)", "10.1007/s00410-016-1298-9", "±16 % relative", "Granitoids with amp + pl (An15–80) + bt + qz + kfs + ilm/ttn + mag + ap; mean rim compositions next to plagioclase at 725 ± 75 °C; 0.8–10 kbar; Al_tot on 13 cations",
    // Al_tot on 13 cations (Ca, Na, K excluded) reproduces the authors' Holland & Blundy (1994)-based values of Table 11 to ≤ 0.002 apfu.
    (s) => { const a = s.Amp.c13.Al; return 0.5 + 0.331 * a + 0.995 * a * a; });
  add("P_Hammarstrom1986_eq1", "amp_only", "P", "Hammarstrom & Zen (1986)", null, "±3 kbar", AL_HBL, (s) => -3.92 + 5.03 * alT(s), "Am. Mineral. 71, 1297–1313");
  add("P_Hollister1987", "amp_only", "P", "Hollister et al. (1987)", null, "±1 kbar", AL_HBL, (s) => -4.76 + 5.64 * alT(s), "Am. Mineral. 72, 231–239");
  add("P_Johnson1989", "amp_only", "P", "Johnson & Rutherford (1989)", "10.1130/0091-7613(1989)017<0837:ECOTAI>2.3.CO;2", "±0.5 kbar", AL_HBL, (s) => -3.46 + 4.23 * alT(s));
  add("P_Schmidt1992", "amp_only", "P", "Schmidt (1992)", "10.1007/BF00310745", "±0.6 kbar", AL_HBL, (s) => -3.01 + 4.76 * alT(s));
  add("P_Anderson1995", "amp_only", "P", "Anderson & Smith (1995)", "10.2138/am-1995-5-614", "±0.6 kbar", AL_HBL + "; T-corrected",
    (s, T) => { const a = alT(s), dT = T - K - 675; return 4.76 * a - 3.01 - (dT / 85) * (0.530 * a + 0.005294 * dT); });
  // ---- Ridolfi et al. (2010) eq. 4: P(MPa) = 19.209·exp(1.438·Al_T), Al_T on 13 cations
  add("P_Ridolfi2010", "amp_only", "P", "Ridolfi et al. (2010) eq. 4", "10.1007/s00410-009-0465-7", "±14 %", "Calc-alkaline volcanic amphibole, Al# ≤ 0.21, 130–1000 MPa; ±14 % below 450 MPa, up to 33 % at 1 GPa",
    (s) => 19.209 * Math.exp(1.438 * s.Amp.c13.Al) / 100);
  const last = (o) => Object.assign(EQUATIONS[EQUATIONS.length - 1], o);
  last({ limit: (s) => { const c = s.Amp.c13; return outOf([["amphibole Al#, Al(VI)/Al", (c.Al + c.Si - 8) / c.Al, -Infinity, 0.21]]); } });
  // On the ArcPL experiments these barometers miss by about 1.7–2.1 kbar (68 %) at 800–900 °C and 2.8–3.9 kbar above 900 °C; Anderson & Smith is 5 kbar too low above 800 °C
  for (const id of ["P_Hammarstrom1986_eq1", "P_Hollister1987", "P_Johnson1989", "P_Schmidt1992", "P_Mutch2016"]) Object.assign(EQUATIONS.find((e) => e.id === id), { trange: [600, 900], tnote: "made for granitoids near their solidus" });
  Object.assign(EQUATIONS.find((e) => e.id === "P_Anderson1995"), { trange: [600, 800], tnote: "its temperature correction fails far from the granite solidus", limit: (s) => outOf([["amphibole Fe/(Fe + Mg)", 1 - s.Amp.MgNo, 0.4, 0.65]]) });
  // Pressures of the calibrations, from the papers: Hammarstrom & Zen plutons of 1–2 and about 8 kbar; Hollister et al. and Johnson & Rutherford 2–8 kbar; Schmidt 2.5–13 kbar; Anderson & Smith for use at 1–10 kbar; Ridolfi et al. in MPa in their range texts
  const AMP_P = { P_Hammarstrom1986_eq1: [1, 8], P_Hollister1987: [2, 8], P_Johnson1989: [2, 8], P_Schmidt1992: [2.5, 13], P_Anderson1995: [1, 10], P_Ridolfi2010: [1.3, 10], P_Ridolfi2012_1a: [1.3, 22], P_Ridolfi2012_1b: [1.3, 5], P_Ridolfi2012_1c: [1.3, 5], P_Ridolfi2012_1d: [4, 15], P_Ridolfi2012_1e: [9.3, 22], P_Ridolfi2021: [1.3, 22] };
  for (const [id, r] of Object.entries(AMP_P)) EQUATIONS.find((e) => e.id === id).prange = r;
  EQUATIONS.find((e) => e.id === "P_Anderson1995").pnote = "was made for use at these pressures";
  // ---- Putirka (2016): amphibole cations per 23 O, total Fe as FeO
  const P16 = "10.2138/am-2016-5506";
  add("T_Put2016_eq5", "amp_only", "T", "Putirka (2016) eq. 5", P16, "±30 °C", "Igneous amphibole; P-independent; cations per 23 O",
    (s) => { const c = s.Amp.c23; return 1781 - 132.74 * c.Si + 116.6 * c.Ti - 69.41 * c.Fe + 101.62 * c.Na + K; });
  add("T_Put2016_eq6", "amp_only", "T", "Putirka (2016) eq. 6", P16, "±30 °C", "Igneous amphibole; cations per 23 O",
    (s, P) => { const c = s.Amp.c23; return 1687 - 118.7 * c.Si + 131.56 * c.Ti - 71.41 * c.Fe + 86.13 * c.Na + 22.44 * (P / 10) + K; });
  add("T_Put2016_SiHbl", "amp_only", "T", "Putirka (2016) Si-in-hornblende", P16, "±44 °C", "Illustrative single-variable model, not recommended by its author; Si per 23 O", (s) => 1977 - 165 * s.Amp.c23.Si + K);
  // ---- Putirka (2016) amphibole–liquid. Melt terms are hydrous mole fractions over SiO2, TiO2, Al2O3, FeOt, MnO, MgO, CaO,
  //      Na2O, K2O, P2O5 and H2O (Table 4c); amphibole cations on 23 O with total Fe as FeO; D_i = cation(Amp) / X_oxide(liq).
  const hmf = (s) => { const r = s.raw.Liq, m = {}; let t = 0;
    for (const o of ["SiO2", "TiO2", "Al2O3", "FeOt", "MnO", "MgO", "CaO", "Na2O", "K2O", "P2O5", "H2O"]) { m[o] = num(r[o]) / (o === "H2O" ? 2 * 1.008 + ATOMIC_WEIGHT.O : OX[o].mw); t += m[o]; }
    for (const o in m) m[o] /= t; return m; };
  const AL16 = "Calcic amphibole + melt; melt H2O in wt%; not for Mg–Fe–Mn–Li amphiboles";
  // Eq. 4b is omitted: as printed it gives 652 °C for the worked example of Table 4c, where the paper reports 927 °C.
  add("T_Put2016_eq9", "amp_liq", "T", "Putirka (2016) eq. 9", P16, "±39 °C", AL16 + "; Na–K exchange with Na and K on 23 O",
    (s) => { const x = hmf(s), a = s.Amp.c23; return 10073.55 / (9.75 + 0.934 * a.Si - 1.454 * a.Ti - 0.882 * a.Mg - 1.123 * a.Na - 0.322 * ln(x.FeOt) - 0.15 * ln((a.K / a.Na) / (x.K2O / x.Na2O)) - 0.759 * ln(a.Al / x.Al2O3)) + K; });
  add("P_Put2016_eq7a", "amp_liq", "P", "Putirka (2016) eq. 7a", P16, "±1.6 kbar", AL16 + "; preferred; P rises ~0.4 kbar per wt% H2O",
    (s) => { const x = hmf(s), a = s.Amp.c23; return -30.93 - 42.74 * ln(a.Al / x.Al2O3) - 42.16 * ln(x.Al2O3) + 633 * x.P2O5 + 12.64 * x.H2O + 24.57 * a.Al + 18.6 * a.K + 4.0 * ln(a.Na / x.Na2O); });
  add("P_Put2016_eq7b", "amp_liq", "P", "Putirka (2016) eq. 7b", P16, "±1.7 kbar", AL16 + "; may be more precise at low T; systematic error > 10 kbar",
    (s) => { const x = hmf(s), a = s.Amp.c23; return -64.79 - 6.064 * ln(a.Al / x.Al2O3) + 61.75 * x.SiO2 + 682 * x.P2O5 - 101.9 * x.CaO + 7.85 * a.Al - 46.46 * ln(x.SiO2) - 4.81 * ln(x.Na2O + x.K2O); });

  // ---- Holland & Blundy (1994) amphibole–plagioclase (kJ, K, kbar). Amphibole on 23 O with Fe3+ from their Appendix B: the
  //      normalisation factor is the mean of the tightest upper (f1–f5) and lower (f6–f10) bounds; site fractions as listed there.
  //      f9 is printed as 36/(46 + Al + Si + Ti); constraint 9 (Fe3+ ≤ 2 − Al(VI) − Ti) gives 36/(46 − Al − Si − Ti), used here.
  function hbSites(s) {
    const c = s.Amp.c23, S = c.sum;
    const fA = Math.min(16 / S, 8 / c.Si, 15 / (S - c.Na - c.K), 2 / c.Ca, 1);
    const fB = Math.max(8 / (c.Si + c.Al), 15 / (S - c.K), 12.9 / (S - c.Na - c.K - c.Ca), 36 / (46 - c.Al - c.Si - c.Ti), 1 - c.Fe / 46);
    if (fB > 1 || fB > fA) return null; // non-stoichiometric: the paper discards such analyses
    const f = (fA + fB) / 2, k = {}; for (const e in c) k[e] = c[e] * f;
    const cm = k.Si + k.Al + k.Ti + k.Fe + k.Mg + k.Mn - 13; // Fe3+ + Fe2+ = Fe total
    return { SiT1: (k.Si - 4) / 4, AlT1: (8 - k.Si) / 4, AlM2: (k.Al + k.Si - 8) / 2, KA: k.K, VA: 3 - k.Ca - k.Na - k.K - cm,
      NaA: k.Ca + k.Na + cm - 2, NaM4: (2 - k.Ca - cm) / 2, CaM4: k.Ca / 2 };
  }
  const RkJ = R / 1000, HB94 = "10.1007/BF00310910";
  const yAb = (x) => (x > 0.5 ? 0 : 12 * (1 - x) ** 2 - 3), yAn = (x) => (x > 0.5 ? 3 : 12 * x * x); // eqs 8–9, X = X_ab
  add("T_HB1994_A", "amp_plag", "T", "Holland & Blundy (1994) thermometer A, edenite–tremolite", HB94, "±35 °C",
    "Quartz-bearing assemblages; 400–900 °C; Na(A) > 0.02, Al(VI) < 1.8, Si 6.0–7.7 apfu; X_An < 0.90",
    (s, P) => { const h = hbSites(s), x = s.Pl.Ab; if (!h) return NaN;
      return (-76.95 + 0.79 * P + yAb(x) + 39.4 * h.NaA + 22.4 * h.KA + (41.5 - 2.89 * P) * h.AlM2) / (-0.065 - RkJ * ln((27 / 256) * h.VA * h.SiT1 / (h.NaA * h.AlT1) * x)); });
  add("T_HB1994_B", "amp_plag", "T", "Holland & Blundy (1994) thermometer B, edenite–richterite", HB94, "±39 °C",
    "Quartz-free or quartz-bearing; 500–900 °C; X_An 0.1–0.9, Na(M4) > 0.03, Al(VI) < 1.8, Si 6.0–7.7 apfu",
    (s, P) => { const h = hbSites(s), x = s.Pl.Ab; if (!h) return NaN;
      return (78.44 + yAn(x) - yAb(x) + 9.4 * h.NaA - 33.6 * h.NaM4 + (2.92 * P - 66.8) * h.AlM2 + 78.5 * h.AlT1) / (0.0721 - RkJ * ln((27 / 64) * h.NaM4 * h.SiT1 * s.Pl.An / (h.CaM4 * h.AlT1 * x))); });
  const hbLimit = (A) => (s) => { const h = hbSites(s); return h && outOf([["amphibole Si", 4 + 4 * h.SiT1, 6, 7.7], ["amphibole Al(VI)", 2 * h.AlM2, -Infinity, 1.8], ...(A ? [["amphibole Na(A)", h.NaA, 0.02, Infinity], ["plagioclase X(An)", s.Pl.An, 0, 0.9]] : [["amphibole Na(M4)", 2 * h.NaM4, 0.03, Infinity], ["plagioclase X(An)", s.Pl.An, 0.1, 0.9]])]); };
  EQUATIONS.find((e) => e.id === "T_HB1994_A").limit = hbLimit(true); last({ limit: hbLimit(false) });

  // ---- Médard & Le Pennec (2022): octahedral Al on 23 O with Fe3+/ΣFe = 0.2, raised where the cations without Na and K exceed 15
  add("P_Medard2022", "amp_only", "P", "Médard & Le Pennec (2022) Al(VI)", "10.1016/j.lithos.2022.106812", "±0.86 kbar", "Amphibole with plagioclase and biotite in dacite, rhyolite or granitoid; 0.8–13 kbar; T-independent. Without biotite it reads about 1.5 kbar too high, so its authors advise against it there",
    (s) => { const c = s.Amp.c23, k = Math.min(46 / (46 + 0.2 * c.Fe), 15 / (c.sum - c.Na - c.K)); return (892 * ((c.Al + c.Si) * k - 8) + 101) / 100; });
  last({ trange: [650, 950], tnote: "the temperatures at which its authors tested it" });
  // ---- Liao et al. (2021), eq. 6; Ti on 23 O, all Fe as FeO (Fe3+ would change T by a few °C)
  add("T_Liao2021", "amp_only", "T", "Ti-in-amphibole, Liao et al. (2021)", "10.2138/am-2020-7409", "±35 °C", "Calcic amphibole with ilmenite, titanite or rutile in subalkaline metamorphic and igneous rocks below ΔNNO+2; 700–1000 °C. Much too low without a Ti mineral, and too low with rutile above 850 °C in water-rich rocks",
    (s) => 2400 / (1.52 - Math.log10(s.Amp.c23.Ti)));
  last({ prange: [2, 20], limit: (s) => outOf([["amphibole Ti", s.Amp.c23.Ti, 0.1, 0.5]]) });

  // ---- Molina et al. (2015), Lithos 232, 286–305; amphibole on 13 cations without Ca, Na, K, plagioclase as X_Ab, X_An
  const MOL15 = "10.1016/j.lithos.2015.06.027";
  add("P_Molina2015", "amp_plag", "P", "Molina et al. (2015) Al–Si partitioning", MOL15, "±1.5–2.3 kbar", "Igneous and high-grade metamorphic rocks, 650–1050 °C; amphibole with Ti > 0.02 and Al(VI) > 0.05 apfu; experiments at 1–15 kbar",
    // Al/Si of plagioclase = (1 + X_An)/(3 − X_An), which gives the RT ln D values of the paper's Appendix A; the authors' spreadsheet uses the analysed Al/Si and reads about 1.5 kbar higher
    (s, T) => { const c = s.Amp.c13, n = s.Pl.An; return (8.3144 * T * ln(((1 + n) / (3 - n)) / (c.Al / c.Si)) - 8.7 * T + 23377 * (8 - c.Si) / 4 + 7579 * s.Pl.Ab - 11302) / -274; });
  last({ trange: [650, 1050], tnote: "the temperatures of its calibration data", limit: (s) => { const c = s.Amp.c13; return outOf([["amphibole Ti", c.Ti, 0.02, Infinity], ["amphibole Al(VI)", c.Al + c.Si - 8, 0.05, Infinity], ["amphibole Al(IV)", 8 - c.Si, 0.94, 2.21], ["plagioclase X(Ab)", s.Pl.Ab, 0.1, 0.84]]); } }); // Table 2
  add("T_Molina2015", "amp_liq", "T", "Molina et al. (2015) Mg partitioning", MOL15, "±35–45 °C", "Calcic amphibole + melt, 800–1100 °C, Ca/(Ca + Na) on M4 > 0.75; P-independent, needs no melt H2O",
    (s) => { const c = s.Amp.c13, l = s.Liq.cf; return (71975 - 11896 * ln(l.Ca / (l.Ca + l.Al))) / (8.3144 * ln(c.Mg / c.sum / l.Mg) + 58) + 0.15; });
  last({ limit: (s) => { const c = s.Amp.c13; return outOf([["amphibole Ca/2 (M4)", c.Ca / 2, 0.75, Infinity]]); } });

  // ---- Molina et al. (2021), eqs 11c–11d, Tables 1 and 4. Fe3+ after Dale et al. (2005), Appendix A, whose limit f8 differs from the one printed by
  //      Holland & Blundy (1994): with the 1994 form both equations read about 80 °C too high on the authors' own data
  function molina21(s, w, gPl) {
    const c = s.Amp.c23, S = c.sum, { An: an, Ab: ab, Or: or } = s.Pl;
    const fA = Math.min(16 / S, 8 / c.Si, 15 / (S - c.Na - c.K), 2 / c.Ca, 1);
    const fB = Math.max(8 / (c.Si + c.Al), 15 / (S - c.K), 13 / (S - c.Ca - c.Mn - c.Na - c.K), 36 / (46 - c.Si - c.Al - c.Ti), 46 / (c.Fe + 46));
    if (fB > 1 || fB > fA) return null;
    const f = (fA + fB) / 2, k = {}; for (const e in c) k[e] = c[e] * f; // k.sum included
    const f3 = 46 * (1 - f), r = Math.max(0, k.Fe - f3) / (Math.max(0, k.Fe - f3) + k.Mg), NaA = k.sum - k.K - 15, NaM4 = (k.Na + k.K + 15 - k.sum) / 2, m2 = (10 - k.Si - k.Ti - k.Al - k.Cr - f3) / 2;
    const p2 = (k.Si + k.Al - 8) / 2 - NaM4 - (NaA + k.K) / 2, p7 = (1 - r) * (k.sum - 13 - k.Ca - k.Mn - k.Na - k.K) / 2, p8 = r * m2;
    const den = 8.3144 * 2 * ln((k.Si - 4) * NaM4 * an / (4 * (8 - k.Si) * k.Ca / 2 * ab)) + w[3] * p7 + w[4] * p8 + w[5];
    const p9 = 1 - (NaM4 + p2 + k.Ti / 2 + f3 / 2 + NaA + k.K + p7 + p8 + k.Cr / 2 + k.Mn / 2);
    let T = 1100; for (let i = 0; i < 60; i++) T = (T - (gPl(an, ab, or, T) + w[0] * p2 + w[1] * NaA + w[2]) / den) / 2;
    return { T, den, p9, NaM4: 2 * NaM4, Ca: k.Ca, Ti: k.Ti, K: k.K };
  }
  // ternary feldspar of Elkins & Grove (1990), P in bar, and the plagioclase model of Holland & Powell (1992)
  const gEG90 = (P) => (an, ab, or, T) => { const b = 1000 * P, ba = 7924, oa = 40317, ao = 38974 - 0.1037 * b, bo = 18810 - 10.3 * T + 0.4602 * b, ob = 27320 - 10.3 * T + 0.3264 * b, t = 12545 - 1.095 * b;
    return -2 * ba * an * an + 2 * (ao - bo) * or * or + 4 * ba * an * ab + (3 * oa - ba - bo - ao - ob - 2 * t) * an * or + (ba + bo + ao + oa - 3 * ob + 2 * t) * or * ab; };
  const gHP92 = (an, ab, or, T) => { const x = 0.12 + 0.00038 * T, d = (1 - an) ** 2 - (1 - ab) ** 2; return an > x ? 20000 * d + 18000 * x * x : 2000 * d + 18000 * (1 - x) ** 2; };
  for (const [id, name, w, g, anMax] of [["A2", "Elkins & Grove feldspar", [-3.77e4, 6.96e4, 1.477e5, -132, -96, -94], gEG90, 1], ["B2", "Holland & Powell feldspar", [-4.01e4, 7.04e4, 1.48e5, -149, -93, -94], () => gHP92, 0.8]]) {
    add("T_Molina2021_" + id, "amp_plag", "T", `Molina et al. (2021) ${id}, ${name}`, "10.2138/am-2021-7400", "±36–56 °C", `Igneous and high-grade metamorphic rocks, with or without quartz; 640–1000 °C, 1–15 kbar; ${id === "A2" ? "P has little effect" : "P-independent"}; best for Na(M4) < 0.30 apfu`,
      (s, P) => { const q = molina21(s, w, g(P)); return q ? q.T : NaN; });
    last({ limit: (s) => { const q = molina21(s, w, g(5)); return q && outOf([["amphibole Na(M4)", q.NaM4, 0.06, 0.5], ["amphibole Ca", q.Ca, 1.2, Infinity], ["amphibole Ti", q.Ti, -Infinity, 0.4], ["amphibole K", q.K, -Infinity, 0.25], ["tremolite component", q.p9, -Infinity, 0.34], ["plagioclase X(An)", s.Pl.An, 0.18, anMax], ["plagioclase X(Or)", s.Pl.Or, -Infinity, 0.11], ["denominator of the equation", q.den, -195, -130]]); } });
  }

  // ---- Beyer et al. (2015), garnet–clinopyroxene barometer for eclogite: CaTs + Di = 2/3 Grs + 1/3 Prp, kJ and K, all Fe as Fe2+. In their eq. 15 the 2nd and 4th terms are
  //      printed with X(Mg) in front; by symmetry with eq. 14 they are X(Ca) and X(Fe), which also fits nine of their runs better (RMSE 2.0 against 2.7 kbar).
  //      W(FeCa) is printed as 0.68 kJ, but its source has 6.773 kJ (Ganguly et al., 1996, Table 4). The authors' own runs fit better with 0.68 (RMSE 2.0 against 3.2 kbar), so their constants were fitted with it and it is kept ----
  add("P_Beyer2015", "grt_cpx", "P", "Beyer et al. (2015)", "10.1007/s00410-015-1113-z", "±2–8 kbar", "Eclogite without orthopyroxene, 900–1550 °C, 20–70 kbar; needs a good SiO₂ analysis of clinopyroxene. Error: the authors' value, then RMSE on 16 independent experiments (Shatskiy et al., 2023; Pickles et al., 2016)",
    (s, T) => {
      const g = s.Grt.cat, sum = g.Ca + g.Mg + g.Fe, C = g.Ca / sum, M = g.Mg / sum, F = g.Fe / sum, c = s.Cpx.cat;
      const CM = 21.6 - 0.00578 * T, MC = 9.8 - 0.00578 * T, CF = 0.87 - 0.00169 * T, FC = 0.68 - 0.00169 * T, MF = 2.1, FM = 0.7, W3 = (MC - CM + CF - FC + FM - MF) / 2;
      // one site: component i with neighbours j and k (asymmetric Margules, Ganguly et al., 1996)
      const pair = (i, j, Wij, Wji) => 0.5 * Wij * j * (1 - i + j + 2 * i * (i - j - 1)) + 0.5 * Wji * j * (1 - i - j - 2 * i * (i - j - 1));
      const cross = (j, k, Wjk, Wkj) => Wjk * j * k * (j - k - 0.5) + Wkj * j * k * (k - j - 0.5);
      const grs = pair(C, M, CM, MC) + pair(C, F, CF, FC) + cross(M, F, MF, FM) + W3 * M * F * (1 - 2 * C), prp = pair(M, C, MC, CM) + pair(M, F, MF, FM) + cross(C, F, CF, FC) + W3 * C * F * (1 - 2 * M);
      // Cpx: Al(IV) = 2 − Si; M1 filled with Al, Ti, then Mg + Fe; the rest of Mg + Fe on M2 with the same Mg/Fe
      const a4 = 2 - c.Si, al = c.Al - a4, mf = c.Mg + c.Fe, m1 = Math.min(mf, 1 - al - c.Ti), x = c.Mg / mf, mg = m1 * x, fe = m1 - mg, mg2 = (mf - m1) * x, fe2 = mf - m1 - mg2, na = c.Na, S = c.Si / 2, A = a4 / 2;
      const m2 = 24.9 * mg2 ** 2 + 11.6 * na ** 2 - 49.3 * fe2 ** 2 + mg2 * fe2 * (24.9 - 49.3) + mg2 * na * (24.9 + 11.6 + 35.9) + na * fe2 * (11.6 - 49.3 - 59.3);
      const di = 4.9 * al ** 2 + fe * al * (4.9 - 3.6) + m2 + 7 * A ** 2, cats = 4.9 * mg ** 2 + 3.6 * fe ** 2 + mg * fe * (4.9 + 3.6) + m2 + 7 * S ** 2;
      const lnK = ln(pos(c.Ca * mg * S * S)) + ln(pos(4 * c.Ca * al * A * S)) - 2 * ln(C) - ln(M);
      return -(16.5 - 0.0235 * T + RkJ * T * lnK + di + cats - 2 * grs - prp) / 0.719;
    });
  last({ trange: [900, 1550], tnote: "the temperatures of its calibration data", prange: [20, 70], limit: (s) => {
    if (s.Opx) return "orthopyroxene is present: this barometer is for eclogite and reads about 12 kbar too high for lherzolite";
    return outOf([["clinopyroxene Si", s.Cpx.cat.Si, -Infinity, 1.985], ["clinopyroxene Na", s.Cpx.cat.Na, 0.17, 0.4]]); } });

  // ---- Lessel & Putirka (2015), Martian magmas; P in kbar here. Eq. 4 (opx–liquid T) is left out: as printed it reads 40–110 °C too low on Yamato-980459 runs; eqs 6 and 7 (two pyroxenes) could not be tested ----
  {
    const LP = "10.2138/am-2015-4732", MARS = "Martian magmas (FeO-rich, Al-poor); too uncertain for terrestrial melts with less FeO. ";
    const lp = (id, system, kind, n, see, extra, fn) => { add(id, system, kind, `Lessel & Putirka (2015) eq. ${n}, Martian`, LP, see, MARS + extra, fn);
      last({ restricted: true, limit: (s) => outOf([["melt FeO (wt%)", liqWt(s, "FeOt"), 12, 30.2], ["melt MgO (wt%)", liqWt(s, "MgO"), 0.62, 24.52], ["melt Al2O3 (wt%)", liqWt(s, "Al2O3"), 2.97, 20.5]]) }); };
    lp("P_Lessel2015_eq1", "cpx_liq", "P", 1, "±1.7–2.2 kbar", "1 bar–23 kbar", (s, T) => { const l = s.Liq.p; return 10 * (-412.7 + 9.667e-6 * T * ln(s.Cpx.P.Jd / (l.Al * l.Na * l.Si ** 2)) + 722.1 * l.Si + 5.496 * l.Mg - 195 * ln(l.Si) - 334.7 * l.Si ** 2 + 686.3 * l.Ti ** 2 + 30.77 * l.Al ** 2 - 57.14 * l.Ca ** 2); });
    lp("T_Lessel2015_eq2", "cpx_liq", "T", 2, "±22–41 °C", "P-independent", (s) => { const l = s.Liq.p, c = s.Cpx.P; return 1 / (7.463e-4 - 1.855e-5 * ln(c.Jd * l.Ca * (l.Fe + l.Mg) / (c.DiHd * l.Na * l.Al)) - 7.417e-4 * l.Ti + 1.981e-4 * l.Al - 9.346e-4 * l.Mg - 6.891e-4 * l.Na + 1.605e-3 * c.CrCaTs); });
    lp("P_Lessel2015_eq3", "opx_liq", "P", 3, "±2.0–2.1 kbar", "1 bar–23 kbar; T-independent", (s) => { const l = s.Liq.p, o = s.Opx.cat; return 10 * (-5.05 + 35.05 * l.Ti + 6.458 * l.Al - 10.67 * l.Ca + 1.438 * s.Liq.MgNo - 20.74 * o.Ti - 6.188 * o.Al + 0.01915 * o.Mg / l.Mg + 1.111 * (o.Al / l.Al + o.Na / l.Na + o.Si / l.Si)); });
    lp("T_Lessel2015_eq5", "ol_liq", "T", 5, "±38–48 °C", "P-independent", (s) => { const l = s.Liq.p, o = s.Ol.cf; return 1 / (6.529e-4 - 6.425e-4 * l.Ti - 1.049e-3 * l.Mg - 4.206e-5 * ln(l.Fe) - 4.121e-5 * ln(l.Na) + 2.047e-3 * l.Na ** 2 - 8.807e-4 * o.Si ** 2 + 2.299e-6 * o.Mg / l.Mg); });
  }

  // ---- Limits of the two-pyroxene equations: Mg# as stated by Putirka (2008), P of the experiments of Brey & Köhler (1990);
  //      Taylor (1998) has the same Mg# limit here because its error on 75 experiments below it is about 135 °C ----
  // ---- Taylor (1998) TA97: cations per 6 O, total Fe as Fe2+; Al(IV) and Al(VI) from charge balance; P in GPa ----
  const aEnTA = (c) => (1 - c.Ca - c.Na) * (1 - (c.Al / 2 - c.Cr / 2 - c.Ti + c.Na / 2) - c.Cr - c.Ti) * (1 - (c.Al / 2 + c.Cr / 2 + c.Ti - c.Na / 2) / 2) ** 2;
  add("T_Taylor1998", "two_px", "T", "Taylor (1998) two-pyroxene (TA97)", "10.1127/njma/172/1998/381", "±27–54 °C", "Fertile and normal lherzolite, websterite and pyroxenite of the mantle; experiments at 900–1400 °C, 10–60 kbar",
    (s, P) => { const c = s.Cpx.cat; return (24787 + 678 * P / 10) / (15.67 + 14.37 * c.Ti + 3.69 * c.Fe - 3.25 * (c.Al + c.Cr - c.Na) + ln(aEnTA(c) / aEnTA(s.Opx.cat)) ** 2); });
  // ---- Liang et al. (2013) REE-in-two-pyroxene: lattice-strain partitioning (eqs 3–8, Table 1), cations per 6 O; radii of Shannon (1976), 8-fold, Å.
  //      T is the slope of a line through the origin, by the robust fit of their Appendix A (bisquare, constant 2, MATLAB robustfit). Only opx/cpx ratios count, so any unit common to both will do ----
  const REE_RADIUS = { La: 1.16, Ce: 1.143, Pr: 1.126, Nd: 1.109, Sm: 1.079, Eu: 1.066, Gd: 1.053, Tb: 1.04, Dy: 1.027, Y: 1.019, Ho: 1.015, Er: 1.004, Tm: 0.994, Yb: 0.985, Lu: 0.977 };
  const REE_FIELDS = Object.keys(REE_RADIUS).map((k) => `${k}_ppm`);
  function reeStrain(c, a, radius) { // → ln D = A + B/T of one pyroxene; Fe and Mg taken as equally distributed over M1 and M2
    const AlT = Math.max(0, 2 - c.Si), AlM1 = Math.max(0, c.Al - AlT), MgM2 = Math.max(0, 1 - c.Ca - c.Na - c.Mn) * c.Mg / (c.Mg + c.Fe);
    const r0 = a[6] + a[7] * AlM1 + a[8] * MgM2 + a[9] * c.Ca, E = a[10] + a[11] * r0 + a[12] * c.Ca, d = r0 - radius;
    return [a[0] + a[1] * AlT + a[2] * MgM2 + a[3] * c.Ca, (a[5] - 4 * Math.PI * 602.214076 * E * ((r0 / 2) * d ** 2 - d ** 3 / 3)) / 8.314462618]; // E in GPa, r in Å: N_A·1e9·1e-30 = 602.2
  }
  const REE_CPX = [-7.14, 4.37, 1.98, 0, -0.91, 7.19e4, 1.066, -0.104, -0.212, 0, -2e3, 2.27e3, 0], REE_OPX = [-5.37, 3.54, 0, 3.56, 0, 3.87e4, 0.69, 0, 0.23, 0.43, -1.37e3, 1.85e3, -0.53e3];
  const median = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  /** Line y = f + T·x (f = 0 unless `icpt`) by the robust fit of MATLAB's robustfit (bisquare weights), with its standard errors → { T, f, se, sef, w }. */
  function robustLine(x, y, tune, icpt) {
    const n = x.length, p = icpt ? 2 : 1, sum = (g) => x.reduce((q, _, i) => q + g(i), 0);
    const solve = (w) => {
      const W = sum((i) => w[i]), mx = icpt ? sum((i) => w[i] * x[i]) / W : 0, my = icpt ? sum((i) => w[i] * y[i]) / W : 0, T = sum((i) => w[i] * (x[i] - mx) * (y[i] - my)) / sum((i) => w[i] * (x[i] - mx) ** 2);
      return { T, f: my - T * mx };
    };
    const m = icpt ? sum((i) => x[i]) / n : 0, sxx = sum((i) => (x[i] - m) ** 2), h = x.map((v) => Math.min(0.9999, (icpt ? 1 / n : 0) + (v - m) ** 2 / sxx)), my = sum((i) => y[i]) / n, tiny = 1e-6 * Math.sqrt(sum((i) => (y[i] - my) ** 2) / (n - 1));
    let w = x.map(() => 1), b = solve(w), r, st;
    const ols = Math.sqrt(sum((i) => (y[i] - b.f - b.T * x[i]) ** 2) / (n - p));
    const scale = () => { r = x.map((v, i) => (y[i] - b.f - b.T * v) / Math.sqrt(1 - h[i])); st = tune * Math.max(tiny, median(r.map(Math.abs).sort((c, d) => c - d).slice(p - 1)) / 0.6745); };
    for (let k = 0; k < 50; k++) { scale(); w = r.map((v) => Math.max(0, 1 - (v / st) ** 2) ** 2); const T = b.T; b = solve(w); if (Math.abs(b.T - T) < 1e-6) break; }
    scale();
    const u = r.map((v) => (Math.abs(v) < st ? (v / st) ** 2 : 1)), m1 = sum((i) => (1 - u[i]) * (1 - 5 * u[i])) / n, m2 = sum((i) => (1 - h[i]) * u[i] * (1 - u[i]) ** 4) / (n - p);
    const rob = m1 > 0 ? (1 + (p / n) * (1 - m1) / m1) * Math.sqrt(m2) * st / m1 : ols, sig = Math.max(rob, Math.sqrt((ols ** 2 * p * p + rob ** 2 * n) / (p * p + n)));
    return { ...b, w, se: sig / Math.sqrt(sxx), sef: icpt ? sig * Math.sqrt(1 / n + m * m / sxx) : 0 };
  }
  // Sun & Liang (2015) eqs 8a–c, garnet, cations per 12 O; the pressure term is the intercept f(P) of their eq. 9c, P in GPa
  const REE_GRT = [-2.01, 0, 0, -1.04, 0, 9.03e4, 0.785, 0, 0, 0.153, -1.67e3, 2.35e3, 0], fOfP = (P) => 422.66 * P - 11.19 * P * P, pOfF = (f) => (422.66 - Math.sqrt(422.66 ** 2 - 4 * 11.19 * f)) / (2 * 11.19);
  const reeMemo = new WeakMap(); // T and P equations and the solver ask for the same fit many times
  /** Rare earths and Y of `ph` (Opx or Grt) against Cpx → { T, f, se, sef, used, left (elements given no weight), x, y, w }, or null with too few elements measured in both minerals. */
  function reePair(s, ph) {
    const memo = reeMemo.get(s) || {}; reeMemo.set(s, memo);
    if (ph in memo) return memo[ph];
    const k = [], x = [], y = [], grt = ph === "Grt";
    for (const q in REE_RADIUS) {
      const o = num(s.raw[ph][`${q}_ppm`]), c = num(s.raw.Cpx[`${q}_ppm`]);
      if (!(o > 0 && c > 0)) continue;
      const a = reeStrain(s[ph].cat, grt ? REE_GRT : REE_OPX, REE_RADIUS[q]), b = reeStrain(s.Cpx.cat, REE_CPX, REE_RADIUS[q]);
      k.push(q); x.push(ln(o / c) - a[0] + b[0]); y.push(a[1] - b[1]);
    }
    if (k.length < (grt ? 5 : 4)) return (memo[ph] = null);
    const f = robustLine(x, y, grt ? 4.685 : 2, grt);
    return (memo[ph] = { ...f, x, y, used: k.filter((_, i) => f.w[i] > 0), left: k.filter((_, i) => !(f.w[i] > 0)) });
  }
  add("T_Liang2013", "two_px", "T", "Liang et al. (2013) REE-in-two-pyroxene", "10.1016/j.gca.2012.10.035", "±50 °C", "Peridotites and mafic rocks with pyroxene Mg# > 0.70; needs REE of both pyroxenes. In slowly cooled rocks it records an earlier, higher temperature than major elements",
    (s) => { const f = reePair(s, "Opx"); return f ? f.T : NaN; });
  // ---- Sun & Liang (2015): the line gives T and P together. P is that of the line; T is the best slope at the given P (their eq. 3), so the two curves cross at the authors' T and P ----
  add("T_SunLiang2015", "grt_cpx", "T", "Sun & Liang (2015) REE-in-garnet–clinopyroxene", "10.1016/j.chemgeo.2014.11.014", "±80–260 °C", "Eclogite, granulite and garnet peridotite; needs REE of both minerals; rises by about 6 °C per kbar. In rocks that cooled it records an earlier, higher temperature than Fe–Mg. Error: RMS on the 14 experiments of the paper (all above 1100 °C), read from its Fig. 4, then on 12 independent experiments of Pickles et al. (2016)",
    (s, P) => { const f = reePair(s, "Grt"), q = fOfP(P / 10); return f ? f.x.reduce((a, x, i) => a + f.w[i] * x * (f.y[i] - q), 0) / f.x.reduce((a, x, i) => a + f.w[i] * x * x, 0) : NaN; });
  add("P_SunLiang2015", "grt_cpx", "P", "Sun & Liang (2015) REE-in-garnet–clinopyroxene", "10.1016/j.chemgeo.2014.11.014", "±15–29 kbar", "Eclogite, granulite and garnet peridotite; needs REE of both minerals; T-independent. Error: RMS on the 14 experiments of the paper, read from its Fig. 4, then on 12 independent experiments of Pickles et al. (2016)",
    (s) => { const f = reePair(s, "Grt"); return f ? 10 * pOfF(f.f) : NaN; });
  // ---- Pickles et al. (2016) eq. 3 with the garnet components of Abbott (2018), who corrected those of the authors' spreadsheet, and the lattice-strain terms printed in the paper: Wood & Blundy (1997) for clinopyroxene, van Westrenen & Draper (2007) for garnet ----
  /** Their mean over all element pairs, with equal relative errors, is the slope of strain energy (over R, in K) against ln D; found by iteration because the terms depend on T → { T, se, n }, or null below five elements from Nd to Lu (La, Ce not used, as in the paper; Pr neither). */
  function reeStrainT(s, P) {
    const G = s.raw.Grt, C = s.raw.Cpx, els = Object.keys(REE_RADIUS).slice(3).filter((q) => num(G[`${q}_ppm`]) > 0 && num(C[`${q}_ppm`]) > 0), n = els.length;
    if (n < 5) return null;
    // garnet per 8 cations, Fe3+ by charge balance as in the paper, whatever the user chose for the other equations
    const g = garnet(G).cat, c = s.Cpx.cat, k = 8 / g.sum, f3 = Math.max(0, Math.min(k * g.Fe, 24 * (1 - k))), fe2 = k * g.Fe - f3, X = fe2 + k * (g.Mn + g.Mg + g.Ca), Ca = (k * g.Ca) / X, h = Math.min(Ca, (f3 + k * g.Cr) / 2);
    const rc = 0.974 + 0.067 * c.Ca - 0.051 * (c.Al - Math.max(0, 2 - c.Si)), r1 = (0.9302 * k * g.Mg + 0.916 * fe2 + 0.946 * k * g.Mn) / X + 0.993 * (Ca - h) + 1.05 * h - 0.0044 * (P / 10 - 3);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / n, x = els.map((q) => ln(G[`${q}_ppm`] / C[`${q}_ppm`])), mx = mean(x), sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0), strain = (E, r0, r) => E * ((r0 / 2) * (r - r0) ** 2 + (r - r0) ** 3 / 3);
    let T = 1500, y, my;
    for (let i = 0; i < 60; i++) { // the calculated T falls by about 1.5 K per K of assumed T: plain substitution diverges, a step of 0.4 converges
      const rg = r1 + 0.000058 * (T - 1818), Eg = 2826 * (1.38 + rg) ** -3 + 1.24 * P - 0.072 * T + 237 * k * (g.Al + g.Cr), Ec = 318.6 + 0.69 * P - 0.036 * T;
      y = els.map((q) => -910.17 * (strain(Eg, rg, REE_RADIUS[q]) - strain(Ec, rc, REE_RADIUS[q]))); my = mean(y);
      const t = x.reduce((a, v, j) => a + (v - mx) * (y[j] - my), 0) / sxx, done = Math.abs(t - T) < 0.005;
      if (done || !Number.isFinite(t)) { T = t; break; }
      T += 0.4 * (t - T);
    }
    return { T: T > 300 && T < 4000 ? T : NaN, se: Math.sqrt(x.reduce((a, v, j) => a + (y[j] - my - T * (v - mx)) ** 2, 0) / (n - 2) / sxx), n };
  }
  add("T_Pickles2016", "grt_cpx", "T", "Pickles et al. (2016) REE-in-garnet–clinopyroxene", "10.2138/am-2016-5427", "±80–132 °C", "Eclogite and garnet peridotite, X(Grs) < 0.4; garnet components as corrected by Abbott (2018); needs five or more of Nd to Lu and Y in both minerals; rises by about 5 °C per kbar. In rocks that cooled it records an earlier, higher temperature than Fe–Mg. Error: the authors' value, then RMSE of LithoPT on their 12 experiments (13–100 kbar, none below 970 °C)",
    (s, P) => { const f = reeStrainT(s, P); return f ? f.T : NaN; });
  for (const e of EQUATIONS) {
    if (e.id === "T_Taylor1998" || /^[TP]_Put2008_eq3[789]$/.test(e.id)) e.limit = (s) => outOf([["clinopyroxene Mg#", s.Cpx.cat.Mg / (s.Cpx.cat.Mg + s.Cpx.cat.Fe), 0.75, Infinity]]);
    // one of the 20 xenolith analyses used as checks exceeds this fit error; 75 % of pyroxenes paired from different xenoliths do
    if (e.id === "T_Liang2013") e.limit = (s) => {
      const f = reePair(s, "Opx"), mg = (c) => c.Mg / (c.Mg + c.Fe);
      if (f && (f.used.length < 6 || f.se > 25)) return `the REE do not define one temperature (${f.used.length} elements used, fit error ${f.se.toFixed(0)} °C${f.left.length ? `; given no weight: ${f.left.join(", ")}` : ""}): the pyroxenes may not be in equilibrium, or the low concentrations in orthopyroxene are inaccurate`;
      return outOf([["orthopyroxene Mg#", mg(s.Opx.cat), 0.7, Infinity], ["clinopyroxene Mg#", mg(s.Cpx.cat), 0.7, Infinity]]);
    };
    // 20 % random errors in all REE give fit errors up to 100 °C (95 %)
    if (e.id === "T_Pickles2016") e.limit = (s, T) => {
      const f = reeStrainT(s, 30), x = s.Grt.XGrs;
      return f && f.se > 100 ? `the REE from Nd to Lu do not follow one curve (fit error ${f.se.toFixed(0)} °C): some analyses are inaccurate, or the minerals are not in equilibrium` : outOf([["X(Grs)", x, 0, 0.4]]);
    };
    // a 20 % error of all REE analyses gives less than 50 °C (Sun & Liang, 2015, section 5); garnet limits as recommended there, clinopyroxene as in the calibration
    if (/_SunLiang2015$/.test(e.id)) e.limit = (s) => {
      const f = reePair(s, "Grt"), g = s.Grt.cat, c = s.Cpx.cat;
      if (f && (f.used.length < 6 || f.se > 50)) return `the REE do not lie on one line (fit error ${f.se.toFixed(0)} °C${f.left.length ? `; given no weight: ${f.left.join(", ")}` : ""}): light REE are often altered, so leave out elements that lie off the trend, or the minerals are not in equilibrium`;
      return outOf([["garnet Mg#", g.Mg / (g.Mg + g.Fe), 0.4, Infinity], ["X(Grs)", s.Grt.XGrs, 0, 0.5], ["clinopyroxene Mg#", c.Mg / (c.Mg + c.Fe), 0.54, Infinity]]);
    };
    if (e.system === "two_px" && /^T_(Brey1990|Nimis2010|Taylor1998)/.test(e.id)) e.prange = [10, 60];
  }

  // ---- Clinopyroxene–liquid and clinopyroxene-only ----
  add("P_Put2003", "cpx_liq", "P", "Putirka et al. (2003) model A", "10.2138/am-2003-1017", "±1.7 kbar", "Mafic to evolved, hydrous and anhydrous melts; 1 bar–40 kbar (±4 kbar over the full range)",
    (s, T) => { const l = s.Liq.p, c = s.Cpx.P; return -88.3 + 2.82e-3 * T * ln(c.Jd / (l.Na * l.Al * l.Si ** 2)) + 2.19e-2 * T - 25.1 * ln(l.Ca * l.Si) + 7.03 * (l.Mg / (l.Mg + l.Fe)) + 12.4 * ln(l.Ca); });
  add("T_Put2003", "cpx_liq", "T", "Putirka et al. (2003) model B", "10.2138/am-2003-1017", "±33 °C", "Mafic to evolved, hydrous and anhydrous melts; Fm = FeO + MgO",
    (s, P) => { const l = s.Liq.p, c = s.Cpx.P; return 1e4 / (4.60 - 4.37e-1 * ln((c.Jd * l.Ca * (l.Fe + l.Mg)) / (c.DiHd * l.Na * l.Al)) - 6.54e-1 * ln(l.Mg / (l.Mg + l.Fe)) - 3.26e-1 * ln(l.Na) - 6.32e-3 * P - 0.92 * ln(l.Si) + 2.74e-1 * ln(c.Jd)); });
  add("P_Neave2017", "cpx_liq", "P", "Neave & Putirka (2017)", "10.2138/am-2017-5968", "±1.4 kbar", "Ultramafic to intermediate, hydrous and anhydrous melts; 1 atm–20 kbar",
    // The printed equation shows (X_Na·X_K)²; the authors' supplementary spreadsheet (5968_suppCalc.xlsx) computes (X_Na + X_K)²,
    // which is also the form of Putirka (2008) eq. 31. Coefficients at the spreadsheet's precision.
    (s, T) => { const l = s.Liq.p, c = s.Cpx.P; return -26.2712 + 39.16138 * (T / 1e4) * ln(c.Jd / (l.Na * l.Al * l.Si ** 2)) - 4.21676 * ln(c.DiHd) + 78.43463 * l.Al + 393.8126 * (l.Na + l.K) ** 2; });
  add("P_Wang2021_eq1", "cpx_only", "P", "Wang et al. (2021) eq. 1", "10.5194/ejm-33-621-2021", "±1.66 kbar", "Mafic to intermediate melts (< 60 wt% SiO2), 1 bar–12 kbar; Al(VI) > 0; T-independent",
    // Coefficients from the authors' calculation sheet (Supplement, Table S2). The paper (Table 2) prints the intercept as 23.00; the
    // sheet uses 25.0019, which reproduces the 559 calibration experiments of Table S1 without bias (RMSE 1.59 kbar; 23.00 gives −1.9 kbar).
    (s) => { const c = s.Cpx.cat, a = s.Cpx.P.AlVI, nlt = 1.4844 * a / (1.4844 * a + 7.7408 * c.Ti + 1.1675 * c.Cr + 1.0604 * c.Fe + 0.0387 * c.Mn - 0.0628 * c.Mg); return -7.9509 * nlt * ln(a) + 0.6492 * c.Si - 5.9522 * c.Fe - 11.1942 * c.Mg - 24.2802 * c.Ca + 108.663 * c.Na + 25.0019; });
  add("T_Wang2021_eq2", "cpx_only", "T", "Wang et al. (2021) eq. 2", "10.5194/ejm-33-621-2021", "±36.6 °C", "Mafic to intermediate melts (< 60 wt% SiO2), 1 bar–12 kbar; needs melt H2O (wt%): from the melt analysis if entered, or set under the system options; P-independent",
    // Coefficients from the authors' calculation sheet (Supplement, Table S2, column S); Table 2 prints them ÷ 100 to two decimals.
    // Fe2+ = Fe − Fe3+, with Fe3+ = Na + Al(IV) − Al(VI) − 2Ti − Cr unclamped, as in the sheet.
    (s, P, opt) => { const c = s.Cpx.cat, p = s.Cpx.P, a = p.AlVI, nlt = 1.4844 * a / (1.4844 * a + 7.7408 * c.Ti + 1.1675 * c.Cr + 1.0604 * c.Fe + 0.0387 * c.Mn - 0.0628 * c.Mg), h = opt && Number.isFinite(opt.meltH2O) ? opt.meltH2O : s.Liq ? num(s.raw.Liq.H2O) : 0; // the option overrides the H2O of an entered melt
      return 312.4395 * nlt + 230.5194 * c.Ti - 568.698 * c.Al - 3212 * c.Mn - 476.386 * c.Mg - 710.883 * c.Ca - 651.019 * (c.Fe - p.Fe3) - 23.384 * h + 2321.929 + K; });

  // ---- Two pyroxenes: ideal two-site activities of Wood & Banno (1973, eqs 24–25): Ca, Na, Mn on M2; Al(VI), Cr, Ti (and Fe3+,
  //      from charge balance, Papike et al., 1974, limited to 0–Fe) on M1; Mg and Fe2+ distributed randomly over the remaining sites.
  const fe3Px = (c) => { const a4 = 2 - c.Si, a6 = Math.max(0, c.Al - a4); return Math.min(c.Fe, Math.max(0, c.Na + a4 - a6 - 2 * c.Ti - c.Cr)); };
  const aEn2site = (c) => { const f3 = fe3Px(c), mg = c.Mg / (c.Mg + c.Fe - f3), alVI = Math.max(0, c.Al - (2 - c.Si)); return (1 - c.Ca - c.Na - c.Mn) * mg * (1 - alVI - c.Cr - c.Ti - f3) * mg; };
  const lnKEn = (s) => ln(aEn2site(s.Cpx.cat) / aEn2site(s.Opx.cat));
  const xFeOpx = (s) => { const o = s.Opx.cat, fe2 = o.Fe - fe3Px(o); return fe2 / (fe2 + o.Mg); }; // Fe2+/(Fe2+ + Mg)
  add("T_Wood1973", "two_px", "T", "Wood & Banno (1973) eq. 27", "10.1007/BF00371501", "±60–87 °C", "Cpx–Opx; Fe3+ from charge balance",
    (s) => { const x = xFeOpx(s); return -10202 / (lnKEn(s) - 7.65 * x + 3.88 * x * x - 4.6); });
  add("T_Wells1977", "two_px", "T", "Wells (1977) eq. 5", "10.1007/BF00372872", "±70 °C", "Cpx–Opx, 785–1500 °C; Fe3+ from charge balance; 90 % of calibration data within 70 °C",
    (s) => 7341 / (3.355 + 2.44 * xFeOpx(s) - lnKEn(s)));

  // ---- Olivine–liquid and orthopyroxene–liquid, Beattie (1993) eqs 10–11 with Table 2 (ΔH kJ, ΔS J/K, ΔV cm³; P in Pa) ----
  const beattie = (dH, dS, dV, P) => [dH * 1e3 / R + (P * 1e8 - 1e5) * dV * 1e-6 / R, dS / R];
  add("T_Beattie1993", "ol_liq", "T", "Beattie (1993) eq. 10, olivine–liquid", "10.1007/BF00712982", "±14 °C", "Komatiitic to rhyolitic melts, 1060–1860 °C, to 4 GPa (anhydrous); D_Mg from olivine and liquid cation fractions",
    (s, P) => { const [n, d] = beattie(113.1, 52.05, 4.11, P), l = s.Liq; return n / (d + 2 * ln(dMg(s)) + 2 * ln(1.5 * l.CNM) + 2 * ln(3 * l.p.Si) - l.NF); });
  add("T_Beattie1993_opx", "opx_liq", "T", "Beattie (1993) eq. 11, orthopyroxene–liquid", "10.1007/BF00712982", "±15 °C", "Anhydrous melts; D_Mg from orthopyroxene and liquid cation fractions",
    (s, P) => { const [n, d] = beattie(125.9, 67.92, 6.50, P), l = s.Liq, o = s.Opx.cat; return n / (d + 2 * ln((o.Mg / o.sum) / l.p.Mg) + 2 * ln(2 * l.CNM) - l.NF); });
  // ---- Gavrilenko et al. (2016) Ca-in-olivine hygrometer, eqs 2–7; melt normalised anhydrous ----
  add("H_Gavr2016", "ol_liq", "H2O", "Gavrilenko et al. (2016) Ca-in-olivine hygrometer", "10.1093/petrology/egw062", "±1.4–1.8 wt%", "Olivine + melt inclusion; ±1.4 wt% (low-MgO melts), ±1.8 wt% (high-MgO melts); on experiments it reads 1.5 wt% too low at 4–6 wt% H2O and 3 wt% too low above 6",
    (s) => {
      const liq = s.raw.Liq, tot = LIQUID_OXIDES.reduce((a, o) => a + num(liq[o]), 0), mgo = 100 * num(liq.MgO) / tot, cao = 100 * num(liq.CaO) / tot;
      const D = num(s.raw.Ol.CaO) / cao, low = D > 0.00462 * mgo - 0.027; // eq. 7 separates the two populations
      return low ? 188 * (-0.0043 * mgo + 0.072 - D) : 397 * (0.00042 * mgo + 0.0196 - D);
    });
  // ---- Pu et al. (2017) eq. 1 with Table 3: ln D = a + b/T + c ln X_NM + d ln X_SiO2 + e NF, D molar (oxide mole fractions in olivine
  //      over olivine oxides + NiO, in melt over melt oxides + NiO, total Fe as FeO); X_NM = FeO + MgO + MnO + CaO + NiO (CoO not entered).
  //      Reproduces Pu et al. (2021) Table 5, run 22: T_Mg 1234 °C, T_Ni 1201 °C.
  const PU17 = "10.2138/am-2017-5879";
  const puT = (s, el, [a, b, c, d, e]) => {
    const ol = Object.assign({}, s.raw.Ol), liq = Object.assign({}, s.raw.Liq, { NiO: num(s.raw.Liq.Ni_ppm) * OX.NiO.mw / ATOMIC_WEIGHT.Ni / 1e4 });
    const mf = (comp, oxides) => { const m = {}; let t = 0; for (const o of oxides) { m[o] = num(comp[o]) / OX[o].mw; t += m[o]; } for (const o in m) m[o] /= t; return m; };
    const o = mf(ol, MINERAL_OXIDES.concat(["NiO"])), l = mf(liq, LIQUID_OXIDES.concat(["NiO"]));
    const nm = l.FeOt + l.MgO + l.MnO + l.CaO + l.NiO, NF = 3.5 * ln(1 - l.Al2O3) + 7 * ln(1 - l.TiO2);
    return b / (ln(pos(o[el]) / pos(l[el])) - a - c * ln(nm) - d * ln(l.SiO2) - e * NF);
  };
  add("T_Pu2017_Mg", "ol_liq", "T", "Pu et al. (2017) Mg-thermometer", PU17, "±26 °C", "Anhydrous melts, 37–66 wt% SiO2, 1160–1650 °C; 1-bar calibration with the Herzberg & O'Hara (2002) pressure term of their eq. 2; overestimates T in hydrous melts",
    (s, P) => puT(s, "MgO", [-4.74, 6701, -1.12, -1.08, 0.64]) + 5.4 * P - 0.02 * P * P);
  add("T_Pu2017_Ni", "ol_liq", "T", "Pu et al. (2017) Ni-thermometer", PU17, "±29 °C", "Needs NiO (wt%) in olivine and Ni (ppm) in melt; 1-bar calibration, P effect negligible to 1 GPa; insensitive to melt H2O up to 4.3 wt% (Pu et al., 2021)",
    (s) => puT(s, "NiO", [-4.32, 9416, -0.71, 0.53, 0.35]));
  // ---- Nimis & Taylor (2000) eqs 9, 10, 15, 17 (Cr-diopside with garnet); cations per 6 O, total Fe. The abstract adds K to every
  //      Na term; the numbered equations, calibrated on K-free clinopyroxene, are used. ----
  const NT00 = "10.1007/s004100000156", NT_RANGE = "Cr-diopside (> 0.5 wt% Cr2O3) coexisting with garnet in peridotite; 850–1500 °C, 0–60 kbar";
  const aEnNT = (c) => (1 - c.Ca - c.Na) * (1 - 0.5 * (c.Al + c.Cr + c.Na));
  add("P_NimisTaylor2000", "cpx_only", "P", "Nimis & Taylor (2000) Cr-in-Cpx", NT00, "±2.3–4.1 kbar", NT_RANGE + "; underestimates P for Cr-poor or low-Ca-Na cpx",
    (s, T) => { const c = s.Cpx.cat, crn = c.Cr / (c.Cr + c.Al), a = c.Cr - 0.81 * crn * c.Na; return -T / 126.9 * ln(pos(a)) + 15.483 * ln(crn / T) + T / 71.38 + 107.8; });
  add("T_NimisTaylor2000", "cpx_only", "T", "Nimis & Taylor (2000) enstatite-in-Cpx", NT00, "±30–41 °C", NT_RANGE,
    (s, P) => { const c = s.Cpx.cat; return (23166 + 39.28 * P) / (13.25 + 15.35 * c.Ti + 4.50 * c.Fe - 1.55 * (c.Al + c.Cr - c.Na) + ln(aEnNT(c)) ** 2); });
  // limits stated by the sources of the clinopyroxene-only equations, and OPX_TI
  const setLimit = (ids, fn) => ids.forEach((id) => { EQUATIONS.find((e) => e.id === id).limit = fn; });
  // Taylor (1998): the older Al-in-orthopyroxene barometers read high for Ti-rich orthopyroxene. At the known T of 105 experiments (Brey et al., 1990; Taylor, 1998; Green et al., 2014) Brey & Köhler up to 0.25 wt% TiO2 and Taylor
  // above it give an RMSE of 2.5 kbar, the best single equation 3.5; any limit from 0.1 to 0.25 wt% gives 2.5–2.8
  const OPX_TI = (s) => { const ti = num(s.raw.Opx.TiO2); return ti > 0.25 ? `orthopyroxene TiO₂ ${ti.toFixed(2)} wt%: this barometer read about 5 kbar too high on experiments with more than 0.25 wt%; use Taylor (1998)` : null; };
  const NT_CR = (s) => { const cr = num(s.raw.Cpx.Cr2O3); return cr <= 0.5 ? `clinopyroxene Cr₂O₃ = ${cr.toFixed(2)} wt%: calibrated for Cr-diopside of garnet peridotite (> 0.5 wt%)` : null; };
  setLimit(["T_NimisTaylor2000"], NT_CR);
  // Ten runs of Taylor (1998) with two pyroxenes and no garnet, 10–20 kbar: the recommended pair gives 21–28 kbar, 7.6 too high on average, in all ten too high
  setLimit(["P_NimisTaylor2000"], (s) => !s.Grt ? "no garnet entered: this barometer needs peridotite with garnet. Without garnet (spinel or plagioclase peridotite) this pressure is only an upper limit: ten such experiments at 10–20 kbar gave 21–28 kbar" : NT_CR(s));
  // Wang et al. (2021), discussion: "limited to" subalkaline basic to intermediate magmas; checked only when a melt is entered
  setLimit(["P_Wang2021_eq1", "T_Wang2021_eq2"], (s) => { if (!(s.Liq && num(s.raw.Liq.SiO2) > 0)) return null; const si = liqWt(s, "SiO2"), alk = liqWt(s, "Na2O") + liqWt(s, "K2O");
    return si >= 60 || (si >= 53 && alk >= 10) ? `melt SiO₂ ${si.toFixed(1)}, Na₂O + K₂O ${alk.toFixed(1)} wt%: the authors recommend subalkaline melts with < 60 wt% SiO₂ only` : null; });
  // Without a melt analysis the Mg number of the clinopyroxene tells most silicic melts: of 169 experiments below 0.70, 78 % had ≥ 60 wt% SiO2 (22 % of 685 above). P of Wang et al. stays usable there (+1.2 kbar on average)
  const wangMelt = EQUATIONS.find((e) => e.id === "T_Wang2021_eq2").limit;
  for (const [id, by] of [["T_Wang2021_eq2", "65 °C too high even with the right H₂O"], ["T_Put2008_eq32d", "181 °C too high"], ["P_Put2008_eq32a", "6 kbar too high"]]) setLimit([id], (s) => {
    const c = s.Cpx.cat, mg = c.Mg / (c.Mg + c.Fe); if (s.Liq) return id === "T_Wang2021_eq2" ? wangMelt(s) : liqDry(s, "SiO2") >= 60 ? `melt SiO₂ ${liqDry(s, "SiO2").toFixed(1)} wt% (water-free): in experiments with ≥ 60 wt% SiO₂ this equation was on average ${id[0] === "T" ? "207 °C (300 runs)" : "5 kbar (318 runs)"} too high` : null;
    return mg < 0.7 ? `clinopyroxene Mg number ${mg.toFixed(2)}: below 0.70 most clinopyroxenes in experiments grew from melts with ≥ 60 wt% SiO₂, and this equation was on average ${by}` : null; });
  // ---- Nickel & Green (1985) eq. 5, Al-in-Opx with garnet (cal, K, kbar); opx on 6 O, total Fe ----
  add("P_NickelGreen1985", "grt_opx", "P", "Nickel & Green (1985) eq. 5", "10.1016/0012-821X(85)90043-3", "±1.6–3.4 kbar", "Garnet lherzolite (Cr-bearing systems); calibrated 900–1500 °C, 16–75 kbar; reads high for orthopyroxene rich in Ti (Taylor, 1998). Error: RMSE on 82 experiments with at most 0.25 wt% TiO₂ in orthopyroxene", (s, T) => nickelGreen(s, T, -2));
  setLimit(["P_Brey1990", "P_NickelGreen1985"], OPX_TI);
  add("P_Taylor1998", "grt_opx", "P", "Nickel & Green (1985), modified by Taylor (1998)", "10.1127/njma/172/1998/381", "±2.3–3.8 kbar", "Fertile lherzolite, websterite and garnet pyroxenite of the mantle (orthopyroxene with Ti); also normal garnet lherzolite", (s, T) => nickelGreen(s, T, 1));
  function nickelGreen(s, T, ti) { // X(Al, M1) = (Al − Cr + ti·Ti + Na)/2: ti = −2 in the original, +1 in Taylor (1998)
      const o = s.Opx.cat, g = s.Grt.cat, gx = g.Ca + g.Mg + g.Fe + g.Mn;
      const al = (o.Al - o.Cr + ti * o.Ti + o.Na) / 2, m1 = 1 - al - o.Cr - o.Ti, m2 = 1 - o.Ca - o.Na - o.Mn, mg = o.Mg / (o.Mg + o.Fe);
      const xCa = g.Ca / gx, xFe = g.Fe / gx, xAl = g.Al / (g.Al + g.Cr), xCr = g.Cr / (g.Al + g.Cr), mgM1 = mg * m1, feM1 = (1 - mg) * m1;
      const KD = ((1 - xCa) ** 3 * xAl ** 2) / (m1 * m2 ** 2 * al);
      return (-1.987 * T * ln(KD) - 9000 * xCa ** 2 - 3400 * (2 * xCr ** 2 - mgM1 * o.Cr) - xCa * xCr * (90853 - 52.1 * T) - 7590 * xFe * xCa + 5157 * mgM1 * feM1 + 6047 - 3.23 * T)
        / -(183.3 + 178.98 * al * (1 - al));
  }
  // ---- Waters & Lange (2015) plagioclase–liquid hygrometer, eq. 14 with Table 2, following the authors' own code (Deposit AM-15-105232):
  //      Holland & Powell (1992) plagioclase activities as their polynomial fits in T (°C), X_An = Ca/(Ca + Na); melt mole fractions over
  //      SiO2, TiO2, Al2O3 − K2O, FeO, MgO, CaO, Na2O, K2O (as K2Al2O4); T(K) = T(°C) + 273 as in their code.
  const poly = (c, x) => c.reduce((a, k) => a * x + k, 0);
  function H_Waters2015(s, TK, Pk) {
    const t = TK - 273.15, T = t + 273, P = Pk * 1000, xAn = s.Pl.cat.Ca / (s.Pl.cat.Ca + s.Pl.cat.Na), xAb = 1 - xAn;
    const aAn = poly([poly([-1.0696e-11, 4.945054e-8, -8.207491e-5, 0.05275448, -7.914622], t), poly([2.19441e-13, -1.06298e-9, 2.00317e-6, -1.82716e-3, 0.811309, -146.951], t),
      poly([-2.443527e-16, 1.3185282e-12, -2.8995878e-9, 3.3377181e-6, -2.1408319e-3, 0.73454132, -104.25573], t), poly([9.642821e-17, -5.482202e-13, 1.280331e-9, -1.57613e-6, 1.084872e-3, -0.3997902, 63.39784], t),
      poly([-6.798238e-18, 4.008407e-14, -9.72437e-11, 1.242399e-7, -8.824071e-5, 0.03310392, -5.136283], t)], xAn);
    const aAb = poly([poly([3.11852e-11, -1.24156e-7, 1.81664e-4, -0.110128, 19.9603], t), poly([-6.683324e-11, 2.64682e-7, -3.813719e-4, 0.2230349, -35.75847], t),
      poly([4.5560722e-11, -1.7904633e-7, 2.5203154e-4, -0.13902056, 17.479424], t), poly([-1.038026e-11, 4.046137e-8, -5.510837e-5, 0.02766904, -0.9465208], t),
      poly([3.664241e-17, -2.106807e-13, 4.975989e-10, -6.178773e-7, 4.252932e-4, -0.1537074, 22.74359], t)], xAb);
    const r = s.raw.Liq, m = {}; for (const o of ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O", "K2O"]) m[o] = num(r[o]) / OX[o].mw;
    m.Al2O3 -= m.K2O; const sum = Object.values(m).reduce((a, b) => a + b, 0); for (const o in m) m[o] /= sum;
    const dV = (Vl, Vx, dVdP, b) => 0.1 * (Vl - Vx) * (P - 1) + 0.1 * ((dVdP - b) / 2) * P * P; // J
    const vAb = dV(112.715 + 0.00382 * (T - 1373), 100.57 * Math.exp(2.68e-5 * (T - 298)), (0.75 * -1.843 + 0.125 * (0.685 + 0.0024 * (T - 1673)) + 0.125 * (-2.384 - 0.0035 * (T - 1673))) * 4e-4, 1.67e-5);
    const vAn = dV(106.3 + 0.003708 * (T - 1673), 100.61 * Math.exp(1.41e-5 * (T - 298)), (0.5 * -1.906 + 0.25 * -1.665 + 0.25 * (0.295 - 0.00101 * (T - 1673))) * 4e-4, 1.16e-5);
    const xAbL = 18.963 * Math.sqrt(m.Na2O * m.Al2O3) * m.SiO2 ** 3, xAnL = 64 * m.CaO * m.Al2O3 * m.SiO2 ** 2;
    const lnK = ln(aAb) - ln(aAn) + ln(xAnL) - ln(xAbL);
    const hAn = 142406 + -5.77 * (T - 1830) + 7468 * (T ** 0.5 - 1830 ** 0.5) + 158510000 * (T ** -2 - 1830 ** -2);
    const hAb = 64500 + -35.64 * (T - 1373) + 4831 * (T ** 0.5 - 1373 ** 0.5) - 789280 * (1 / T - 1 / 1373) + 535320000 * (T ** -2 - 1373 ** -2);
    const sAn = 77.82 - 5.77 * (ln(T) - ln(1830)) - 7468 * (T ** -0.5 - 1830 ** -0.5) + 105673333.33 * (T ** -3 - 1830 ** -3);
    const sAb = 47 - 35.64 * (ln(T) - ln(1373)) - 4831 * (T ** -0.5 - 1373 ** -0.5) - 3946400 * (T ** -2 - 1373 ** -2) + 356880000 * (T ** -3 - 1373 ** -3);
    const G = ((hAn - T * sAn) - (hAb - T * sAb)) / (8.31441 * T);
    return -17.3204203938587 - 0.389218669342048 * (lnK + (vAn - vAb) / (8.3144 * T) + G) + 2.98588693659695 * 1e4 / T
      - 7.8289140199477 * m.SiO2 + 50.1063951084878 * m.Al2O3 - 14.114740308799 * m.FeOt - 23.9996276026497 * m.MgO + 15.9003801663855 * m.CaO - 18.6326909831708 * m.Na2O - 24.0180473651546 * m.K2O;
  }
  add("H_Waters2015", "plag_liq", "H2O", "Waters & Lange (2015) hygrometer", "10.2138/am-2015-5232", "±0.35 wt%", "Metaluminous to alkaline melts, 45–80 wt% SiO2, An17–95, 750–1244 °C, to 3.5 kbar; Fe as FeO; a temperature 30 °C too high gives about 0.5 wt% H2O too little",
    (s, T, P) => H_Waters2015(s, T, P ?? 0));
  // 164 experiments at 3.5–20 kbar: 1.3 wt% too low on average
  last({ prange: [0, 3.5], pnote: "gave on average 1.3 wt% H₂O too little in experiments at higher pressure", trange: [750, 1244], tnote: "the temperatures of its calibration data",
    limit: (s) => outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), 45, 80], ["plagioclase An (mol%)", 100 * s.Pl.An, 17, 95]]) });
  // ---- Masotta & Mollo (2019) eq. 2, plagioclase–liquid hygrometer for trachytic melts (T in °C) ----
  //      Coefficients from the authors' spreadsheet (Table S1); the paper rounds the T term to 0.035, which lowers H2O by 0.17 wt% at 1000 °C.
  add("H_Masotta2019", "plag_liq", "H2O", "Masotta & Mollo (2019) hygrometer", "10.3390/min9060375", "±0.29–0.84 wt%", "Trachytic melts, 850–1020 °C, 1.2–7.6 wt% H2O (±0.84 wt% on the authors' test data); on 535 runs with other melts the error is 1.3 wt%",
    (s, T) => { const l = s.Liq.p; return 46.2207233 - 0.3290079 * anCaAlSi(s) - 0.03482794 * (T - K) - 12.3069192 * s.Pl.Ab - 1.3086867 * l.Na / (l.Na + l.K); });
  last({ trange: [775, 1020], tnote: "the temperatures of its calibration and test data", limit: (s) => outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), 60, 69], ["melt Na2O + K2O (wt%, water-free)", liqDry(s, "Na2O") + liqDry(s, "K2O"), 8.4, 15.3]]) }); // its Table S1

  // ---- Olivine–spinel Al exchange: k_d = Al2O3(olivine)/Al2O3(spinel) in wt%; Cr# = Cr/(Cr + Al) of spinel ----
  const kdAl = (s) => pos(num(s.raw.Ol.Al2O3)) / num(s.raw.Sp.Al2O3);
  add("T_Wan2008", "ol_sp", "T", "Wan et al. (2008) eq. 3, Al-in-olivine", "10.2138/am.2008.2758", "±22 °C", "1250–1450 °C; spinel Cr# 0.07–0.69; needs precise Al2O3 in olivine",
    (s) => 1e4 / (0.512 + 0.873 * s.Sp.CrNo - 0.91 * ln(kdAl(s))) + 0.15);
  add("T_Coogan2014", "ol_sp", "T", "Coogan et al. (2014) eq. 6, Al-in-olivine", "10.1016/j.chemgeo.2014.01.004", "±25 °C", "Spinel Cr# 0–0.69; needs precise Al2O3 in olivine; extrapolate Al to zero P if olivine is P-rich",
    (s) => 1e4 / (0.575 + 0.884 * s.Sp.CrNo - 0.897 * ln(kdAl(s))));

  // First of the two Fe–Mg equations, so that it leads at equal scores: within its limits it agrees better with two pyroxenes (16 lherzolites: RMSE 75 against 138 °C) and with the runs of three other studies.
  // Li et al. (1995), eqs 9 and 10. The factor of Fe3+ is 2 in the text and in eq. 9, but the temperatures of Table 1 were calculated with 4. The printed 2 is used: with 4 the 28 runs of Ballhaus et al. come out 306 °C too high on average, with 2, 106 °C
  add("T_Li1995", "ol_sp", "T", "Li et al. (1995), olivine–spinel Fe–Mg", "10.1007/BF02840385", "±60–140 °C", "Peridotites with Al-rich spinel, Cr/(Cr + Al + Fe3+) 0.05–0.45, and little Fe3+; experiments at 880–1450 °C, about 6–20 kbar; P-independent. ±60 °C is the fit to its 51 experiments, 140 °C the RMSE on 11 runs of Ballhaus et al. (1991), where it reads too high. Mean difference from two pyroxenes in 16 spinel lherzolites: 5 °C, RMSE 75 °C. Rocks that cooled slowly give the temperature at which Fe–Mg exchange stopped",
    (s) => { const c = s.Sp.cat, x = s.Ol.Fo, y = c.Cr / (c.Cr + c.Al + c.Fe3), fe = s.Sp.XFe2; return (4299 * y + 1283) / pos(ln(x * fe / ((1 - x) * (1 - fe))) - 2 * s.Sp.XFe3 + 1.469 * y + 0.363); });
  last({ trange: [800, 1450], tnote: "its experiments (from 880 °C) and the peridotites the authors applied it to",
    limit: (s) => outOf([["olivine Mg/(Mg + Fe)", s.Ol.Fo, 0.83, 0.98], ["spinel Cr/(Cr + Al + Fe3+)", s.Sp.cat.Cr / (s.Sp.cat.Cr + s.Sp.cat.Al + s.Sp.cat.Fe3), 0.05, 0.45], ["spinel Fe3+/(Fe3+ + Cr + Al)", s.Sp.XFe3, -Infinity, 0.07]]) });

  // Ballhaus et al. (1991): O'Neill & Wall (1987, eq. 20, which has the bracket as used here) with W(Mg–Fe) of olivine raised to 7000 J/mol, P in GPa. As printed, (1 − 2X_Fe) multiplies "6530 + 280P + 7000 + 108P"; in a regular solution it belongs only to
  // the olivine term, 7000 + 108P. Read this way the equation fits their 28 runs with an RMSE of 65 °C, as printed with 133 °C (test/evidence.test.js). X_Cr, X_Fe3+: per Cr + Al + Fe3+ (erratum, 1994); Ti per 4 O
  add("T_Ballhaus1991", "ol_sp", "T", "Ballhaus et al. (1991), olivine–spinel (chromite) Fe–Mg", "10.1007/BF00311183", "±65–185 °C", "Peridotites, chromitites and primitive basalts; experiments at 1040–1300 °C, 3–27 kbar, spinel Cr# 0.25–0.95; Fe3+ from spinel stoichiometry. ±65 °C is the fit to these experiments, 184 °C the RMSE on 14 runs of three other studies, where it reads too low. Rocks that cooled slowly give the temperature at which Fe–Mg exchange stopped",
    (s, P) => { const c = s.Sp.cat, x = s.Ol.Fo, r3 = c.Cr + c.Al + c.Fe3, fe = s.Sp.XFe2; return (6530 + 28 * P + (7000 + 10.8 * P) * (2 * x - 1) - 1960 * (1 - 2 * fe) + 16150 * c.Cr / r3 + 25150 * (s.Sp.XFe3 + c.Ti)) / pos(R * ln(x * fe / ((1 - x) * (1 - fe))) + 4.705); });
  last({ trange: [800, 1300], tnote: "its experiments (from 1040 °C) and the peridotites the authors applied it to",
    limit: (s) => outOf([["olivine Mg/(Mg + Fe)", s.Ol.Fo, 0.76, 0.98], ["spinel Cr/(Cr + Al + Fe3+)", s.Sp.cat.Cr / (s.Sp.cat.Cr + s.Sp.cat.Al + s.Sp.cat.Fe3), 0.07, 0.92], ["spinel Fe3+/(Fe3+ + Cr + Al)", s.Sp.XFe3, -Infinity, 0.42]]) });

  // Wlotzka (2005), Fig. 17: isotherms of Fabriès (1979) refitted to chondritic Cr spinel; the equation reproduces the temperatures of the tables (test/evidence.test.js). Total Fe, as in the tables
  add("T_Wlotzka2005", "ol_sp", "T", "Wlotzka (2005), olivine–chromite Fe–Mg", "10.1111/j.1945-5100.2005.tb00138.x", "not stated", "Equilibrated chondrites, 625–970 °C; P-independent; for spinel almost free of Fe3+. Chromite gives a closure temperature, usually 20–70 °C below Al-rich Cr spinel",
    (s) => { const c = s.Sp.cat, y = s.Sp.CrNo, kd = s.Ol.Fo / (1 - s.Ol.Fo) * (c.Fe2 + c.Fe3) / c.Mg; return (5099 * y + 917) / (ln(kd) + 2.402 * y + 0.282); });
  // For chondrites only: on 16 spinel peridotites it gives 620–810 °C where two pyroxenes give 910–1250 °C
  last({ restricted: true, limit: (s) => outOf([["olivine Mg/(Mg + Fe)", s.Ol.Fo, 0.68, 0.85], ["spinel Mg/(Mg + Fe2+)", 1 - s.Sp.XFe2, -Infinity, 0.55], ["spinel Fe3+/(Fe3+ + Cr + Al)", s.Sp.XFe3, -Infinity, 0.05]]) });

  // ---- Liquid-only thermometers ----
  add("T_Helz1987_MgO", "liq_only", "T", "Helz & Thornber (1987) MgO", "10.1007/BF01080357", "not stated", "Kilauea Iki tholeiitic glass saturated in olivine; MgO in wt%", (s) => 20.1 * liqWt(s, "MgO") + 1014 + K);
  add("T_Helz1987_CaO", "liq_only", "T", "Helz & Thornber (1987) CaO", "10.1007/BF01080357", "not stated", "Kilauea Iki glass saturated in olivine + augite + plagioclase; CaO in wt%", (s) => 16.6 * liqWt(s, "CaO") + 968 + K);
  add("T_Montierth1995", "liq_only", "T", "Montierth et al. (1995) MgO", "10.1029/GM092p0207", "±10 °C", "Mauna Loa glass at 1 atm, 1110–1310 °C, with olivine ± plagioclase or pigeonite + augite + plagioclase; MgO in wt%", (s) => 23.0 * liqWt(s, "MgO") + 1012 + K);
  add("T_Shea2022_MgO", "liq_only", "T", "Shea et al. (2022) MgO", "10.1007/s00410-022-01969-8", "±13 °C", "Hawaiian tholeiitic glass, 1060–1500 °C; MgO in wt%", (s) => 21.2 * liqWt(s, "MgO") + 1017 + K);
  add("T_Sug2000_eq1", "liq_only", "T", "Sugawara (2000) eq. 1", "10.1029/2000JB900010", "not stated", "Olivine-saturated liquids at 0.1 MPa; MgO in mol%", (s) => 1316 + 12.95 * 100 * s.Liq.mf.MgO);
  // Eq. 3 with the olivine constants of his Table 2 and the water term 7a. MgO and H2O in mol% of the hydrous melt: on 44 of the hydrous runs he used, the mean misfit is then 24 °C, against 38 °C with MgO in mol% of the dry melt
  add("T_Sug2000_eq3", "liq_only", "T", "Sugawara (2000) eqs 3 and 7a, olivine saturation", "10.1029/2000JB900010", "±33–40 °C", "Olivine-saturated natural melts from komatiite to dacite, dry or hydrous, to 35 kbar; needs only the melt with its H2O, and P",
    (s, P) => { const w = meltBasicity(s).xH2O; return 1293 + 1460 * s.Liq.mfAll.MgO * (1 - w) + 5.5 * P - 540.3 * w; });
  const sugSi = (s) => outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), 35, 70]]); // his Fig. 1
  last({ prange: [0, 35], limit: sugSi });
  // MgO or CaO alone, fitted to glass made dry at 1 atm. Error on dry runs below 1 kbar (n = 39): 15–27 °C; with more than 3 wt% H2O (n = 250) they read 57–131 °C too high on average
  for (const id of ["T_Helz1987_MgO", "T_Helz1987_CaO", "T_Montierth1995", "T_Shea2022_MgO", "T_Sug2000_eq1"]) Object.assign(EQUATIONS.find((e) => e.id === id), { prange: [0, 2], pnote: "was made at 1 atm: the olivine temperature of a melt rises by about 5 °C per kbar",
    limit: (s) => { const h = liqWt(s, "H2O"); return h > 1 ? `melt H₂O ${h.toFixed(1)} wt%: made for nearly dry glass, this equation reads ${h > 3 ? "60–130" : "10–60"} °C too high in hydrous melts` : id === "T_Sug2000_eq1" ? sugSi(s) : outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), -Infinity, 57]]); } });
  add("T_Put1999", "liq_only", "T", "Putirka (1999) eq. 3.8, clinopyroxene saturation", "10.1007/s004100050503", "±51 °C", "Clinopyroxene-saturated liquids to 100 kbar; Fm = FeO + MgO",
    (s, P) => { const l = s.Liq.p, fm = l.Fe + l.Mg; return 1e4 / (3.12 - 2.59e-2 * P - 0.37 * ln(l.Mg / fm) + 0.47 * ln(l.Ca * fm * l.Si ** 2) - 0.78 * ln(fm ** 2 * l.Si ** 2) - 0.34 * ln(l.Ca * l.Al ** 2 * l.Si)); });
  add("T_Molina2015_amp_sat", "liq_only", "T", "Molina et al. (2015) amphibole saturation", "10.1016/j.lithos.2015.06.027", "±37–42 °C", "Amphibole-saturated liquids; anhydrous cation fractions",
    (s) => { const l = s.Liq.p; return 107 * ln(l.Mg) - 108 * ln(l.Ca / (l.Ca + l.Al)) + 1184 + K; });
  // ---- Higgins & Stock (2024) eqs 10a and 10b: melt grown with olivine + plagioclase + augite (OPAM), 0–7.7 wt% H2O; water-free cation fractions, all Fe as FeO ----
  // On 122 runs of 19 studies (Wieser et al., 2023; olivine, plagioclase and clinopyroxene, no orthopyroxene or amphibole, 0.5–10 kbar), some of them perhaps in its calibration: 68 % within 0.95 kbar and 37 °C, RMSE 1.07 kbar and 36 °C.
  // On melts of the same SiO2 without all three minerals: 3.6 kbar
  add("P_HigginsStock2024", "liq_only", "P", "Higgins & Stock (2024) eq. 10a, melt with olivine + plagioclase + augite", "10.1093/petrology/egae043", "±1.14 kbar", "Melts grown with olivine, plagioclase and augite, with or without Fe–Ti oxides, 0.5–10 kbar; dry or hydrous, 43–63 wt% SiO2; does not use T or H2O",
    (s) => { const l = s.Liq.p; return 90.17 - 258.61 * l.Si + 34.47 * l.Al + 107.40 * l.Mg - 191.57 * l.Ca - 50.28 * l.Na + 191.90 * l.Si ** 2; });
  const opam = (s) => outOf([["melt SiO2 (wt%, water-free)", liqDry(s, "SiO2"), 43, 64], ["melt Ca (cation fraction)", s.Liq.p.Ca, 0.04, 0.14]]); // the paper's compilation: 43.4–63.2 wt% SiO2
  last({ prange: [0.5, 10], limit: opam });
  add("T_HigginsStock2024", "liq_only", "T", "Higgins & Stock (2024) eq. 10b, melt with olivine + plagioclase + augite", "10.1093/petrology/egae043", "±36 °C", "Melts grown with olivine, plagioclase and augite, with or without Fe–Ti oxides, 955–1265 °C, 0.5–10 kbar; dry or hydrous, 43–63 wt% SiO2; does not use P or H2O",
    (s) => { const l = s.Liq.p; return -6807.12 + 7805.36 * l.Si + 5364.02 * l.Fe + 8395.40 * l.Mg + 6146.55 * l.Na + 8280.95 * l.K + 7251.05 * l.Al / (l.Al + l.Si) + 17637.90 * l.Si * l.Ti + 1019.36 * l.Ca / l.Al + K; });
  last({ prange: [0.5, 10], limit: opam });
  // ---- Kress & Carmichael (1991) eq. 7 with Table 7: melt fO2 from Fe3+/ΣFe; reported relative to FMQ of Frost (1991) ----
  add("fO2_Kress1991", "liq_only", "fO2", "Kress & Carmichael (1991) melt fO2 from Fe3+/ΣFe", "10.1007/BF00307328", "not stated", "Natural silicate melts, 1200–1630 °C; requires measured Fe3+/ΣFe; on 13 basalt runs in the paper ΔFMQ is 0.4 too high on average (RMSE 0.6); ΔFMQ uses the FMQ buffer of Frost (1991)",
    (s, T, P) => {
      const f = num(s.raw.Liq.Fe3Fet), x = s.Liq.mfAll, Pa = (P ?? 0) * 1e8, T0 = 1673;
      if (!(f > 0 && f < 1)) return NaN;
      const rest = 1.1492e4 / T - 6.675 - 2.243 * x.Al2O3 - 1.828 * x.FeOt + 3.201 * x.CaO + 5.854 * x.Na2O + 6.215 * x.K2O
        - 3.36 * (1 - T0 / T - ln(T / T0)) - 7.01e-7 * Pa / T - 1.54e-10 * (T - T0) * Pa / T + 3.85e-17 * Pa * Pa / T;
      const logfO2 = (ln(f / (2 * (1 - f))) - rest) / 0.196 / Math.LN10; // X_Fe2O3/X_FeO = f/[2(1 − f)]
      return logfO2 - (-25096.3 / T + 8.735 + 0.110 * ((P ?? 0) * 1000 - 1) / T);
    });

  // ---- Fe–Ti oxides ----
  {
    const lim = (s) => !(s.Sp.Fe3 > 0.02 && s.Ilm.Fe3 > 0) ? "no Fe³⁺ from stoichiometry in one of the oxides: total iron must be entered as FeOt, and the pair cannot be calculated without it" : null;
    const dis = (s) => lim(s) || (s.Ilm.XIlm < 0.7 ? `ilmenite share of the rhombohedral oxide ${s.Ilm.XIlm.toFixed(2)}: below about 0.7 (oxidised magmas, more than about 1.5 log units above NNO) temperatures are uncertain by 50–200 °C` : null);
    const ok = (s) => s.Sp.Fe3 > 0 && s.Ilm.Fe3 > 0;
    add("T_GhiorsoEvans2008", "fe_ti", "T", "Ghiorso & Evans (2008), Fe–Ti exchange", "10.2475/09.2008.01", "not stated", "Titanomagnetite + ilmenite of volcanic rocks, unexsolved; model fitted to experiments from 800 to 1300 °C, commonly used down to 650 °C; P-independent. The authors warn of at least 50 °C from analytical error alone in oxidised pairs", (s) => (ok(s) ? feti.temperature(s) : NaN));
    last({ limit: dis });
    // log fO2 at 1 bar for solids and buffer alike: their volume terms nearly cancel. FMQ of Frost (1991), as in fO2_Kress1991
    add("fO2_GhiorsoEvans2008", "fe_ti", "fO2", "Ghiorso & Evans (2008) ΔFMQ from the oxide pair", "10.2475/09.2008.01", "not stated", "Titanomagnetite + ilmenite of volcanic rocks, unexsolved, at the temperature entered (use that of the oxide pair); ΔFMQ uses the FMQ buffer of Frost (1991)",
      (s, T) => { const r = ok(s) && T > 700 && feti.at(s, T); return r ? r.lf + 25096.3 / T - 8.735 : NaN; });
    last({ limit: (s, T) => { const t = lim(s) || !(T > 0) || dis(s) ? NaN : feti.temperature(s); return lim(s) || (Math.abs(T - t) > 80 ? `the entered T differs by ${Math.abs(T - t).toFixed(0)} °C from that of the oxide pair (${(t - 273.15).toFixed(0)} °C): use the T of the pair` : null); } }); // 80 °C: measured error of the thermometer
  }

  // ---- FeTiMM, Arató & Audétat (2017) eq. 1: Fe–Ti exchange between magnetite and melt, wt%, dry melt; AMCNK molar ----
  add("fO2_Arato2017", "mt_liq", "fO2", "Arató & Audétat (2017) FeTiMM ΔFMQ", "10.7185/geochemlet.1740", "±0.5 log units", "Magnetite + basaltic to rhyolitic melt, 750–1100 °C, 0.001–7 kbar, with or without ilmenite, also for slowly cooled granites (magnetite and melt inclusions); not tested on alkaline melts; needs precise TiO2 and FeO in the melt",
    (s) => { const m = s.Liq.mf, a = m.Al2O3 / (m.CaO + m.Na2O + m.K2O + m.MgO), d = (o) => pos(num(s.raw.Sp[o])) / pos(liqWt(s, o)); return (log10(d("FeOt") / d("TiO2")) + 0.137 * a + 0.102) / (0.288 * a + 0.054); });
  last({ limit: (s) => num(s.raw.Sp.Cr2O3) + num(s.raw.Sp.Al2O3) > 20 ? "a Cr- or Al-rich spinel: this equation is for magnetite" : outOf([["melt SiO₂ (wt%, anhydrous)", liqDry(s, "SiO2"), 48, 79], ["TiO₂ in magnetite (wt%)", num(s.raw.Sp.TiO2), 0.01, 28]]) });

  // ---- Zircon, Loucks et al. (2020): eq. for ΔFMQ from Ce, U and Ti, and Ti-in-zircon with the pressure term of Ferriss et al. (2008).
  // The term as printed lowers T with pressure. Ferry & Watson (2007), Ferriss et al. (2008) and the experiments of Crisp et al. (2023) need the opposite: eight runs at 1400 °C come out at 1837 °C (1 bar) to 959 °C (30 kbar) ----
  add("fO2_Loucks2020", "trace", "fO2", "Loucks et al. (2020) zircon ΔFMQ from Ce, U and Ti", "10.1093/petrology/egaa034", "±0.6 log units", "Igneous zircon from metaluminous to mildly peraluminous or peralkaline melts, ΔFMQ −4.9 to +2.9; U corrected for decay since crystallisation; use the mean of about 12 spots; not for S-type or strongly peralkaline granites",
    (s) => { const t = s.Trace; return 3.998 * log10(pos(num(t.Ce_zrc)) / Math.sqrt(pos(num(t.U_zrc)) * pos(num(t.Ti_zrc)))) + 2.284; });
  last({ inputs: ["Ce_zrc", "U_zrc", "Ti_zrc"], limit: (s) => outOf([["Ti in zircon (ppm)", num(s.Trace.Ti_zrc), 0.1, 260], ["Ce in zircon (ppm)", num(s.Trace.Ce_zrc), 0.32, 260], ["U in zircon (ppm)", num(s.Trace.U_zrc), 3.3, 9186]]) });
  add("T_Loucks2020_TiZrc", "trace", "T", "Ti-in-zircon, Loucks et al. (2020)", "10.1093/petrology/egaa034", "not stated", "Only to repeat published values: the pressure term as printed lowers T with pressure, against the experiments of Crisp et al. (2023), which need about 50–100 °C more per 10 kbar. Equal to Ferry & Watson (2007) at 10 kbar",
    (s, P) => { const t = s.Trace; return (-4800 + 0.4748 * (100 * P - 1000)) / (log10(pos(num(t.Ti_zrc))) - 5.711 - log10(t.aTiO2) + log10(t.aSiO2)); });
  last({ inputs: ["Ti_zrc", "aTiO2", "aSiO2"], restricted: true, limit: () => "its pressure term, as printed, has the wrong direction (too high below 10 kbar, too low above): use Crisp et al. (2023)" });

  // ---- Ni-in-garnet thermometers for mantle garnet; Ni in coexisting olivine from opt.niOl (default 3000 ppm) ----
  const niGrt = (s) => pos(num(s.raw.Grt.Ni_ppm)), niOl = (opt) => (opt && opt.niOl > 0 ? opt.niOl : 3000);
  add("T_Ryan1996", "grt_only", "T", "Ryan et al. (1996) Ni-in-garnet", "10.1029/95JB03207", "±50 °C", "Peridotitic garnet; assumes constant Ni in olivine; Ni in ppm", (s) => 1000 / (1.506 - 0.189 * ln(niGrt(s))) + 0.15);
  add("T_Canil1999", "grt_only", "T", "Canil (1999) Ni-in-garnet", "10.1007/s004100050535", "not stated", "Peridotitic garnet; D = Ni(grt)/Ni(ol), olivine Ni assumed (default 3000 ppm)", (s, P, opt) => 8772 / (2.53 - ln(niGrt(s) / niOl(opt))));
  add("T_Sudholz2021", "grt_only", "T", "Sudholz et al. (2021) Ni-in-garnet", "10.1007/s00410-021-01791-8", "±55 °C", "Garnet peridotite, 1100–1325 °C experiments; olivine Ni assumed (default 3000 ppm)",
    (s, P, opt) => { const g = s.Grt; return -8254.568 / (g.XCa_FMC * 3.023 + g.XCr * 2.307 + ln(niGrt(s) / niOl(opt)) - 2.639) + 0.15; });

  const EQ = Object.fromEntries(EQUATIONS.map((e) => [e.id, e]));
  /** Minerals each melt-only equation takes the melt to be saturated in. sample.MeltWith ("Ol+Cpx") names those seen with the melt; an analysed mineral counts too. */
  const MELT_MINERALS = { Ol: "olivine", Opx: "orthopyroxene", Cpx: "clinopyroxene", Pl: "plagioclase", Amp: "amphibole", Kfs: "alkali feldspar", Zrc: "zircon", Ap: "apatite" };
  for (const [sat, ids] of [["Ol", "Put2008_eq13 Put2008_eq14 Put2008_eq15 Helz1987_MgO Montierth1995 Shea2022_MgO Sug2000_eq1 Sug2000_eq3"], ["Ol+Pl+Cpx", "Put2008_eq16 Helz1987_CaO HigginsStock2024"], ["Opx", "Put2008_eq28b_opx_sat"], ["Cpx", "Put2008_eq34_cpx_sat Put1999"],
    ["Pl", "Put2008_eq26_plag_sat"], ["Kfs", "Put2008_eq24c_kspar_sat"], ["Amp", "Molina2015_amp_sat"], ["Zrc", "Watson1983_Zrc Boehnke2013_Zrc Crisp2022_Zrc"], ["Ap", "Harrison1984_Ap Klein2026_Ap"]]) for (const id of ids.split(" ")) EQ["T_" + id].sat = sat.split("+");
  EQ.P_HigginsStock2024.sat = ["Ol", "Pl", "Cpx"];
  /** Names of the minerals a melt-only equation needs and the sample does not confirm. */
  const unconfirmed = (e, s) => (e.sat || []).filter((p) => !s[p] && !String(s.raw.MeltWith || "").split("+").includes(p)).map((p) => MELT_MINERALS[p]);

  /** Every mineral that an equation uses: [name, other names or what is needed of it]. The Advisor, the catalogue search and the manual read this list. */
  const MINERALS = {
    Ol: ["Olivine", "forsterite to fayalite"], Opx: ["Orthopyroxene", "enstatite, hypersthene"], Cpx: ["Clinopyroxene", "augite, diopside, omphacite"], Grt: ["Garnet", "almandine, pyrope, grossular"],
    Pl: ["Plagioclase", "albite to anorthite"], Kfs: ["Alkali feldspar", "sanidine, orthoclase, microcline"], Amp: ["Amphibole", "hornblende, pargasite, tschermakite"], Bt: ["Biotite", "also Mg-rich, phlogopite"],
    Ms: ["Muscovite", "phengite, white mica"], Chl: ["Chlorite", "clinochlore, chamosite"], Crd: ["Cordierite", "Mg–Fe cordierite, sekaninaite"], Cal: ["Calcite", "with Mg, next to dolomite"], Dol: ["Dolomite", "or ankerite; presence only"], Sp: ["Chromite and spinel", "Cr–Al spinel"], Mt: ["Magnetite", "titanomagnetite, ulvöspinel"], Ilm: ["Ilmenite", "ilmenite–hematite"],
    Zrc: ["Zircon", "Ti, Ce, U in ppm; presence only, with a melt"], Rt: ["Rutile", "Zr in ppm"], Ttn: ["Titanite", "sphene; Zr in ppm"], Mnz: ["Monazite", "Y + Gd to Lu, next to xenotime"], Qz: ["Quartz", "Ti in ppm, or presence only"], Gr: ["Graphite", "Raman spectrum"],
    Ap: ["Apatite", "presence only, with a melt analysis"], Als: ["Kyanite, sillimanite or andalusite", "presence only"], Liq: ["Melt", "glass, or whole rock taken as melt"] };
  const TRACE_MINERAL = { Ti_zrc: "Zrc", Ce_zrc: "Zrc", U_zrc: "Zrc", Zr_rt: "Rt", Zr_ttn: "Ttn", Ti_qz: "Qz", Ti_bt_apfu: "Bt", R2_Raman: "Gr", FWHM_D1: "Gr", XY_mnz: "Mnz" };
  /** Minerals that must be in the rock but are not analysed ("a/b": either of them). */
  const PRESENT = { gasp: ["Als", "Qz"], bt_ms: ["Als", "Qz", "Ilm"], grt_bt_pl: ["Qz"], grt_ms_pl: ["Qz"], grt_opx_pl: ["Qz"], grt_cpx_pl: ["Qz"], grt_amp_pl: ["Qz"], chl_qz: ["Qz"], cal_dol: ["Dol"], bt_only: ["Ilm/Rt"], ms_only: ["Ilm", "Als"] };
  /** Codes of the minerals whose analysis an equation uses. */
  const mineralsOf = (e) => e.system === "trace" ? [TRACE_MINERAL[e.inputs[0]]] : SYSTEMS[e.system].phases.map((p) => p === "Sp" && e.system !== "ol_sp" ? "Mt" : p);
  /** Codes of the minerals a sample holds: analysed, measured or named by the user. */
  function mineralsIn(sample) {
    const some = (o) => o && typeof o === "object" && Object.values(o).some((v) => num(v) > 0), out = new Set(Object.keys(sample).filter((p) => p !== "Trace" && MINERALS[p] && some(sample[p])));
    if (out.has("Sp")) try { const c = PHASE_MODEL.Sp(sample.Sp).cat; if (num(c.Fe3) + 2 * num(c.Ti) > num(c.Cr) + num(c.Al)) { out.delete("Sp"); out.add("Mt"); } } catch (e) { /* stays spinel */ }
    for (const [k, m] of Object.entries(TRACE_MINERAL)) if (sample.Trace && num(sample.Trace[k]) > 0) out.add(m);
    if (sample.Al2SiO5 && sample.Al2SiO5 !== "none") out.add("Als");
    for (const m of String(sample.MeltWith || "").split("+")) if (MINERALS[m]) out.add(m);
    return out;
  }
  /** What a set of minerals allows: open = groups of equations, each with the minerals it also needs to be present; idle = ticked minerals that give nothing yet, with what to add. */
  function unlocks(picked) {
    const groups = {}, has = (c) => c.split("/").some((x) => picked.has(x)), grown = Object.keys(MELT_MINERALS).some((m) => picked.has(m));
    for (const e of EQUATIONS) {
      const m = mineralsOf(e), k = e.system === "trace" ? `trace ${m[0]}` : e.system;
      const g = groups[k] = groups[k] || { system: e.system, name: e.system === "trace" ? (m[0] === "Gr" ? "Raman spectrum of graphite" : `Trace elements in ${MINERALS[m[0]][0].toLowerCase()}`) : SYSTEMS[e.system].name, minerals: m, present: PRESENT[e.system] || [], eqs: [], sat: new Set() };
      (e.sat || []).forEach((x) => g.sat.add(x));
      if (!(grown && (e.sat || []).some((x) => !picked.has(x)))) g.eqs.push(e); // with minerals named, only the melt-only equations made for them
    }
    const all = Object.values(groups).map((g) => ({ ...g, missing: g.minerals.filter((c) => !has(c)), absent: g.present.filter((c) => !has(c)), unnamed: g.sat.size > 0 && !grown }));
    const open = all.filter((g) => !g.missing.length && g.eqs.length), uses = (g, c) => g.minerals.includes(c) || g.sat.has(c) || g.present.some((x) => x.split("/").includes(c));
    const idle = [...picked].filter((c) => !open.some((g) => uses(g, c))).map((c) => ({ mineral: c, add: [...new Map(all.filter((g) => uses(g, c) && g.missing.length).sort((a, b) => a.missing.length - b.missing.length).map((g) => [g.missing.join("+"), g.missing])).values()].slice(0, 4) }));
    return { open, idle };
  }

  // ---------------------------------------------------------------------------
  // 4. Sample preparation and evaluation
  // ---------------------------------------------------------------------------
  function validateSample(sample) {
    for (const [ph, comp] of Object.entries(sample)) {
      if (!comp || typeof comp !== "object") continue;
      if ((num(comp.FeO) > 0 || num(comp.Fe2O3) > 0) && !(num(comp.FeOt) > 0) && ph in PHASE_MODEL) throw new Error(`${ph}: give total iron as FeOt; FeO and Fe2O3 are not read here`);
      for (const [k, v] of Object.entries(comp)) {
        if (v === "" || v === null || v === undefined) continue;
        if (typeof v === "number" && !Number.isFinite(v)) throw new Error(`${ph} ${k}: value is not a finite number`);
        const x = typeof v === "number" ? v : parseFloat(v);
        if (Number.isFinite(x) && x < 0) throw new Error(`${ph} ${k}: negative value (${v})`);
      }
    }
  }
  /** sample: { Grt:{SiO2…}, Cpx:{…}, Liq:{…, Zr_ppm}, Trace:{Ti_zrc…}, cpxFe2: "total"|"lindsley" } */
  function prepare(sample) {
    validateSample(sample);
    const s = { cpxFe2: sample.cpxFe2 || "total", raw: sample, fe3: {} };
    for (const ph in PHASE_MODEL) if (sample[ph]) {
      const f = fe3Fraction(ph, sample[ph], sample.feMode && sample.feMode[ph]);
      if (f > 0) s.fe3[ph] = f;
      s[ph] = PHASE_MODEL[ph](f > 0 ? Object.assign({}, sample[ph], { FeOt: num(sample[ph].FeOt) * (1 - f) }) : sample[ph]);
    }
    return s;
  }
  /** Phases whose Fe3+ can be set by the user, with their Droop (1987) basis (null: no fixed cation total, so no Droop estimate). */
  const FE3_PHASES = { Grt: [12, 8], Cpx: [6, 4], Opx: [6, 4], Ol: [4, 3], Bt: null, Amp: null };
  /**
   * Fe3+/ΣFe used for a phase: mode "allFe2" (default; the convention of the calibrations), "droop" (Droop, 1987) or
   * "fixed" with ratio in [0, 1]. The Fe3+ share is removed from FeO before the components are computed, so every
   * equation sees Fe2+ only.
   * ponytail: Fe3+ is dropped rather than recast as Fe2O3, which slightly changes the cation normalisation; this is a
   * sensitivity test, and equations calibrated on total Fe are then applied outside their convention.
   */
  function fe3Fraction(ph, comp, m) {
    if (!m || !(ph in FE3_PHASES) || !(num(comp.FeOt) > 0)) return 0;
    if (m.mode === "fixed") return Math.min(1, Math.max(0, Number(m.ratio) || 0));
    if (m.mode === "droop" && FE3_PHASES[ph]) { const c = droopRecalc(comp, ...FE3_PHASES[ph]).cat; return c.Fe > 0 ? c.Fe3 / c.Fe : 0; }
    return 0;
  }
  /**
   * Fe–Mg exchange tests of equilibrium, K_D = (Fe/Mg)mineral / (Fe2+/Mg)liquid, with the ranges given by Putirka (2008):
   * olivine–liquid 0.30 ± 0.03 (Roeder & Emslie, 1970); clinopyroxene–liquid 0.28 ± 0.08; orthopyroxene–liquid
   * 0.4805 − 0.3733·X_Si(liq) ± 0.06; clinopyroxene–orthopyroxene 1.09 ± 0.14. Melt Fe2+ uses Fe3+/ΣFe when entered.
   */
  /**
   * With T (and P), also clinopyroxene–liquid component tests of Putirka (1999): EnFs by Table 2 eq. 2.2 (measured DiHd and
   * EnFs in the mixing term) and CaTs by Table 3 eq. 3.4 (measured DiHd); melt cation fractions, Fm = Fe + Mg, T in K, P in bars.
   * DiHd is omitted: neither printed form (eqs 2.1, 3.1b) reproduces the experimental database (bias up to +0.49).
   * ponytail: accepted range = prediction ± 2 SEE of Table 2 (EnFs 0.13, CaTs 0.05; Table 3 gives none); the paper sets no cut-off.
   */
  function equilibriumTests(s, cond = {}) {
    const T = cond.T_K, P = (cond.P_kbar ?? 0) * 1000, known = T > 0 && Number.isFinite(P); // P in bar; tests that need T and P are left out when one is unknown
    const tests = [], add = (name, value, lo, hi) => { if (Number.isFinite(value)) tests.push({ name, value, lo: +lo.toFixed(3), hi: +hi.toFixed(3), pass: value >= lo && value <= hi }); };
    const liqFeMg = s.Liq ? (s.Liq.p.Fe * (1 - Math.min(0.99, num(s.raw.Liq.Fe3Fet)))) / s.Liq.p.Mg : NaN;
    // Both olivine tests are for Fe2+. Without Fe3+/ΣFe of the melt, K_D from total Fe is too low by the Fe3+ share, so up to 30 % is allowed: of 436 experimental pairs (0–20 kbar) 85 % then pass the first test, against 43 %
    const fe3 = s.Liq && s.raw.Liq.Fe3Fet, loose = fe3 == null || fe3 === "" ? 0.7 : 1, open = loose < 1 ? ", Fe³⁺ of the melt not entered (up to 30 % allowed)" : "";
    if (s.Ol && s.Liq) add(`Ol–liq K_D(Fe–Mg), Roeder & Emslie (1970)${open}`, (s.Ol.cat.Fe / s.Ol.cat.Mg) / liqFeMg, 0.27 * loose, 0.33);
    if (s.Ol && s.Liq && known) { // Toplis (2005) eq. 10, SiO2 adjusted for alkalis and H2O (eqs 11–14); ±0.03 holds almost all of his data
      const m = s.Liq.mfAll, si = 100 * m.SiO2, alk = 100 * (m.Na2O + m.K2O), r = 100 / (100 - si);
      const psi = si <= 60 ? (0.46 * r - 0.93) * alk + (-5.33 * r + 9.69) : (11 - 5.5 * r) * Math.exp(-0.13 * alk);
      const siA = si + psi * alk + 0.8 * num(s.raw.Liq.H2O), RT = R * T, k = Math.exp(-6766 / RT - 7.34 / R + ln(0.036 * siA - 0.22) + 3000 * (1 - 2 * s.Ol.Fo) / RT + 0.035 * (P - 1) / RT);
      add(`Ol–liq K_D(Fe–Mg), Toplis (2005)${open}`, (s.Ol.cat.Fe / s.Ol.cat.Mg) / liqFeMg, (k - 0.03) * loose, k + 0.03);
    }
    if (s.Cpx && s.Liq && limitWarning("P_Mas2013_Palk2012", s) === null) { // trachytic–phonolitic melt: Masotta et al. (2013) eq. 35alk, total Fe, ± its SEE of 0.05
      const k = Math.exp(1.735 - 3056 / T - (1.668 * s.Liq.p.Na) / (s.Liq.p.Na + s.Liq.p.K));
      if (T > 0) add("Cpx–liq K_D(Fe–Mg), Masotta et al. (2013), alkaline melts", (s.Cpx.cat.Fe / s.Cpx.cat.Mg) / (s.Liq.p.Fe / s.Liq.p.Mg), Math.max(0, k - 0.05), k + 0.05);
    } else if (s.Cpx && s.Liq) add("Cpx–liq K_D(Fe–Mg), Putirka (2008)", (s.Cpx.cat.Fe / s.Cpx.cat.Mg) / liqFeMg, 0.20, 0.36);
    if (s.Opx && s.Liq) { const k = 0.4805 - 0.3733 * s.Liq.p.Si; add("Opx–liq K_D(Fe–Mg), Putirka (2008)", (s.Opx.cat.Fe / s.Opx.cat.Mg) / liqFeMg, k - 0.06, k + 0.06); }
    if (s.Amp && s.Liq) add("Amp–liq K_D(Fe–Mg), Putirka (2016) eq. 2", (s.Amp.c23.Fe / s.Amp.c23.Mg) / (s.Liq.p.Fe / s.Liq.p.Mg), 0.17, 0.39); // total Fe, as calibrated
    if (s.Pl && s.Liq && known) { // Putirka (2008, p. 82) gives the mean and standard deviation of K_D below and above 1050 °C; LithoPT finds 0.099 ± 0.056 (448 runs) and 0.270 ± 0.101 (328)
      // His lower range is that of wet melts: with 3 wt% H2O or more at 1050 °C or hotter (46 runs) the median is 0.13 and only 26 % lie in the upper range, so both are accepted there
      const l = s.Liq.p, hot = T >= 1323.15, wet = num(s.raw.Liq.H2O) >= 3;
      add(`Pl–liq K_D(An–Ab), Putirka (2008), ${hot ? `1050 °C or hotter${wet ? ", wet melt: both of his ranges" : ""}` : "below 1050 °C"}`, (s.Pl.Ab * l.Al * l.Ca) / (s.Pl.An * l.Na * l.Si), hot && !wet ? 0.16 : 0.05, hot ? 0.38 : 0.15);
    }
    if (s.Pl && s.Kfs && Number.isFinite(P)) { const t = feldsparT(s, P / 1000); if (t) add("Pl–Kfs spread of T(Ab), T(Or), T(An) in °C, Fuhrman & Lindsley (1988)", t.spread, 0, 40); }
    if (s.Sp && s.Ilm) { // Bacon & Hirschmann (1988), 213 pairs of volcanic rocks, Table 1 with its error limits
      const r = (m) => log10(pos(m.Mg) / pos(m.Mn)), x = r(s.Ilm);
      add("Sp–Ilm log(Mg/Mn) of magnetite, Bacon & Hirschmann (1988), volcanic rocks", r(s.Sp), 0.9213 * x - 0.1696, 0.943 * x + 0.0124);
    }
    if (s.Sp && s.Liq) add("Sp–liq (Mn/Mg) exchange, magnetite, Arató & Audétat (2017)", (num(s.raw.Sp.MnO) / pos(num(s.raw.Sp.MgO))) / (pos(num(s.raw.Liq.MnO)) / pos(num(s.raw.Liq.MgO))), 1, 4); // 95 % of 356 pairs
    if (s.Cpx && s.Opx) add("Cpx–Opx K_D(Fe–Mg), Putirka (2008), magmatic (lower in rocks cooled below about 900 °C)", (s.Cpx.cat.Fe / s.Cpx.cat.Mg) / (s.Opx.cat.Fe / s.Opx.cat.Mg), 0.95, 1.23);
    if (s.Cpx && s.Liq && known) {
      const l = s.Liq.p, c = s.Cpx.P, Fm = l.Fe + l.Mg;
      const comp = (name, obs, lnX, see) => { const x = Math.exp(lnX); add(`Cpx–liq ${name}, Putirka (1999)`, obs, Math.max(0, x - 2 * see), x + 2 * see); };
      comp("EnFs", c.EnFs, -1.68 + 17000 / T + 9.2 * ln(T / 1670) + 0.02 * P / T - 6.4e-7 * P ** 2 / T + 0.46 * ln(Fm ** 2 * l.Si ** 2) - 2.96e3 * c.EnFs * c.DiHd / T + 0.96 * ln(l.Mg) + 4.8 * ln(l.Si) - 5.3e4 * l.Si * l.Ca / T, 0.13);
      comp("CaTs", c.CaTs, 2.58 + 0.12 * P / T - 9e-7 * P ** 2 / T + 0.78 * ln(l.Ca * l.Al ** 2 * l.Si) - 4.3e3 * c.DiHd ** 2 / T, 0.05);
    }
    return tests;
  }
  /** Evaluate one equation. cond: {T_K, P_kbar, opt}. */
  function evaluate(eqId, s, cond = {}) {
    const e = EQ[eqId];
    if (!e) throw new Error("Unknown equation " + eqId);
    for (const ph of SYSTEMS[e.system].phases) if (!s[ph]) throw new Error(`${e.name} requires phase ${ph}`);
    if (e.kind === "T") return e.fn(s, cond.P_kbar, cond.opt);
    if (e.kind === "P") return e.fn(s, cond.T_K, cond.opt);
    return e.fn(s, cond.T_K, cond.P_kbar, cond.opt);
  }

  // ---------------------------------------------------------------------------
  // 5. Coupled P–T: root of g(P) = P_eq(T_eq(P)) − P, bracketed on a grid, then bisection
  // ---------------------------------------------------------------------------
  /** All intersections in `roots`, lowest pressure first; P_kbar and T_K are the first of them. */
  // ponytail: two roots inside one grid interval (0.5 kbar by default) are missed; raise opt.grid if curves can touch
  function solvePT(tId, pId, s, opt = {}) {
    const lo = opt.Pmin ?? 0, hi = opt.Pmax ?? 60, tol = opt.tol ?? 1e-6, n = opt.grid ?? 120;
    if (!(hi > lo)) throw new Error(`invalid pressure bounds: P_max (${hi}) must exceed P_min (${lo})`);
    if (OPX_AL.test(tId) && OPX_AL.test(pId)) return { converged: false, reason: "both record the Al content of orthopyroxene next to garnet, so their curves run nearly parallel and do not fix P and T; choose another partner" };
    const fT = opt.fT ? (P) => opt.fT(s, P, opt.eqOpt) : (P) => evaluate(tId, s, { P_kbar: P, opt: opt.eqOpt });
    const fP = opt.fP ? (T) => opt.fP(s, T, opt.eqOpt) : (T) => evaluate(pId, s, { T_K: T, opt: opt.eqOpt });
    const g = (P) => fP(fT(P)) - P;
    const roots = [], first = !!opt.firstOnly; // Monte Carlo needs only the lowest-pressure root
    let iterations = 0;
    for (let i = 1, a0 = lo, ga0 = g(lo); i <= n; i++) {
      const b0 = lo + ((hi - lo) * i) / n, gb0 = g(b0);
      if (Number.isFinite(ga0) && Number.isFinite(gb0) && (ga0 * gb0 < 0 || gb0 === 0 || (i === 1 && ga0 === 0))) {
        let a = a0, ga = ga0, b = b0, it = 0;
        for (; b - a > tol && it < 200; it++) {
          const m = (a + b) / 2, gm = g(m);
          if (ga * gm <= 0) b = m; else { a = m; ga = gm; }
        }
        const P = (a + b) / 2, T = fT(P);
        // a sign change across a discontinuity is not an intersection: g must vanish there
        if (Math.abs(g(P)) < 1e-2) { if (!roots.length) iterations = it; roots.push({ P_kbar: P, T_K: T }); if (first) break; }
      }
      a0 = b0; ga0 = gb0;
    }
    if (!roots.length) return { converged: false, reason: `no intersection between ${lo} and ${hi} kbar` };
    return { converged: true, P_kbar: roots[0].P_kbar, T_K: roots[0].T_K, iterations, roots };
  }

  // ---------------------------------------------------------------------------
  // 6. Monte Carlo propagation of analytical (and optionally calibration) uncertainty
  // ---------------------------------------------------------------------------
  function mulberry32(seed) { // small seeded PRNG (public-domain algorithm)
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gaussian(rng) { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * ln(u)) * Math.cos(2 * Math.PI * rng()); } // Box–Muller
  /** Perturb every input of every phase independently: σ = max(rel·x, floor), for an entered melt H2O at least h2o (wt%); activities are held fixed. */
  function perturbSample(sample, rng, rel, floor, h2o = 0) {
    const out = {};
    for (const k in sample) {
      const v = sample[k];
      if (!v || typeof v !== "object" || k === "feMode") { out[k] = v; continue; } // settings, not analyses
      out[k] = {};
      for (const o in v) {
        const x = num(v[o]), fixed = o === "aTiO2" || o === "aSiO2" || o === "Fe3Fet"; // activities and the redox ratio are inputs, not analyses
        const sig = fixed ? 0 : Math.max(rel * x, x > 0 && OX[o] ? floor : 0, k === "Liq" && o === "H2O" && x > 0 ? h2o : 0);
        out[k][o] = Math.max(0, x + sig * gaussian(rng));
      }
    }
    return out;
  }
  function stats(arr) {
    const a = arr.slice().sort((x, y) => x - y), n = a.length, mean = a.reduce((p, q) => p + q, 0) / n;
    const sd = Math.sqrt(a.reduce((p, q) => p + (q - mean) ** 2, 0) / (n - 1));
    const q = (f) => { const i = (n - 1) * f, j = Math.floor(i); return a[j] + (a[Math.min(j + 1, n - 1)] - a[j]) * (i - j); };
    return { mean, sd, median: q(0.5), p16: q(0.16), p84: q(0.84), p95: q(0.95) };
  }
  // Measured errors: [68th percentile of |calculated − experimental| in °C or kbar, runs, studies] for the magmatic systems, at the known P or T,
  // on experiments compiled by Wieser et al. (2023, https://doi.org/10.1093/petrology/egad050; 0–20 kbar, 700–1475 °C, mostly hydrous arc magmas).
  // Runs outside an equation's limits, or used by its authors for calibration (Wang 2021, Neave & Putirka 2017), are left out.
  // Fe–Ti oxide pairs (no published error, so nine studies are accepted): experiments compiled by Arató & Audétat (2017, Table S-1), none used for the calibration; ΔFMQ of the oxide pair at the temperature of the pair
  // P_Anderson1995 keeps its error over all temperatures (only 4 runs lie below its 800 °C limit)
  // Hygrometers: at the known P and T; the 40 calibration runs of Waters & Lange (2015) found by composition and temperature are left out. The error includes that of the H2O given for the experiments:
  // for those 40 runs the compilation and Waters & Lange (2015) differ by 0.7 wt% (RMSE). Spread (SD) of H2O in the runs: 2.5 wt% with plagioclase, 2.2 with olivine
  const TESTED = { H_Put2008_eq25b: [1,609,43], H_Waters2015: [0.9,419,31], H_Gavr2016: [2.1,345,28], P_Ridolfi2021: [2.5,327,34], P_Molina2015: [2.8,90,19], P_Medard2022: [2.4,253,29], T_Liao2021: [113,289,32], T_Molina2015: [30,171,28], T_Put2008_eq19: [92,453,33], T_Put2008_eq21: [41,453,33], T_Put2008_eq22: [29,453,33], T_Put2008_eq23: [32,791,47], T_Put2008_eq24a: [34,791,47], P_Put2008_eq25: [2.9,780,46], T_Put2008_eq28a: [45,411,39], P_Put2008_eq29a: [2.5,342,37], P_Put2008_eq29b: [1.9,368,38], P_Put2008_eq29c: [3.3,171,16], T_Put2008_eq33: [40,841,53], P_Put2008_eq30: [2.7,813,52], P_Put2008_eq31: [2.4,838,53], P_Put2008_eq32c: [2.6,836,53], P_Put2008_eq32a: [3.2,776,51], T_Put2008_eq32d: [160,785,51], P_Put1996_eqP1: [2.7,116,11], P_Put1996_eqP2: [2.8,122,13], T_Put1996_eqT1: [143,842,53], T_Put1996_eqT2: [146,842,53], P_Ridolfi2012_1a: [3.2,327,34], P_Ridolfi2012_1b: [2.2,327,34], P_Ridolfi2012_1c: [2.5,327,34], P_Ridolfi2012_1d: [3.4,291,32], P_Ridolfi2012_1e: [3.8,327,34], T_Ridolfi2012: [56,325,34], P_Hammarstrom1986_eq1: [1.9,184,18], P_Hollister1987: [2.1,183,18], P_Johnson1989: [1.7,184,18], P_Schmidt1992: [2.2,184,18], P_Anderson1995: [4.8,269,29], P_Mutch2016: [1.7,183,18], P_Ridolfi2010: [2.4,303,33], T_Put2016_eq5: [44,352,34], T_Put2016_eq6: [43,352,34], T_Put2016_SiHbl: [53,352,34], T_Put2016_eq9: [27,255,33], P_Put2016_eq7a: [1.9,255,33], P_Put2016_eq7b: [2.2,255,33], T_HB1994_A: [88,86,14], T_HB1994_B: [80,95,17], P_Put2003: [3.9,703,52], T_Put2003: [94,842,53], P_Neave2017: [2.5,506,40], P_Wang2021_eq1: [2.8,472,46], T_Wang2021_eq2: [52,349,43], T_Beattie1993: [92,431,32], T_Beattie1993_opx: [165,411,39], T_Pu2017_Mg: [88,207,26], T_Put2008_eq36: [58,240,33], T_Put2008_eq37: [44,165,24], P_Put2008_eq38: [2.9,165,24], P_Put2008_eq39: [2.8,164,24], T_Molina2021_A2: [39,105,20], T_Molina2021_B2: [43,86,19], T_Wood1973: [89,240,33], T_Wells1977: [89,240,33], T_GhiorsoEvans2008: [79,31,9], fO2_GhiorsoEvans2008: [0.5,31,9],
    // melt-only: melts next to the mineral(s) the equation assumes, at the pressure and H2O of the experiment
    T_Put2008_eq13: [86,453,33], T_Put2008_eq14: [41,453,33], T_Put2008_eq15: [41,453,33], T_Put2008_eq16: [39,154,24], T_Put2008_eq28b_opx_sat: [45,411,39], T_Put2008_eq34_cpx_sat: [45,854,53], T_Put2008_eq26_plag_sat: [35,791,47], T_Helz1987_MgO: [26,44,10],
    T_Montierth1995: [27,39,10], T_Shea2022_MgO: [21,44,10], T_Sug2000_eq1: [26,59,11], T_Sug2000_eq3: [32,409,30], T_Put1999: [99,854,53], T_Molina2015_amp_sat: [42,126,28] };
  /** The same error on melts of these experiments (up to 1316) for which the mineral(s) were not analysed, though another one was. */
  const UNSEEN = { T_HigginsStock2024: 49, T_Put2008_eq13: 118, T_Put2008_eq14: 49, T_Put2008_eq15: 47, T_Put2008_eq16: 112, T_Put2008_eq28b_opx_sat: 41, T_Put2008_eq34_cpx_sat: 45, T_Put2008_eq26_plag_sat: 59, T_Helz1987_MgO: 26, T_Helz1987_CaO: 56, T_Montierth1995: 27, T_Shea2022_MgO: 24, T_Sug2000_eq1: 34, T_Sug2000_eq3: 45, T_Put1999: 77, T_Molina2015_amp_sat: 110, T_Harrison1984_Ap: 132, T_Klein2026_Ap: 176, T_Put2008_eq24c_kspar_sat: 446 };
  const testedOf = (e) => { const t = Object.hasOwn(TESTED, e.id) ? TESTED[e.id] : null; return t && { err: t[0], n: t[1], studies: t[2], text: `±${t[0]} ${{ T: "°C", P: "kbar", fO2: "log units", H2O: "wt%" }[e.kind]}` }; };
  // Melts of these experiments: 1st–99th percentile of 2002 melts, water-free wt%, rounded
  const TESTED_MELTS = { SiO2: [47, 79], TiO2: [0, 3], Al2O3: [11.5, 21.5], FeOt: [0, 16], MgO: [0, 13], CaO: [0, 13], Na2O: [1.2, 6.5], K2O: [0, 7] };
  /** Text when the melt of a prepared sample is unlike the melts on which the errors were measured (most lunar, Martian and HED melts), else null. */
  function unlikeTested(s) {
    if (!s.Liq) return null;
    const o = Object.keys(TESTED_MELTS).find((k) => { const x = liqDry(s, k); return x < TESTED_MELTS[k][0] || x > TESTED_MELTS[k][1]; });
    return o ? `melt ${o} ${liqDry(s, o).toFixed(1)} wt% (water-free) lies outside the experiments on which the errors were measured (${TESTED_MELTS[o].join("–")}), so the real error can be larger` : null;
  }
  /** Oxides (for melts also Zr and Fe3+/ΣFe) that are zero or not entered and without which an equation has no usable result, e.g. ["Na₂O in Opx"]; null when that is not the reason. */
  function missingOxides(eqId, sample, cond) {
    const TRY = { P2O5: 0.1, Zr_ppm: 100, Fe3Fet: 0.15 }; // other melt inputs, with a usual value
    const zero = SYSTEMS[EQ[eqId].system].phases.filter((p) => p !== "Trace" && sample[p]).flatMap((p) => MINERAL_OXIDES.concat(p === "Liq" ? Object.keys(TRY) : []).filter((o) => !(num(sample[p][o]) > 0)).map((o) => [p, o]));
    const works = (set) => { const q = Object.assign({}, sample); for (const [p, o] of set) q[p] = Object.assign({}, q[p], { [o]: TRY[o] || 0.01 }); try { return plausible(eqId, evaluate(eqId, prepare(q), cond)); } catch (e) { return false; } };
    if (works([]) || !works(zero)) return null;
    const need = zero.filter((z) => !works(zero.filter((x) => x !== z)));
    return need.length ? need.map(([p, o]) => `${o === "Fe3Fet" ? "Fe³⁺/ΣFe" : o.replace("_ppm", "").replace("FeOt", "FeO").replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[d])} in ${p}`) : null;
  }
  /** Error of an equation as shown to the user: the measured one, which the calculations use, beside the published one. */
  /** Error of an equation in words; with a prepared sample s, the error for that sample (see errorFor) when it differs from the usual one. */
  const errText = (e, s, eqOpt) => {
    const t = testedOf(e), q = s && errorFor(e, s, eqOpt), u = seeOf(e);
    if (q && q.abs && q.abs !== (u && u.abs)) {
      const unit = e.kind === "T" ? "°C" : "kbar", or = (x) => (u && u.abs ? `, ±${u.abs} ${x}` : "");
      return `±${q.abs} ${unit} ` + (graniteError(e, s) ? `measured on granitoids near their solidus${or("on hotter magmas")}` : DRY[e.id] && isDry(s, eqOpt) ? `without the melt H₂O${or("with it")}` : UNSEEN[e.id] ? `as long as the minerals it needs are not confirmed${or("when they are")}` : `published${t ? `; ${t.text} measured on magmas` : ""}`);
    }
    return t ? `${t.text} measured; published ${e.see}` : e.see;
  };
  /** Error used in every calculation: measured on independent experiments where available, else the published SEE string → {abs} (K, kbar, log units) or {rel} for percentages; upper bound of a range. */
  function seeOf(e, published) {
    const t = published ? null : testedOf(e); if (t) return { abs: t.err };
    const m = String(e.see).match(/±\s*([\d.]+)(?:\s*[–-]\s*([\d.]+))?\s*(%|°C|kbar|wt%|log)?/);
    if (!m) return null;
    const v = parseFloat(m[2] || m[1]);
    return m[3] === "%" ? { rel: v / 100 } : { abs: v };
  }
  const noWater = (sample, eqOpt) => !(eqOpt && Number.isFinite(eqOpt.meltH2O)) && !(sample.Liq && Number.isFinite(parseFloat(sample.Liq.H2O)));
  /** The sample and equation options with h wt% H2O in the melt, when none was entered (it is then read as 0), else null. */
  const wetter = (sample, eqOpt, h = 3) => noWater(sample, eqOpt) ? { sample: sample.Liq ? Object.assign({}, sample, { Liq: Object.assign({}, sample.Liq, { H2O: h }) }) : sample, eqOpt: Object.assign({}, eqOpt, { meltH2O: h }) } : null;
  /**
   * Melt H2O of a sample with plagioclase and melt but no H2O entered: mean of the hygrometers of Waters & Lange (2015) and Putirka (2008, eq. 25b), solved together with the P and T of a pair.
   * Their errors have opposite signs (−1.0 and +0.7 wt% on average), so the mean is better than either. null when it does not apply or does not converge.
   */
  function waterFromPlagioclase(tId, pId, sample, opt = {}) {
    const ids = ["H_Waters2015", "H_Put2008_eq25b"]; if (!noWater(sample, opt.eqOpt) || !ids.every((id) => phasesPresent(sample, EQ[id]))) return null;
    try {
      if (ids.some((id) => limitWarning(id, prepare(sample)))) return null;
      for (let h = 3, i = 0; i < 40; i++) {
        const w = wetter(sample, opt.eqOpt, h), s = prepare(w.sample), r = solvePT(tId, pId, s, Object.assign({}, opt, { eqOpt: w.eqOpt, firstOnly: true })); if (!r.converged) return null;
        const v = ids.reduce((a, id) => a + Math.max(0, EQ[id].fn(s, r.T_K, r.P_kbar)), 0) / ids.length; if (!Number.isFinite(v)) return null;
        if (Math.abs(v - h) < 0.01) return { h2o: h, T_K: r.T_K, P_kbar: r.P_kbar }; h = (h + v) / 2;
      }
    } catch (e) { /* incomplete analysis */ }
    return null;
  }
  /** What a missing melt H2O may do to a solved pair: null when H2O was entered or changes T by < 10 °C and P by < 0.5 kbar. */
  function waterEffect(tId, pId, sample, det, opt = {}) {
    const w = det.converged && wetter(sample, opt.eqOpt); if (!w) return null;
    let r; try { r = solvePT(tId, pId, prepare(w.sample), Object.assign({}, opt, { eqOpt: w.eqOpt })); } catch (e) { return null; }
    const pl = waterFromPlagioclase(tId, pId, sample, opt), x = pl || r, by = (d, n, u) => `${Math.abs(d).toFixed(n)} ${u} ${d < 0 ? "lower" : "higher"}`;
    if (!r.converged || (Math.abs(r.T_K - det.T_K) < 10 && Math.abs(r.P_kbar - det.P_kbar) < 0.5)) return null;
    const dT = x.T_K - det.T_K, dP = x.P_kbar - det.P_kbar, how = pl ? `plagioclase and melt give ${pl.h2o.toFixed(1)} ± 1.3 wt% H₂O (mean of the hygrometers of Waters & Lange, 2015, and Putirka, 2008, eq. 25b); with it,` : "with 3 wt% H₂O,";
    return { dT, dP, h2o: pl ? +pl.h2o.toFixed(1) : null, text: `no melt H₂O entered, so a dry melt is assumed; ${how} T is ${by(dT, 0, "°C")} and P ${by(dP, 1, "kbar")}` };
  }
  function withOffsets(tId, pId, dT, dP) {
    const eT = EQ[tId], eP = EQ[pId];
    return {
      T: (s, P, opt) => { const v = eT.fn(s, P, opt); return v + (dT.abs || 0) + v * (dT.rel || 0); },
      P: (s, T, opt) => { const v = eP.fn(s, T, opt); return v + (dP.abs || 0) + v * (dP.rel || 0); }
    };
  }
  // For shallow samples many draws cross below 0 kbar. Dropping them would raise the median and shrink σ, so a draw without a solution
  // in the search range is solved up to 20 kbar below it (its crossing nearest to the range) unless the user set P min above 0. `below`: draws with P < 0.
  function monteCarloPT(tId, pId, sample, opt = {}) {
    const N = opt.N ?? 1000, rel = opt.rel ?? 0.02, floor = opt.floor ?? 0.02, h2o = opt.h2o || 0, rng = mulberry32(opt.seed ?? 42), wet = opt.eqOpt && opt.eqOpt.meltH2O;
    const s0 = prepare(sample), seT = opt.calibration ? errorFor(EQ[tId], s0, opt.eqOpt) : null, seP = opt.calibration ? errorFor(EQ[pId], s0, opt.eqOpt) : null;
    const pts = []; let failed = 0;
    for (let i = 0; i < N; i++) {
      try {
        let o2 = opt;
        if (seT || seP) {
          const z1 = gaussian(rng), z2 = gaussian(rng);
          const w = withOffsets(tId, pId, seT ? (seT.rel ? { rel: seT.rel * z1 } : { abs: seT.abs * z1 }) : {}, seP ? (seP.rel ? { rel: seP.rel * z2 } : { abs: seP.abs * z2 }) : {});
          o2 = Object.assign({}, opt, { fT: w.T, fP: w.P });
        }
        if (h2o && wet > 0) o2 = Object.assign({}, o2, { eqOpt: Object.assign({}, opt.eqOpt, { meltH2O: Math.max(0, wet + h2o * gaussian(rng)) }) });
        const s = prepare(perturbSample(sample, rng, rel, floor, h2o)), lo = opt.Pmin ?? 0;
        let r = solvePT(tId, pId, s, Object.assign({}, o2, { firstOnly: true }));
        if (!r.converged && lo <= 0) { r = solvePT(tId, pId, s, Object.assign({}, o2, { Pmin: lo - 20, Pmax: lo, grid: 40 })); if (r.converged) r = Object.assign(r, r.roots[r.roots.length - 1]); }
        if (r.converged && Number.isFinite(r.T_K) && Number.isFinite(r.P_kbar)) pts.push(r); else failed++;
      } catch (e) { failed++; }
    }
    if (pts.length < 3) return { points: pts, failed, N };
    const T = pts.map((p) => p.T_K - 273.15), P = pts.map((p) => p.P_kbar), sT = stats(T), sP = stats(P);
    const cov = T.reduce((acc, t, i) => acc + (t - sT.mean) * (P[i] - sP.mean), 0) / (pts.length - 1);
    const den = sT.sd * sP.sd; // zero spread (e.g. no perturbation) has no defined correlation
    return { points: pts, failed, below: P.filter((p) => p < 0).length, N, T_C: sT, P_kbar: sP, cov, rho: sT.sd > 1e-9 * Math.abs(sT.mean) && sP.sd > 1e-9 * Math.abs(sP.mean) ? Math.max(-1, Math.min(1, cov / den)) : NaN }; // spread at rounding level is no spread
  }

  /** Effect of analytical error on single equations at a fixed P and T: { id: { half, failed, N } }, half = half the 16–84 % range of the results. */
  function analyticalErrors(ids, sample, cond, opt = {}) {
    const N = opt.N ?? 300, rng = mulberry32(opt.seed ?? 42), v = ids.map(() => []);
    for (let i = 0; i < N; i++) {
      let s; try { s = prepare(perturbSample(sample, rng, opt.rel ?? 0.02, opt.floor ?? 0.02, opt.h2o)); } catch (e) { continue; }
      ids.forEach((id, j) => { let x; try { x = evaluate(id, s, cond); } catch (e) { x = NaN; } if (plausible(id, x)) v[j].push(x); });
    }
    return Object.fromEntries(ids.map((id, j) => { const q = v[j].length > 2 ? stats(v[j]) : null; return [id, { half: q ? (q.p84 - q.p16) / 2 : NaN, failed: N - v[j].length, N }]; }));
  }

  // ---------------------------------------------------------------------------
  // 7. Plausibility, depth, calibration domain
  // ---------------------------------------------------------------------------
  const PLAUSIBLE = { T: [473.15, 2473.15], P: [-2, 150], H2O: [0, 25], fO2: [-10, 10] };
  function plausible(eqId, v) { const r = PLAUSIBLE[EQ[eqId].kind]; return Number.isFinite(v) && v >= (EQ[eqId].tmin ?? r[0]) && v <= r[1]; }

  /** Pressure (kbar) to depth (km) for a constant density (kg/m³): z = P/(ρg). */
  // P (kbar) → depth (km) by hydrostatic integration, P = ρgz. Two-layer: upper layer of density rho, thickness opt.h1 (km),
  // over a lower layer of density opt.rho2.
  const zConst = (P, rho, g = 9.81) => (P * 1e8) / (rho * g) / 1000;
  // ponytail: surface gravity held constant with depth, so nothing is given below a tenth of the radius (a quarter for Vesta); integrate a density model if deeper values matter
  const body = (name, g, zMax) => ({ name, g, fn: (P, rho = 2700) => { const z = zConst(P, rho, g); return z <= zMax ? z : NaN; } });
  const DEPTH_MODELS = {
    constant: { name: "Constant density", fn: (P, rho = 2700) => zConst(P, rho) },
    two_layer: { name: "Two-layer crust", fn: (P, rho = 2700, o = {}) => { const h1 = o.h1 ?? 15, P1 = h1 * 1000 * rho * 9.81 / 1e8; return P <= P1 ? zConst(P, rho) : h1 + zConst(P - P1, o.rho2 ?? 2900); } },
    mars: body("Mars, g = 3.73 m/s²", 3.73, 339), moon: body("Moon, g = 1.62 m/s²", 1.62, 174), vesta: body("Vesta, g = 0.25 m/s²", 0.25, 65),
  };
  function pressureToDepth(P, model = "constant", rho, opt) { return DEPTH_MODELS[model].fn(P, rho, opt); }

  // Calibration-domain summaries (mean, precision matrix, D² percentiles of each calibration dataset) are loaded
  // from lithopt-domains.js when present (written by validation/make_domains.py from published calibration data).
  let DOMAINS = null;
  try { DOMAINS = typeof module === "object" && module.exports ? require("./lithopt-domains.js") : (typeof self !== "undefined" ? self.LithoPT_DOMAINS || null : null); } catch (e) { DOMAINS = null; }
  const DOMAIN_OF = {};
  if (DOMAINS) for (const [k, d] of Object.entries(DOMAINS)) for (const id of d.equations) DOMAIN_OF[id] = k;
  // ponytail: equations without a calibration data set are checked against the T or P span stated in their range text only (T: trange, if given)
  function statedRange(eqId, v) {
    const e = EQ[eqId]; if (!e) return null;
    const m = e.kind === "T" && e.trange ? ["", ...e.trange.map(String)] : (e.range || "").match(e.kind === "T" ? /(\d+)\s*[–-]\s*(\d+)\s*°C/ : e.kind === "P" ? /(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*kbar/ : /^$x/);
    if (!m) return null;
    if (!Number.isFinite(v)) return { lo: m[1], hi: m[2] };
    const x = e.kind === "T" ? v - 273.15 : v;
    return { inside: x >= +m[1] && x <= +m[2], lo: m[1], hi: m[2] };
  }
  // Pyroxene equations made for magmas, tested on the garnet lherzolite experiments of Brey et al. (1990, 28–60 kbar, 900–1400 °C):
  // the barometers give about 25–35 kbar too little, the thermometers 100 °C or more too much. The same on the 10 eclogite experiments of Shatskiy et al. (2023, 60 kbar, 900–1500 °C): 28–33 kbar too little, 330–420 °C too much.
  // Pyroxenes of peridotite: these limits hold for all 113 mantle experiments (Brey et al., 1990; Taylor, 1998; Green et al., 2014, from 1000 °C) and for 4 of 240 magmatic pairs. Orthopyroxene Mg# > 0.90 alone: 70 mantle, no magmatic pair;
  // six of the 70 have less than 0.5 wt% Cr2O3 in clinopyroxene (magma barometers 11–45 kbar too low, Nimis & Taylor within 6 kbar). With a melt entered it may be a boninite, so Cr is needed
  const mgOpx = (s) => s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe), mantlePyroxenes = (s) => !!(s.Cpx && s.Opx) && ((mgOpx(s) > 0.87 && num(s.raw.Cpx.Cr2O3) > 0.5) || (mgOpx(s) > 0.9 && !s.Liq));
  // Clinopyroxene alone: 94 of the 103 mantle runs with garnet and 1 of 956 magmatic ones. On the 94 the equations for magmas have an RMSE of 24 kbar, Nimis & Taylor (2000) of 2.9
  const crDiopside = (s) => { const c = s.Cpx && !s.Opx && !s.Liq && !s.Pl && s.Cpx.cat; return !!c && c.Cr > 0 && c.Cr >= 0.1 * (c.Cr + c.Al) && num(s.raw.Cpx.Na2O) >= 0.5 && c.Mg >= 0.85 * (c.Mg + c.Fe); };
  const NOT_WITH_GARNET = new Set(["P_Put2008_eq29c", "P_Put2008_eq32a", "P_Put2008_eq38", "P_Put2008_eq39", "P_Wang2021_eq1", "T_Put2008_eq32d", "T_Put2008_eq36", "T_Put2008_eq37", "T_Wang2021_eq2"]);
  const AL2SIO5 = { ky: "kyanite", sil: "sillimanite", and: "andalusite", none: "none" };
  /** Why an equation made for other rocks is known to fail for this prepared sample, else null. The automatic choice and the ensemble leave such equations out, like restricted ones. */
  function knownToFail(eqId, s) {
    const e = EQ[eqId]; if (!s || !s.raw) return null;
    if (e.kind === "P" && e.sat && !s.raw.MeltWith && unconfirmed(e, s).length) return "say in the Calculator, system Liquid-only, that olivine, plagioclase and clinopyroxene grew with this melt: on other melts the error of this barometer is about ±3.6 kbar";
    if (e.sat && s.raw.MeltWith) { const no = unconfirmed(e, s); if (no.length) return `${no.join(" and ")} not among the minerals you named with this melt; this equation needs ${no.length > 1 ? "them" : "it"}`; }
    // 65 terrestrial runs of 8 studies with FeO ≥ 12 and Al2O3 > 12 wt%: eq. 1 has an RMSE of 5.7 kbar (Putirka, 2008, eq. 31: 2.1), eq. 2 of 30 °C (eq. 33: 21). 33 of 37 Martian melts have less Al2O3
    if (/_Lessel2015_eq[12]$/.test(eqId) && liqWt(s, "Al2O3") > 12) return `melt Al2O3 ${liqWt(s, "Al2O3").toFixed(1)} wt%: made for Al-poor Martian magmas; on 65 Fe-rich terrestrial melts with more than 12 wt% ${e.kind === "P" ? "this barometer read 5 kbar too high on average" : "other thermometers had smaller errors"}`;
    if (/_NimisTaylor2000$/.test(eqId) && s.Cpx) { // 10 eclogite experiments (≤ 0.047): 25 kbar and 400 °C too little; 3400 magmatic ones: errors of 100–190 °C and 11–30 kbar; 37 of garnet lherzolite (≥ 0.081): 27 °C, 3 kbar
      const x = s.Cpx.cat.Cr / (s.Cpx.cat.Cr + s.Cpx.cat.Al), why = s.Liq ? "melt entered" : x < 0.06 && !(num(s.raw.Cpx.Cr2O3) > 0.1 && mantlePyroxenes(s)) ? (x > 0 ? `clinopyroxene Cr/(Cr + Al) ${x.toFixed(2)}` : "clinopyroxene Cr₂O₃ not entered or zero") : null;
      return why && `${why}: made for Cr-diopside of garnet peridotite, this equation has errors of 100 °C and 10 kbar or more for eclogites and magmas`;
    }
    // The Al2SiO5 mineral seen in the rock (sample.Al2SiO5). For the same rock the three equations of Wu (2020) lie 5 kbar apart (median of 298 rocks; 5–95 %: 3–9), and two or three of them fall into their own field in 289, so the pressure cannot tell which mineral it was
    if (eqId === "T_Kouketsu2014_Raman" && s.Trace && s.Trace.FWHM_D1 > 0 && s.Trace.FWHM_D1 < 45) return `D1 width ${s.Trace.FWHM_D1} cm⁻¹: below 45 cm⁻¹ the width no longer changes with temperature, so this is a minimum; use R2`;
    const need = eqId === "T_WuChen2015_Ms" ? "any" : /^P_(Koziol1988_GASP$|Wu2020_Ky)/.test(eqId) ? "ky" : /^P_(Koziol1988_GASP_sil$|Wu2020_Sil)/.test(eqId) ? "sil" : eqId === "P_Wu2020_And" ? "and" : null, seen = s.raw.Al2SiO5;
    if (need && seen === "none") return `no Al₂SiO₅ mineral in the rock, which this equation needs${/GASP/.test(eqId) ? ": its pressure is only an upper limit" : ""}`;
    if (need && need !== "any" && seen && seen !== need && !(seen === "and" && /GASP_sil$/.test(eqId))) return `you entered ${AL2SIO5[seen]}, but this equation is for rocks with ${AL2SIO5[need]}`;
    if (!seen && /^P_Wu2020/.test(eqId)) return "say in the Calculator, system Biotite–muscovite, which Al₂SiO₅ mineral the rock has: for the same rock the three equations of Wu (2020) differ by about 5 kbar";
    const mafic = s.Cpx ? "clinopyroxene" : s.Amp ? "amphibole" : s.Opx ? "orthopyroxene" : null;
    if (mafic && /^P_Koziol1988_GASP/.test(eqId)) return `${mafic} present: GASP needs kyanite or sillimanite, which such rocks rarely contain; use it only if you have seen one of them`;
    if (eqId === "T_WuZhao2006" && e.limit(s)) return "outside the compositions of its calibration, where it differs from garnet–biotite temperatures by about 170 °C (99 rocks)";
    if (mafic && /^(P_Wu20(04|19|20)|[PT]_WuZhao2006|T_WuChen2015)/.test(eqId)) return `${mafic} present: this ${e.kind === "P" ? "barometer" : "thermometer"} was made for metapelites`;
    if (eqId === "T_Bourdelle2013" && ["Grt", "Bt", "Cpx", "Opx", "Amp", "Liq"].some((p) => s[p])) return "made for rocks below 350 °C and 4 kbar: next to the other minerals entered, chlorite usually grew later, during cooling, so its temperature does not belong to their pressure";
    if (s.Liq && /^(P_Wu2020|[PT]_WuZhao2006|T_WuChen2015)/.test(eqId)) return "melt entered: this equation was made for metapelites, not for micas of magmas";
    // Six garnet amphibolites (Kohn & Spear, 1990, Table 2; 520–600 °C, 3.8–9 kbar): thermometers 250–380 °C too high, barometers wrong by 2–17 kbar (RMSE); Liao et al. (2021), made for metamorphic rocks too: 32 °C
    if (s.Grt && !s.Liq && (e.system === "amp_only" || eqId === "P_Molina2015") && eqId !== "T_Liao2021") return `garnet present, no melt entered: made for magmas, this equation gives ${e.kind === "P" ? "wrong pressures (errors of 2–17 kbar)" : "temperatures 250–380 °C too high"} for garnet amphibolites`;
    // 80 runs of Harley (1984) up to 20 kbar, orthopyroxene Mg# 0.19–0.73: these barometers read 1–2 kbar too high at Mg# 0.62–0.80 and 9–10 kbar below 0.35, the thermometer 147 °C too low. Mantle runs have 0.87–0.96
    if (s.Opx && s.Grt && /^(P_(Brey1990|NickelGreen1985|Taylor1998)|T_Nimis2010_GrtOpx)$/.test(eqId)) {
      const mg = s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe);
      if (mg < 0.8) return `orthopyroxene Mg# ${mg.toFixed(2)}: made for mantle rocks (above 0.87), this equation gives ${e.kind === "P" ? "pressures 1–10 kbar too high" : "temperatures about 150 °C too low"} for Fe-rich garnet–orthopyroxene pairs`;
    }
    if ((eqId === "T_AranovichBerman1997" || eqId === "T_Pattison2003") && s.Opx && s.Opx.cat.Mg > 0.85 * (s.Opx.cat.Mg + s.Opx.cat.Fe)) return "orthopyroxene Mg# above 0.85: made for crustal rocks, this equation gives temperatures 110–150 °C too high for mantle rocks";
    if (eqId === "P_Beyer2015" && s.Opx) return "orthopyroxene present: made for eclogite, this equation gives about 10–20 kbar too much for garnet lherzolites";
    // 102 of 103 peridotite experiments (Brey et al., 1990; Taylor, 1998; Green et al., 2014), at the known T: +12.5 kbar, RMSE 16 (Nimis & Taylor: 3.0). Of 42 eclogite runs only two Cr-rich ones of Pickles et al. (2016), +10 and +16 kbar
    if (eqId === "P_Beyer2015" && s.Cpx && s.Grt && s.Cpx.cat.Cr >= 0.06 * (s.Cpx.cat.Cr + s.Cpx.cat.Al) && s.Grt.cat.Mg > 0.75 * (s.Grt.cat.Mg + s.Grt.cat.Fe)) return "minerals like those of garnet peridotite (clinopyroxene Cr/(Cr + Al) from 0.06, garnet Mg# above 0.75): made for eclogite, this equation gives about 12 kbar too much for them";
    if (!NOT_WITH_GARNET.has(eqId)) return null;
    if (s.Grt && (s.Opx || !s.Liq)) return `garnet ${s.Opx ? "and orthopyroxene present" : "present, no melt entered"}: made for magmas, this equation gives much too ${e.kind === "P" ? "low pressures" : "high temperatures"} for garnet lherzolites and eclogites`;
    if (crDiopside(s)) return `Cr-diopside like that of garnet peridotite (Cr/(Cr + Al) ${(s.Cpx.cat.Cr / (s.Cpx.cat.Cr + s.Cpx.cat.Al)).toFixed(2)}, Na₂O ${num(s.raw.Cpx.Na2O).toFixed(1)} wt%): made for magmas, this equation gives much too ${e.kind === "P" ? "low pressures" : "high temperatures"} for it`;
    if (mantlePyroxenes(s)) return `pyroxenes like those of peridotite (orthopyroxene Mg# ${mgOpx(s).toFixed(2)}, clinopyroxene Cr₂O₃ ${num(s.raw.Cpx.Cr2O3) > 0 ? num(s.raw.Cpx.Cr2O3).toFixed(1) + " wt%" : "not entered"}): made for magmas, this equation gives much too ${e.kind === "P" ? "low pressures" : "high temperatures"} for mantle rocks (ignore this for meteorites and other rocks of low pressure, which the analyses cannot tell apart)`;
    return null;
  }
  /** Warning text when a thermometer is used at a pressure P (kbar), or a barometer at a temperature, outside its calibration, or in the field of another SiO2 polymorph, else null. */
  function conditionWarning(eqId, P, T_K) {
    const e = EQ[eqId]; if (!e) return null;
    const t = +(T_K - 273.15).toFixed(6); if (e.trange && (t < e.trange[0] || t > e.trange[1])) return `T ${t.toFixed(0)} °C: outside ${e.trange[0]}–${e.trange[1]} °C, ${e.tnote}`;
    if (!Number.isFinite(P)) return null;
    if (e.prange && (P < e.prange[0] || P > e.prange[1])) return `P ${+P.toFixed(1)} kbar: outside ${e.prange[0]}–${e.prange[1]} kbar, ${e.pnote ? `and this equation ${e.pnote}` : "the pressures of its calibration data"}`;
    // ponytail: quartz–coesite is taken as 25–30 kbar for all T; use a published line if results near 27 kbar matter
    if (e.field === "coe") return P < 25 ? `P ${+P.toFixed(1)} kbar: quartz is stable, not coesite` : null;
    if (e.field && P > 30) return `P ${+P.toFixed(1)} kbar: coesite is stable, not quartz`;
    const beta = T_K - 273.15 > 430 + 25 * P; // Tomkins et al. (2007), p. 707
    return e.field === "alpha" && beta ? "the result lies in the β-quartz field" : e.field === "beta" && T_K && !beta ? "the result lies in the α-quartz field" : null;
  }
  /** Warning text when a prepared sample breaks a compositional limit stated by the equation's source, or holds garnet + orthopyroxene or peridotite pyroxenes where the equation is known to fail, or (if P in kbar is given) when P is outside the calibration, else null. */
  function limitWarning(eqId, s, P, T_K) {
    const e = EQ[eqId]; if (!e) return null;
    const c = conditionWarning(eqId, P, T_K); if (c) return c;
    const m = knownToFail(eqId, s); if (m) return m;
    // Up to 43 experiments below this Ca content (Mars, Moon, asteroids, arcs): most equations have twice their usual error or more; eq. 32c does not
    if (/^cpx_(liq|only)$/.test(e.system) && /^[TP]$/.test(e.kind) && eqId !== "P_Put2008_eq32c" && s && s.Cpx) {
      const c = s.Cpx.cat, wo = c.Ca / (c.Ca + c.Mg + c.Fe);
      if (wo < 0.25) return `pyroxene Ca/(Ca + Mg + Fe) ${wo.toFixed(2)}: pigeonite or very Ca-poor augite (< 0.25), for which this equation is unreliable`;
    }
    // Eleven runs of Beyer et al. (2015) in Re capsules, 1050–1200 °C: with Ca + Na of 0.47–0.55 (ten runs) the seven Fe–Mg thermometers read 49–481 °C too high on average and the barometer misses by 37 kbar (RMSE) even at the known T. From 0.59 on they work
    if (e.system === "grt_cpx" && !/SunLiang|Pickles/.test(eqId) && s && s.Cpx) {
      const c = s.Cpx.cat, m2 = c.Ca + c.Na;
      if (m2 < 0.58) return `clinopyroxene Ca + Na ${m2.toFixed(2)} per 6 O: far less than in eclogites and peridotites (above 0.6), a mixed analysis or a pyroxene for which ${e.kind === "P" ? "this barometer missed by 37 kbar" : "garnet–clinopyroxene thermometers read 50–480 °C too high"} in ten experiments`;
    }
    if (/eq27[ab]$/.test(eqId) && s && s.Pl && s.Pl.Or > 0.25) return `plagioclase X(Or) ${s.Pl.Or.toFixed(2)}: strongly ternary feldspars, for which this equation gave 100–300 °C less than other thermometers`;
    try { return e.limit ? e.limit(s, T_K) : null; } catch (err) { return null; }
  }
  /** Squared Mahalanobis distance of a sample from an equation's calibration data, vs. the 95th/99th percentiles of that data. */
  function applicability(eqId, sample) {
    const key = DOMAIN_OF[eqId];
    if (!key) return null;
    const d = DOMAINS[key];
    const x = d.features.map((f, i) => { const [ph, ox] = f.split("_"); return num(sample[ph] && sample[ph][ox]) - d.mean[i]; });
    let d2 = 0;
    for (let i = 0; i < x.length; i++) for (let j = 0; j < x.length; j++) d2 += x[i] * d.precision[i][j] * x[j];
    // The oxide that accounts for most of the distance: D2 falls by (Px)i^2 / Pii when oxide i takes the value expected from the others
    const px = x.map((_, i) => x.reduce((a, v, j) => a + d.precision[i][j] * v, 0)), i = px.reduce((b, v, k) => (v * v / d.precision[k][k] > px[b] * px[b] / d.precision[b][b] ? k : b), 0);
    const [phase, oxide] = d.features[i].split("_"), value = x[i] + d.mean[i];
    const main = { phase, oxide, value, expected: Math.max(0, value - px[i] / d.precision[i][i]), share: d2 > 0 ? Math.min(1, px[i] * px[i] / d.precision[i][i] / d2) : 0 };
    return { main, dataset: d.label, n: d.n, d2, p95: d.d2_p95, p99: d.d2_p99, status: d2 <= d.d2_p95 ? "inside" : d2 <= d.d2_p99 ? "marginal" : "outside" };
  }

  /** What could be checked for an equation without a calibration data set: { ok, text, why }, or null if nothing could. */
  function limitStatus(eqId, s, v, P, T_K) {
    const e = EQ[eqId]; if (!e || !Number.isFinite(v)) return null;
    const p = e.kind === "P" ? v : P, t = e.kind === "T" ? v : T_K, c = conditionWarning(eqId, p, t), w = c || limitWarning(eqId, s, p, t), r = statedRange(eqId, v);
    if (w) return { ok: false, text: c ? `${c[0] === "T" ? "T" : "P"} outside calibration` : "outside limits", why: w };
    if (r) return { ok: r.inside, text: `${r.inside ? "inside" : "outside"} stated range`, why: `compared with the range stated in the paper (${r.lo}–${r.hi})` };
    if (e.trange && Number.isFinite(t)) return { ok: true, text: "T inside calibration", why: "the temperature lies within the calibration of this equation" };
    if ((e.prange || e.field) && Number.isFinite(p)) return { ok: true, text: "P inside calibration", why: "the pressure lies within the calibration of this equation" };
    return e.limit ? { ok: true, text: "inside limits", why: "the composition is within the limits stated for this equation" } : null;
  }

  /** Why a result lies outside what the equation's source covers (calibration data, compositional limit, T or P range), else null. `s` is the prepared sample, `other` the P (kbar) at which a thermometer or the T (K) at which a barometer was used. */
  function outsideLimits(eqId, sample, s, v, other, T_K) { // T_K: only for equations that return neither T nor P
    const isP = EQ[eqId].kind === "P", lim = limitWarning(eqId, s, isP ? v : other, isP ? other : EQ[eqId].kind === "T" ? v : T_K), a = applicability(eqId, sample), r = a ? null : statedRange(eqId, v);
    if (lim) return lim;
    if (a) return a.status === "outside" ? `composition outside its calibration data (mainly ${a.main.phase} ${a.main.oxide})` : null;
    return r && r.inside === false ? `result outside its stated range, ${r.lo}–${r.hi} ${EQ[eqId].kind === "T" ? "°C" : "kbar"}` : null;
  }

  // ---------------------------------------------------------------------------
  // 8. Model-choice uncertainty: every compatible thermometer × barometer pair
  // ---------------------------------------------------------------------------
  /** Single values (ppm, activity, Raman) an equation of the system "trace" needs and the sample lacks. */
  const lacking = (sample, e) => (e.system === "trace" ? e.inputs.filter((k) => !(sample.Trace && num(sample.Trace[k]) > 0)) : []);
  function phasesPresent(sample, e) { return SYSTEMS[e.system].phases.every((ph) => sample[ph] && Object.values(sample[ph]).some((v) => num(v) > 0)) && !lacking(sample, e).length; }
  // Error (68 %, °C or kbar) of the equations that use the melt H2O when it is left out, on 245–1648 experiments with a reported H2O content: with an empty H2O field these rank and weight the equations.
  // Plagioclase–melt thermometers suffer most (32 → 193 °C), amphibole–melt least (27 → 29 °C). Wang et al. (2021) eq. 2 and Putirka (2008) eqs 32a and 32d (in TESTED) need only clinopyroxene, so their values are from all 785 runs with a clinopyroxene Mg number ≥ 0.70, with or without a melt analysis: that is what a user without a melt analysis can know.
  const DRY = { T_Put2016_eq9: 29, T_Put2008_eq14: 80, T_Put2008_eq21: 87, T_Put2008_eq22: 93, T_Put2008_eq33: 94, T_Put2008_eq28a: 96, T_Put2008_eq15: 106, T_Put2008_eq28b_opx_sat: 110, T_Put2008_eq34_cpx_sat: 113, T_Sug2000_eq3: 155, T_Wang2021_eq2: 143, T_Put2008_eq26_plag_sat: 168, T_Put2008_eq24a: 174, T_Put2008_eq23: 193, P_Put2008_eq31: 3.2, P_Put2016_eq7b: 3.7, P_Put2016_eq7a: 4.6, P_Put2008_eq29b: 5, P_Put2008_eq29a: 5.2, P_Put2008_eq30: 5.4, P_Put2008_eq32c: 5.6 };
  // Amphibole of granitoids near their solidus (sample.Granite = true, no melt analysis): [68th percentile of |calculated − known|, samples]. Plutons of known pressure: 10 of Hollister et al. (1987, Tables 1, 3 and 4 and text, 2.3–8 kbar)
  // and 3 of Mutch et al. (2016, Table 11, 0.9–1.4 kbar); 17 experiments of Mutch et al. (2016, Tables 5 and 6, 0.8–10 kbar, 680–810 °C), the only source for the thermometers. Calibration rocks and runs of an equation, and results outside its pressures, are left out.
  // On hot arc magmas (TESTED) Johnson & Rutherford does as well as any; here it reads 1.2 kbar too low on average, Schmidt is right on average
  const GRANITE = { P_Hammarstrom1986_eq1: [0.8, 19], P_Hollister1987: [1, 7], P_Johnson1989: [1.5, 18], P_Schmidt1992: [1.2, 19], P_Anderson1995: [1.1, 17], P_Mutch2016: [1.4, 11], P_Ridolfi2012_1b: [3, 26], P_Ridolfi2021: [3, 26], P_Ridolfi2010: [2.4, 30], P_Medard2022: [1.6, 26],
    T_Put2016_eq5: [89, 17], T_Put2016_eq6: [89, 17], T_Put2016_SiHbl: [168, 17], T_HB1994_A: [81, 15], T_HB1994_B: [86, 13], T_Liao2021: [146, 7], T_Molina2021_A2: [83, 11], T_Molina2021_B2: [74, 11], T_Ridolfi2012: [211, 3] };
  const graniteError = (e, s) => (s.raw.Granite === true && s.Amp && !s.Liq && GRANITE[e.id]) || null;
  const AL_IN_HBL = /^P_(Mutch2016|Hammarstrom1986|Hollister1987|Johnson1989|Schmidt1992|Anderson1995)/;
  const isDry = (s, eqOpt) => noWater(s.raw, eqOpt) && !(s.Liq && unlikeTested(s)); // lunar, Martian and HED melts are dry: 106 runs, first pair T RMSE 69 (Moon) instead of 96 °C
  /**
   * Error of an equation for this sample: { abs } or { rel }, or null when not stated. Amphibole–plagioclase errors were measured on magmas; for garnet amphibolites the published ones rank better:
   * six rocks of Kohn & Spear (1990) give 34–46 °C for Holland & Blundy (1994), 107–115 °C for Molina et al. (2021)
   */
  const errorFor = (e, s, eqOpt) => (graniteError(e, s) ? { abs: graniteError(e, s)[0] } : DRY[e.id] && isDry(s, eqOpt) ? { abs: DRY[e.id] } : UNSEEN[e.id] && unconfirmed(e, s).length ? { abs: UNSEEN[e.id] } : seeOf(e, e.system === "amp_plag" && s.Grt && !s.Liq));
  /** Like stats(), with a weight for each value. */
  function weightedStats(x, w) {
    const a = x.map((v, i) => [v, w[i]]).sort((p, q) => p[0] - q[0]), n = a.length, W = w.reduce((p, q) => p + q, 0), mean = a.reduce((p, [v, k]) => p + v * k, 0) / W;
    const mid = []; let c = 0; for (const [, k] of a) { mid.push((c + k / 2) / W); c += k; }
    const q = (f) => { const j = mid.findIndex((m) => m >= f); return j < 0 ? a[n - 1][0] : j === 0 ? a[0][0] : a[j - 1][0] + ((a[j][0] - a[j - 1][0]) * (f - mid[j - 1])) / (mid[j] - mid[j - 1]); };
    return { mean, sd: Math.sqrt((a.reduce((p, [v, k]) => p + k * (v - mean) ** 2, 0) / W) * (n / (n - 1))), median: q(0.5), p16: q(0.16), p84: q(0.84), p95: q(0.95) };
  }
  /** Text when a pair lies more than two of its own errors from the weighted median of the ensemble (at least four pairs), else null. */
  function farFromEnsemble(tId, pId, T_C, P_kbar, ens) {
    const m = ens && (ens.summaryInDomain || ens.summary); if (!m || m.n < 4 || ens.unlike || EQ[tId].restricted || EQ[pId].restricted) return null; // the ensemble says nothing about equations for special magmas, which it leaves out, and is a worse guide than the pair for unusual melts (lunar runs: T RMSE 206 against 87 °C)
    const far = (id, v, med) => { const e = seeOf(EQ[id]), s = e ? e.abs ?? e.rel * Math.abs(v) : NaN; return Math.abs(v - med) > 2 * s; }, t = far(tId, T_C, m.T_C.median), p = far(pId, P_kbar, m.P_kbar.median);
    return t || p ? `the weighted median of the ${m.n} pairs ${ens.summaryInDomain ? "within known limits" : "solved"} is ${m.T_C.median.toFixed(0)} °C and ${m.P_kbar.median.toFixed(1)} kbar; ${t && p ? "T and P differ" : t ? "T differs" : "P differs"} from it by more than twice the error of the equation` : null;
  }
  // Error of the weighted ensemble median (pairs within limits) on experiments on magmas compiled by Wieser et al. (2023), by ensemble pressure: [below kbar, T °C, P kbar, runs, studies].
  // 68 % of the runs lie within it, also in studies left out when it was derived. The spread of the pairs does not predict it.
  const ENS_ERROR = [[5, 29, 1.8, 623, 45], [Infinity, 44, 3.3, 420, 41]], ENS_PHASES = ["Liq", "Cpx", "Opx", "Ol", "Pl", "Amp"];
  /** The tested error of an ensemble in words, or "" when none applies. */
  const ensembleErrorText = (ens) => (ens && ens.error ? `±${ens.error.T_C} °C and ±${ens.error.P_kbar} kbar (1σ): 68 % of ${ens.error.runs} experiments on magmas from ${ens.error.studies} studies, with an ensemble pressure ${ens.error.below === 5 ? "below" : "of at least"} 5 kbar, lay within it` : "");
  /** All compatible pairs. In the summaries each pair counts with weight 1/(σT·σP)², σ = error of its thermometer and barometer. */
  function ensemblePT(sample, opt = {}) {
    const s = prepare(sample);
    // Left out by default: unverified equations, calibrations restricted to particular magma types, equations known to fail for the rock or with very large errors, and liquid-only saturation
    // thermometers (they assume saturation in a phase that may be absent) unless that system is asked for explicitly.
    const ok = (e) => phasesPresent(sample, e) && e.src !== "Pending" && (opt.restricted || !(e.restricted || tooUncertain(e) || knownToFail(e.id, s))) && (opt.systems ? true : e.system !== "liq_only") && (!opt.systems || opt.systems.includes(e.system)) && (!opt.exclude || !opt.exclude.includes(e.id));
    const Ts = EQUATIONS.filter((e) => e.kind === "T" && ok(e)), Ps = EQUATIONS.filter((e) => e.kind === "P" && ok(e));
    const used = [...Ts, ...Ps], usual = !opt.restricted && !used.some((e) => e.system === "liq_only") && !(opt.exclude || []).some((id) => EQ[id] && phasesPresent(sample, EQ[id])) // the ensemble that was tested: nothing added or left out by the user
      && (!opt.systems || Object.keys(SYSTEMS).every((k) => k === "liq_only" || opt.systems.includes(k) || !EQUATIONS.some((e) => e.system === k && /^[TP]$/.test(e.kind) && phasesPresent(sample, e))));
    const within = (id, v, other) => !outsideLimits(id, sample, s, v, other); // calibration data, compositional limit, T or P range
    const pairs = [];
    for (const t of Ts) for (const p of Ps) {
      let r;
      try { r = solvePT(t.id, p.id, s, opt); } catch (err) { r = { converged: false }; }
      pairs.push({ T: t.id, P: p.id, converged: !!r.converged, T_C: r.converged ? r.T_K - 273.15 : NaN, P_kbar: r.converged ? r.P_kbar : NaN,
        inDomain: r.converged && within(t.id, r.T_K, r.P_kbar) && within(p.id, r.P_kbar, r.T_K) && !polymorphWarning(p.id, r.T_K, r.P_kbar) });
    }
    for (const q of pairs) q.plausible = q.converged && plausible(q.T, q.T_C + 273.15) && plausible(q.P, q.P_kbar);
    const good = pairs.filter((q) => q.plausible), inD = good.filter((q) => q.inDomain);
    const se = (id, v) => { const e = errorFor(EQ[id], s, opt.eqOpt); return e ? e.abs ?? e.rel * Math.abs(v) : NaN; };
    // Equal weights let equations with errors of 100 °C or more decide the median: on 354 magmatic experiments T was then 43 °C too high (RMSE 75), with weights 14 °C (50); P RMSE 3.2 and 3.0 kbar.
    // An equation without a stated error gets the largest error of the others
    const worstOf = (key, val) => Math.max(...good.map((q) => se(q[key], q[val])).filter((x) => x > 0), 0) || 1, wT = worstOf("T", "T_C"), wP = worstOf("P", "P_kbar");
    for (const q of good) q.weight = 1 / ((se(q.T, q.T_C) || wT) * (se(q.P, q.P_kbar) || wP)) ** 2;
    const total = good.reduce((a, q) => a + q.weight, 0); for (const q of good) q.weight /= total;
    const sum = (arr) => { const w = arr.map((q) => q.weight); return { T_C: weightedStats(arr.map((q) => q.T_C), w), P_kbar: weightedStats(arr.map((q) => q.P_kbar), w), n: arr.length }; };
    // solutions grouped by equation; two groups disagree when their medians differ by more than three combined standard errors
    const byEquation = (key, val) => [...new Set(good.map((q) => q[key]))].map((id) => { const g = good.filter((q) => q[key] === id); return { id, n: g.length, nIn: g.filter((q) => q.inDomain).length, weight: g.reduce((a, q) => a + q.weight, 0), median: stats(g.map((q) => q[val])).median }; }).sort((a, b) => a.median - b.median);
    const conflict = (list) => {
      let worst = null;
      for (const a of list) for (const b of list) { const z = (b.median - a.median) / Math.hypot(se(a.id, a.median), se(b.id, b.median)); if (z > 3 && (!worst || z > worst.z)) worst = { low: a, high: b, z }; }
      return worst;
    };
    const barometers = byEquation("P", "P_kbar"), thermometers = byEquation("T", "T_C");
    const unlike = unlikeTested(s), inside = inD.length >= 2 ? sum(inD) : null, tested = inside && usual && s.Liq && !unlike && !noWater(s.raw, opt.eqOpt) && used.every((e) => SYSTEMS[e.system].phases.every((p) => ENS_PHASES.includes(p)));
    const err = tested && ENS_ERROR.find((x) => inside.P_kbar.median < x[0]);
    return { pairs, barometers, thermometers, conflictP: conflict(barometers), conflictT: conflict(thermometers), nSolved: good.length, summary: good.length >= 2 ? sum(good) : null, summaryInDomain: inside, unlike, error: err ? { T_C: err[1], P_kbar: err[2], runs: err[3], studies: err[4], below: err[0] } : null };
  }

  // ---------------------------------------------------------------------------
  // 9. Decision support: intersection geometry, phase guess from oxides, model ranking
  // ---------------------------------------------------------------------------
  /**
   * Local slopes of the two curves at a P–T solution (central differences) and the angle between them after scaling
   * T and P by the standard errors of the two equations (so the angle measures how strongly errors are amplified).
   * sdT, sdP: 1σ of the solved pair. An error eT of the thermometer and eP of the barometer move the crossing by δT = (eT + a·eP)/(1 − ab) and δP = (eP + b·eT)/(1 − ab), a = dT/dP, b = dP/dT.
   * Of 1103 experiments on magmas 71 % lie within 1σ and 93–94 % within 2σ of the recommended pair (T and P); of 105 garnet–orthopyroxene runs 95 and 90 %, against 79 and 47 % within the errors of the equations alone.
   */
  function intersectionGeometry(tId, pId, s, det, opt = {}) {
    const hT = 1, hP = 0.05, o = opt.eqOpt, T0 = det.T_K, P0 = det.P_kbar;
    const dTdP = (evaluate(tId, s, { P_kbar: P0 + hP, opt: o }) - evaluate(tId, s, { P_kbar: P0 - hP, opt: o })) / (2 * hP);
    const dPdT = (evaluate(pId, s, { T_K: T0 + hT, opt: o }) - evaluate(pId, s, { T_K: T0 - hT, opt: o })) / (2 * hT);
    const seT = seeOf(EQ[tId]), seP = seeOf(EQ[pId]);
    const sT = seT && seT.abs ? seT.abs : 50, sP = seP ? (seP.abs || seP.rel * Math.abs(P0)) || 1 : 1;
    // direction vectors in (T/sT, P/sP): thermometer (dTdP·dP, dP), barometer (dT, dPdT·dT)
    const a = [dTdP / sT, 1 / sP], b = [1 / sT, dPdT / sP];
    const cos = Math.abs(a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
    const angle = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
    const size = (id, v) => { const e = errorFor(EQ[id], s, o); return e ? e.abs ?? e.rel * Math.abs(v) : NaN; }, eT = size(tId, T0 - 273.15), eP = size(pId, P0), k = Math.abs(1 - dTdP * dPdT), sdT = Math.hypot(eT, dTdP * eP) / k, sdP = Math.hypot(eP, dPdT * eT) / k;
    return { dTdP, dPdT, angle, sdT, sdP, grows: Math.max(sdT / eT, sdP / eP) > 1.5, scaleT: sT, scaleP: sP, condition: !Number.isFinite(angle) ? "undefined" : angle >= 30 ? "well-conditioned" : angle >= 15 ? "oblique" : "grazing" };
  }

  // ponytail: stoichiometric windows, not a full classifier; Fe3+-rich, altered or mixed analyses can be misassigned,
  // and glass cannot always be told from amphibole or pyroxene by stoichiometry alone,
  // which is why callers show the score and let the user override. Upgrade path: discriminant trained on a mineral database.
  const CLASS_RULES = { // [basis O, checks [[fn, lo, hi]…], expected total range]
    Grt: [12, [[(c) => c.Si, 2.85, 3.15], [(c) => c.Al + c.Cr, 1.7, 2.2], [(c) => c.Fe + c.Mg + c.Ca + c.Mn, 2.7, 3.2], [(c) => c.sum, 7.9, 8.1]], [98, 102]],
    Cpx: [6, [[(c) => c.Si, 1.7, 2.05], [(c) => c.sum, 3.92, 4.08], [(c) => c.Ca, 0.25, 1.05], [(c) => c.Al - c.Na, -0.3, 0.4]], [98, 102]],
    Opx: [6, [[(c) => c.Si, 1.75, 2.05], [(c) => c.sum, 3.92, 4.08], [(c) => c.Ca, 0, 0.25], [(c) => c.Fe + c.Mg, 1.5, 2.1]], [98, 102]],
    Ol: [4, [[(c) => c.Si, 0.95, 1.05], [(c) => c.Fe + c.Mg + c.Mn, 1.9, 2.1], [(c) => c.sum, 2.95, 3.05]], [98, 102]],
    Pl: [8, [[(c) => c.Si + c.Al, 3.9, 4.1], [(c) => c.Ca + c.Na + c.K, 0.85, 1.1], [(c) => c.K / (c.Ca + c.Na + c.K), 0, 0.5], [(c) => c.Fe + c.Mg, 0, 0.1]], [98, 102]],
    Kfs: [8, [[(c) => c.Si + c.Al, 3.9, 4.1], [(c) => c.Ca + c.Na + c.K, 0.85, 1.1], [(c) => c.K / (c.Ca + c.Na + c.K), 0.5, 1], [(c) => c.Fe + c.Mg, 0, 0.1]], [98, 102]],
    Bt: [11, [[(c) => c.Si, 2.5, 3.1], [(c) => c.K + c.Na, 0.7, 1.1], [(c) => c.Fe + c.Mg, 1.2, 3], [(c) => c.Ca, 0, 0.1]], [92, 98]],
    Ms: [11, [[(c) => c.Si, 2.9, 3.6], [(c) => c.Al, 2.0, 3.1], [(c) => c.K + c.Na, 0.7, 1.1], [(c) => c.Fe + c.Mg, 0, 0.6]], [92, 97]],
    Chl: [14, [[(c) => c.Si, 2.3, 3.6], [(c) => c.Al, 1.4, 3.6], [(c) => c.Fe + c.Mg, 3, 5.6], [(c) => c.K + c.Na + c.Ca, 0, 0.15]], [84, 91]],
    Crd: [18, [[(c) => c.Si, 4.85, 5.15], [(c) => c.Al, 3.8, 4.15], [(c) => c.Fe + c.Mg + c.Mn, 1.8, 2.15], [(c) => c.Ca + c.K, 0, 0.1]], [96, 101]], // H2O and CO2 in the channels lower the total
    Cal: [1, [[(c) => c.Ca, 0.75, 1.01], [(c) => c.Mg + c.Fe + c.Mn, 0, 0.25], [(c) => c.Si + c.Al, 0, 0.01]], [50, 60]], // CO2 not analysed
    Amp: [23, [[(c) => c.Si, 5.5, 8.0], [(c) => c.sum, 15.0, 16.2], [(c) => c.Ca + c.Na + c.K, 1.5, 3.2], [(c) => c.Fe + c.Mg, 3, 5.5], [(c) => c.Ca, 0, 2.1], [(c) => c.K, 0, 0.6]], [95, 98.8]],
    Sp: [4, [[(c) => c.Si, 0, 0.15], [(c) => c.sum, 2.9, 4], [(c) => c.Ti, 0, 0.95]], [90, 102]], // sums above 3 (spinel) and 2 (ilmenite): Fe3+ counted as FeO
    Ilm: [3, [[(c) => c.Ti, 0.65, 1.1], [(c) => c.sum, 1.9, 2.33], [(c) => c.Si, 0, 0.05]], [92, 102]]
  };
  const CLASS_NAME = { Grt: "garnet", Cpx: "clinopyroxene", Opx: "orthopyroxene", Ol: "olivine", Pl: "plagioclase", Kfs: "alkali feldspar", Bt: "biotite", Ms: "muscovite", Chl: "chlorite", Crd: "cordierite", Cal: "calcite", Amp: "amphibole", Sp: "spinel", Ilm: "ilmenite", Liq: "glass / whole rock" };
  /**
   * Guess the mineral from an oxide analysis. Each candidate is scored 0–1 by how well cations on its oxygen basis and the
   * analytical total fit the windows above (1 inside a window, falling linearly to 0 half a window-width outside it, or 1 wt% for the total).
   * Returns { phase, name, score, supported, ambiguous, candidates }. When nothing fits (score < 0.85): Liq if the analysis can be a melt, else phase null.
   */
  function classifyMineral(comp) {
    const total = MINERAL_OXIDES.reduce((a, o) => a + num(comp[o]), 0);
    const fit = (v, lo, hi, w = Math.max((hi - lo) / 2, 0.05)) => { if (!Number.isFinite(v)) return 0; if (v >= lo && v <= hi) return 1; const d = v < lo ? lo - v : v - hi; return Math.max(0, 1 - d / w); };
    const cands = [];
    for (const [ph, [nOx, checks, tot]] of Object.entries(CLASS_RULES)) {
      if (ph === "Cal" && num(comp.P2O5) > 2) continue; // apatite
      let c;
      try { c = cationsPerOxygen(comp, nOx); } catch (e) { continue; }
      const parts = checks.map(([f, lo, hi]) => fit(f(c), lo, hi)).concat(fit(total, tot[0], tot[1], 1));
      cands.push({ phase: ph, score: Math.min(...parts) * 0.5 + (parts.reduce((a, b) => a + b, 0) / parts.length) * 0.5 });
    }
    cands.sort((a, b) => b.score - a.score);
    const best = cands[0] && cands[0].score >= 0.85 ? cands[0] : { phase: num(comp.SiO2) >= 30 && num(comp.SiO2) <= 82 && num(comp.TiO2) < 20 && num(comp.Al2O3) < 30 && !(total < 96 && num(comp.MgO) > 25) ? "Liq" : null, score: cands[0] ? 1 - cands[0].score : 0 }; // quartz, titanite, rutile, serpentine, talc … are no melt
    return { phase: best.phase, name: CLASS_NAME[best.phase] || "not identified", score: best.score, total, supported: !!PHASE_MODEL[best.phase],
      ambiguous: !!(best.phase !== "Liq" && cands[1] && cands[0].score - cands[1].score < 0.1), candidates: cands.slice(0, 3) };
  }

  const TOTAL_OK = { Sp: [97, 102], Ilm: [97, 102], Bt: [92, 98], Ms: [92, 97], Chl: [84, 91], Crd: [96, 101], Cal: [50, 60], Amp: [95, 99.5], Liq: [0, 102] }; // others 98.5–101.5
  const sampleTotal = (c) => MINERAL_OXIDES.concat(["P2O5", "H2O"]).reduce((a, o) => a + num(c[o]), 0);
  /** Pairs of phases with identical analyses, usually a row or column pasted twice. */
  function copiedPhases(sample) {
    const ph = Object.keys(sample).filter((p) => p !== "Trace" && sample[p] && +sample[p].SiO2 > 0), out = [];
    ph.forEach((a, i) => ph.slice(i + 1).forEach((b) => { if (MINERAL_OXIDES.filter((o) => +sample[a][o] > 0).length > 3 && MINERAL_OXIDES.every((o) => (+sample[a][o] || 0) === (+sample[b][o] || 0))) out.push([a, b]); }));
    return out;
  }
  /** Oxygen (wt%) missing from a total that lists the Fe3+ of an oxide mineral as FeO. */
  const ferricOxygen = (ph, c) => { if (ph !== "Sp" && ph !== "Ilm") return 0; try { const m = PHASE_MODEL[ph](c).cat; return 0.1113 * num(c.FeOt) * (m.Fe3 / m.Fe || 0); } catch (e) { return 0; } };
  const totalOk = (ph, c) => { const t = sampleTotal(c) - (ph === "Liq" ? num(c.H2O) : 0) + ferricOxygen(ph, c), r = TOTAL_OK[ph] || [98.5, 101.5]; return t >= r[0] && t <= r[1]; };
  /**
   * Rank the equations that can be evaluated for a sample. A transparent heuristic, not a substitute for petrography:
   *   phases present and result physically plausible  25
   *   calibration domain: inside 30, marginal 15, outside 0, no domain data 15 (not assessed)  30;
   *     30 for an equation made for one magma type when the melt is within the limits its authors state;
   *     0 for liquid-only saturation thermometers (they assume a phase that may be absent), and
   *     0 if the result is outside the T or P range, or the sample outside the compositional limit, stated by the source
   *   analytical totals of the phases used (10) and Fe–Mg equilibrium tests involving them (10)  20
   *   error (measured on independent experiments, else published SEE): thermometers 15 at ≤ 25 °C to 0 at ≥ 75 °C; barometers 15 at ≤ 1 kbar to 0 at ≥ 4 kbar  15
   * Single equations are scaled from 90 to 100. Pairs: mean of the two, plus up to 10 for the intersection angle (≥ 60° full).
   * opt: { P_kbar, T_K (conditions for single equations), eqOpt, Pmin, Pmax, restricted,
   *        topOnly (skip pairs that cannot be among the first three: these are unchanged, the rest of the list is incomplete) }
   */
  const REF_COND = [[5, 600], [5, 1100], [20, 900], [40, 1200]].map(([P_kbar, t]) => ({ P_kbar, T_K: t + 273.15 }));
  /** Errors too large for an automatic choice (> 200 °C, > 15 kbar): such equations stay in the table, but are only used when asked for. */
  const tooUncertain = (e) => { const q = seeOf(e); return !!q && q.abs > ({ T: 200, P: 15 }[e.kind] || Infinity); };
  function recommendModels(sample, opt = {}) {
    const outsideRange = (id, v, other) => { const q = statedRange(id, v), c = EQ[id].kind === "P" ? conditionWarning(id, v, other) : conditionWarning(id, other, v); return c ? `⚠ ${EQ[id].name}: ${c}` : q && q.inside === false ? `⚠ ${EQ[id].name}: result outside its stated range, ${q.lo}–${q.hi} ${EQ[id].kind === "T" ? "°C" : "kbar"}` : null; };
    const s = prepare(sample), tests = equilibriumTests(s), cond = { P_kbar: opt.P_kbar ?? 0, T_K: opt.T_K ?? 273.15, opt: opt.eqOpt };
    const lin = (v, best, worst) => Math.max(0, Math.min(1, (worst - v) / (worst - best)));
    const single = [];
    const errOf = (e) => errorFor(e, s, opt.eqOpt);
    for (const e of EQUATIONS) {
      if (!phasesPresent(sample, e) || (!opt.restricted && (tooUncertain(e) || knownToFail(e.id, s) || (e.restricted && limitWarning(e.id, s))))) continue; // restricted equations join when the sample is within their stated limits
      // An equation may give nonsense at the entered (or missing) P and T and still be right at the solution, so it stays available for pairs.
      let v = NaN, here = true;
      for (const c of [cond, ...REF_COND]) { try { v = evaluate(e.id, s, Object.assign({}, cond, c)); } catch (err) { v = NaN; } if (plausible(e.id, v)) break; here = false; }
      if (!plausible(e.id, v)) continue;
      const why = [], phs = SYSTEMS[e.system].phases.filter((p) => p !== "Trace");
      const a = applicability(e.id, sample);
      const lw = limitWarning(e.id, s), odd = testedOf(e) && unlikeTested(s), named = e.system === "liq_only" && e.kind === "P" && e.sat && !unconfirmed(e, s).length;
      const gr = graniteError(e, s), like = gr || (testedOf(e) && !odd && s.Liq); // error measured on magmas like this one: as good as inside the calibration data
      // Putirka (2008, p. 82) does not recommend the plagioclase–melt barometer beyond compositions like the experiments. With a pyroxene or an amphibole it therefore comes last: P RMSE 3.1 → 2.8 kbar on 1103 experiments
      const doubt = e.id === "P_Put2008_eq25" && (s.Cpx || s.Opx || s.Amp);
      const dom = lw || doubt || (e.system === "liq_only" && !named) ? 0 : !a ? (e.restricted || like || named ? 30 : 15) : a.status === "outside" ? 0 : a.status === "inside" && !(DRY[e.id] && !s.Liq && isDry(s, opt.eqOpt)) ? 30 : 15;
      if (odd) why.push("⚠ " + odd);
      if (DRY[e.id] && e.system !== "liq_only" && s.Liq && isDry(s, opt.eqOpt)) why.push(`⚠ no melt H₂O entered: read as a dry melt, its error is ±${DRY[e.id]} ${e.kind === "T" ? "°C" : "kbar"} instead of ±${testedOf(e).err}`);
      if (DRY[e.id] && !s.Liq && isDry(s, opt.eqOpt)) why.push("⚠ needs the H₂O of the melt (Calculator, system Clinopyroxene-only): read as a dry melt, as now, it was on average 106 °C too high on 785 experiments");
      why.push(!a ? (gr ? `✓ error measured on ${gr[1]} granitoids near their solidus (plutons of known pressure and experiments)` : like ? `✓ error measured on ${testedOf(e).n} experiments of ${testedOf(e).studies} studies with melts like this one` : "· calibration domain not assessed (no calibration data distributed for this equation)") : `${a.status === "inside" ? "✓" : "⚠"} ${a.status} the calibration data (D² = ${a.d2.toFixed(1)}, 95th percentile ${a.p95.toFixed(1)})`);
      if (lw) why.push("⚠ " + lw);
      const rng = outsideRange(e.id, v, here ? (e.kind === "P" ? opt.T_K : opt.P_kbar) : NaN), why1 = rng ? [rng] : []; // applies to this value only; pairs are checked at their own solution
      const badTot = phs.filter((p) => !totalOk(p, sample[p]));
      why.push(badTot.length ? `⚠ analytical total outside the usual range: ${badTot.join(", ")}` : "✓ analytical totals in the usual range");
      const rel = tests.filter((t) => { const [x, y] = t.name.split(" ")[0].toLowerCase().split("–"); const has = (n) => phs.some((p) => p.toLowerCase() === n); return has(x) && has(y); });
      const failed = rel.filter((t) => !t.pass);
      if (rel.length) why.push(failed.length ? `⚠ fails ${failed.map((t) => t.name).join("; ")}` : `✓ passes the ${["fe_ti", "mt_liq"].includes(e.system) ? "Mg–Mn" : "Fe–Mg"} equilibrium test`);
      const se = errOf(e), seAbs = se ? (se.abs ?? se.rel * Math.abs(v)) : NaN;
      const melt = e.system === "liq_only", gasp = e.system === "gasp";
      // Garnet, biotite and plagioclase together: Wu et al. (2004) needs no Al2SiO5 mineral, which GASP does and the program cannot check, and puts more of 575 natural rocks in the right Al2SiO5 field
      // (90 %) than GASP (83 %) and the garnet-only barometer of Wu (2019) (85 %); triple point and slopes of Pattison (1992). The two others give up their precision score
      // Thermometers lose points above 75 °C, so that 143 °C (clinopyroxene without the melt H2O) ranks below 44 °C (two pyroxenes) even when it fits its calibration data better
      // Ti-in-quartz at pressures where the runs of other studies show an equation to be 100–190 °C off, or trace-element equations outside their limits (e.g. no activity term in a rock without rutile): they count like an error of 125 °C
      // Fe–Mg exchange in granulites with orthopyroxene: 84–121 °C below Al in orthopyroxene on average in 281 aluminous and intermediate ones, 13 °C in 133 mafic ones, which have clinopyroxene or amphibole (Pattison et al., 2003, Table 7)
      const reset = s.Grt && s.Opx && !s.Cpx && !s.Amp && !s.Liq && s.Opx.cat.Mg < 0.85 * (s.Opx.cat.Mg + s.Opx.cat.Fe) && e.kind === "T" && (e.system === "grt_bt" || (e.system === "grt_opx" && !OPX_AL.test(e.id)));
      const second = doubt || (gasp && (s.Bt || s.Ms)) || (e.id === "P_Wu2019" && s.Pl) || (e.system === "bt_ms" && s.Grt) || reset, off = e.system === "trace" && (lw || (e.pnote && /_TiQz$/.test(e.id) && !(opt.P_kbar >= e.prange[0] && opt.P_kbar <= e.prange[1]))), prec = off ? -15 : (melt && lw) || second ? 0 :
        !Number.isFinite(seAbs) ? 5 : e.kind === "T" ? (s.Liq && isDry(s, opt.eqOpt) ? 15 * lin(seAbs, 25, 200) : 30 * lin(seAbs, 25, 125) - 15) : e.kind === "P" ? 15 * lin(seAbs, 1, 4) : 10;
      if (melt && e.sat) {
        const no = unconfirmed(e, s), all = e.sat.map((p) => MELT_MINERALS[p]).join(", ");
        why.push(no.length ? `⚠ needs a melt that grew ${all}: say in the Calculator, system Liquid-only, which minerals you saw${UNSEEN[e.id] ? `; without them its error was ±${UNSEEN[e.id]} °C` : ""}` : `✓ needs a melt that grew ${all}, as you entered`);
        if (!(liqWt(s, "H2O") > 0) && e.sat[0] !== "Ap" && !/HigginsStock/.test(e.id)) why.push("⚠ no H₂O entered: read as a dry melt. In a wet melt minerals grow at lower temperatures: olivine 37 °C lower with 1 wt% H₂O and 119 °C with 4 wt% (Médard & Grove, 2008)");
      }
      if (AL_IN_HBL.test(e.id) && !gr && !s.Liq) why.push("⚠ made for granitoids near their solidus: if this rock is one, tick it in the Calculator, system Amphibole-only");
      if (reset) why.push("⚠ Fe–Mg exchange goes on during slow cooling: in 281 granulites it gave on average 84–121 °C less than Al in orthopyroxene (Pattison et al., 2003)");
      if (e.system === "bt_ms") why.push("⚠ the pressure follows mainly from the temperature and the Al₂SiO₅ mineral you chose; without rutile in the rock it is an upper limit");
      if (e.system === "grt_crd") why.push("⚠ a rough estimate: in 61 granulites and contact rocks with assigned temperatures of 710–800 °C, no garnet–cordierite thermometer separates the cooler from the hotter ones. Fe–Mg exchange that went on during cooling may be the reason");
      if (["grt_ms", "ms_only"].includes(e.system)) why.push("⚠ a rough estimate: in natural metapelites its error is no smaller than that of assuming 600 °C for every rock");
      if (doubt) why.push("⚠ Putirka (2008) recommends the plagioclase–melt barometer only for compositions very similar to the experiments; the barometers with pyroxene or amphibole are preferred");
      if (gasp) why.push("⚠ needs kyanite or sillimanite in the rock; without one the pressure is only an upper limit");
      why.push(`· calibrated for: ${e.range}`);
      const health = (badTot.length ? 0 : 10) + (failed.length ? 0 : 10), raw = 25 + dom + health + prec, lost = dom + (melt ? Math.max(0, prec) : 0); // points lost outside the stated range; melt-only equations have no domain score, so they lose the precision score
      single.push({ here, id: e.id, kind: e.kind, value: v, see: errText(e, s, opt.eqOpt), raw, lost, score: Math.round(((raw - (rng ? lost : 0)) / 90) * 100), parts: { phases: 25, domain: rng ? 0 : dom, health, precision: rng && melt ? 0 : +prec.toFixed(1) }, why: why1.concat(why), whyPair: why });
    }
    const by = (k) => single.filter((x) => x.kind === k).sort((a, b) => b.score - a.score);
    const Ts = by("T"), Ps = by("P"), pairs = [], todo = Ts.flatMap((t) => Ps.map((p) => ({ t, p }))).map((q, i) => Object.assign(q, { i }));
    const NEAR = 2;
    const top3 = [-1, -1, -1]; // best scores so far
    if (opt.topOnly) todo.sort((a, b) => b.t.raw + b.p.raw - a.t.raw - a.p.raw || a.i - b.i);
    for (const { t, p, i } of todo) {
      if (opt.topOnly && Math.round((t.raw + p.raw) / 2 + 10) < Math.min(top3[0] - NEAR, top3[2])) break; // highest score this and all later pairs could reach
      let r, g;
      try { r = solvePT(t.id, p.id, s, opt); } catch (err) { continue; }
      if (!r.converged || !plausible(t.id, r.T_K) || !plausible(p.id, r.P_kbar)) continue;
      try { g = intersectionGeometry(t.id, p.id, s, r, opt); } catch (err) { continue; }
      const oT = outsideRange(t.id, r.T_K, r.P_kbar), pw = polymorphWarning(p.id, r.T_K, r.P_kbar), oP = pw ? `⚠ ${EQ[p.id].name}: ${pw}` : outsideRange(p.id, r.P_kbar, r.T_K);
      const geo = Number.isFinite(g.angle) ? 10 * Math.min(1, g.angle / 60) : 0;
      pairs.push({ i, T: t.id, P: p.id, seeT: t.see, seeP: p.see, T_C: r.T_K - 273.15, P_kbar: r.P_kbar, angle: g.angle, condition: g.condition, sdT: g.sdT, sdP: g.sdP, score: Math.round((t.raw - (oT ? t.lost : 0) + p.raw - (oP ? p.lost : 0)) / 2 + geo),
        why: [`${g.condition === "well-conditioned" ? "✓" : "⚠"} ${g.condition} intersection (${fx(g.angle)}° in SEE-scaled P–T space)`, `${g.grows ? "⚠" : "·"} errors of the equations alone: ${t.see} and ${p.see}${g.grows ? "; the curves cross at a low angle, so solving them together makes the error larger" : ""}`].concat([oT, oP].filter(Boolean), [...new Set(t.whyPair.concat(p.whyPair).filter((w) => w[0] !== "·"))]) });
      top3.push(pairs[pairs.length - 1].score); top3.sort((a, b) => b - a).pop();
    }
    pairs.sort((a, b) => b.score - a.score || a.i - b.i);
    // Scores this close often differ only by the intersection angle: among thermometers of the same system as the best pair, with the same barometer, the one with the smallest error goes first (the thermometers with mica but without garnet–biotite exchange count as one system).
    const err = (q) => { const e = errOf(EQ[q.T]); return e ? e.abs ?? e.rel * q.T_C : Infinity; }, sys = (q) => EQ[q.T].system.replace(/^(bt_only|ms_only|grt_ms)$/, "mica"), first = pairs.filter((q) => q.P === pairs[0].P && sys(q) === sys(pairs[0]) && q.score >= pairs[0].score - NEAR).reduce((a, q) => (a && err(a) <= err(q) ? a : q), null);
    if (first) pairs.splice(0, 0, ...pairs.splice(pairs.indexOf(first), 1));
    return { thermometers: Ts.filter((x) => x.here), barometers: Ps.filter((x) => x.here), others: single.filter((x) => x.here && x.kind !== "T" && x.kind !== "P"), pairs, missing: !Ts.length ? whyNone("T", sample, s) : !Ps.length ? whyNone("P", sample, s) : null, disagree: pairsDisagree(pairs) };
  }
  /** Text when the second or third pair differs from the best one by more than 1.5 times their combined error in T or P, else null. In 1568 experiments on magmas (57 of them) the P error was then twice as large: RMSE 5.5 against 2.7 kbar. */
  function pairsDisagree(pairs) {
    const a = pairs[0], z = (x) => Math.max(...[["P_kbar", "sdP"], ["T_C", "sdT"]].map(([v, e]) => Math.abs(x[v] - a[v]) / Math.hypot(x[e], a[e]) || 0)), b = pairs.slice(1, 3).sort((x, y) => z(y) - z(x))[0];
    const txt = (x) => `${x.T_C.toFixed(0)} °C and ${x.P_kbar.toFixed(1)} kbar (${EQ[x.T].name} + ${EQ[x.P].name})`;
    return b && z(b) > 1.5 ? `the best pairs do not agree: ${txt(a)}, but ${txt(b)}` : null;
  }
  /** Why no thermometer ("T") or barometer ("P") can be recommended for this sample. */
  function whyNone(kind, sample, s) {
    const word = kind === "T" ? "thermometer" : "barometer", by = new Map();
    for (const e of EQUATIONS) if (e.kind === kind && phasesPresent(sample, e)) { const w = knownToFail(e.id, s) || (tooUncertain(e) ? `error above ${kind === "T" ? "200 °C" : "15 kbar"}` : e.restricted && limitWarning(e.id, s)) || "no plausible result for these analyses"; by.set(w, [...(by.get(w) || []), e.name]); }
    return by.size ? `no ${word} can be recommended for these analyses. ${[...by].map(([w, n]) => `${n.join(", ")}: ${w}`).join(". ")}` : `no ${word} uses only these minerals${kind === "P" && s.Ol && s.Sp ? ". Olivine and spinel or chromite hardly record pressure (their Fe–Mg temperature changes by about 2 °C per kbar); a pyroxene, garnet or melt analysis is needed" : ""}`;
  }
  /**
   * Minerals without their melt against many melts: keeps every melt that passes the K_D tests of all minerals entered and gives the middle values.
   * The equations are chosen once, with the melt nearest the middle of the K_D range. opt.P_kbar: T at that pressure; needed without Cpx, Opx or Amp, whose barometers are the only tested ones.
   */
  const MATCH_PHASES = ["Cpx", "Opx", "Amp", "Ol", "Pl"];
  // 68 % errors [°C, kbar] of the middle values when the melt a crystal grew with is not among those offered: experiments compiled by Wieser et al. (2023), each crystal with the other melts of its study, or with
  // 40 melts of other studies added; the larger of the two is used. 762, 337, 220, 399 and 743 crystals; olivine and plagioclase at the known pressure.
  const MATCH_ERROR = { Cpx: [70, 2.7], Opx: [67, 2.6], Amp: [48, 2], Ol: [62], Pl: [59] };
  function matchMelts(sample, melts, opt = {}) {
    const given = Number.isFinite(opt.P_kbar), lim = { Pmin: opt.Pmin ?? 0, Pmax: opt.Pmax ?? 70, eqOpt: opt.eqOpt };
    const kd = (s, c) => equilibriumTests(s, c).filter((t) => /K_D/.test(t.name) && /–liq/.test(t.name)), off = (t) => Math.max(0, ...t.map((x) => Math.abs(2 * x.value - x.lo - x.hi) / (x.hi - x.lo)));
    const all = melts.map((Liq, i) => { const smp = { ...sample, Liq }; try { const s = prepare(smp), t = kd(s); return { i, smp, s, off: off(t), t }; } catch (e) { return null; } }).filter(Boolean).sort((a, b) => a.off - b.off);
    const near = all.filter((m) => m.off <= 1), out = { n: melts.length, matched: [], closest: all[0] ? { i: all[0].i, tests: all[0].t } : null }; if (!near.length) return out;
    const r = recommendModels(near[0].smp, { ...lim, ...(given ? { P_kbar: opt.P_kbar } : {}), topOnly: true }), pair = !given && MATCH_PHASES.slice(0, 3).some((p) => sample[p]) ? r.pairs[0] : null;
    const tId = pair ? pair.T : given ? (r.pairs[0] || {}).T || (r.thermometers[0] || {}).id : null; if (!tId) return out;
    for (const m of near) {
      let T, P; try { if (pair) { const d = solvePT(tId, pair.P, m.s, lim); if (!d.converged) continue; T = d.T_K; P = d.P_kbar; } else { P = opt.P_kbar; T = evaluate(tId, m.s, { P_kbar: P, opt: opt.eqOpt }); } } catch (e) { continue; }
      const t = plausible(tId, T) ? kd(m.s, { T_K: T, P_kbar: P }) : []; if (!t.length) continue;
      if (off(t) <= 1) out.matched.push({ i: m.i, T_C: T - 273.15, P_kbar: P }); else if (!out.failed) out.failed = { i: m.i, tests: t }; // tests that need T
    }
    if (!out.matched.length) { if (out.failed) out.closest = out.failed; return out; }
    return Object.assign(out, { tId, pId: pair ? pair.P : null, error: MATCH_ERROR[MATCH_PHASES.find((p) => sample[p])], T_C: stats(out.matched.map((m) => m.T_C)), P_kbar: stats(out.matched.map((m) => m.P_kbar)) });
  }
  const fx = (v) => (Number.isFinite(v) ? v.toFixed(0) : "—");
  /** "±99 °C and ±3.1 kbar" for a solved pair (intersectionGeometry), "" without a stated error. */
  const pairErrorText = (g) => (Number.isFinite(g.sdT) && Number.isFinite(g.sdP) ? `±${g.sdT > 500 ? "more than 500" : g.sdT.toFixed(0)} °C and ±${g.sdP > 50 ? "more than 50" : g.sdP.toFixed(1)} kbar` : "");

  return {
    VERSION, OX, ATOMIC_WEIGHT, MINERAL_OXIDES, LIQUID_OXIDES, SYSTEMS, EQUATIONS, EQ, MINERAL_BASIS,
    cationsPerOxygen, cationFractions, droopRecalc, structuralFormula, fe3Fraction, FE3_PHASES,
    phases: { garnet, biotite, clinopyroxene, orthopyroxene, feldspar, olivine, spinel, ilmenite, liquid },
    DEPTH_MODELS, pressureToDepth, applicability, statedRange, limitWarning, limitStatus, conditionWarning, polymorphWarning, mineralCheck, AL2SIO5, gammaAn, feldsparT, outsideLimits, ensemblePT, ensembleErrorText, farFromEnsemble, seeOf, testedOf, missingOxides, reePair, reeStrainT, robustLine, REE_FIELDS, errText, plausible, PLAUSIBLE, DOMAINS: () => DOMAINS,
    prepare, evaluate, equilibriumTests, solvePT, monteCarloPT, analyticalErrors, perturbSample, mulberry32, stats,
    intersectionGeometry, pairErrorText, classifyMineral, recommendModels, matchMelts, MATCH_PHASES, unlikeTested, waterEffect, waterFromPlagioclase, wetter, unconfirmed, MELT_MINERALS, MINERALS, mineralsOf, mineralsIn, unlocks, phasesPresent, lacking, copiedPhases, totalOk, sampleTotal, ferricOxygen
  };
});
