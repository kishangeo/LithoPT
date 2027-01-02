/**
 * LithoPT user interface (v4 layout). All science lives in lithopt-core.js;
 * this file only reads inputs, calls the engine and renders results.
 * License: MIT
 */
(function () {
  "use strict";
  const L = window.LithoPT;
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, children = []) => {
    const n = document.createElement(tag);
    if (props.type === "number" && !("inputmode" in props)) n.setAttribute("inputmode", "decimal"); // decimal keypad on phones
    for (const [k, v] of Object.entries(props)) {
      if (k === "text") n.textContent = v;
      else if (k === "class") n.className = v;
      else n.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    return n;
  };

  const PHASE_LABEL = { Grt: "Garnet", Bt: "Biotite", Ms: "Muscovite", Chl: "Chlorite", Crd: "Cordierite", Cal: "Calcite", Cpx: "Clinopyroxene", Opx: "Orthopyroxene", Liq: "Melt (glass)",
    Ol: "Olivine", Pl: "Plagioclase", Kfs: "Alkali feldspar", Amp: "Amphibole", Sp: "Spinel", Ilm: "Ilmenite", Trace: "Trace-element and Raman data" };
  const phaseName = (ph) => ph === "Sp" ? "Spinel (chromite, magnetite)" : PHASE_LABEL[ph]; // PHASE_LABEL is also the key of L.MINERAL_BASIS
  const PHASE_FIELDS = (ph) => ph === "Trace"
    ? ["Ti_zrc", "Ce_zrc", "U_zrc", "Zr_rt", "Zr_ttn", "Ti_qz", "Ti_bt_apfu", "XMg_bt", "XY_mnz", "aTiO2", "aSiO2", "R2_Raman", "FWHM_D1"]
    : ph === "Liq" ? L.LIQUID_OXIDES.concat(["H2O", "Fe3Fet", "Zr_ppm", "Ni_ppm"]) : ph === "Grt" ? L.MINERAL_OXIDES.concat(["Ni_ppm"], L.REE_FIELDS) : ph === "Ol" ? L.MINERAL_OXIDES.concat(["NiO"]) : ph === "Cpx" || ph === "Opx" ? L.MINERAL_OXIDES.concat(L.REE_FIELDS) : L.MINERAL_OXIDES;
  const isReject = (ph, f, x) => x < 0 || (ph !== "Trace" && !/_ppm$/.test(f) && x > 100); // oxides are 0–100 wt%; trace elements in ppm have no upper limit
  const FIELD_LABEL = { Ti_zrc: "Ti in zircon (ppm)", Ce_zrc: "Ce in zircon (ppm)", U_zrc: "U in zircon, initial (ppm)", Zr_rt: "Zr in rutile (ppm)", Zr_ttn: "Zr in titanite (ppm)", Ti_qz: "Ti in quartz (ppm)",
    Ti_bt_apfu: "Ti in biotite (apfu, 22 O)", XMg_bt: "X_Mg biotite", XY_mnz: "Monazite, Y + Gd to Lu (mole fraction)", R2_Raman: "Graphite, Raman R2 = D1/(G+D1+D2)", FWHM_D1: "Graphite, Raman D1 width (cm⁻¹)", aTiO2: "a(TiO2)", aSiO2: "a(SiO2)", Zr_ppm: "Zr (ppm)",
    H2O: "H₂O (wt%)", Fe3Fet: "Fe³⁺/ΣFe", Ni_ppm: "Ni (ppm)", ...Object.fromEntries(L.REE_FIELDS.map((f) => [f, f.replace("_ppm", "")])) };
  // extra (non-oxide) fields are only shown where an equation of the selected system uses them
  const FIELD_SYSTEMS = { Zr_ppm: ["liq_only"], Fe3Fet: ["liq_only", "ol_liq", "cpx_liq", "opx_liq"], Ni_ppm: ["grt_only", "ol_liq"], NiO: ["ol_liq"], ...Object.fromEntries(L.REE_FIELDS.map((f) => [f, ["two_px", "grt_cpx"]])) };
  const TRACE_DEFAULTS = { aTiO2: 1, aSiO2: 1 };
  const SYSTEM_GROUPS = [
    ["Metamorphic rocks", ["grt_bt", "gasp", "grt_bt_pl", "grt_ms", "grt_ms_pl", "bt_ms", "bt_only", "ms_only", "grt_crd", "cal_dol", "chl_qz", "grt_cpx", "grt_opx", "grt_cpx_pl", "grt_opx_pl", "grt_amp_pl", "amp_plag"]],
    ["Mantle rocks and meteorites", ["two_px", "ol_sp", "grt_only"]],
    ["Magmas: mineral + melt", ["mt_liq", "cpx_liq", "opx_liq", "ol_liq", "amp_liq", "plag_liq", "kfs_liq"]],
    ["Magmas: minerals only", ["cpx_only", "opx_only", "amp_only", "two_fsp", "fe_ti"]],
    ["Melt and accessory minerals", ["liq_only", "trace"]]];

  // ------------------------------------------------------------------ state
  const state = { system: "grt_bt", P: 5, T: 800, sample: {}, opt: { gammaGrs: 1, cpxFe2: "total" } };

  const PRESETS = {
    pelite: { label: "Metapelite: Grt–Bt–Pl–Ky–Qz", system: "grt_bt", P: 6, T: 650, sample: { Al2SiO5: "ky",
      Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, Cr2O3: 0.02, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5, Na2O: 0.03, K2O: 0.01 },
      Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, CaO: 0.08, Na2O: 0.25, K2O: 9.4 },
      Pl: { SiO2: 60.1, Al2O3: 25.0, CaO: 6.6, Na2O: 7.6, K2O: 0.15 } } },
    twoMica: { label: "Sillimanite schist: Bt–Ms (Pigage, 1976, 7A; in Wu, 2020)", system: "bt_ms", P: 4.7, T: 596, pt: ["T_WuChen2015_Bt", "P_Wu2020_Sil"], sample: { Al2SiO5: "sil",
      Bt: { SiO2: 39.4, TiO2: 2.2, Al2O3: 18.9, FeOt: 17.5, MnO: 0.06, MgO: 10.0, Na2O: 0.26, K2O: 8.7 },
      Ms: { SiO2: 45.8, TiO2: 0.66, Al2O3: 36.5, FeOt: 1.0, MnO: 0.01, MgO: 0.19, CaO: 0.02, Na2O: 1.2, K2O: 9.4 } } },
    cordierite: { label: "Granulite: garnet + cordierite, assigned 710 °C and 6 kbar (South India, 112e; Bhattacharya et al., 1988)", system: "grt_crd", P: 6, T: 710, sample: { // mole fractions of their Table 1 as oxides of ideal formulae
      Grt: { SiO2: 38.15, Al2O3: 21.58, FeOt: 30.15, MnO: 0.9, MgO: 7.37, CaO: 1.1 },
      Crd: { SiO2: 49.56, Al2O3: 33.64, FeOt: 6.26, MgO: 9.79 } } },
    marble: { label: "Marble: iron-bearing calcite with dolomite, 527 °C in the paper (Sobol, 1973; in Anovitz & Essene, 1987)", system: "cal_dol", P: 5, T: 527, sample: { // mole fractions of their Table 4 as oxides
      Cal: { FeOt: 2.09, MgO: 1.69, CaO: 52.16 } } },
    chlorite: { label: "Chlorite in sandstone, 204 °C in the well (Bourdelle et al., 2013, FR#1)", system: "chl_qz", P: 1.15, T: 204, sample: {
      Chl: { SiO2: 27.92, Al2O3: 21.72, FeOt: 23.3, MnO: 0.11, MgO: 14.57, K2O: 0.38 } } }, // chl26 of their Table 2, cations as oxides with a total of 88 wt%
    lherzolite: { label: "Garnet lherzolite: experiment at 40 kbar, 1150 °C (Green et al., 2014, run P-8)", system: "two_px", P: 40, T: 1150, sample: {
      Cpx: { SiO2: 54.78, TiO2: 0.23, Al2O3: 2.2, Cr2O3: 0.71, FeOt: 2.95, MgO: 18.63, CaO: 19.58, Na2O: 0.91 },
      Opx: { SiO2: 57.43, Al2O3: 1.48, Cr2O3: 0.3, FeOt: 5.1, MgO: 34.69, CaO: 1 },
      Grt: { SiO2: 42.47, TiO2: 0.29, Al2O3: 21.99, Cr2O3: 2.11, FeOt: 6.59, MgO: 20.85, CaO: 5.69 } },
      pt: ["T_NimisTaylor2000", "P_Brey1990"] },
    eclogite: { label: "Eclogite: Grt–Cpx (illustrative)", system: "grt_cpx", P: 20, T: 750, sample: {
      Grt: { SiO2: 38.9, TiO2: 0.05, Al2O3: 21.9, FeOt: 22.5, MnO: 0.5, MgO: 8.1, CaO: 8.3 },
      Cpx: { SiO2: 55.2, TiO2: 0.1, Al2O3: 9.6, FeOt: 4.1, MgO: 9.2, CaO: 14.6, Na2O: 6.4 } } },
    granulite: { label: "Mafic granulite: Grt–Cpx–Opx–Pl–Qz (illustrative)", system: "grt_opx_pl", P: 8, T: 800, pt: ["T_EllisGreen1979", "P_Eckert1991_Opx"], sample: {
      Grt: { SiO2: 38.5, Al2O3: 21.5, FeOt: 26, MnO: 1, MgO: 7, CaO: 6.5 },
      Cpx: { SiO2: 51, TiO2: 0.4, Al2O3: 3.5, FeOt: 10, MnO: 0.2, MgO: 12.5, CaO: 21.5, Na2O: 0.7 },
      Opx: { SiO2: 51.5, TiO2: 0.1, Al2O3: 1.5, FeOt: 25, MnO: 0.4, MgO: 21, CaO: 0.6 },
      Pl: { SiO2: 57, Al2O3: 27, CaO: 9, Na2O: 6.3, K2O: 0.3 } } },
    charnockite: { label: "Garnet–orthopyroxene granulite (Pattison et al., 2003, Table 4)", system: "grt_opx", P: 8, T: 800, pt: ["T_AranovichBerman1997", "P_Eckert1991_Opx"], sample: {
      Grt: { SiO2: 39.28, Al2O3: 22.14, FeOt: 24.18, MnO: 3.08, MgO: 9.98, CaO: 1.34 },
      Opx: { SiO2: 51.23, TiO2: 0.36, Al2O3: 4.58, FeOt: 21.28, MnO: 0.32, MgO: 22.24 },
      Pl: { SiO2: 60.42, Al2O3: 24.97, CaO: 6.5, Na2O: 7.76, K2O: 0.35 } } },
    // plagioclase oxides calculated from the printed An59.8 Ab39.9 Or0.3
    amphibolite: { label: "Garnet amphibolite, New Hampshire (Kohn & Spear, 1990, 71-49H)", system: "grt_amp_pl", P: 4, T: 550, pt: ["T_HB1994_A", "P_KohnSpear1990_Mg"], sample: {
      Grt: { SiO2: 37.75, Al2O3: 21.17, FeOt: 30.44, MnO: 3.37, MgO: 2.35, CaO: 4.48 },
      Amp: { SiO2: 42.2, TiO2: 0.3, Al2O3: 17.61, FeOt: 17.37, MnO: 0.29, MgO: 7.01, CaO: 11.05, Na2O: 1.25, K2O: 0.29 },
      Pl: { SiO2: 53.05, Al2O3: 29.95, CaO: 12.33, Na2O: 4.55, K2O: 0.05 } } },
    spinel: { label: "Spinel lherzolite: olivine + Cr spinel, 1235 °C from two pyroxenes (Witt-Eickschen & O'Neill, 2005, MM1240)", system: "ol_sp", P: 15, T: 1235, sample: {
      Ol: { SiO2: 41.8, Al2O3: 0.05, Cr2O3: 0.08, FeOt: 8.04, MnO: 0.12, MgO: 51.2, CaO: 0.16 },
      Sp: { TiO2: 0.36, Al2O3: 29.71, Cr2O3: 37.58, FeOt: 14.16, MnO: 0.17, MgO: 17.65 } } },
    chromite: { label: "Olivine + chromite: experiment at 1150 °C, 25 kbar (Ballhaus et al., 1991)", system: "ol_sp", P: 25, T: 1150, sample: { // cations of their Table 4 as oxides
      Ol: { SiO2: 41.17, FeOt: 8.17, MgO: 50.65 },
      Sp: { Al2O3: 6.85, Cr2O3: 61.89, FeOt: 17.19, MgO: 13.07 } } },
    chondrite: { label: "H5 chondrite: olivine + chromite (chromite of Guareña, Wlotzka, 2005; olivine Fa18.5)", system: "ol_sp", P: 0.001, T: 711, sample: {
      Ol: { SiO2: 39.3, FeOt: 17.4, MnO: 0.45, MgO: 43.0, CaO: 0.02 },
      Sp: { TiO2: 2.19, Al2O3: 6.86, Cr2O3: 57.0, FeOt: 28.7, MnO: 0.81, MgO: 3.44 } } },
    basalt: { label: "Basalt: Cpx–liquid (illustrative)", system: "cpx_liq", P: 5, T: 1180, sample: {
      Cpx: { SiO2: 50.8, TiO2: 0.7, Al2O3: 4.6, Cr2O3: 0.4, FeOt: 6.2, MnO: 0.14, MgO: 15.6, CaO: 20.4, Na2O: 0.38 },
      Liq: { SiO2: 50.5, TiO2: 1.2, Al2O3: 15.8, FeOt: 9.6, MnO: 0.17, MgO: 7.6, CaO: 11.2, Na2O: 2.6, K2O: 0.45, P2O5: 0.15, H2O: 0.5 } },
      pt: ["T_Put2008_eq33", "P_Neave2017"] },
    phonolite: { label: "Phonolite: Cpx–liquid (Masotta et al., 2013, example MB-22)", system: "cpx_liq", P: 1, T: 850, sample: {
      Cpx: { SiO2: 52.3, TiO2: 0.86, Al2O3: 0.85, FeOt: 11.3, MnO: 1.14, MgO: 11.9, CaO: 20.8, Na2O: 0.92 },
      Liq: { SiO2: 60.7, TiO2: 0.67, Al2O3: 19.4, FeOt: 3.1, MnO: 0.16, MgO: 0.28, CaO: 0.6, Na2O: 9.8, K2O: 5.34, H2O: 3.12 } },
      pt: ["T_Mas2013_Talk2012", "P_Mas2013_Palk2012"] },
    amphibole: { label: "Arc-magma amphibole (Putirka, 2016, worked example)", system: "amp_only", P: 5, T: 950, sample: {
      Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 } },
      pt: ["T_Put2016_eq6", "P_Ridolfi2012_1b"] },
    ampLiq: { label: "Merapi amphibole + melt (Putirka, 2016, Table 4c)", system: "amp_liq", P: 6, T: 960, sample: {
      Amp: { SiO2: 40.57, TiO2: 2.45, Al2O3: 12.82, FeOt: 13.11, MnO: 0.26, MgO: 13.02, CaO: 11.63, Na2O: 2.2, K2O: 0.92 },
      Liq: { SiO2: 62.317, TiO2: 0.593, Al2O3: 17.015, FeOt: 5.579, MnO: 0.147, MgO: 1.494, CaO: 5.199, Na2O: 3.8, K2O: 3.84, P2O5: 0.321, H2O: 5 } },
      pt: ["T_Put2016_eq9", "P_Put2016_eq7a"] },
    ampPlag: { label: "Granodiorite hornblende + plagioclase, Yerington (Mutch et al., 2016, Table 11)", system: "amp_plag", P: 1.4, T: 680, pt: ["T_HB1994_A", "P_Mutch2016"], sample: { Granite: true,
      Amp: { SiO2: 49.17, TiO2: 0.57, Al2O3: 4.99, FeOt: 13.27, MnO: 0.45, MgO: 14.0, CaO: 12.25, Na2O: 0.73, K2O: 0.45 },
      Pl: { SiO2: 61.28, Al2O3: 24.47, CaO: 5.89, Na2O: 8.37 } } },
    olNi: { label: "Olivine + basaltic melt with Ni, 1 bar, 1225 °C (Pu et al., 2021, run 22)", system: "ol_liq", P: 0.001, T: 1225, sample: {
      Ol: { SiO2: 41.25, Al2O3: 0.09, Cr2O3: 0.06, FeOt: 10.98, MnO: 0.17, MgO: 46.7, CaO: 0.22, NiO: 0.52 },
      Liq: { SiO2: 52.29, TiO2: 0.76, Al2O3: 17.53, FeOt: 7.47, MnO: 0.13, MgO: 9.0, CaO: 8.72, Na2O: 3.34, K2O: 0.63, P2O5: 0.13, Ni_ppm: 283 } } },
    mantleGrt: { label: "Mantle garnet xenocryst: Ni-in-garnet (illustrative)", system: "grt_only", P: 40, T: 1000, sample: {
      Grt: { SiO2: 41.9, TiO2: 0.1, Al2O3: 22.1, Cr2O3: 2.2, FeOt: 7.4, MnO: 0.35, MgO: 20.6, CaO: 5.1, Na2O: 0.03, Ni_ppm: 60 } } },
    granite: { label: "Granitic melt: zircon and apatite saturation (illustrative)", system: "liq_only", P: 2, T: 800, sample: { MeltWith: "Zrc+Ap",
      Liq: { SiO2: 72.0, TiO2: 0.3, Al2O3: 14.0, FeOt: 2.0, MgO: 0.5, CaO: 1.5, Na2O: 3.8, K2O: 4.2, P2O5: 0.12, Zr_ppm: 150 } } },
    feTi: { label: "Magnetite + ilmenite grown at 900 °C and NNO (Evans et al., 2006, run 16)", system: "fe_ti", P: 1.23, T: 900, sample: {
      Sp: { TiO2: 14.9, Al2O3: 3.99, FeOt: 71.89, MnO: 4.39, MgO: 0.09 }, Ilm: { TiO2: 45.45, Al2O3: 0.35, FeOt: 44.74, MnO: 5.84, MgO: 0.12 } } },
    mtLiq: { label: "Magnetite in rhyolitic melt, 875 °C (Gardner et al., 1995, run G-16b-M)", system: "mt_liq", P: 2.5, T: 875, sample: {
      Sp: { TiO2: 8.16, Al2O3: 2.62, Cr2O3: 0.06, FeOt: 80.94, MnO: 0.37, MgO: 1.53 }, Liq: { SiO2: 70.83, TiO2: 0.31, Al2O3: 13.12, FeOt: 1.75, MnO: 0.06, MgO: 0.42, CaO: 1.65, Na2O: 4.49, K2O: 2.12 } } },
    reeLherzolite: { label: "Spinel lherzolite with REE, Dreiser Weiher (Witt-Eickschen & O'Neill, 2005, DW210)", system: "two_px", P: 15, T: 930, sample: {
      Cpx: { SiO2: 53.55, TiO2: 0.06, Al2O3: 3.82, Cr2O3: 0.75, FeOt: 2.39, MnO: 0.08, MgO: 16.45, CaO: 22.17, Na2O: 0.92, La_ppm: 15.443, Ce_ppm: 31.703, Nd_ppm: 10.537, Sm_ppm: 1.517, Eu_ppm: 0.436, Gd_ppm: 1.223, Dy_ppm: 1.298, Y_ppm: 8.3, Ho_ppm: 0.286, Er_ppm: 0.889, Yb_ppm: 0.883, Lu_ppm: 0.136 },
      Opx: { SiO2: 55.57, TiO2: 0.02, Al2O3: 3.29, Cr2O3: 0.34, FeOt: 5.48, MnO: 0.14, MgO: 34.51, CaO: 0.45, Na2O: 0.03, La_ppm: 0.021, Ce_ppm: 0.074, Nd_ppm: 0.036, Sm_ppm: 0.012, Eu_ppm: 0.006, Gd_ppm: 0.016, Dy_ppm: 0.051, Y_ppm: 0.44, Ho_ppm: 0.013, Er_ppm: 0.065, Yb_ppm: 0.121, Lu_ppm: 0.026 } } },
    zircon: { label: "Trace-element thermometers (illustrative)", system: "trace", P: 10, T: 700, sample: {
      Trace: { Ti_zrc: 10, Ce_zrc: 20, U_zrc: 150, Zr_rt: 100, Zr_ttn: 300, Ti_qz: 50, Ti_bt_apfu: 0.3, XMg_bt: 0.5, aTiO2: 1, aSiO2: 1 } } },
    graphite: { label: "Graphite in a contact aureole, Raman, 443 °C (Aoya et al., 2010, sample N29)", system: "trace", P: 2, T: 450, sample: { Trace: { aTiO2: 1, aSiO2: 1, R2_Raman: 0.407 } } }
  };

  // ------------------------------------------------------------------ helpers
  const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "—");
  const toast = (msg) => { const t = $("toastNotification"); t.textContent = msg; t.classList.add("show"); t.dataset.at = Date.now(); setTimeout(() => t.classList.remove("show"), 2500); };
  addEventListener("scroll", () => { const t = $("toastNotification"); if (Date.now() - (+t.dataset.at || 0) > 1200) t.classList.remove("show"); }, { passive: true }); // a message never sits over content being scrolled to
  const toNum = (v) => { const t = String(v ?? "").trim(); return t === "" ? NaN : Number(t.replace(/^([-+]?\d*),(\d+)$/, "$1.$2")); }; // accepts a decimal comma
  const readNum = (id) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : null; };
  const displayValue = (e, v) => e.kind === "T" ? `${fmt(v - 273.15)} °C` : e.kind === "P" ? `${fmt(v, 2)} kbar` : e.kind === "H2O" ? `${fmt(v, 2)} wt%` : `${fmt(v, 2)} ΔFMQ`;
  const KIND_NAME = { T: "Thermometer", P: "Barometer", H2O: "Hygrometer", fO2: "Oxybarometer" };
  const prevShown = {}; // last displayed value per equation, to highlight changes
  let lastRows = [];    // rows shown in the results table, reused by the share summary and feedback report
  const subOx = (t) => String(t).replace(/\b(Al2SiO5|SiO2|TiO2|Al2O3|Cr2O3|Fe2O3|H2O|Na2O|K2O|P2O5|CO2)\b/g, (m) => m.replace(/\d/g, (d) => String.fromCharCode(0x2080 + +d))); // display only
  const EVIDENCE_TEXT = { author: ["badge-success", "author's numbers"], independent: ["badge-info", "independent calculation"], experiments: ["badge-info", "experiments or rocks"], printed: ["badge-warning", "printed equation only"] };
  let evidence = {}; // docs/evidence.json, written by test/evidence.test.js: how each equation was checked
  const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isDark = () => document.documentElement.dataset.theme === "dark";
  // Oxide keys → label with subscripts (SiO2 → SiO₂, FeOt → FeOₜ); other fields use FIELD_LABEL text.
  function fieldLabel(f) {
    const lab = el("label");
    if (FIELD_LABEL[f]) lab.textContent = FIELD_LABEL[f];
    else lab.innerHTML = f.replace(/(\d+)/g, "<sub>$1</sub>").replace(/Ot$/, "O<sub>t</sub>");
    return lab;
  }
  // Animate a number up to its final text; the final text is exactly `final`.
  // Show a spinner on the button while a job runs (lets the browser paint first).
  function busy(btn, fn) {
    btn.classList.add("is-busy"); btn.disabled = true;
    setTimeout(async () => { try { await fn(); } finally { btn.classList.remove("is-busy"); btn.disabled = false; } }, 30);
  }
  /** The oxide behind an out-of-range status, with the value expected from the other oxides. */
  const mainOxide = (a) => `${PHASE_LABEL[a.main.phase]} ${a.main.oxide} ${fmt(a.main.value, 2)} wt% (about ${fmt(a.main.expected, 2)} expected from the other oxides)`;
  function applic(e) { try { return L.applicability(e.id, state.sample); } catch (err) { return null; } }
  // shows a visible message under a field (not only a tooltip); empty msg clears it
  function flagField(id, msg) {
    const i = $(id), g = i.closest(".form-group") || i.parentElement; let m = g.querySelector(".field-error");
    if (!m) g.appendChild(m = el("small", { class: "field-error" }));
    i.setAttribute("aria-invalid", !!msg); m.hidden = !msg; m.textContent = msg || "";
  }
  function domainNode(a, st) {
    if (!a && st) return el("span", { class: "badge " + (st.ok ? "badge-success" : "badge-warning"), title: `No calibration data set is available; ${st.why}`, text: st.text });
    if (!a) return el("span", { class: "form-hint", title: "No calibration data set is available for this equation, so the distance to its calibration cannot be computed", text: "not checkable" });
    const cls = { inside: "badge-success", marginal: "badge-warning", outside: "badge-danger" }[a.status];
    const why = a.status === "inside" ? "" : ` Most unusual: ${mainOxide(a)}.`;
    const badge = el("span", { class: "badge " + cls, title: `${a.dataset} (n = ${a.n}); D² = ${a.d2.toFixed(1)}; 95th/99th percentile of calibration data: ${a.p95.toFixed(1)}/${a.p99.toFixed(1)}.${why}`, text: `${a.status} (D² ${a.d2.toFixed(0)})` });
    return a.status === "inside" ? badge : el("span", {}, [badge, el("small", { class: "domain-why", text: `${a.main.value > a.main.expected ? "high" : "low"} ${a.main.phase === "Liq" ? "melt" : a.main.phase} ${a.main.oxide}` })]);
  }
  const refNode = (e) => e.doi ? el("a", { href: "https://doi.org/" + e.doi, target: "_blank", rel: "noopener noreferrer", text: e.name }) : el("span", { text: `${e.name}, ${e.ref || ""}` });

  /** How the equation was checked; opens its row in Equations & references. */
  function evidenceBadge(e) {
    const r = evidence[e.id]; if (!r) return null;
    const [cls, text] = EVIDENCE_TEXT[r.level];
    const a = el("a", { class: "badge " + cls, href: "#catalog", title: `How this equation was checked: ${text}${r.level === "printed" ? "" : ". " + r.source.join("; ")}${r.tests ? ". Compared with experiments or rocks: " + r.tests.join("; ") : ""}`, text });
    a.addEventListener("click", (ev) => { ev.preventDefault(); $("catalogEvidence").value = ""; $("catalogSearch").value = e.name; $("catalogSearch").dispatchEvent(new Event("input")); goTab("tab-catalog"); });
    return a;
  }

  /** Sample with the iron settings of the calculator, which the engine reads from the sample. */
  const withOpt = (smp) => Object.assign({}, smp, { cpxFe2: state.opt.cpxFe2, feMode: state.opt.feMode });
  /** Calculator conditions; an empty field is unknown (NaN), so equations that need it give no result instead of one at 0. */
  const condNow = () => ({ P_kbar: state.P ?? NaN, T_K: (state.T ?? NaN) + 273.15 });
  function prepared() { return L.prepare(withOpt(state.sample)); }
  /** Adds the effect of analytical error to each result shown, at the P and T entered, with the oxide errors of the P–T tab. */
  function showAnalytical() {
    const m = mcErr(), rows = lastRows.filter((r) => !r.note), r = L.analyticalErrors(rows.map((x) => x.e.id), withOpt(state.sample), Object.assign(condNow(), { opt: state.opt }), m);
    for (const { e } of rows) {
      const td = $("resultsBody").querySelector(`[data-err="${e.id}"]`), q = r[e.id], old = td.querySelector(".an-err");
      if (old) old.remove();
      const u = { T: "°C", P: "kbar", H2O: "wt%", fO2: "log units" }[e.kind];
      td.appendChild(el("div", { class: "form-hint an-err", text: Number.isFinite(q.half) ? `analysis ${e.kind === "T" && q.half < 0.5 ? "<1" : "±" + fmt(q.half, e.kind === "T" ? 0 : 2)} ${u}${q.failed > q.N / 20 ? ` (${Math.round(100 * q.failed / q.N)} % of draws gave no result)` : ""}` : "analysis: no result" }));
    }
    $("anErrNote").textContent = `${+(m.rel * 100).toFixed(3)} % of each value, at least ${m.floor} wt% per oxide${m.h2o ? ` and ${m.h2o} wt% for the H₂O of the melt` : ""} (change under Monte Carlo in the P–T tab), at the P and T entered. It adds to the error of the equation.`;
  }
  const eqAvailable = (e) => L.phasesPresent(state.sample, e);

  // ------------------------------------------------------------------ calculator
  function buildSystemSelect() {
    $("anErrBtn").addEventListener("click", showAnalytical);
    const s = $("systemSelect");
    s.textContent = "";
    for (const [group, keys] of SYSTEM_GROUPS) {
      const og = el("optgroup", { label: group });
      for (const k of keys) og.appendChild(el("option", { value: k, text: `${L.SYSTEMS[k].name} (${L.EQUATIONS.filter((e) => e.system === k).length})` }));
      s.appendChild(og);
    }
    s.value = state.system;
    s.addEventListener("change", () => { state.system = s.value; renderPhaseInputs(); compute(); });
    const cond = (id, key, lo, hi, unit) => $(id).addEventListener("input", () => { // out-of-range P or T is flagged and not used
      const v = readNum(id), ok = v == null || (v >= lo && v <= hi);
      flagField(id, ok ? "" : `Must be ${lo}–${hi} ${unit}; the last valid value is used`);
      if (ok) { state[key] = v; compute(); }
    });
    cond("condP", "P", 0, 200, "kbar"); cond("condT", "T", -273, 3000, "°C");
  }

  // A number outside its range is flagged and the default is used instead; an empty field also means the default.
  const numIn = (id, lo, hi, d, unit = "") => { const v = readNum(id), ok = v == null || (v >= lo && v <= hi); flagField(id, ok ? "" : `Must be ${lo}–${hi}${unit}; ${d} is used`); return ok && v != null ? v : d; };
  const rhoOf = (id, d) => numIn(id, 1000, 6000, d, " kg/m³");
  const mcN = () => numIn("mcN", 100, 20000, 1000); // large N would freeze the tab
  const mcErr = () => ({ rel: numIn("mcRel", 0, 100, 2, " %") / 100, floor: numIn("mcFloor", 0, 100, 0.02, " wt%"), h2o: numIn("mcH2O", 0, 20, 0, " wt%"), seed: readNum("mcSeed") ?? 42 });
  const depthOpt = () => ({ h1: numIn("depthH1", 0, 700, 15, " km"), rho2: rhoOf("depthRho2", 2900) });
  const depthOf = (P) => L.pressureToDepth(P, $("depthModel").value, rhoOf("depthRho", 2700), depthOpt()); // the chosen depth model, for every depth shown
  const depthText = (P) => { const z = depthOf(P), n = L.DEPTH_MODELS[$("depthModel").value].name; return Number.isFinite(z) ? `${fmt(z, 1)} km (${n})` : `outside the range of ${n}`; };
  const OPT_NUM = { gammaGrs: [0.1, 10, 1], gammaAn: [0.1, 10], niOl: [1, 20000, 3000], meltH2O: [0, 20] };
  function optField(key, label, step, placeholder = "") {
    const [lo, hi, d] = OPT_NUM[key], inp = el("input", { type: "number", class: "text-input", step, min: lo, max: hi, value: String(state.opt[key] ?? d ?? ""), placeholder });
    inp.addEventListener("input", () => { const v = readNum(inp.id), ok = v == null || (v >= lo && v <= hi); flagField(inp.id, ok ? "" : `Must be ${lo}–${hi}; ${d ?? "it"} is ${d == null ? "not " : ""}used`); // renderPhaseInputs gives the id
      if (ok && v != null) state.opt[key] = v; else if (d == null) delete state.opt[key]; else state.opt[key] = d; compute(); });
    return el("div", { class: "form-group" }, [el("label", { text: label }), inp]);
  }
  function renderSystemOptions() {
    const box = $("systemOptions");
    box.textContent = "";
    const sys = L.SYSTEMS[state.system], kinds = [...new Set(L.EQUATIONS.filter((e) => e.system === state.system).map((e) => KIND_NAME[e.kind].toLowerCase() + "s"))];
    const needs = $("systemNeeds"); needs.textContent = "";
    needs.append("You need: ", el("b", { text: state.system === "trace" ? "one of zircon (Ti), rutile (Zr), titanite (Zr), quartz (Ti), biotite (Ti), monazite (Y) or graphite (Raman spectrum)" : sys.phases.map((ph) => (ph === "Sp" && ["fe_ti", "mt_liq"].includes(state.system) ? "magnetite (entered under Spinel)" : ph === "Sp" ? "spinel or chromite" : ph === "Cal" ? "calcite that grew next to dolomite" : PHASE_LABEL[ph].toLowerCase())).join(" + ") }), `. Gives ${kinds.join(", ")}.`);
    if (state.system === "fe_ti") box.appendChild(el("p", { class: "form-hint", text: "Enter all iron as FeOt; Fe³⁺ is calculated from stoichiometry, so the analytical quality decides. For the oxygen fugacity, set T to the temperature given by the oxide pair. Not for exsolved or slowly cooled (plutonic, metamorphic) oxides." }));
    if (state.system === "ol_sp") box.appendChild(el("p", { class: "form-hint", text: "Enter chromite under Spinel, with all iron as FeOt. Two kinds of thermometer: Fe–Mg exchange (Ballhaus et al., 1991; Li et al., 1995, for Al-rich spinel; Wlotzka, 2005, for chondrites) works with ordinary analyses, but in slowly cooled rocks it gives the temperature at which the exchange stopped. The experiments behind the first two disagree: Li et al. read about 110 °C higher than Ballhaus et al. in spinel lherzolites. Al in olivine (Wan et al., 2008; Coogan et al., 2014) keeps higher temperatures and needs Al₂O₃ in olivine measured to about 0.01 wt% or better. Olivine and chromite give no pressure: their Fe–Mg temperature changes by only about 2 °C per kbar." }));
    if (state.system === "trace") box.appendChild(el("p", { class: "form-hint", text: "Fill in only what you measured. Leave a(TiO₂) at 1 only if the rock has rutile, and a(SiO₂) at 1 only if it has quartz; with a(TiO₂) too high, temperatures from Ti come out too low. For Ti in quartz, the published equations differ by up to 100–190 °C at the same Ti and pressure. The Advisor puts those first that fit the experiments of other studies at your pressure." }));
    if (state.system === "gasp") {
      box.appendChild(el("p", { class: "form-hint", text: "GASP activities: a(Grs) = (γ·X_Grs)³, a(An) = γ·X_An. Leave γ An blank to calculate it with the feldspar model of Fuhrman & Lindsley (1988). γ An = 1 (ideal mixing) gives pressures about 1–2 kbar too high in natural metapelites." }));
      box.append(optField("gammaGrs", "γ Grs (garnet)", "0.05"), optField("gammaAn", "γ An (plagioclase)", "0.05", "calculated"));
    }
    if (["gasp", "bt_ms", "ms_only", "grt_bt", "grt_bt_pl", "grt_ms", "grt_ms_pl", "grt_crd"].includes(state.system)) {
      const sel = el("select", { class: "select-input" }, [el("option", { value: "", text: "not entered" })].concat(Object.entries(L.AL2SIO5).map(([k, t]) => el("option", { value: k, text: t }))));
      sel.value = state.sample.Al2SiO5 || "";
      sel.addEventListener("change", () => { if (sel.value) state.sample.Al2SiO5 = sel.value; else delete state.sample.Al2SiO5; compute(); });
      box.appendChild(el("div", { class: "form-group" }, [el("label", { text: "Al₂SiO₅ mineral seen in the rock" }), sel]));
      box.appendChild(el("p", { class: "form-hint", text: state.system === "gasp" ? "With it, the automatic choice and the ensemble use only the equation made for that mineral, and none if the rock has no Al₂SiO₅ mineral. The P–T tab then says whether the result lies in the field of the mineral."
        : state.system !== "bt_ms" ? "Optional. The P–T tab then says whether the result lies in the field of this mineral, a test that does not depend on the analyses."
        : "Needed for a pressure: for the same rock the equations for andalusite, sillimanite and kyanite differ by about 5 kbar, and the analyses do not show which one is right. If the rock has two of them, use the mean of both results, as Wu (2020) did." }));
    }
    if (state.system === "liq_only") {
      const seen = new Set(String(state.sample.MeltWith || "").split("+").filter(Boolean)), row = el("div", { class: "tick-row" });
      for (const [k, name] of Object.entries(L.MELT_MINERALS)) {
        const c = el("input", { type: "checkbox", value: k }); c.checked = seen.has(k);
        c.addEventListener("change", () => { if (c.checked) seen.add(k); else seen.delete(k); const v = Object.keys(L.MELT_MINERALS).filter((m) => seen.has(m)).join("+"); if (v) state.sample.MeltWith = v; else delete state.sample.MeltWith; compute(); });
        row.appendChild(el("label", { class: "checkbox-inline" }, [c, name]));
      }
      box.appendChild(el("fieldset", { class: "ens-systems", id: "meltWith" }, [el("legend", { text: "Minerals that grew with this melt" }), row]));
      box.appendChild(el("p", { class: "form-hint", text: "Each of these equations gives the temperature at which the melt starts to grow one mineral, so it is right only if you saw that mineral with the melt. Tick what you saw: the equations for those minerals then come first, and the automatic choice uses no others. Enter the H₂O of the melt and the pressure too. If olivine, plagioclase and clinopyroxene all grew with it, the melt also gives a pressure (Higgins & Stock, 2024): see the P–T tab." }));
    }
    if (["amp_only", "amp_plag"].includes(state.system)) {
      const c = el("input", { type: "checkbox" }); c.checked = state.sample.Granite === true;
      c.addEventListener("change", () => { if (c.checked) state.sample.Granite = true; else delete state.sample.Granite; compute(); });
      box.appendChild(el("div", { class: "form-group", id: "graniteTick" }, [el("label", { class: "checkbox-inline" }, [c, "Granitoid near its solidus, with quartz, K-feldspar, plagioclase and biotite"])]));
      box.appendChild(el("p", { class: "form-hint", text: "Tick it for the rims of hornblende next to plagioclase in a granite, granodiorite or tonalite. The Al-in-hornblende barometers were made for these rocks; the analysis alone cannot show whether yours is one. The automatic choice, the ensemble and the errors then follow tests on 13 plutons of known pressure and 17 granite experiments instead of tests on hotter magmas. Leave it empty for volcanic rocks. It has no effect when a melt is entered." }));
    }
    if (state.system === "cal_dol") box.appendChild(el("p", { class: "form-hint", text: "Enter the calcite (oxides without CO₂, total about 56 wt%). Dolomite is not entered. Calcite loses Mg to small dolomite lamellae on cooling: use a broad beam, or the highest Mg content." }));
    if (state.system === "chl_qz") box.appendChild(el("p", { class: "form-hint", text: "The rock must contain quartz, and the chlorite must have formed below about 350 °C and 4 kbar. Pressure hardly matters. Grains of different age can lie side by side: enter them one by one, not as an average." }));
    if (state.system === "grt_only") box.appendChild(optField("niOl", "Ni in coexisting olivine (ppm), for Canil (1999) and Sudholz et al. (2021)", "100"));
    if (state.system === "cpx_only") box.appendChild(optField("meltH2O", "H₂O in the coexisting melt (wt%), for Wang et al. (2021) eq. 2", "0.1", String((state.sample.Liq && state.sample.Liq.H2O) || 0))); // blank: H2O of the entered melt, else 0
    if (state.system === "grt_cpx") {
      const sel = el("select", { class: "select-input" }, [el("option", { value: "total", text: "All Fe in Cpx as Fe2+" }), el("option", { value: "lindsley", text: "Cpx Fe3+ by charge balance (Lindsley, 1983)" })]);
      sel.value = state.opt.cpxFe2;
      sel.addEventListener("change", () => { state.opt.cpxFe2 = sel.value; compute(); });
      box.appendChild(el("div", { class: "form-group" }, [el("label", { text: "Clinopyroxene Fe2+ for K_D" }), sel]));
      box.appendChild(el("p", { class: "form-hint", text: "Charge balance is not a reliable correction: with it the error of these thermometers rose from 94–146 to 218–266 °C on ten eclogite experiments, and fell only from 486–863 to 350–590 °C on twelve oxidised ones. If Fe³⁺/ΣFe was measured, enter it at the mineral (Fe³⁺/ΣFe fixed)." }));
    }
  }

  function renderPhaseInputs() {
    renderSystemOptions();
    $("systemOptions").querySelectorAll(".form-group").forEach((g, i) => { const c = g.querySelector("input, select"); c.id = `sysOpt${i}`; g.querySelector("label").htmlFor = c.id; });
    const box = $("phaseInputs");
    box.textContent = "";
    for (const ph of L.SYSTEMS[state.system].phases) {
      state.sample[ph] = state.sample[ph] || (ph === "Trace" ? Object.assign({}, TRACE_DEFAULTS) : {});
      const fields = PHASE_FIELDS(ph).filter((f) => !FIELD_SYSTEMS[f] || FIELD_SYSTEMS[f].includes(state.system));
      const grid = el("div", { class: "grid-2col compact-grid" });
      const ree = fields.some((f) => L.REE_FIELDS.includes(f)) ? el("div", { class: "grid-2col compact-grid" }) : null;
      for (const f of fields) {
        const inp = el("input", { type: "text", inputmode: "decimal", class: "text-input", "aria-label": `${PHASE_LABEL[ph]} ${f}` });
        const v = state.sample[ph][f];
        inp.value = v === undefined ? "" : String(v);
        inp.addEventListener("input", () => {
          const x = toNum(inp.value), nan = inp.value.trim() !== "" && !Number.isFinite(x), out = Number.isFinite(x) && isReject(ph, f, x), bad = nan || out;
          inp.setAttribute("aria-invalid", bad); inp.title = nan ? "Not a number: use digits with a decimal point or comma" : out ? (x < 0 ? "Values must not be negative" : "Oxide values must be between 0 and 100 wt%") : "";
          const msg = inp.nextElementSibling; if (msg) { msg.hidden = !bad; msg.textContent = out ? (ph === "Trace" || /_ppm$/.test(f) ? "Must not be negative — ignored" : "Must be 0–100 wt% — ignored") : "Not a number — ignored"; }
          if (Number.isFinite(x) && !out) state.sample[ph][f] = x; else delete state.sample[ph][f];
          $("presetSelect").value = ""; // no longer the example
          compute();
        });
        (L.REE_FIELDS.includes(f) ? ree : grid).appendChild(el("div", { class: "form-group" }, [fieldLabel(f), inp, el("small", { class: "field-error", hidden: true, text: "Not a number — ignored" })]));
      }
      const sum = el("span", { class: "badge", id: `sum_${ph}`, title: "Analytical total, wt%" });
      const catB = L.MINERAL_BASIS[PHASE_LABEL[ph]] ? el("span", { class: "badge", id: `cat_${ph}`, title: "Cations per formula unit with all Fe as Fe2+" }) : null;
      const paste = el("button", { type: "button", class: "btn btn-ghost btn-sm paste-btn", title: "Paste oxide values copied from a spreadsheet: a header row and a value row, name/value pairs, or numbers in the order of the fields", "aria-label": `Paste ${PHASE_LABEL[ph]} analysis` }, [el("span", { text: "Paste" })]);
      paste.addEventListener("click", () => {
        const use = (text) => {
          const got = parseOxidePaste(text || "", fields), keys = Object.keys(got).filter((f) => fields.includes(f));
          if (!keys.length) { toast("Nothing pasted: the oxide names and values could not be matched. Copy a header row with its value row, or a list of oxide names with values."); return; }
          // a whole analysis replaces the previous one: oxides it does not list must not stay behind; trace elements, often from another instrument, stay and are named
          const ppm = (f) => /_ppm$/.test(f), old = keys.every(ppm) || (got.SiO2 === undefined && keys.length < 4) ? [] : fields.filter((f) => !keys.includes(f) && state.sample[ph][f] > 0 && [...L.LIQUID_OXIDES, "NiO"].includes(f));
          const kept = !keys.some(ppm) && fields.some((f) => ppm(f) && state.sample[ph][f] > 0);
          for (const f of old) delete state.sample[ph][f];
          for (const f of keys) state.sample[ph][f] = got[f];
          $("presetSelect").value = "";
          renderPhaseInputs(); toast(`${keys.length} values pasted into ${PHASE_LABEL[ph]}${old.length ? `; earlier ${old.join(", ")} removed` : ""}${kept ? "; the trace elements entered before are kept: check that they belong to this analysis" : ""}`);
        };
        pasteDialog("Paste the analysis here", use);
      });
      let feSel = null;
      if (ph in L.FE3_PHASES) { // default = all Fe as Fe2+, the convention of the calibrations
        const cur = (state.opt.feMode || {})[ph], ratio = el("input", { type: "number", class: "text-input fe3-ratio", min: "0", max: "1", step: "0.05", "aria-label": `${PHASE_LABEL[ph]} Fe3+/ΣFe`, value: cur && cur.mode === "fixed" ? String(cur.ratio) : "0.1" });
        const sel = el("select", { class: "select-input fe3-select", title: "Fe³⁺ treatment for this phase (sensitivity test; the equations were calibrated with the convention marked default)", "aria-label": `${PHASE_LABEL[ph]} Fe3+ treatment` },
          [el("option", { value: "allFe2", text: "Fe³⁺: none (default)" }), L.FE3_PHASES[ph] ? el("option", { value: "droop", text: "Fe³⁺: Droop (1987)" }) : null, el("option", { value: "fixed", text: "Fe³⁺/ΣFe fixed" })]);
        sel.value = cur ? cur.mode : "allFe2"; ratio.hidden = sel.value !== "fixed";
        const apply = () => {
          const fm = Object.assign({}, state.opt.feMode);
          if (sel.value === "allFe2") delete fm[ph]; else fm[ph] = sel.value === "fixed" ? { mode: "fixed", ratio: Math.min(1, Math.max(0, parseFloat(ratio.value) || 0)) } : { mode: "droop" };
          state.opt.feMode = Object.keys(fm).length ? fm : undefined; ratio.hidden = sel.value !== "fixed"; compute();
        };
        sel.addEventListener("change", apply); ratio.addEventListener("input", apply);
        feSel = el("span", { class: "fe3-pill" }, [sel, ratio]);
      }
      const head = el("div", { class: "diag-header" }, [el("span", { class: "phase-tag" }, [el("span", { class: "phase-abbr", text: ph }), el("strong", { text: phaseName(ph) })]), el("span", { class: "head-badges" }, [feSel, catB, sum, ph === "Trace" ? null : paste])]);
      const meter = ph === "Trace" ? null : el("div", { class: "sum-meter", id: `meter_${ph}` }, [el("span")]);
      const reeBox = ree && el("details", { class: "ree-box", ...(L.REE_FIELDS.some((f) => state.sample[ph][f] > 0) ? { open: "" } : {}) }, [el("summary", { text: "Rare earth elements and Y (optional, ppm)" }), el("p", { class: "form-hint", text: state.system === "grt_cpx" ? "For Sun & Liang (2015) and Pickles et al. (2016). Enter at least five elements in both minerals, in the same unit." : "For the thermometer of Liang et al. (2013). Enter at least four elements in both pyroxenes, in the same unit." }), ree]);
      box.appendChild(el("div", { class: "card-highlight" }, [head, meter, grid, reeBox]));
    }
    // phases kept from another system still feed the P–T pairs, tests and share link: say so and offer to drop them
    const extra = Object.keys(state.sample).filter((ph) => !L.SYSTEMS[state.system].phases.includes(ph) && Object.values(state.sample[ph]).some((v) => v > 0));
    if (extra.length) {
      const clr = el("button", { type: "button", class: "link-btn", text: "Remove them" });
      clr.addEventListener("click", () => { for (const ph of extra) delete state.sample[ph]; renderPhaseInputs(); toast(`Removed ${extra.map((p) => PHASE_LABEL[p]).join(", ")}`); });
      box.appendChild(el("p", { class: "form-hint stray-note" }, [el("span", { text: `${$("presetSelect").value ? "This example also includes" : "This sample also holds"} ${extra.map((p) => PHASE_LABEL[p]).join(", ")} data for equations of another system (e.g. a barometer to pair with these thermometers); it is used in the P–T pairs, equilibrium tests and share link. ` }), clr]));
    }
    compute();
  }

  const eqEstimate = (sample = state.sample) => typeof LithoPT_ML === "undefined" ? null : LithoPT_ML.equation(sample);
  const mlEstimate = (sample = state.sample) => typeof LithoPT_ML === "undefined" ? null : LithoPT_ML.predict(sample);
  const OXIDE_OF = (e) => `${e.oxide.replace(/\d/g, (d) => "₀₁₂₃₄₅"[d])} ${e.phase === "Cpx" ? "cpx" : "melt"}`;
  /** Neural-network estimate for clinopyroxene with or without melt, with intervals tested on studies left out of training. */
  function renderMl(tests) {
    const card = $("mlCard"), m = mlEstimate();
    $("ptMlBox").hidden = !m || m.tooDeep;
    card.hidden = !m; card.textContent = ""; if (!m) return;
    const i = m.only ? LithoPT_ML.info.only : LithoPT_ML.info, P = Math.max(0, m.P_kbar), hi = Math.max(P, m.P_kbar + m.P90), lo = (v, h, d) => fmt(Math.max(0, v - h), d);
    const value = (label, main, range) => el("div", {}, [el("div", { class: "stat-label", text: label }), el("strong", { class: "ml-value", text: main }), el("div", { class: "form-hint", text: range })]);
    const warn = (t) => el("p", { class: "ens-warning", text: "⚠ " + t });
    card.append(el("h3", { class: "section-heading" }, ["Neural-network estimate ", el("span", { class: "badge badge-info", text: "experimental" })]),
      el("div", { class: "ml-values" }, [
        value("Pressure", m.tooDeep ? "beyond its range" : `${fmt(P, 1)} ± ${fmt(m.P68, 1)} kbar`, m.tooDeep ? "" : `90 % interval ${lo(m.P_kbar, m.P90, 1)}–${fmt(hi, 1)} kbar`),
        value("Temperature", m.tooDeep ? "beyond its range" : `${fmt(m.T_C, 0)} ± ${fmt(m.T68, 0)} °C`, m.tooDeep ? "" : `90 % interval ${lo(m.T_C, m.T90, 0)}–${fmt(m.T_C + m.T90, 0)} °C`),
        value("Composition", m.status, "compared with the training experiments")]));
    if (m.tooDeep) card.appendChild(warn(`This sample may come from more than ${i.Pmax} kbar, where the network was not trained and gives pressures far too low. Use the published equations.`));
    else if (m.status === "outside") card.appendChild(warn(`The composition is unlike the training experiments, so the error may be larger than shown. Most unusual: ${m.main.high ? "high" : "low"} ${m.main.oxide} in the ${m.main.phase === "Cpx" ? "clinopyroxene" : "melt"} for its other oxides.`));
    if (m.only) card.appendChild(warn("No melt analysis, so this uses the clinopyroxene alone and the error is larger. It applies only to crystals that grew from melt, not to metamorphic or mantle clinopyroxene."));
    else if (tests.some((t) => !t.pass)) card.appendChild(warn("An equilibrium test below fails. Like the equations, the network assumes that the crystal grew from this melt."));
    card.appendChild(el("p", { class: "form-hint", text: "This network is unpublished and not peer reviewed: report a published equation as your main result." }));
    card.appendChild(el("p", { class: "form-hint", text: `${m.only ? "Uses the clinopyroxene analysis only" : "Uses the clinopyroxene and melt analyses only: it does not need melt H₂O, or the P and T entered above"}. Trained on ${i.n} published experiments from ${i.studies} studies. For studies it had not seen, half of its pressures were within ${fmt(i.medianError[0], 1)} kbar and half of its temperatures within ${fmt(i.medianError[1], 0)} °C. ${m.only ? "Adding the melt analysis makes both values more accurate." : "In that test it was more accurate than the published pairs for pressure, but not clearly better than Putirka (2008) for temperature. On 174 newer experiments (2021–2025), not used for training, its median errors were 1.3 kbar and 19 °C."}` }));
    if (!m.tooDeep) {
      const s = LithoPT_ML.sensitivity(state.sample), top = (k, d, u) => s[k].slice(0, 4).map((e) => { const v = e[k === "P" ? "dP" : "dT"]; return `${OXIDE_OF(e)} ${v < 0 ? "−" : "+"}${fmt(Math.abs(v), d)}`; }).join(", ") + ` ${u}`;
      card.appendChild(el("details", { class: "ml-why" }, [el("summary", { text: "Which oxides control this estimate" }),
        el("p", { class: "form-hint", text: `Change when one oxide is ${fmt(100 * s.rel, 0)} % (relative) higher. Pressure: ${top("P", 2, "kbar")}. Temperature: ${top("T", 1, "°C")}. Independent ${fmt(100 * s.rel, 0)} % errors in all oxides change the estimate by ± ${fmt(s.sdP, 1)} kbar and ± ${fmt(s.sdT, 0)} °C (1σ). The intervals above already include the analytical errors of the experiments, so do not add this unless your analysis is worse than usual.` })]));
    }
    const q = eqEstimate(); if (!q) return;
    card.append(el("h3", { class: "section-heading eq-heading" }, ["Pressure equation found by data search ", el("span", { class: "badge badge-info", text: "experimental" })]),
      el("div", { class: "ml-values" }, [value("Pressure", `${fmt(q.P_kbar, 1)} ± ${fmt(q.P68, 1)} kbar`, `90 % interval ${lo(q.P_kbar, q.P90, 1)}–${fmt(q.P_kbar + q.P90, 1)} kbar`)]),
      el("p", { class: "eq-formula", text: "P (kbar) = 3.95 + 48.1 Al(VI) + 78.8 (Mg − Ca)melt + 1.64 ln(Na cpx / Na melt)" }));
    if (q.high || m.tooDeep) card.appendChild(warn("This equation gives pressures far too low for samples from more than about 20 kbar, and this sample may be one of them. Use the published equations."));
    card.appendChild(el("p", { class: "form-hint", text: "Al(VI) and Na cpx: cations per 6 oxygens, all Fe as Fe²⁺. Melt: cation fractions. It needs neither temperature nor melt H₂O, and you can check it by hand. It was found in the same experiments as the network, so the two do not confirm each other. It is not published and not peer reviewed." }));
  }

  function compute() {
    const tbody = $("resultsBody");
    tbody.textContent = "";
    const errs = [];
    for (const ph of L.SYSTEMS[state.system].phases) {
      if (ph === "Trace") continue;
      const total = L.MINERAL_OXIDES.concat(ph === "Liq" ? ["P2O5"] : ph === "Ol" ? ["NiO"] : []).reduce((a, o) => a + (state.sample[ph]?.[o] || 0), 0) + L.ferricOxygen(ph, state.sample[ph] || {}); // Fe2O3 of oxide minerals counted as such
      const b = $(`sum_${ph}`);
      const ok = total > 0 && L.totalOk(ph, state.sample[ph] || {}); // hydrous phases have their own usual range
      if (b) { b.textContent = `Σ ${total.toFixed(2)}${ph === "Liq" ? " anhydrous" : ""}`; b.className = "badge " + (ok ? "badge-success" : total >= 97 && total <= 102 ? "badge-warning" : total > 0 ? "badge-danger" : ""); }
      const cb = $(`cat_${ph}`), basis = L.MINERAL_BASIS[PHASE_LABEL[ph]];
      if (cb) {
        let sf = null; try { sf = total > 0 ? L.structuralFormula(PHASE_LABEL[ph], state.sample[ph]) : null; } catch (e) { sf = null; }
        cb.textContent = sf ? `Σcat ${sf.observedSum.toFixed(3)} / ${basis.nOx} O` : "";
        cb.className = "badge " + (!sf || !basis.nCat ? "" : (ph === "Sp" || ph === "Ilm") || Math.abs(sf.observedSum - basis.nCat) <= 0.03 ? "badge-success" : "badge-warning");
      }
      const m = $(`meter_${ph}`);
      if (m) { m.className = "sum-meter " + (ok ? "ok" : total > 0 ? "warn" : ""); m.firstChild.style.width = `${Math.min(100, total)}%`; }
    }
    let s = null;
    try { s = prepared(); } catch (e) { errs.push(e.message); }
    for (const [x, y] of L.copiedPhases(state.sample)) errs.push(`${PHASE_LABEL[x]} and ${PHASE_LABEL[y]} have the same analysis: check that one was not pasted twice`);
    const cond = Object.assign(condNow(), { opt: state.opt });
    const lack = (e) => L.lacking(state.sample, e);
    const last = (e) => lack(e).length > 0 || (!!state.sample.MeltWith && L.unconfirmed(e, s || { raw: state.sample }).length > 0);
    const eqs = L.EQUATIONS.filter((x) => x.system === state.system).sort((a, b) => last(a) - last(b)); // single-value equations whose value was entered and melt equations for the minerals named come first
    let nOk = 0, nIn = 0, nDom = 0;
    lastRows = [];
    const lowTot = L.SYSTEMS[state.system].phases.filter((ph) => ph !== "Trace" && state.sample[ph]).map((ph) => [ph, L.MINERAL_OXIDES.reduce((a, o) => a + (state.sample[ph][o] || 0), 0)]).filter(([ph, t]) => t > 0 && t < ({ Chl: 80, Cal: 50 }[ph] || 85)); // calcite is entered without CO2
    for (const e of eqs) {
      let v = NaN, note = "";
      if (s) {
        try { v = L.evaluate(e.id, s, cond); } catch (err) { note = err.message; }
        if (!note && !Number.isFinite(v)) note = e.nan || "undefined for this composition (e.g. log of a non-positive component)";
        else if (!note && !L.plausible(e.id, v)) note = "physically implausible — composition far outside the calibration of this equation";
        if (note) { const m = L.missingOxides(e.id, state.sample, cond); if (m) note = `needs ${m.join(" and ")}, which ${m.length > 1 ? "are" : "is"} zero or not entered`; }
        if (note && lack(e).length) note = `needs ${lack(e).map((k) => FIELD_LABEL[k]).join(" and ")}`;
        const ree = { T_Liang2013: ["four", "pyroxenes", ""], T_SunLiang2015: ["five", "minerals", ""], P_SunLiang2015: ["five", "minerals", ""], T_Pickles2016: ["five", "minerals", " from Nd to Lu"] }[e.id];
        if (note && ree && !(ree[2] ? L.reeStrainT(s, 0) : L.reePair(s, ree[0] === "four" ? "Opx" : "Grt"))) note = `needs at least ${ree[0]} rare earth elements${ree[2]} (or Y) measured in both ${ree[1]}: open “Rare earth elements and Y” above`;
        if (note && (state.T == null || state.P == null)) note = `needs ${state.T == null ? "a temperature" : "a pressure"}: the field above is empty`;
      }
      if (s && !note) nOk++;
      const a = applic(e);
      const T_K = (state.T ?? NaN) + 273.15, st = !a && s && !note ? L.limitStatus(e.id, s, v, state.P ?? NaN, T_K) : null;
      if (a) { nDom++; if (a.status === "inside") nIn++; } else if (st) { nDom++; if (st.ok) nIn++; }
      const txt = note ? "—" : displayValue(e, v), limitText = s && !note && L.limitWarning(e.id, s, state.P ?? NaN, e.kind === "T" ? v : T_K);
      const w = s && !note && e.kind === "T" && L.wetter(state.sample, state.opt); let wet = NaN;
      if (w) try { wet = L.evaluate(e.id, L.prepare(withOpt(w.sample)), { ...cond, opt: w.eqOpt }); } catch (err) { /* no hint */ }
      const val = el("strong", { text: txt });
      if (prevShown[e.id] !== undefined && prevShown[e.id] !== txt && !REDUCED) val.classList.add("flash");
      prevShown[e.id] = txt;
      lastRows.push({ e, txt, note, a });
      const cells = [el("td", {}, [el("div", { class: "eq-name" }, [el("span", { class: `kind-dot kind-${e.kind}`, title: KIND_NAME[e.kind] }), refNode(e)]), el("div", { class: "eq-meta" }, [evidenceBadge(e), el("span", { class: "form-hint", text: subOx(e.range) })])]),
        el("td", { "data-label": "Result" }, [val, note ? el("div", { class: "form-hint", text: note }) : null, limitText ? el("div", { class: "form-hint", text: "⚠ " + limitText }) : null,
          Math.abs(wet - v) >= 10 ? el("div", { class: "form-hint", text: `no melt H₂O entered; with 3 wt%: ${displayValue(e, wet)}` }) : null,
          !note && lowTot.length ? el("div", { class: "form-hint", text: `⚠ ${lowTot.map(([p, t]) => `${PHASE_LABEL[p]} total ${t.toFixed(1)} wt%`).join(", ")}: an oxide is missing or was rejected, so this result is unreliable` }) : null]),
        el("td", { "data-label": "1σ (SEE)", "data-err": e.id, text: L.errText(e, s, state.opt) }), el("td", { "data-label": "Calibration domain" }, [domainNode(a, st)])];
      tbody.appendChild(el("tr", {}, cells));
    }
    $("anErrBtn").disabled = !nOk; $("anErrNote").textContent = "";
    const eb = $("calcErrors");
    eb.hidden = errs.length === 0;
    eb.textContent = errs.join(" · ");

    const tests = $("eqTests");
    tests.textContent = "";
    const list = s ? L.equilibriumTests(s, condNow()) : [];
    if (!list.length) tests.textContent = "None of the equations for the entered phases defines an equilibrium test.";
    for (const t of list) tests.appendChild(el("div", { class: "eq-row" }, [el("span", { class: "badge " + (t.pass ? "badge-success" : "badge-danger"), text: t.pass ? "pass" : "fail" }), ` ${t.name}: ${fmt(t.value, 3)} (accepted ${t.lo}${t.lo < 0 ? " to " : "–"}${t.hi})`]));

    renderMl(list);

    const nPass = list.filter((t) => t.pass).length;
    const nPh = L.SYSTEMS[state.system].phases.filter((ph) => state.sample[ph] && Object.values(state.sample[ph]).some((v) => v > 0)).length;
    const stat = (label, value, sub, frac, color, isText) => el("div", { class: "stat", style: color ? `--stat-c:${color}` : "" }, [
      el("div", { class: "stat-label", text: label }), el("div", { class: "stat-value" + (isText ? " is-text" : "") }, value), el("div", { class: "stat-sub", text: sub }),
      frac == null ? null : el("div", { class: "stat-meter" }, [el("span", { style: `width:${Math.round(frac * 100)}%` })])]);
    const strip = $("calcStats");
    strip.textContent = "";
    strip.append(
      stat("System", [L.SYSTEMS[state.system].name], PRESETS[$("presetSelect").value] ? `Example: ${$("presetSelect").selectedOptions[0].textContent}` : `${nPh} of ${L.SYSTEMS[state.system].phases.length} phases entered`, null, null, true),
      stat("Evaluated", [String(nOk), el("small", { text: ` / ${eqs.length}` })], (() => { const f = lastRows.find((x) => !x.note && x.txt !== "—"); return f ? `e.g. ${f.e.name}: ${f.txt}` : "equations with a valid result"; })(), eqs.length ? nOk / eqs.length : 0, "var(--accent)"),
      stat("Calibration domain", nDom ? [String(nIn), el("small", { text: ` / ${nDom}` })] : ["not checkable"],nDom ? `equations inside their calibration data or stated range${nOk > nDom ? `; ${nOk - nDom} ${nOk - nDom === 1 ? "has" : "have"} no calibration data to check` : ""}` : "no calibration data for these equations, so none could be checked", nDom ? nIn / nDom : null, "var(--ok)"),
      stat("Equilibrium tests", list.length ? [String(nPass), el("small", { text: ` / ${list.length}` })] : ["—"], list.length ? "tests passed" : "no applicable pair", list.length ? nPass / list.length : null, list.length && nPass < list.length ? "var(--warn)" : "var(--ok)"));

    const comp = $("componentSummary");
    comp.textContent = "";
    if (s) {
      const parts = [];
      if (s.Grt) parts.push(`Grt: Alm ${fmt(s.Grt.XAlm, 3)}, Prp ${fmt(s.Grt.XPrp, 3)}, Grs ${fmt(s.Grt.XGrs, 3)}, Sps ${fmt(s.Grt.XSps, 3)}`);
      if (s.Bt) parts.push(`Bt: X_Mg ${fmt(s.Bt.XMg, 3)}, Ti ${fmt(s.Bt.cat.Ti, 3)} apfu (22 O)`);
      if (s.Ms) parts.push(`Ms (11 O): Si ${fmt(s.Ms.cat.Si, 3)}, Al ${fmt(s.Ms.cat.Al, 3)}, Ti ${fmt(s.Ms.cat.Ti, 3)}`);
      if (s.Chl) parts.push(`Chl (14 O, all Fe as Fe2+): Si ${fmt(s.Chl.cat.Si, 3)}, Al_IV ${fmt(s.Chl.Al_IV, 3)}, Al_VI ${fmt(s.Chl.Al_VI, 3)}, vacancies ${fmt(s.Chl.vac, 3)}, X_Mg ${fmt(s.Chl.XMg, 3)}`);
      if (s.Crd) parts.push(`Crd (18 O, all Fe as Fe2+): Si ${fmt(s.Crd.cat.Si, 3)}, Al ${fmt(s.Crd.cat.Al, 3)}, X_Mg ${fmt(s.Crd.XMg, 3)}`);
      if (s.Cal) parts.push(`Cal: MgCO₃ ${fmt(100 * s.Cal.XMg, 1)}, FeCO₃ ${fmt(100 * s.Cal.XFe, 1)} mol%`);
      if (s.Cpx) parts.push(`Cpx (6 O): Ca ${fmt(s.Cpx.cat.Ca, 3)}, Na ${fmt(s.Cpx.cat.Na, 3)}, Al_VI ${fmt(s.Cpx.cat.Al_VI, 3)}, Fe3+ (Lindsley) ${fmt(s.Cpx.Fe3_Lindsley, 3)}`);
      if (s.Opx) parts.push(`Opx (6 O): Ca ${fmt(s.Opx.cat.Ca, 3)}, Al ${fmt(s.Opx.cat.Al, 3)}, Mg/(Mg+Fe) ${fmt(s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe), 3)}`);
      if (s.Pl) parts.push(`Pl: An ${fmt(s.Pl.An, 3)}, Ab ${fmt(s.Pl.Ab, 3)}`);
      if (s.Kfs) parts.push(`Kfs: Or ${fmt(s.Kfs.Or, 3)}, Ab ${fmt(s.Kfs.Ab, 3)}, An ${fmt(s.Kfs.An, 3)}`);
      if (s.Amp) parts.push(`Amp (23 O): Si ${fmt(s.Amp.c23.Si, 2)}, Al ${fmt(s.Amp.c23.Al, 2)}, Mg# ${fmt(s.Amp.MgNo, 3)}`);
      if (s.Ol) parts.push(`Ol: Fo ${fmt(s.Ol.Fo, 3)}`);
      if (s.Ilm) parts.push(`Ilm: ilmenite share ${fmt(s.Ilm.XIlm, 3)}, Fe3+ ${fmt(s.Ilm.Fe3, 3)} apfu (3 O)`);
      if (s.Sp && s.Ilm) parts.push(`Sp: Ti (ulvöspinel share) ${fmt(s.Sp.XUsp, 3)}, Fe3+ ${fmt(s.Sp.Fe3, 3)} apfu (4 O)`);
      else if (s.Sp && !s.Ol) parts.push(`Sp: Ti ${fmt(s.Sp.XUsp, 3)}, Fe3+ ${fmt(s.Sp.Fe3, 3)} apfu (4 O)`);
      else if (s.Sp) parts.push(`Sp: Cr# ${fmt(s.Sp.CrNo, 3)}, Fe3+/ΣR3+ ${fmt(s.Sp.XFe3, 3)}`);
      if (s.Liq) parts.push(`Liq: Mg# ${fmt(s.Liq.MgNo, 3)}, M ${fmt((s.Liq.cf.Na + s.Liq.cf.K + 2 * s.Liq.cf.Ca) / (s.Liq.cf.Al * s.Liq.cf.Si), 2)}`);
      const box = el("div", { class: "comp-list" });
      for (const p of parts) { const i = p.indexOf(": "); box.appendChild(el("div", { class: "comp-chip" }, [el("span", { class: "phase-abbr", text: p.slice(0, i) }), p.slice(i + 2)])); }
      comp.appendChild(box);
    }
    refreshPtSelects();
  }

  // ------------------------------------------------------------------ P–T solver
  const ensChoice = {}; // systems the user ticked or unticked by hand
  function refreshPtSelects() {
    const list = $("ensSystems"); list.textContent = "";
    for (const [k, sys] of Object.entries(L.SYSTEMS)) {
      const n = L.EQUATIONS.filter((x) => x.system === k && (x.kind === "T" || x.kind === "P") && eqAvailable(x)).length; if (!n) continue;
      const box = el("input", { type: "checkbox", value: k }); box.checked = ensChoice[k] ?? k !== "liq_only";
      box.addEventListener("change", () => { ensChoice[k] = box.checked; });
      list.appendChild(el("label", { class: "checkbox-inline" }, [box, `${subOx(sys.name)} (${n})`]));
    }
    if (!list.firstChild) list.appendChild(el("p", { class: "form-hint", text: "Enter analyses in the Calculator to see the systems you can use." }));
    let p = null; try { p = prepared(); } catch (e) { /* incomplete analysis: no marks */ }
    for (const [id, kind] of [["ptThermo", "T"], ["ptBaro", "P"]]) {
      const sel = $(id), keep = sel.value;
      sel.textContent = "";
      const groups = new Map();
      for (const e of L.EQUATIONS.filter((x) => x.kind === kind && eqAvailable(x))) {
        if (!groups.has(e.system)) groups.set(e.system, sel.appendChild(el("optgroup", { label: L.SYSTEMS[e.system].name })));
        const w = p && L.limitWarning(e.id, p); groups.get(e.system).appendChild(el("option", { value: e.id, text: `${w ? "⚠ " : ""}${e.name} (${e.see})`, ...(w && { title: w }) }));
      }
      if ([...sel.options].some((o) => o.value === keep)) sel.value = keep; else ptAuto = true;
      if (!sel.options.length) sel.appendChild(el("option", { value: "", text: `No ${kind === "T" ? "thermometer" : "barometer"} for the minerals entered` }));
    }
    $("ptAutoHint").hidden = true;
  }
  let ptAuto = true; // false once the user, an example or a link has chosen the pair
  /** Without a chosen pair, select the best-ranked one: the same pair as the Advisor and the batch table. */
  function autoPair() {
    if (!ptAuto) return null;
    let r = {}, top;
    try { r = L.recommendModels(withOpt(state.sample), { ...condNow(), eqOpt: state.opt, Pmin: readNum("ptPmin") ?? 0, Pmax: readNum("ptPmax") ?? 70, topOnly: true }); top = r.pairs[0]; } catch (e) { /* incomplete analysis */ }
    const t = top || (r.pairs && r.thermometers[0] && r.barometers[0] && { T: r.thermometers[0].id, P: r.barometers[0].id }); // no crossing: the two best single equations
    if (t) { $("ptThermo").value = t.T; $("ptBaro").value = t.P; }
    $("ptAutoHint").hidden = !top;
    return r.missing || null;
  }

  let lastPt = null;
  function runPt() {
    const missing = autoPair();
    const tId = $("ptThermo").value, pId = $("ptBaro").value;
    const box = $("ptSummary");
    box.textContent = "";
    if (ptAuto && /^P_Wu2020/.test(pId) && !state.sample.Al2SiO5) { lastPt = null; box.appendChild(el("p", { class: "alert-box alert-warning", text: `No pressure yet: ${L.limitWarning(pId, prepared())}.` })); drawPt(); return; }
    if (!tId || !pId) { box.appendChild(el("p", { text: tId || pId ? `The minerals entered give a ${tId ? "temperature but no pressure" : "pressure but no temperature"}. Read it in the Calculator at the ${tId ? "pressure" : "temperature"} you know from other evidence, or tick your minerals in the Advisor there to see which further mineral would give the ${tId ? "pressure" : "temperature"}.` : "Enter the phases required by at least one thermometer and one barometer in the Calculator tab." })); return; }
    if (missing) { lastPt = null; box.appendChild(el("p", { class: "alert-box alert-warning", text: `No automatic solution: ${missing}. ${/^no barometer/.test(missing) ? "Enter the pressure in the Calculator and read the thermometers there, or choose a pair above." : "Choose a pair above to solve anyway."}` })); drawPt(); return; }
    const opt = { Pmin: readNum("ptPmin") ?? 0, Pmax: readNum("ptPmax") ?? 70, eqOpt: JSON.parse(JSON.stringify(state.opt)) }; // a copy: the curves keep the options of the solution
    let det;
    const prep = prepared();
    try {
      det = L.solvePT(tId, pId, prep, opt);
      if (!det.converged && opt.Pmin <= 0) { const b = L.solvePT(tId, pId, prep, { ...opt, Pmin: opt.Pmin - 5, Pmax: opt.Pmin }); if (b.converged) det.reason += `. The curves cross at ${fmt(b.roots[b.roots.length - 1].P_kbar, 1)} kbar: within the error of the barometer, the sample may have formed close to the surface`; }
    } catch (e) { det = { converged: false, reason: e.message }; }
    const sampleWithOpt = withOpt(state.sample);
    const mc = det.converged ? L.monteCarloPT(tId, pId, sampleWithOpt, Object.assign({}, opt, {
      N: mcN(), ...mcErr(),
      calibration: $("mcCal").checked })) : null;
    lastPt = det.converged ? { tId, pId, det, mc, opt, sig: sig(), prep } : null; $("ptStale").hidden = true;
    const row = (k, v) => box.appendChild(el("div", { class: "conv-item" }, [el("span", { class: "conv-lbl", text: k }), el("span", { class: "conv-val", text: v })]));
    if (!det.converged) { row("Status", `No solution: ${det.reason}`); drawPt(); return; }
    const eT = L.EQ[tId], eP = L.EQ[pId];
    const kpi = (cls, label, v, d, unit, sub) => {
      const strong = el("strong", { text: `${fmt(v, d)} ${unit}` });
      return el("div", { class: "kpi " + cls }, [el("span", { text: label }), strong, el("small", { text: sub })]);
    };
    const hasMc = mc && mc.T_C;
    box.appendChild(el("div", { class: "kpi-row" }, [
      kpi("kpi-T", "Temperature", det.T_K - 273.15, 1, "°C", hasMc ? `± ${fmt(mc.T_C.sd)} °C (1σ ${$("mcCal").checked ? "total" : "analytical only"})` : eT.name),
      kpi("kpi-P", "Pressure", det.P_kbar, 2, "kbar", hasMc ? `± ${fmt(mc.P_kbar.sd, 2)} kbar (1σ ${$("mcCal").checked ? "total" : "analytical only"})` : eP.name)]));
    row("Deterministic T", `${fmt(det.T_K - 273.15)} °C`);
    row("Deterministic P", `${fmt(det.P_kbar, 2)} kbar`);
    if (det.roots.length > 1) row("⚠ Several intersections", `${det.roots.map((r) => `${fmt(r.T_K - 273.15)} °C, ${fmt(r.P_kbar, 2)} kbar`).join("; ")} — the lowest-pressure one is used; narrow P min and P max to choose another`);
    row("Depth", depthText(det.P_kbar)); box.lastChild.lastChild.id = "ptDepth";
    if (mc && mc.T_C) {
      row("Monte Carlo T (median, 16–84 %)", `${fmt(mc.T_C.median)} °C (${fmt(mc.T_C.p16)}–${fmt(mc.T_C.p84)})`);
      row("Monte Carlo P (median, 16–84 %)", `${fmt(mc.P_kbar.median, 2)} kbar (${fmt(mc.P_kbar.p16, 2)}–${fmt(mc.P_kbar.p84, 2)})`);
      row("σ_T, σ_P, ρ(T,P)", `${fmt(mc.T_C.sd)} °C, ${fmt(mc.P_kbar.sd, 2)} kbar, ${fmt(mc.rho, 3)}`);
      if (mc.below > 0.05 * mc.points.length) row("⚠ Close to the surface", `${fmt((100 * mc.below) / mc.points.length, 0)} % of the draws give a pressure below 0 kbar, so the pressure cannot be told from zero; report it as an upper limit, P < ${fmt(Math.max(0, mc.P_kbar.p95), 1)} kbar (95 % of the draws)`);
      row("Draws solved", `${mc.points.length} / ${mc.N}${mc.failed ? ` (${mc.failed} without intersection)` : ""}`);
    }
    row($("mcCal").checked ? "Errors of the equations (included above)" : "Errors of the equations (not included above)", `T ${L.errText(eT, L.prepare(sampleWithOpt), state.opt)}; P ${L.errText(eP, L.prepare(sampleWithOpt), state.opt)}`);
    if (mc && mc.T_C) row("Which ± to report", $("mcCal").checked ? "the σ above: it combines analytical and calibration error" : "switch on “Also propagate calibration error” and report that σ; the σ above is analytical error only");
    const dry = L.waterEffect(tId, pId, sampleWithOpt, det, opt);
    if (dry) {
      row("⚠ Melt H₂O not entered", `${dry.text}. ${dry.h2o == null && !state.sample.Liq ? "In 785 experiments with clinopyroxene, reading it without H₂O made T 106 °C too high on average." : dry.h2o == null ? "In 929 experiments with at least 2 wt% H₂O, leaving it out made T of the recommended pair 60 °C too high on average." : "In 595 experiments with a known H₂O content this estimate lowered the error of T (RMSE) of the recommended pair from 94 to 49 °C; it needs plagioclase that grew from this melt."} ${state.sample.Liq ? "If the melt was dry, enter 0" : "Enter the H₂O of the melt the clinopyroxene grew from (Calculator, system Clinopyroxene-only), or 0 if it was dry"}`);
      if (dry.h2o != null) {
        const use = el("button", { type: "button", id: "useH2O", class: "btn btn-secondary btn-sm", text: `Use ${dry.h2o} ± 1.3 wt% H₂O and solve again` });
        use.addEventListener("click", () => { state.sample.Liq.H2O = dry.h2o; $("mcH2O").value = "1.3"; $("presetSelect").value = ""; ptAuto = false; renderPhaseInputs(); $("ptThermo").value = tId; $("ptBaro").value = pId; runPt(); toast(`Melt H₂O set to ${dry.h2o} wt% (Calculator) and its 1σ to 1.3 wt% (Monte Carlo)`); });
        box.appendChild(use);
      }
    }
    try { const ens = L.ensemblePT(sampleWithOpt, opt), m = ens.summaryInDomain, far = L.farFromEnsemble(tId, pId, det.T_K - 273.15, det.P_kbar, ens);
      if (m && m.n > 2) row("For comparison: ensemble within known limits", `${fmt(m.T_C.median)} °C, ${fmt(m.P_kbar.median, 2)} kbar (weighted median of ${m.n} pairs)${ens.error ? `; ± ${ens.error.T_C} °C, ± ${ens.error.P_kbar} kbar (1σ, tested on ${ens.error.runs} experiments)` : ""}`);
      const split = L.recommendModels(sampleWithOpt, { ...opt, topOnly: true }).disagree; if (split) row("⚠ The best pairs do not agree", `${split.replace(/^the best pairs do not agree: /, "")}. ${DISAGREE}`);
      if (far) row("⚠ Far from the other equations", `${far}. In experiments on magmas such pairs had more than twice the error of the others (RMSE 205 against 86 °C and 8.0 against 3.0 kbar): press Run model ensemble and compare the equations`); } catch (e) { /* no ensemble for this sample */ }
    row("The real error can be larger", (L.testedOf(eT) || L.testedOf(eP)) && L.unlikeTested(L.prepare(state.sample)) || (L.testedOf(eT) && L.testedOf(eP) ? "measured errors come from experiments on magmas, mostly hydrous, at up to 20 kbar; other compositions and higher pressures can give larger errors" : "published errors come from the data chosen by each equation's authors; for other samples, above all for pressure, the real error is often larger"));
    const pw = L.polymorphWarning(pId, det.T_K, det.P_kbar);
    const seen = L.mineralCheck(state.sample.Al2SiO5, det.T_K, det.P_kbar, pId);
    if (seen) row(`${seen.far ? "⚠ " : ""}Al₂SiO₅ mineral of the rock`, seen.text);
    if (pw && !(seen && !seen.ok) && eP.system !== "gasp") row("⚠ Al₂SiO₅ polymorph", `${pw}; T or P is off, or the mineral outlived a change of conditions`);
    if (eP.system === "gasp") {
      const gA = state.opt.gammaAn || L.gammaAn(prep.Pl, det.T_K, det.P_kbar), gG = state.opt.gammaGrs || 1, ideal = gA === 1 && gG === 1, at = (k, g) => L.evaluate(pId, prep, { T_K: det.T_K, opt: { ...state.opt, gammaAn: gA, [k]: 1.1 * g } }) - det.P_kbar;
      if (pw && !(seen && !seen.ok)) row("⚠ Al₂SiO₅ polymorph", `${pw}; choose the other GASP equation, or check the thermometer`);
      row(`${ideal ? "⚠ " : ""}Activities (GASP)`, `${ideal ? "ideal mixing (both γ = 1), which gives pressures about 1–2 kbar too high in natural metapelites; clear γ An in the Calculator, GASP system, to calculate it. " : `γ An ${fmt(gA, 2)} (${state.opt.gammaAn ? "entered" : "Fuhrman & Lindsley, 1988"}), γ Grs ${fmt(gG, 2)}. `}At this temperature, 10 % more γ An changes P by ${fmt(at("gammaAn", gA), 2)} kbar and 10 % more γ Grs by +${fmt(at("gammaGrs", gG), 2)} kbar`);
    }
    try {
      const g = L.intersectionGeometry(tId, pId, prepared(), det, opt);
      row("Intersection", `${g.condition}: curves cross at ${fmt(g.angle, 0)}° (T and P scaled by the two SEEs)${g.condition === "well-conditioned" ? "" : " — small errors move the solution a long way"}`);
      if (L.pairErrorText(g)) row(`${g.grows ? "⚠ " : ""}Expected error of this pair`, `${L.pairErrorText(g)} (1σ), from the errors of the two equations and the way their curves cross${g.grows ? "; each equation alone has a much smaller error" : ""}. Errors of the analyses come on top: run the Monte Carlo`);
    } catch (e) { /* slopes undefined at the edge of an equation's range */ }
    for (const e of [eT, eP]) { const a = L.applicability(e.id, state.sample); if (a) row(`Calibration domain, ${e.name}`, `${a.status} (D² = ${a.d2.toFixed(1)}; 99th pct. ${a.p99.toFixed(1)})${a.status === "inside" ? "" : `; most unusual: ${mainOxide(a)}`}`); const w = L.limitWarning(e.id, prep, det.P_kbar, det.T_K) || (!a && L.outsideLimits(e.id, state.sample, prep, e.kind === "T" ? det.T_K : det.P_kbar)); if (w) row(`Stated limit, ${e.name}`, "⚠ " + w); }
    const inPair = new Set([eT, eP].flatMap((e) => L.SYSTEMS[e.system].phases)), only = Object.fromEntries(Object.entries(state.sample).filter(([ph]) => inPair.has(ph)));
    for (const t of L.equilibriumTests(L.prepare(withOpt(only)), { T_K: det.T_K, P_kbar: det.P_kbar })) if (!t.pass) row(`Equilibrium test, ${t.name}`, `⚠ fails at this P and T: ${fmt(t.value, 3)} (accepted ${t.lo}${t.lo < 0 ? " to " : "–"}${t.hi})`);
    animatePt();
  }

  let lastEns = null;
  const ensExclude = new Set(); // equations the user left out of the ensemble
  function runEnsemble() {
    const box = $("ensSummary");
    box.textContent = "";
    const systems = [...$("ensSystems").querySelectorAll("input:checked")].map((i) => i.value);
    if (!systems.length) { box.appendChild(el("p", { class: "form-hint", text: "Tick at least one system. If none is listed, enter analyses in the Calculator first." })); return; }
    const res = L.ensemblePT(withOpt(state.sample), { systems, exclude: [...ensExclude], restricted: $("ensRestricted").checked, Pmin: readNum("ptPmin") ?? 0, Pmax: readNum("ptPmax") ?? 70, eqOpt: state.opt });
    lastEns = res; res.sig = sig();
    const row = (k, v) => box.appendChild(el("div", { class: "conv-item" }, [el("span", { class: "conv-lbl", text: k }), el("span", { class: "conv-val", text: v })]));
    row("Pairs solved", `${res.nSolved} of ${res.pairs.length}`);
    if (res.summary) {
      row("All pairs: T (weighted median, 16–84 %)", `${fmt(res.summary.T_C.median)} °C (${fmt(res.summary.T_C.p16)}–${fmt(res.summary.T_C.p84)}), σ ${fmt(res.summary.T_C.sd)}`);
      row("All pairs: P (weighted median, 16–84 %)", `${fmt(res.summary.P_kbar.median, 2)} kbar (${fmt(res.summary.P_kbar.p16, 2)}–${fmt(res.summary.P_kbar.p84, 2)}), σ ${fmt(res.summary.P_kbar.sd, 2)}`);
    }
    if (res.summaryInDomain) {
      row(`Pairs within known limits (n = ${res.summaryInDomain.n}): T`, `${fmt(res.summaryInDomain.T_C.median)} °C, σ ${fmt(res.summaryInDomain.T_C.sd)}`);
      row("Pairs within known limits: P", `${fmt(res.summaryInDomain.P_kbar.median, 2)} kbar, σ ${fmt(res.summaryInDomain.P_kbar.sd, 2)}`);
    }
    if (res.error) { row("Error of the median within known limits", L.ensembleErrorText(res)); box.lastChild.id = "ensError"; }
    if (res.summary) box.appendChild(el("p", { class: "form-hint", text: "Each pair counts according to the errors of its two equations: weight 1/(σT·σP)². The weight of each equation is listed below. The range and σ show how far the equations differ, not the error: on 697 experiments on magmas the 16–84 % range held the true value in about half of the cases." + (res.error ? " On 515 experiments the weighted median was slightly better than the recommended pair (RMSE 35 against 41 °C, 2.6 against 2.9 kbar)." : "") }));
    const warn = (c, what, u, d) => { if (c) box.appendChild(el("p", { class: "ens-warning", text: `⚠ The ${what} do not agree: ${L.EQ[c.low.id].name} gives ${fmt(c.low.median, d)} ${u} and ${L.EQ[c.high.id].name} ${fmt(c.high.median, d)} ${u}, more than three times their combined error. The median above mixes them and may describe neither. Untick equations not made for your rock type and run again.` })); };
    if (res.unlike) box.appendChild(el("p", { class: "ens-warning", text: `⚠ Do not rely on the ensemble for this melt: ${res.unlike}. The weights come from other compositions; in 23 experiments on such lunar melts the ensemble temperature had an error (RMSE) of 182 °C, the recommended pair 83 °C.` }));
    warn(res.conflictP, "barometers", "kbar", 1); warn(res.conflictT, "thermometers", "°C", 0);
    for (const [title, list, kind, u, d] of [["Barometers", res.barometers, "P", "kbar", 1], ["Thermometers", res.thermometers, "T", "°C", 0]]) {
      const left = [...ensExclude].filter((id) => L.EQ[id].kind === kind && systems.includes(L.EQ[id].system) && eqAvailable(L.EQ[id]));
      if (!list.length && !left.length) continue;
      const body = el("tbody");
      for (const x of [...list, ...left.map((id) => ({ id }))]) {
        const cb = el("input", { type: "checkbox", "aria-label": `Use ${L.EQ[x.id].name}` }); cb.checked = !ensExclude.has(x.id);
        cb.addEventListener("change", () => { if (cb.checked) ensExclude.delete(x.id); else ensExclude.add(x.id); });
        body.appendChild(el("tr", {}, [el("td", {}, [el("label", { class: "checkbox-inline", title: L.EQ[x.id].range }, [cb, L.EQ[x.id].name])]), el("td", { text: x.n ? `${fmt(x.median, d)} ${u}` : "left out" }), el("td", { text: x.n ? `${x.nIn} of ${x.n}` : "" }), el("td", { text: x.n ? `${fmt(100 * x.weight, 0)} %` : "" })]));
      }
      box.appendChild(el("details", { class: "ens-detail", ...(kind === "P" ? { open: "" } : {}) }, [el("summary", { text: `${title} used (${list.length})` }),
        el("table", { class: "data-table compact-table" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Equation" }), el("th", { text: "Median" }), el("th", { text: "Within limits" }), el("th", { text: "Weight" })])]), body])]));
    }
    animatePt();
  }

  // Redraw the diagram with curves and points revealed progressively.
  let animId = 0;
  function animatePt() {
    const id = ++animId;
    if (REDUCED) { drawPt(1); return; }
    const t0 = performance.now();
    const step = (t) => {
      if (id !== animId) return; // a newer animation started
      const k = Math.min(1, Math.max(0, (t - t0) / 900)); // a frame can carry a time before t0
      drawPt(1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const PT_SCALE = 2; // canvas is 1400×1040 device pixels for a 700×520 drawing: crisp on HiDPI and in exported PNGs
  let ptAxes = null; // plot geometry of the last drawing, for the pointer read-out
  function drawPt(k = 1, target, light) {
    const cv = $("ptCanvas"), ctx = target || cv.getContext("2d"), W = cv.width / PT_SCALE, H = cv.height / PT_SCALE;
    ctx.setTransform(PT_SCALE, 0, 0, PT_SCALE, 0, 0);
    const dark = !light && isDark();
    ptAxes = null;
    const C = dark
      ? { bg: "#1c1c1a", plot: "#20201e", fg: "#ecebe7", mute: "#9a9891", grid: "#333330", T: "#f08a4b", P: "#7aa2f7", mc: "rgba(190,188,180,0.32)", ell: "#ecebe7" }
      : { bg: "#ffffff", plot: "#faf9f7", fg: "#1d1c1a", mute: "#6b6963", grid: "#e3e1db", T: "#c2410c", P: "#1d4ed8", mc: "rgba(90,88,82,0.24)", ell: "#1d1c1a" };
    const NN_COL = "#db2777", FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
    const zf = target ? 1 : Math.min(1.8, Math.max(1, 560 / (cv.clientWidth || 700))); // larger text on narrow screens; exports stay at 1
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const sol = !!(lastPt && lastPt.det.converged), bp = $("ptBatch").checked ? batchPts.filter((q) => q.ok) : [];
    if (!sol && !bp.length) {
      ctx.fillStyle = C.mute; ctx.textAlign = "center"; ctx.font = `500 ${15 * zf}px ${FONT}`;
      ctx.fillText(lastPt ? "No intersection found for this pair" : "Solve P–T to draw the diagram", W / 2, H / 2 - 4);
      ctx.font = `${12 * zf}px ${FONT}`; ctx.fillText("Curves, Monte Carlo cloud and ensemble pairs appear here", W / 2, H / 2 + 18);
      ctx.textAlign = "left"; return;
    }
    const { tId, pId, det, mc, opt } = sol ? lastPt : { det: {}, opt: { Pmin: 0, Pmax: 70 } };
    const s = sol && lastPt.prep; // the sample that was solved, so the curves always match the stated solution
    const Tc = det.T_K - 273.15, Pc = det.P_kbar;
    const sdT = mc && mc.T_C ? mc.T_C.sd : 20, sdP = mc && mc.P_kbar ? mc.P_kbar.sd : 1;
    let x0 = sol ? Tc - Math.max(150, 5 * sdT) : Infinity, x1 = sol ? Tc + Math.max(150, 5 * sdT) : -Infinity;
    let y0 = sol ? Math.max(opt.Pmin, Pc - Math.max(5, 5 * sdP)) : Infinity, y1 = sol ? Math.min(opt.Pmax, Pc + Math.max(5, 5 * sdP)) : -Infinity;
    if (bp.length) { // widen the frame to include every batch sample and its 2σ ellipse
      const ts = bp.map((q) => q.T_C), ps = bp.map((q) => q.P_kbar), eT = Math.max(...bp.map((q) => 2 * q.sdT || 0)), eP = Math.max(...bp.map((q) => 2 * q.sdP || 0));
      x0 = Math.min(x0, Math.min(...ts) - Math.max(40, eT)); x1 = Math.max(x1, Math.max(...ts) + Math.max(40, eT));
      y0 = Math.max(0, Math.min(y0, Math.min(...ps) - Math.max(1, eP))); y1 = Math.max(y1, Math.max(...ps) + Math.max(1, eP));
    }
    let nn = sol && $("ptMl").checked && lastPt.sig === sig() ? mlEstimate() : null; if (nn && nn.tooDeep) nn = null;
    if (nn) { // widen the frame to the network estimate and its 68 % interval
      x0 = Math.min(x0, nn.T_C - 1.2 * nn.T68); x1 = Math.max(x1, nn.T_C + 1.2 * nn.T68);
      y0 = Math.max(0, Math.min(y0, nn.P_kbar - 1.2 * nn.P68)); y1 = Math.max(y1, nn.P_kbar + 1.2 * nn.P68);
    }
    const m = { l: 68 * zf, r: 22, t: 22, b: 58 * zf };
    const X = (t) => m.l + ((t - x0) / (x1 - x0)) * (W - m.l - m.r), Y = (p) => H - m.b - ((p - y0) / (y1 - y0)) * (H - m.t - m.b);
    ptAxes = { x0, x1, y0, y1, m, W, H };
    ctx.fillStyle = C.plot; ctx.fillRect(m.l, m.t, W - m.l - m.r, H - m.t - m.b);
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.mute; ctx.font = `${13 * zf}px ${FONT}`; ctx.lineWidth = 1;
    const ticks = (a, b) => { // round values (1, 2 or 5 × 10ⁿ apart), about five per axis
      const raw = (b - a) / 5, e = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].find((k) => k * e >= raw * 0.8) * e, d = Math.max(0, -Math.floor(Math.log10(st) + 1e-9)), out = [];
      for (let k = Math.ceil(a / st - 1e-9); k * st <= b + 1e-9 * st; k++) out.push([k * st, (k * st).toFixed(d)]);
      return out;
    };
    ctx.textAlign = "center";
    for (const [t, lab] of ticks(x0, x1)) { ctx.beginPath(); ctx.moveTo(X(t), m.t); ctx.lineTo(X(t), H - m.b); ctx.stroke(); ctx.fillText(lab, X(t), H - m.b + 17 * zf); }
    ctx.textAlign = "right";
    for (const [p, lab] of ticks(y0, y1)) { ctx.beginPath(); ctx.moveTo(m.l, Y(p)); ctx.lineTo(W - m.r, Y(p)); ctx.stroke(); ctx.fillText(lab, m.l - 8, Y(p) + 4); }
    ctx.fillStyle = C.fg; ctx.font = `600 ${14 * zf}px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText("Temperature (°C)", m.l + (W - m.l - m.r) / 2, H - 14);
    ctx.save(); ctx.translate(16, m.t + (H - m.t - m.b) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText("Pressure (kbar)", 0, 0); ctx.restore();
    ctx.textAlign = "left";

    ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, W - m.l - m.r, H - m.t - m.b); ctx.clip();
    const curve = (pts, color) => { ctx.strokeStyle = color; ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.beginPath(); let st = false;
      for (const [t, p] of pts) { if (!Number.isFinite(t) || !Number.isFinite(p)) { st = false; continue; } st ? ctx.lineTo(X(t), Y(p)) : ctx.moveTo(X(t), Y(p)); st = true; } ctx.stroke(); };
    if ($("ptGeotherms").checked) { // reference gradients from a 0 °C surface, for the chosen depth model
      const zs = Array.from({ length: 401 }, (_, i) => (y1 * i) / 400).map((p) => [depthOf(p), p]);
      ctx.font = `${11 * zf}px ${FONT}`; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      for (const G of [10, 20, 35]) {
        const line = zs.map(([z, p]) => [G * z, p]), [tA, pA] = line.find(([t, p]) => t >= x0 && p >= y0) || [Infinity, 0]; // label at the lower-left end, clear of the legend box (top right)
        ctx.strokeStyle = C.mute; ctx.beginPath(); line.forEach(([t, p], i) => (i ? ctx.lineTo(X(t), Y(p)) : ctx.moveTo(X(t), Y(p)))); ctx.stroke();
        if (tA < x1 && pA < y1) { const lb = `${G} °C/km`, right = X(tA) + 6 + ctx.measureText(lb).width > X(x1) - 4; ctx.fillStyle = C.mute; ctx.textAlign = right ? "right" : "left"; ctx.fillText(lb, right ? X(tA) - 6 : X(tA) + 6, Y(pA) - 6); ctx.textAlign = "left"; }
      }
      ctx.setLineDash([]);
    }
    if ($("ptHC").checked && window.LithoPT_GEOTHERMS) { // Hasterok & Chapman (2011) conductive geotherms, authors' P–T values
      const col = "#8b5cf6"; ctx.font = `${11 * zf}px ${FONT}`; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([5, 3]);
      for (const q of [40, 50, 60, 70, 80, 90]) {
        const pts = window.LithoPT_GEOTHERMS[q].map(([p, t]) => [t, p]);
        ctx.beginPath(); pts.forEach(([t, p], i) => (i ? ctx.lineTo(X(t), Y(p)) : ctx.moveTo(X(t), Y(p)))); ctx.stroke();
        const lab = pts.find(([t, p]) => t >= x0 && t <= x1 && p >= y0 && p <= y1); // first visible point, on the shallow side
        if (lab) ctx.fillText(`${q} mW/m²`, X(lab[0]) + 4, Y(lab[1]) + 12);
      }
      ctx.setLineDash([]);
    }
    if ($("ptPhase").checked) { // reference phase boundaries: Bose & Ganguly (1995) eq. 1; Pattison (1992) triple point and slopes
      const lo = Math.min(x0, 550), hi = Math.max(x1, 550);
      const lines = [
        ["Qtz/Coe", lo, hi, (t) => 21.945 + 0.006901 * (t + 273.15)],
        ["Ky/And", lo, 550, (t) => 4.5 + 0.0115 * (t - 550)],
        ["Ky/Sil", 550, hi, (t) => 4.5 + 0.0207 * (t - 550)],
        ["And/Sil", 550, hi, (t) => 4.5 - 0.016 * (t - 550)],
        ["Gr/Dia", Math.max(lo, 25), Math.min(hi, 1727), grDia]];
      ctx.font = `${11 * zf}px ${FONT}`; ctx.lineWidth = 1.3; ctx.setLineDash([7, 4]); ctx.strokeStyle = ctx.fillStyle = "#0e7490";
      for (const [lbl, a, b, f] of lines) {
        ctx.beginPath(); for (let i = 0; i <= 60; i++) { const t = a + ((b - a) * i) / 60; i ? ctx.lineTo(X(t), Y(f(t))) : ctx.moveTo(X(t), Y(f(t))); } ctx.stroke();
        const tl = Math.min(b, x1) - (x1 - x0) * 0.03; // label near the right edge of the visible part
        if (tl > Math.max(a, x0) && f(tl) > y0 && f(tl) < y1) { ctx.textAlign = "right"; ctx.fillText(lbl, X(tl), Y(f(tl)) - 5); ctx.textAlign = "left"; }
      }
      ctx.setLineDash([]);
    }
    const n = 80, cond = { opt: opt.eqOpt }, nk = Math.max(1, Math.round(n * k));
    if (sol) {
    curve([...Array(nk + 1)].map((_, i) => { const p = y0 + ((y1 - y0) * i) / n; return [L.evaluate(tId, s, Object.assign({ P_kbar: p }, cond)) - 273.15, p]; }), C.T);
    curve([...Array(nk + 1)].map((_, i) => { const t = x0 + ((x1 - x0) * i) / n; return [t, L.evaluate(pId, s, Object.assign({ T_K: t + 273.15 }, cond))]; }), C.P);
    if (mc && mc.points) {
      ctx.fillStyle = C.mc;
      const np = Math.round(mc.points.length * k);
      for (let i = 0; i < np; i++) { const q = mc.points[i]; ctx.beginPath(); ctx.arc(X(q.T_K - 273.15), Y(q.P_kbar), 1.9, 0, 2 * Math.PI); ctx.fill(); }
      if (mc.T_C) { ctx.globalAlpha = k; for (const j of [1, 2]) drawEllipse(ctx, X, Y, mc, j, C.ell); ctx.globalAlpha = 1; }
    }
    if (lastEns && lastEns.sig === lastPt.sig) for (const q of lastEns.pairs) { // not the ensemble of another sample
      if (!q.converged || q.T_C < x0 || q.T_C > x1 || q.P_kbar < y0 || q.P_kbar > y1) continue;
      const cx = X(q.T_C), cy = Y(q.P_kbar), r = 5.5 * k;
      ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath();
      ctx.strokeStyle = "#d97706"; ctx.lineWidth = 1.3; ctx.stroke();
      if (q.inDomain) { ctx.fillStyle = "rgba(217,119,6,0.75)"; ctx.fill(); }
    }
    if (nn) { // network estimate: square with the 68 % intervals of T and P
      const cx = X(nn.T_C), cy = Y(Math.max(0, nn.P_kbar));
      ctx.strokeStyle = ctx.fillStyle = NN_COL; ctx.lineWidth = 1.6; ctx.beginPath();
      ctx.moveTo(X(nn.T_C - nn.T68), cy); ctx.lineTo(X(nn.T_C + nn.T68), cy); ctx.moveTo(cx, Y(Math.max(0, nn.P_kbar - nn.P68))); ctx.lineTo(cx, Y(nn.P_kbar + nn.P68)); ctx.stroke();
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
    }
    // solution marker with halo
    const sx = X(Tc), sy = Y(Pc), halo = 7 + 9 * k;
    ctx.fillStyle = "rgba(16,185,129,0.18)"; ctx.beginPath(); ctx.arc(sx, sy, halo, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#10b981"; ctx.strokeStyle = C.bg; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    if (bp.length) { // batch samples: 1σ ellipses, optional path in file order, numbered markers
      const BC = "#8b5cf6";
      ctx.globalAlpha = k;
      for (const q of bp) if (q.mc && q.mc.T_C) drawEllipse(ctx, X, Y, q.mc, 1, BC);
      if ($("ptBatchPath").checked && bp.length > 1) {
        ctx.strokeStyle = BC; ctx.lineWidth = 1.6; ctx.beginPath(); bp.forEach((q, i) => (i ? ctx.lineTo(X(q.T_C), Y(q.P_kbar)) : ctx.moveTo(X(q.T_C), Y(q.P_kbar)))); ctx.stroke();
        const a = bp[bp.length - 2], b = bp[bp.length - 1], ang = Math.atan2(Y(b.P_kbar) - Y(a.P_kbar), X(b.T_C) - X(a.T_C)), hx = X(b.T_C) - 9 * Math.cos(ang), hy = Y(b.P_kbar) - 9 * Math.sin(ang);
        ctx.fillStyle = BC; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 11 * Math.cos(ang - 0.4), hy - 11 * Math.sin(ang - 0.4)); ctx.lineTo(hx - 11 * Math.cos(ang + 0.4), hy - 11 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
      }
      ctx.font = `600 ${10 * zf}px ${FONT}`; ctx.textAlign = "center";
      bp.forEach((q) => { ctx.fillStyle = BC; ctx.strokeStyle = C.bg; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(q.T_C), Y(q.P_kbar), 8, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.fillText(String(q.n), X(q.T_C), Y(q.P_kbar) + 3.5); });
      ctx.textAlign = "left"; ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (!sol) return;

    // legend box (kept inside the canvas so exported PNGs are self-explanatory)
    ctx.font = `${13 * zf}px ${FONT}`;
    const items = [[C.T, L.EQ[tId].name], [C.P, L.EQ[pId].name], ["#10b981", `${fmt(Tc)} °C, ${fmt(Pc, 2)} kbar`]];
    if (nn) items.push([NN_COL, `Neural network${nn.only ? " (Cpx only)" : ""}, 68 %`]);
    const bw = Math.max(...items.map(([, t]) => ctx.measureText(t).width)) + 44, bh = items.length * 21 * zf + 12, bx = W - m.r - bw - 10, by = m.t + 10;
    ctx.fillStyle = dark ? "rgba(28,28,26,0.9)" : "rgba(255,255,255,0.92)"; ctx.strokeStyle = C.grid;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 8) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
    items.forEach(([c, t], i) => {
      const yy = by + 19 * zf + i * 21 * zf;
      ctx.fillStyle = c;
      if (i < 2) ctx.fillRect(bx + 10, yy - 5, 18, 3); else if (i === 3) ctx.fillRect(bx + 14, yy - 8.5, 10, 10); else { ctx.beginPath(); ctx.arc(bx + 19, yy - 3.5, 4.5, 0, 2 * Math.PI); ctx.fill(); }
      ctx.fillStyle = C.fg; ctx.fillText(t, bx + 36, yy);
    });
  }

  // Day (2012) Table 3, "Preferred" diamond–graphite transition: [T (K), P (kbar)], linearly interpolated
  const GR_DIA = [[298, 16.2], [400, 18.3], [500, 20.7], [600, 23.2], [700, 25.8], [800, 28.4], [900, 31.1], [1000, 33.9], [1100, 36.7], [1200, 39.5],
    [1300, 42.4], [1400, 45.2], [1500, 48.2], [1600, 51.2], [1700, 54.2], [1800, 57.2], [1900, 60.3], [2000, 63.5]];
  function grDia(tC) {
    const T = tC + 273.15, j = GR_DIA.findIndex(([t]) => t >= T), i = j < 0 ? GR_DIA.length - 1 : Math.max(1, j); // extrapolates the end segments
    const [t0, p0] = GR_DIA[i - 1], [t1, p1] = GR_DIA[i];
    return p0 + ((p1 - p0) * (T - t0)) / (t1 - t0);
  }
  function drawEllipse(ctx, X, Y, mc, k, color) {
    const a = mc.T_C.sd ** 2, c = mc.P_kbar.sd ** 2, b = mc.cov;
    const tr = (a + c) / 2, det = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const l1 = tr + det, l2 = Math.max(0, tr - det), ang = Math.atan2(l1 - a, b || 1e-12);
    ctx.strokeStyle = color; ctx.setLineDash(k === 1 ? [] : [5, 4]); ctx.lineWidth = 1.2; ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const th = (i / 72) * 2 * Math.PI, u = k * Math.sqrt(l1) * Math.cos(th), v = k * Math.sqrt(l2) * Math.sin(th);
      const t = mc.T_C.mean + u * Math.cos(ang) - v * Math.sin(ang), p = mc.P_kbar.mean + u * Math.sin(ang) + v * Math.cos(ang);
      i ? ctx.lineTo(X(t), Y(p)) : ctx.moveTo(X(t), Y(p));
    }
    ctx.stroke(); ctx.setLineDash([]);
  }

  // ------------------------------------------------------------------ structural formula
  function initFormula() {
    const sel = $("sfMineral");
    for (const k of Object.keys(L.MINERAL_BASIS)) sel.appendChild(el("option", { value: k, text: k === "Spinel" ? phaseName("Sp") : k }));
    const box = $("sfInputs"), vals = {};
    const grid = el("div", { class: "grid-2col compact-grid" });
    for (const o of L.MINERAL_OXIDES) {
      const inp = el("input", { type: "number", class: "text-input", step: "any", min: "0" });
      inp.addEventListener("input", () => { const v = readNum(inp.id) || 0; flagField(inp.id, v < 0 ? "Cannot be negative; 0 is used" : ""); vals[o] = Math.max(0, v); run(); });
      const lab = fieldLabel(o); inp.id = `sf_${o}`; lab.htmlFor = inp.id;
      grid.appendChild(el("div", { class: "form-group" }, [lab, inp]));
    }
    box.appendChild(grid);
    sel.addEventListener("change", run);
    const inputs = [...grid.querySelectorAll("input")], codeOf = (name) => Object.keys(PHASE_LABEL).find((k) => PHASE_LABEL[k] === name);
    $("sfFromCalc").addEventListener("click", () => {
      const ph = Object.keys(state.sample).find((k) => PHASE_LABEL[k] === sel.value && Object.values(state.sample[k]).some((v) => v > 0))
        || Object.keys(state.sample).find((k) => L.MINERAL_BASIS[PHASE_LABEL[k]] && Object.values(state.sample[k]).some((v) => v > 0));
      if (!ph) { toast("The calculator has no mineral analysis with a structural-formula basis"); return; }
      sel.value = PHASE_LABEL[ph];
      L.MINERAL_OXIDES.forEach((o, i) => { const v = state.sample[ph][o]; vals[o] = v || 0; inputs[i].value = v ? v : ""; });
      run(); toast(`${PHASE_LABEL[ph]} taken from the calculator`);
    });
    $("sfToCalc").addEventListener("click", () => {
      const ph = codeOf(sel.value);
      if (!ph || !state.sample[ph]) { toast(`The current system has no ${sel.value.toLowerCase()} input; choose a system that uses it first`); return; }
      for (const o of L.MINERAL_OXIDES) if (o in state.sample[ph] || vals[o]) state.sample[ph][o] = vals[o] || 0;
      $("presetSelect").value = ""; renderPhaseInputs(); goTab("tab-calc"); toast(`${sel.value} sent to the calculator`);
    });
    function run() {
      const body = $("sfBody"); body.textContent = "";
      try {
        const r = L.structuralFormula(sel.value, vals);
        $("sfBasis").textContent = `${r.basis.nOx} O${r.basis.nCat ? `, ${r.basis.nCat} cations` : ""}`;
        const keys = ["Si", "Ti", "Al", "Cr", "Fe3", "Fe2", "Mn", "Mg", "Ca", "Na", "K"];
        const max = Math.max(1e-9, ...keys.map((k) => r.cat[k] || 0));
        for (const k of keys.concat("sum")) {
          const bar = k === "sum" || !(r.cat[k] > 0) ? null : el("div", { class: "apfu-bar", style: `width:${(100 * r.cat[k]) / max}%` });
          body.appendChild(el("tr", {}, [el("td", { text: k === "sum" ? "Σ cations" : k.replace(/^Fe(\d)$/, "Fe$1+") }), el("td", { text: fmt(r.cat[k], 3) }), el("td", {}, [bar])]));
        }
        $("sfNote").textContent = `Fe3+ method: ${r.fe3Method}. Observed cation sum before normalisation: ${fmt(r.observedSum, 3)}.`;
      } catch (e) { $("sfNote").textContent = e.message; }
    }
  }

  // ------------------------------------------------------------------ batch
  let batchRows = [], batchSamples = [], batchPts = [];
  // Each sample uses the pair selected in the P–T tab when its phases allow it, otherwise its best-ranked pair; 200 Monte Carlo draws give the 1σ ellipse.
  async function plotBatch() {
    const list = $("ptBatchList"), btn = $("batchPlotBtn").querySelector("span"), label = "Plot on P–T diagram", step = pacer((i) => { btn.textContent = `Calculating ${i} of ${batchSamples.length}…`; });
    const tSel = $("ptThermo").value, pSel = $("ptBaro").value, opt = { Pmin: readNum("ptPmin") ?? 0, Pmax: readNum("ptPmax") ?? 70, eqOpt: state.opt };
    const has = (id, smp) => id && L.phasesPresent(smp, L.EQ[id]);
    const one = (b, i) => {
      const q = { n: i + 1, name: (b && b.name) || `row ${i + 1}`, ok: false };
      if (!b) return q;
      const m = b.match; if (m) return m.pId ? Object.assign(q, { ok: true, tId: m.tId, pId: m.pId, beyond: [], T_C: m.T_C.median, P_kbar: m.P_kbar.median, sdT: m.error[0], sdP: m.error[1], mc: { rho: 0, cov: 0, T_C: { mean: m.T_C.median, sd: m.error[0] }, P_kbar: { mean: m.P_kbar.median, sd: m.error[1] } } }) : q; // matched with the melts of the table
      try {
        let tId = tSel, pId = pSel;
        if (ptAuto || !has(tId, b.sample) || !has(pId, b.sample)) {
          const top = L.recommendModels(withOpt(b.sample), Object.assign({ P_kbar: b.P, T_K: b.T + 273.15, topOnly: true }, opt)).pairs[0];
          if (!top) return q; tId = top.T; pId = top.P;
        }
        const prep = L.prepare(withOpt(b.sample)), det = L.solvePT(tId, pId, prep, opt); if (!det.converged) return q;
        const mc = L.monteCarloPT(tId, pId, withOpt(b.sample), Object.assign({ N: 200, ...mcErr(), calibration: $("mcCal").checked }, opt));
        const ens = L.ensemblePT(withOpt(b.sample), opt);
        return Object.assign(q, { ok: true, tId, pId, ens: ens.summaryInDomain, ensErr: ens.error, far: L.farFromEnsemble(tId, pId, det.T_K - 273.15, det.P_kbar, ens), beyond: [[tId, det.T_K], [pId, det.P_kbar]].filter(([id, v]) => L.outsideLimits(id, b.sample, prep, v, id === tId ? det.P_kbar : det.T_K) || (id === pId && L.polymorphWarning(id, det.T_K, v))).map(([id]) => L.EQ[id].name), T_C: det.T_K - 273.15, P_kbar: det.P_kbar, mc, sdT: mc.T_C && mc.T_C.sd, sdP: mc.P_kbar && mc.P_kbar.sd });
      } catch (e) { return q; }
    };
    const pts = [];
    for (const [i, b] of batchSamples.entries()) { if (!await step(i)) { btn.textContent = label; return; } pts.push(one(b, i)); }
    batchPts = pts; btn.textContent = label;
    batchPts.forEach((q, i) => { // the same results in the table and its export
      const r = batchRows[i], v = (x, d) => (Number.isFinite(x) ? +x.toFixed(d) : "");
      Object.assign(r, { "Plotted T_C": v(q.T_C, 1), "T 1σ": v(q.sdT, 1), "Plotted P_kbar": v(q.P_kbar, 2), "P 1σ": v(q.sdP, 2), "ρ(T,P)": v(q.mc && q.mc.rho, 3), "Plotted pair": q.ok ? `${L.EQ[q.tId].name} + ${L.EQ[q.pId].name}${q.far ? " ⚠ far from the ensemble" : ""}` : "no P–T solution",
        "Ensemble T_C": v(q.ens && q.ens.T_C.median, 1), "Ensemble T 1σ": v(q.ensErr && q.ensErr.T_C, 0), "Ensemble P_kbar": v(q.ens && q.ens.P_kbar.median, 2), "Ensemble P 1σ": v(q.ensErr && q.ensErr.P_kbar, 1) });
    });
    renderBatchTable();
    list.textContent = "";
    for (const q of batchPts) list.appendChild(el("li", { text: q.ok ? `${q.n}. ${q.name}: ${fmt(q.T_C)} ± ${fmt(q.sdT)} °C, ${fmt(q.P_kbar, 2)} ± ${fmt(q.sdP, 2)} kbar (${L.EQ[q.tId].name} + ${L.EQ[q.pId].name})${q.beyond.length ? ` ⚠ outside the limits of ${q.beyond.join(" and ")}` : ""}${q.far ? ` ⚠ ${q.far}` : ""}` : `${q.n}. ${q.name}: no P–T solution` }));
    $("ptBatchBox").hidden = false; $("ptBatch").checked = true;
    goTab("tab-pt"); drawPt();
    toast(`${batchPts.filter((q) => q.ok).length} of ${batchPts.length} sample${batchPts.length === 1 ? "" : "s"} plotted on the P–T diagram; uncertainties added to the batch table`);
  }
  function initBatch() {
    const dz = $("csvDropzone"), fi = $("csvFileInput");
    dz.addEventListener("click", () => fi.click());
    dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") fi.click(); });
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
    dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("drag"); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
    fi.addEventListener("change", () => { if (fi.files[0]) readFile(fi.files[0]); fi.value = ""; }); // emptied, so the same file can be chosen again after editing it
    $("batchTemplateBtn").addEventListener("click", () => {
      const cols = ["Sample", "P_kbar", "T_C"];
      for (const ph of ["Grt", "Bt", "Pl"]) for (const o of L.MINERAL_OXIDES) cols.push(`${ph}_${o}`);
      const p = PRESETS.pelite.sample;
      const row = ["pelite-1", 6, 650].concat(["Grt", "Bt", "Pl"].flatMap((ph) => L.MINERAL_OXIDES.map((o) => p[ph][o] || 0)));
      download("LithoPT_batch_template.csv", cols.join(",") + "\n" + row.join(",") + "\n", "text/csv");
    });
    $("batchMatchBtn").addEventListener("click", matchBatch);
    $("batchExportBtn").addEventListener("click", () => {
      const cols = batchCols();
      // quote where needed; text starting with = + - @ is prefixed so spreadsheets do not run it as a formula
      const esc = (v) => { let t = String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
      download("LithoPT_batch_results.csv", "\ufeff" + [cols.join(",")].concat(batchRows.map((r) => cols.map((c) => esc(r[c] ?? "")).join(","))).join("\n"), "text/csv");
    });
  }
  function parseCsv(text) {
    if (!/[,;\t]/.test(text)) { // columns separated by spaces: only when every line has the same number of cells, because a blank cell cannot be seen
      const r = text.trim().split(/\r?\n/).filter((l) => l.trim()).map((l) => l.trim().split(/\s+/));
      if (r.length > 1 && r[0].length > 1 && r.every((x) => x.length === r[0].length)) return r;
    }
    // one delimiter per file, taken from the header line (the first with three or more cells: title lines may stand above it), so a ";" inside a sample name does not shift columns
    const lines = text.split(/\r?\n/, 15), first = lines.find((l) => [",", ";", "\t"].some((c) => l.split(c).filter((x) => x.trim()).length >= 3 && nOxides(l.split(c)) > 0)) || lines[0], count = (c) => first.split(c).length;
    const sep = [",", ";", "\t"].reduce((a, c) => (count(c) > count(a) ? c : a), ",");
    const rows = []; let row = [], cur = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ""));
  }
  function readFile(file) {
    if (file.size > 20e6) { toast("The file is larger than 20 MB."); return; }
    if (/\.xls$/i.test(file.name)) { toast("Legacy .xls files are not read: save the sheet as .xlsx or .csv."); return; }
    if (/\.xlsx$/i.test(file.name)) { file.arrayBuffer().then(readXlsx).then(chooseSheet).catch((e) => toast("Could not read the workbook: " + e.message)); return; }
    file.arrayBuffer().then((buf) => {
      const b = new Uint8Array(buf), dec = (enc, o) => new TextDecoder(enc, o).decode(buf);
      let text;
      if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) text = dec(b[0] === 0xff ? "utf-16le" : "utf-16be");
      else try { text = dec("utf-8", { fatal: true }); } catch (e) { text = dec("windows-1252"); } // CSV as older Excel versions save it
      ingest(parseCsv(text));
    }).catch((e) => toast("Could not read the file: " + e.message));
  }
  const MISSING = /^(n\.?d\.?|b\.?d\.?l\.?|<.*|-+|–|n\/?a|nan)$/i; // below detection / not determined → missing, not 0
  /** Columns of the results: identification and warnings first, then the union of the equation columns (systems differ between rows). */
  function batchCols() {
    const all = new Set(batchRows.flatMap((r) => Object.keys(r))), lead = ["Sample", "Melts matched", "Matched T_C", "Matched T 1σ", "Matched P_kbar", "Matched P 1σ", "Spread over melts", "Closest melts", "Matched equations", "P_kbar", "T_C", "P–T from", "H2O from Pl + melt", "T_C with this H2O", "P_kbar with this H2O", "Plotted T_C", "T 1σ", "Plotted P_kbar", "P 1σ", "ρ(T,P)", "Plotted pair", "Ensemble T_C", "Ensemble T 1σ", "Ensemble P_kbar", "Ensemble P 1σ", "Check", "Note", "Error"].filter((c) => all.has(c));
    const last = all.delete("Outside limits") ? ["Outside limits"] : []; // long, so after the results
    return [...new Set([...lead, ...all]), ...last];
  }
  const DISAGREE = "In 57 of 1568 experiments on magmas the best pairs differed this much, and the pressure error (RMSE) was then 5.5 kbar, against 2.7 for the others. Check the analyses, the rock type each equation is for and whether the minerals grew together";
  const meltOnly = (b) => b && b.sample.Liq && !Object.keys(b.sample).some((p) => p !== "Liq" && p !== "Trace" && PHASE_LABEL[p]), unmatched = (b) => b && !b.sample.Liq && L.MATCH_PHASES.some((p) => b.sample[p]);
  /** Every row with a mineral but no melt against every row with only a melt. */
  async function matchBatch() {
    const melts = batchSamples.map((b, i) => ({ b, i })).filter((x) => meltOnly(x.b)), solves = (x) => ["Cpx", "Opx", "Amp"].some((p) => x.b.sample[p]), xs = batchSamples.map((b, i) => ({ b, i })).filter((x) => unmatched(x.b)).sort((x, y) => solves(y) - solves(x)), name = (x) => x.b.name || `row ${x.i + 1}`, btn = $("batchMatchBtn"), st = $("batchStatus");
    const step = pacer((i) => { st.textContent = `Matching: ${i} of ${xs.length} minerals…`; }), liq = melts.map((x) => x.b.sample.Liq), v = (x, d) => (Number.isFinite(x) ? +x.toFixed(d) : ""), found = []; let done = 0; // pressures found so far: olivine and plagioclase come last and use their middle value
    btn.disabled = true;
    for (const [k, x] of xs.entries()) {
      if (!await step(k)) { btn.disabled = false; return; }
      const P = x.b.givenP ?? (solves(x) ? undefined : found.length ? +L.stats(found).median.toFixed(1) : state.P || 5), r = batchRows[x.i], m = L.matchMelts(withOpt(x.b.sample), liq, { P_kbar: P, eqOpt: state.opt }), ok = m.matched.length > 0, bad = ok || !m.closest ? [] : m.closest.tests.filter((u) => !u.pass);
      x.b.match = ok ? m : undefined; done += ok; if (ok && m.pId) found.push(m.P_kbar.median);
      Object.assign(r, { "Melts matched": `${m.matched.length} of ${m.n}`, "Matched T_C": ok ? v(m.T_C.median, 0) : "", "Matched T 1σ": ok ? m.error[0] : "", "Matched P_kbar": ok ? (m.pId ? v(m.P_kbar.median, 1) : `${P} (${x.b.givenP != null ? "given" : found.length ? "middle of the matched Cpx, Opx, Amp" : "assumed, calculator value"})`) : "", "Matched P 1σ": ok && m.pId ? m.error[1] : "",
        "Spread over melts": ok ? `${fmt(m.T_C.p16, 0)}–${fmt(m.T_C.p84, 0)} °C${m.pId ? `, ${fmt(m.P_kbar.p16)}–${fmt(m.P_kbar.p84)} kbar` : ""}` : "",
        "Closest melts": ok ? m.matched.slice(0, 3).map((u) => name(melts[u.i])).join("; ") : m.closest ? `none in equilibrium; closest ${name(melts[m.closest.i])} (${bad.map((u) => `K_D ${u.value.toFixed(2)}, range ${u.lo.toFixed(2)}–${u.hi.toFixed(2)}`).join("; ")}${bad.some((u) => /Fe–Mg/.test(u.name) && u.value < u.lo) && !(liq[m.closest.i].Fe3Fet > 0) ? "; a K_D that is too low can mean Fe³⁺ in the melt: enter it as Liq_Fe3Fet" : ""})` : "", "Matched equations": ok ? [m.tId, m.pId].filter(Boolean).map((id) => L.EQ[id].name).join(" + ") : "" });
    }
    const dry = liq.filter((l) => !(l.H2O > 0)).length;
    st.textContent = `${done} of ${xs.length} mineral${xs.length === 1 ? "" : "s"} matched with at least one of ${melts.length} melt${melts.length === 1 ? "" : "s"}. A melt is kept when it passes the K_D tests (Fe–Mg, for plagioclase An–Ab); T and P are the middle values over all melts kept, which was more accurate in experiments than the single best match. ` +
      `The temperature is that of the melts in this table: do not read differences between single crystals from it. In 762 experiments with clinopyroxene only about a quarter of the true differences in T came through, but half of those in P.${dry ? ` ${dry} of ${melts.length} melts have no H₂O and are treated as dry, which can make T about 100 °C too high.` : ""}`;
    btn.disabled = false; renderBatchTable();
  }
  let job = 0; // number of the running batch or plot; a newer one makes the older stop
  /** Lets the page redraw and respond during a long loop, at most every 60 ms; false when a newer job has started. */
  function pacer(show) {
    const id = ++job; let t = performance.now();
    return async (i) => { if (performance.now() - t > 60) { show(i); await new Promise((r) => setTimeout(r)); t = performance.now(); } return id === job; };
  }
  function renderBatchTable() {
    const cols = batchCols();
    const thead = $("batchTable").tHead, tbody = $("batchTable").tBodies[0];
    thead.textContent = ""; tbody.textContent = "";
    thead.appendChild(el("tr", {}, cols.map((c) => el("th", { text: c }))));
    batchRows.forEach((r, i) => tbody.appendChild(el("tr", {}, cols.map((c) => {
      if (c !== "Sample" || !batchSamples[i]) return el("td", { text: String(r[c] ?? "") });
      const b = el("button", { type: "button", class: "link-btn", title: "Open this sample in the calculator", text: String(r[c] || "open") });
      b.addEventListener("click", () => openBatchSample(i));
      return el("td", {}, [b]);
    }))));
  }
  async function runBatch(rows) {
    if (!rows.length) { toast("The file is empty."); return; }
    const head = rows[0].map((h) => String(h).trim());
    const known = [], unknown = [], seen = new Set();
    const map = head.map((h, i) => {
      const m = colKey(h);
      if (m && m.k === "Sample" && head.findIndex((x) => NAME_COL.test(x)) !== i) { unknown.push(h); return null; } // the first name column counts
      const id = m && (m.k || `${m.ph}_${m.f}`);
      if (!m || seen.has(id)) { if (h) unknown.push(m ? `${h} (second column)` : h); return null; } // of repeated columns the first counts
      seen.add(id); if (m.ph) known.push(h);
      return m;
    });
    if (!known.length) { toast(`No recognised columns: headers must look like Grt_SiO2 or MgO_Liq (found: ${head.slice(0, 4).join(", ")}${head.length > 4 ? ", …" : ""})`); return; }
    batchRows = []; batchSamples = [];
    if (batchPts.length) { batchPts = []; $("ptBatchBox").hidden = true; drawPt(); } // points of the previous file
    const st = $("batchStatus"), step = pacer((i) => { st.textContent = `Calculating: ${i} of ${rows.length - 1} rows…`; });
    st.hidden = false; $("batchExportBtn").disabled = $("batchPlotBtn").disabled = $("batchMatchBtn").hidden = true;
    let nEmpty = 0; // spacer or heading rows inside the table
    const blankCond = { P_kbar: 0, T_C: 0 }; // rows without that condition: a blank cell is unknown, not zero
    for (const r of rows.slice(1)) {
      if (!await step(batchRows.length)) return;
      if (!map.some((m, i) => m && m.k !== "Sample" && String(r[i] ?? "").trim() !== "")) { nEmpty++; continue; }
      const sample = {}, meta = { Sample: "", P_kbar: 0, T_C: 0 }, bad = [], nd = [], rng = [], given = new Set(); let alSi, meltWith, granite;
      map.forEach((m, i) => {
        if (!m) return;
        let v = String(r[i] ?? "").trim();
        if (m.k === "MeltWith") { if (v !== "" && !MISSING.test(v)) { const c = v.split(/\s*[+,;/&]\s*|\s+and\s+/i).filter(Boolean).map(meltMineral); if (c.every(Boolean)) meltWith = [...new Set(c)].join("+"); else bad.push(head[i]); } return; }
        if (m.k === "Granite") { if (v !== "" && !MISSING.test(v)) { if (/^(yes|y|true|1|x)$/i.test(v)) granite = true; else if (!/^(no|n|false|0)$/i.test(v)) bad.push(head[i]); } return; }
        if (m.k === "Al2SiO5") { if (v !== "" && !MISSING.test(v)) { alSi = /^ky/i.test(v) ? "ky" : /^(sil|fib)/i.test(v) ? "sil" : /^and/i.test(v) ? "and" : /^(none|no|absent)$/i.test(v) ? "none" : null; if (!alSi) bad.push(head[i]); } return; }
        if (m.k) { if (m.k === "Sample") meta.Sample = v; else if (v !== "" && !MISSING.test(v)) { const x = toNum(v); if (Number.isFinite(x)) { meta[m.k] = m.conv(x); given.add(m.k); } else bad.push(head[i]); } return; }
        if (MISSING.test(v)) { nd.push(head[i]); v = ""; }
        const x = toNum(v);
        if (v !== "" && !Number.isFinite(x)) { bad.push(head[i]); return; }
        if (v !== "" && isReject(m.ph, m.f, x)) { rng.push(head[i]); return; } // same 0–100 wt% rule as the calculator
        if (v !== "") (sample[m.ph] = sample[m.ph] || (m.ph === "Trace" ? Object.assign({}, TRACE_DEFAULTS) : {}))[m.f] = x;
      });
      for (const ph of Object.keys(sample)) if (!Object.values(sample[ph]).some((x) => x > 0)) delete sample[ph]; else if (ph !== "Trace") sample[ph] = totalIron(sample[ph]); // a phase of zeros is absent
      const missingCond = ["P_kbar", "T_C"].filter((k) => !given.has(k));
      for (const k of missingCond) blankCond[k]++;
      const out = { Sample: meta.Sample, P_kbar: meta.P_kbar, T_C: meta.T_C };
      const notes = [nd.length ? `read as missing: ${nd.join(", ")}` : "", rng.length ? `outside 0–100 wt%, ignored: ${rng.join(", ")}` : "", ...L.copiedPhases(sample).map(([x, y]) => `${PHASE_LABEL[x]} and ${PHASE_LABEL[y]} have the same analysis`)].filter(Boolean);
      if (notes.length) out.Note = notes.join("; ");
      const check = Object.keys(sample).filter((ph) => ph !== "Trace").map((ph) => [ph, L.sampleTotal(sample[ph]) - (ph === "Liq" ? sample[ph].H2O || 0 : 0) + L.ferricOxygen(ph, sample[ph])])
        .filter(([ph, t]) => (t < 85 && ph === "Liq") || !L.totalOk(ph, sample[ph])).map(([ph, t]) => `${PHASE_LABEL[ph]} total ${t.toFixed(1)} wt% is unusual`);
      const used = []; // equations behind a calculated P or T
      const named = (id) => { used.push(id); return `${L.EQ[id].name} (${L.EQ[id].see === "not stated" ? "error not stated" : L.errText(L.EQ[id], s, state.opt)})`; };
      const skip = (msg) => { out.Error = msg; for (const k of missingCond) out[k] = ""; batchRows.push(out); }; // a skipped row shows no P or T that look like results
      batchSamples.push(bad.length ? null : { name: meta.Sample, P: meta.P_kbar, T: meta.T_C, sample, givenP: given.has("P_kbar") ? meta.P_kbar : undefined });
      if (bad.length) { skip(`non-numeric value in ${bad.join(", ")}; row skipped`); continue; }
      if (!Object.keys(sample).length) { batchSamples[batchSamples.length - 1] = null; skip("no analysis in this row"); continue; }
      if (alSi) { sample.Al2SiO5 = alSi; out.Al2SiO5 = L.AL2SIO5[alSi]; }
      if (granite) { sample.Granite = true; out.Granite = "yes"; }
      if (meltWith) { sample.MeltWith = meltWith; out.Melt_minerals = meltWith.split("+").map((k) => L.MELT_MINERALS[k]).join(", "); }
      let s;
      try { s = L.prepare(withOpt(sample)); } catch (e) { skip(e.message); continue; }
      let unsolved = false, dry = null, noPair = null;
      if (missingCond.length === 1) { // one condition given: the best-ranked equation for the other, evaluated at the given one
        const wantT = missingCond[0] === "T_C";
        try {
          const rec = L.recommendModels(withOpt(sample), { P_kbar: wantT ? meta.P_kbar : 5, T_K: wantT ? 1073.15 : meta.T_C + 273.15, eqOpt: state.opt, Pmin: 0, Pmax: 70, topOnly: true });
          const id = rec.pairs[0] ? rec.pairs[0][wantT ? "T" : "P"] : (rec[wantT ? "thermometers" : "barometers"][0] || {}).id;
          const v = id ? L.evaluate(id, s, { P_kbar: meta.P_kbar, T_K: meta.T_C + 273.15, opt: state.opt }) : NaN;
          if (id && L.plausible(id, v)) {
            meta[missingCond[0]] = out[missingCond[0]] = wantT ? +(v - 273.15).toFixed(1) : +v.toFixed(2);
            out["P–T from"] = `${wantT ? "T" : "P"}: ${named(id)} at the given ${wantT ? "P" : "T"}`;
            batchSamples[batchSamples.length - 1].P = meta.P_kbar; batchSamples[batchSamples.length - 1].T = meta.T_C;
          } else unsolved = true;
        } catch (e) { unsolved = true; }
      } else if (missingCond.length) { // no conditions given: solve T and P together with the best-ranked pair for this sample
        try {
          const rec = L.recommendModels(withOpt(sample), { P_kbar: meta.P_kbar, T_K: meta.T_C + 273.15, eqOpt: state.opt, Pmin: 0, Pmax: 70, topOnly: true }), top = rec.pairs[0]; noPair = rec.missing; if (rec.disagree) check.push(rec.disagree);
          const det = top && L.solvePT(top.T, top.P, s, { eqOpt: state.opt, Pmin: 0, Pmax: 70 });
          if (det && det.converged) {
            meta.T_C = out.T_C = +(det.T_K - 273.15).toFixed(1);
            meta.P_kbar = out.P_kbar = +det.P_kbar.toFixed(2);
            out["P–T from"] = `${named(top.T)} + ${named(top.P)}`;
            dry = L.waterEffect(top.T, top.P, withOpt(sample), det, { eqOpt: state.opt, Pmin: 0, Pmax: 70 });
            if (dry && dry.h2o != null) Object.assign(out, { "H2O from Pl + melt": dry.h2o, "T_C with this H2O": +(meta.T_C + dry.dT).toFixed(1), "P_kbar with this H2O": +(meta.P_kbar + dry.dP).toFixed(2) });
            batchSamples[batchSamples.length - 1].P = meta.P_kbar; batchSamples[batchSamples.length - 1].T = meta.T_C;
          } else unsolved = true;
        } catch (e) { unsolved = true; }
      }
      if (unsolved) {
        const Pa = state.P || 5, noP = missingCond.includes("P_kbar"), noT = missingCond.includes("T_C"); // no barometer: thermometers are read at the calculator's pressure, stated in the row
        if (noP) { meta.P_kbar = batchSamples[batchSamples.length - 1].P = Pa; out.P_kbar = `${Pa} (assumed)`; }
        if (noT) out.T_C = "";
        out["P–T from"] = [noPair ? `not solved: ${noPair}` : "not solved (no suitable equation)", noP ? `P assumed ${Pa} kbar (calculator value)` : "", noT ? "results that need T are left blank" : ""].filter(Boolean).join("; ");
        unsolved = noT;
      }
      const ml = mlEstimate(sample); // neural-network estimate, for rows with clinopyroxene (and melt)
      if (ml) Object.assign(out, ml.tooDeep ? { "NN P_kbar": "", "NN P 1σ": "", "NN T_C": "", "NN T 1σ": "" }
        : { "NN P_kbar": +Math.max(0, ml.P_kbar).toFixed(2), "NN P 1σ": +ml.P68.toFixed(2), "NN T_C": +ml.T_C.toFixed(0), "NN T 1σ": +ml.T68.toFixed(0) },
      { "NN input": ml.only ? "Cpx" : "Cpx + melt", "NN check": ml.tooDeep ? "withheld: may be deeper than the training data (30 kbar)" : `composition ${ml.status} the training data`.replace("marginal the", "marginal to the") });
      const eq = eqEstimate(sample); // unpublished three-term pressure equation
      if (eq) { const deep = eq.high || (ml && ml.tooDeep); Object.assign(out, { "EQ P_kbar": deep ? "" : +eq.P_kbar.toFixed(2), "EQ check": deep ? "withheld: may be above 20 kbar, where the equation is far too low" : `1σ ${eq.P68} kbar` }); }
      const beyond = [];
      for (const e of L.EQUATIONS) {
        if (!L.phasesPresent(sample, e)) continue;
        let v;
        try { v = L.evaluate(e.id, s, { P_kbar: meta.P_kbar, T_K: meta.T_C + 273.15, opt: state.opt }); } catch (err) { v = NaN; }
        if (unsolved) { // keep only results that do not depend on the unknown condition
          let w; try { w = L.evaluate(e.id, s, { P_kbar: meta.P_kbar, T_K: meta.T_C + 1273.15, opt: state.opt }); } catch (err) { w = NaN; }
          if (!(Math.abs(w - v) < 1e-9)) v = NaN;
        }
        const unit = e.kind === "T" ? "T_C" : e.kind === "P" ? "P_kbar" : e.kind === "H2O" ? "H2O_wt" : "dFMQ";
        out[`${e.id} [${unit}]`] = Number.isFinite(v) && L.plausible(e.id, v) ? +(e.kind === "T" ? v - 273.15 : v).toFixed(3) : "";
        const why = Number.isFinite(v) && L.plausible(e.id, v) ? L.outsideLimits(e.id, sample, s, v, e.kind === "P" ? meta.T_C + 273.15 : meta.P_kbar, unsolved ? NaN : meta.T_C + 273.15) : null;
        if (why) { beyond.push(e.id); if (used.includes(e.id)) check.push(`${e.name}: ${why}`); }
      }
      if (unsolved && out.T_C === "") { // no barometer: report the thermometers' median at the assumed P
        const ts = Object.entries(out).filter(([k, v]) => / \[T_C\]$/.test(k) && typeof v === "number").map(([, v]) => v).sort((a, b) => a - b);
        const med = +(ts.length % 2 ? ts[ts.length >> 1] : (ts[ts.length / 2 - 1] + ts[ts.length / 2]) / 2).toFixed(1);
        if (ts.length) batchSamples[batchSamples.length - 1].T = med;
        if (ts.length) out.T_C = `${med} (median of ${ts.length} thermometer${ts.length > 1 ? "s" : ""} at the assumed P)`;
        const pair = out["T_GhiorsoEvans2008 [T_C]"], at = typeof pair === "number" ? pair : med; // oxygen fugacity at the T of the oxide pair, or else at the median
        const late = L.EQUATIONS.filter((e) => e.kind === "fO2" && out[`${e.id} [dFMQ]`] === "" && Number.isFinite(at)).filter((e) => {
          const c = { P_kbar: meta.P_kbar, T_K: at + 273.15, opt: state.opt }; let v; try { v = L.evaluate(e.id, s, c); } catch (err) { v = NaN; }
          if (!Number.isFinite(v) || !L.plausible(e.id, v)) return false;
          if (L.outsideLimits(e.id, sample, s, v, c.P_kbar, c.T_K)) beyond.push(e.id);
          out[`${e.id} [dFMQ]`] = +v.toFixed(3); return true;
        });
        if (late.length) out["P–T from"] += `, except ΔFMQ, calculated at ${at.toFixed(0)} °C (${at === pair ? "oxide pair" : "median"})`;
      }
      for (const t of L.equilibriumTests(s, { T_K: unsolved ? NaN : meta.T_C + 273.15, P_kbar: meta.P_kbar })) out[t.name] = `${t.value.toFixed(3)} (${t.pass ? "pass" : "fail"})`;
      const seen = missingCond.length && !unsolved && out["P–T from"] && !/^not solved/.test(out["P–T from"]) && L.mineralCheck(alSi, meta.T_C + 273.15, meta.P_kbar);
      if (seen && seen.far) check.push(seen.text);
      if (dry) check.push(dry.text);
      if (check.length) out.Check = check.join("; ");
      if (beyond.length) out["Outside limits"] = beyond.join(", ");
      batchRows.push(out);
    }
    st.textContent = `${batchRows.length} sample${batchRows.length === 1 ? "" : "s"} processed (click a sample name to open it in the calculator). Recognised columns: ${known.length}. Ignored columns: ${unknown.length ? unknown.slice(0, 15).join(", ") + (unknown.length > 15 ? ` and ${unknown.length - 15} more` : "") : "none"}.` +
      (nEmpty ? ` ${nEmpty} row${nEmpty === 1 ? "" : "s"} without data left out.` : "") +
      (blankCond.P_kbar || blankCond.T_C ? ` Rows without P_kbar: ${blankCond.P_kbar}; without T_C: ${blankCond.T_C}. With neither, P and T are solved together with the best-ranked thermometer–barometer pair; with one, the other is calculated at the given value. The column "P–T from" names the equations.` : "") +
      (batchRows.some((r) => r.Note) ? " Some cells (n.d., b.d.l., <…, –) were read as missing values; see the Note column." : "") +
      (batchRows.some((r) => r.Check) ? ` ${batchRows.filter((r) => r.Check).length} of ${batchRows.length} rows have an unusual total, no melt H₂O, best pairs that do not agree, or a P or T from an equation used outside its limits; see the Check column.` : "") +
      (batchRows.some((r) => r["Outside limits"]) ? ' The last column, "Outside limits", lists the equations whose calibration data or stated range do not cover the sample.' : "") +
      (state.opt.feMode || state.opt.cpxFe2 !== "total" ? " The Fe³⁺ settings of the Calculator were applied." : "") +
      (batchRows.some((r) => r["NN check"]) ? " Columns starting with NN: experimental neural-network estimate for clinopyroxene + melt, with 68 % half-widths (1σ); it uses neither P, T nor H₂O from the file. EQ P_kbar: experimental, unpublished pressure equation found by data search." : "") +
      " Physically implausible values are left blank.";
    renderBatchTable();
    $("batchExportBtn").disabled = batchRows.length === 0; $("batchPlotBtn").disabled = !batchSamples.some(Boolean);
    const nMelt = batchSamples.filter(meltOnly).length, nMin = batchSamples.filter(unmatched).length, mb = $("batchMatchBtn"); mb.hidden = !(nMelt && nMin);
    mb.querySelector("span").textContent = `Match ${nMin} mineral${nMin === 1 ? "" : "s"} with ${nMelt} melt${nMelt === 1 ? "" : "s"}`;
  }


  // ------------------------------------------------------------------ shared helpers for import and paste
  const PT_HINT = "Move the pointer over the diagram, or tap it, to read T, P and depth.";
  const sig = () => JSON.stringify([state.sample, state.opt]); // lets results be recognised as stale after the inputs change
  /** Column or row label → field key (SiO2, FeOt, …) or null. Iron may be "FeOt", "FeO", "Fe2O3" or "Fe2O3t": see totalIron. */
  const UNIT = /[\s_]*[([]?\s*(wt\.?\s*%?|mass\s*%|%)\s*[)\]]?$/i; // "mol%" and "ppm" are not wt%: such columns are not used
  function oxKey(h) {
    const t = String(h).trim().replace(UNIT, "").replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080));
    const fe = t.replace(/^(t|tot|total)[\s_-]*(?=fe)/i, "Σ").match(/^[Σ∑]?(feo|fe2o3)[\s_(]*(t|tot|total|\*)?\)?$/i); // the whole name must match, so "FeO error" is not iron
    if (fe) return (/^[Σ∑]/.test(fe[0]) || fe[2] ? { feo: "FeOt", fe2o3: "Fe2O3t" } : { feo: "FeO", fe2o3: "Fe2O3" })[fe[1].toLowerCase()];
    const ppm = String(h).trim().match(/^([a-z]{1,2})[\s_([]*ppm[)\]]?$/i), tr = ppm && ["Zr_ppm", "Ni_ppm", ...L.REE_FIELDS].find((f) => f.toLowerCase() === `${ppm[1]}_ppm`.toLowerCase()); // Zr_ppm, "La (ppm)"
    if (tr) return tr;
    return L.LIQUID_OXIDES.concat(["H2O", "NiO"]).find((o) => o.toLowerCase() === t.toLowerCase()) || null;
  }
  const FE2O3_TO_FEO = (2 * L.OX.FeOt.mw) / (2 * L.ATOMIC_WEIGHT.Fe + 3 * L.ATOMIC_WEIGHT.O);
  /** Iron columns of one analysis → one FeOt: a stated total if there is one, otherwise FeO + Fe2O3 as FeO. */
  function totalIron(c) {
    const { FeO, Fe2O3, Fe2O3t, ...rest } = c, v = c.FeOt > 0 ? c.FeOt : Fe2O3t > 0 ? Fe2O3t * FE2O3_TO_FEO : FeO > 0 || Fe2O3 > 0 ? (FeO || 0) + (Fe2O3 || 0) * FE2O3_TO_FEO : c.FeOt ?? Fe2O3t ?? FeO ?? Fe2O3;
    if (v !== undefined) rest.FeOt = +v.toFixed(4);
    return rest;
  }
  const IRON = ["FeOt", "FeO", "Fe2O3", "Fe2O3t"];
  const NAME_COL = /^(sample|point|analysis|label|specimen|name$|id\b|(experiment|exp\.?|run)( ?no\.?)?$)/i;
  const STAT_ROW = /^(st\.?\s*dev|std|stand\w* dev|s\.?d\.?$|[12]?\s*(σ|sd$|sigma|s\.d\.)|r\.?s\.?d\.?$|(rel\w* )?error|uncertainty|detection|d\.?l\.?$|lod$)/i; // rows of statistics, not analyses
  const TRACE_ALIAS = [[/^(zrc|zrn|zircon)$/, { ti: "Ti_zrc", ce: "Ce_zrc", u: "U_zrc" }], [/^(rt|rut|rutile)$/, { zr: "Zr_rt" }], [/^(ttn|tnt|spn|sphene|titanite)$/, { zr: "Zr_ttn" }], [/^(qz|qtz|quartz)$/, { ti: "Ti_qz" }]];
  /** "Zircon_Ti_ppm", "Zr in rutile (µg/g)" → trace-element field. The unit is required: without it "Zr-in-rutile" may be a temperature. */
  function traceKey(h) {
    const m = h.toLowerCase().match(/^(.*?)(ppm|[µμu]g\/g)(.*)$/), t = m ? (m[1] + " " + m[3]).split(/[^a-z0-9]+/).filter((x) => x && x !== "in") : [];
    return t.length === 2 ? TRACE_ALIAS.map(([re, f]) => re.test(t[0]) ? f[t[1]] : re.test(t[1]) ? f[t[0]] : null).find(Boolean) || null : null;
  }
  /** Column header of a one-row-per-sample table → { k, conv } for the sample name, P or T, { ph, f } for an oxide, or null. */
  function colKey(h) {
    if (NAME_COL.test(h)) return { k: "Sample" };
    if (/^(al2sio5|aluminosilicate|al-silicate)$/i.test(h)) return { k: "Al2SiO5" };
    if (/^granit(e|oid)$/i.test(h)) return { k: "Granite" };
    if (/^(melt|liq|liquid|glass)[_ ]?(minerals|phases|with)$/i.test(h)) return { k: "MeltWith" };
    const c = h.match(/^(P|T|pressure|temp\.?|temperature)[\s_,]*[([]?\s*(kbar|kb|GPa|MPa|(?:°|º|o|deg\.?)?\s?C|K)\s*[)\]]?$/i), u = c && c[2].toLowerCase().replace(/^(°|º|o|deg\.?)?\s?c$/, "c").replace(/^kb$/, "kbar");
    if (c && /^p/i.test(c[1]) === /bar|pa/.test(u)) return /bar|pa/.test(u) ? { k: "P_kbar", conv: (x) => +(x * { kbar: 1, gpa: 10, mpa: 0.01 }[u]).toFixed(6) } : { k: "T_C", conv: (x) => (u === "k" ? +(x - 273.15).toFixed(4) : x) };
    const [ph, ...rest] = h.split("_"), f = rest.join("_");
    if (PHASE_LABEL[ph] && PHASE_FIELDS(ph).includes(f)) return { ph, f };
    if (PHASE_FIELDS("Trace").includes(h)) return { ph: "Trace", f: h }; // Ti_zrc without the prefix
    const tr = traceKey(h); if (tr) return { ph: "Trace", f: tr };
    const w = h.replace(UNIT, "").split(/[_\s]+/), x = h.replace(UNIT, "").split(/[_\s.:()[\]-]+/).filter(Boolean); // also garnet_SiO2, and SiO2_Cpx, SiO2 (Cpx) or SiO2.cpx as other programs write it
    for (const [name, ox] of [w, x].flatMap((a) => [[a[0], a.slice(1)], [a[a.length - 1], a.slice(0, -1)]])) {
      const code = PHASE_LABEL[name] ? name : phaseCode(name), key = code && code !== "Trace" && ox.length ? oxKey(ox.join("_")) : null;
      if (key && (IRON.includes(key) || PHASE_FIELDS(code).includes(key))) return { ph: code, f: key };
    }
    return null;
  }
  // Abbreviations count only when no letter follows, so "Sphene" is not spinel and "Oligoclase" is not olivine.
  const PHASE_ALIAS = [
    ["Amp", /^(amp|hbl|hb)(?![a-z])|^amph|hornbl|pargasit|hastingsit|edenit|tschermakit|kaersutit|^alkali[ -]*amph/], ["Grt", /^(grt|gt)|garnet|^(almandin|pyrope|grossular|spessartin|andradit)/],
    ["Kfs", /^(kfs|ksp|san|afs)(?![a-z])|^k-?[ ]?(feld|spar|fsp)|^alkali|^(sanidin|orthoclas|microclin|anorthoclas)/], ["Pl", /^(pl|plg)(?![a-z])|plagiocl|^plag|^(albit|oligoclas|andesin|labradorit|bytownit|anorthit)/],
    ["Bt", /^bt(?![a-z])|^bio|^phlogopit/], ["Ms", /^(ms|mus|wm|phe|phg)(?![a-z])|muscovit|phengit|^sericit|white mica/], ["Chl", /^chl(?![a-z])|chlorit(?!oid)|^(clinochlor|chamosit|daphnit)/], ["Crd", /^(crd|cord|cdt)(?![a-z])|cordierit|^sekaninait/], ["Cal", /^(cal|cc)(?![a-z])|^calcite/], ["Opx", /^opx|orthopyrox|^(enst|bronzit|hypersthen|ferrosilit)/], ["Cpx", /^cpx|clinopyrox|^(omph|diops|aug|hedenbergit|jadeit)/],
    ["Ol", /^ol(?![a-z])|^oliv|^(forsterit|fayalit)/], ["Ilm", /^(ilm|hem)(?![a-z])|ilmenit|^hematit/], ["Sp", /^(sp|spl|chr|crt|mt|mag|timt|ti-mt|tmt|usp|ulv)(?![a-z])|spinel|magnetit|chromit|^(hercynit|ulv[oö])/],
    ["Liq", /^(liq|gl|wr)(?![a-z])|^(liquid|melt|whole)|glass/]];
  const meltMineral = (name) => { const t = name.toLowerCase(), k = /^(zrc|zrn|zirc)/.test(t) ? "Zrc" : /^(ap|apt)$|^apat/.test(t) ? "Ap" : phaseCode(t); return L.MELT_MINERALS[k] ? k : null; };
  const phaseCode = (name) => { const t = String(name).trim().toLowerCase(), m = PHASE_ALIAS.find(([, re]) => re.test(t)); return m ? m[0] : null; };
  /** Pasted text → {field: value}: a header row + value row, a list of oxide names with values, or bare numbers in field order. {} when the layout is unclear: a wrong oxide is worse than none. */
  function parseOxidePaste(text, fields) {
    const bare = fields.includes("La_ppm") && /(^|[\s,;])(La|Ce|Nd|Sm)(?=[\s,;]|$)/.test(text); // element symbols without a unit; a "Y" on its own is a stage coordinate
    const key = (h) => oxKey(h) || (bare && L.REE_FIELDS.find((f) => f === `${String(h).trim()}_ppm`)) || null;
    const commas = text.match(/.?,.?/g) || [], decimal = commas.length && commas.every((c) => /\d,\d/.test(c)) && /[^\s,] +[^\s,]/.test(text); // "50,5 1,2"
    const spaced = !/[\t;]/.test(text) && (decimal || !commas.length), sep = /\t/.test(text) ? "\t" : /;/.test(text) ? ";" : spaced ? /\s+/ : ",";
    const rows = text.replace(/\s+$/, "").split(/\r?\n/).map((l) => (spaced ? l.trim().replace(/\s*[([]?wt\.?\s*%[)\]]?/gi, "") : l).split(sep).map((c) => c.trim())); // blank cells keep their place
    const out = {}, put = (k, v) => { const x = toNum(v); if (k && !(k in out) && Number.isFinite(x) && x >= 0) out[k] = +x.toPrecision(8); };
    const h = rows.findIndex((r) => r.filter(oxKey).length >= 2);
    if (h >= 0) {
      const v = rows.slice(h + 1).find((r) => rows[h].some((c, i) => key(c) && Number.isFinite(toNum(r[i]))));
      if (v && !(spaced && v.length !== rows[h].length)) rows[h].forEach((c, i) => put(key(c), v[i]));
    } else if (rows.some((r) => r.length > 1 && key(r[0]))) rows.forEach((r) => put(key(r[0]), r[1]));
    else if ((rows.length === 1 || rows.every((r) => r.length === 1)) && rows.flat().every((c) => c === "" || MISSING.test(c) || Number.isFinite(toNum(c)))) rows.flat().forEach((c, i) => put(fields[i], c));
    return totalIron(out);
  }

  // ------------------------------------------------------------------ vector export: records the canvas calls of drawPt as SVG
  function svgContext(W, H, measure) {
    const out = [], stack = []; let path = "", open = 0, dash = "";
    const n = (v) => +(+v).toFixed(2), esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const paint = (attr, col) => { const m = String(col).match(/^rgba\(([^,]+),([^,]+),([^,]+),([^)]+)\)$/); return m ? `${attr}="rgb(${m[1].trim()},${m[2].trim()},${m[3].trim()})" ${attr}-opacity="${m[4].trim()}"` : `${attr}="${col}"`; };
    const alpha = () => (c.globalAlpha < 1 ? ` opacity="${n(c.globalAlpha)}"` : "");
    const c = {
      fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, font: "13px sans-serif", textAlign: "left", globalAlpha: 1, lineCap: "butt",
      setTransform() {}, save() { stack.push(open); }, restore() { const to = stack.pop() || 0; while (open > to) { out.push("</g>"); open--; } },
      translate(x, y) { out.push(`<g transform="translate(${n(x)} ${n(y)})">`); open++; }, rotate(a) { out.push(`<g transform="rotate(${n((a * 180) / Math.PI)})">`); open++; },
      beginPath() { path = ""; }, moveTo(x, y) { path += `M${n(x)} ${n(y)}`; }, lineTo(x, y) { path += `L${n(x)} ${n(y)}`; }, closePath() { path += "Z"; },
      rect(x, y, w, h) { path += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`; }, roundRect(x, y, w, h) { c.rect(x, y, w, h); },
      arc(x, y, r) { path += `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`; }, // full circles only
      clip() { const id = `clip${out.length}`; out.push(`<clipPath id="${id}"><path d="${path}"/></clipPath><g clip-path="url(#${id})">`); open++; },
      fill() { out.push(`<path d="${path}" ${paint("fill", c.fillStyle)}${alpha()}/>`); },
      stroke() { out.push(`<path d="${path}" fill="none" ${paint("stroke", c.strokeStyle)} stroke-width="${c.lineWidth}" stroke-linecap="${c.lineCap}"${dash ? ` stroke-dasharray="${dash}"` : ""}${alpha()}/>`); },
      fillRect(x, y, w, h) { out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${paint("fill", c.fillStyle)}/>`); },
      setLineDash(a) { dash = a.join(" "); },
      fillText(t, x, y) { const m = c.font.match(/(?:(\d{3})\s+)?(\d+)px/) || [];
        out.push(`<text x="${n(x)}" y="${n(y)}" font-size="${m[2] || 13}"${m[1] ? ` font-weight="${m[1]}"` : ""} text-anchor="${{ left: "start", center: "middle", right: "end" }[c.textAlign]}" ${paint("fill", c.fillStyle)}>${esc(t)}</text>`); },
      measureText(t) { measure.font = c.font; return measure.measureText(t); }
    };
    return { ctx: c, svg: () => { while (open > 0) { out.push("</g>"); open--; } return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Segoe UI, Helvetica, Arial, sans-serif">${out.join("\n")}</svg>\n`; } };
  }
  function initDiagramTools() {
    const cv = $("ptCanvas"), ro = $("ptReadout");
    ro.textContent = PT_HINT;
    $("ptGeotherms").addEventListener("change", () => drawPt());
    $("ptHC").addEventListener("change", () => drawPt());
    $("ptPhase").addEventListener("change", () => drawPt());
    $("ptMl").addEventListener("change", () => drawPt());
    let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => ptAxes && drawPt(), 150); }); // rotation / window resize: re-fit diagram text
    $("ptBatch").addEventListener("change", () => drawPt()); $("ptBatchPath").addEventListener("change", () => drawPt());
    $("batchPlotBtn").addEventListener("click", () => busy($("batchPlotBtn"), plotBatch));
    $("exportSvgBtn").addEventListener("click", () => {
      const W = cv.width / PT_SCALE, H = cv.height / PT_SCALE, rec = svgContext(W, H, cv.getContext("2d"));
      drawPt(1, rec.ctx, true); // light colours: figures are printed
      drawPt();
      download("LithoPT_PT.svg", rec.svg(), "image/svg+xml");
    });
    const readout = (ev) => {
      const a = ptAxes, r = cv.getBoundingClientRect();
      if (!a) { ro.textContent = PT_HINT; return; }
      const x = ((ev.clientX - r.left) / r.width) * a.W, y = ((ev.clientY - r.top) / r.height) * a.H;
      const t = a.x0 + ((x - a.m.l) / (a.W - a.m.l - a.m.r)) * (a.x1 - a.x0), p = a.y0 + ((a.H - a.m.b - y) / (a.H - a.m.t - a.m.b)) * (a.y1 - a.y0);
      const cx = $("ptCrossX"), cy = $("ptCrossY");
      if (t < a.x0 || t > a.x1 || p < a.y0 || p > a.y1) { ro.textContent = PT_HINT; cx.hidden = cy.hidden = true; return; }
      const k = r.width / a.W; // canvas units → CSS pixels
      Object.assign(cx.style, { left: `${a.m.l * k}px`, width: `${(a.W - a.m.l - a.m.r) * k}px`, top: `${y * k}px` });
      Object.assign(cy.style, { top: `${a.m.t * k}px`, height: `${(a.H - a.m.t - a.m.b) * k}px`, left: `${x * k}px` });
      cx.hidden = cy.hidden = false;
      ro.textContent = `${fmt(t, 0)} °C · ${fmt(p, 2)} kbar · ${p > 0 ? fmt(depthOf(p), 1) : "—"} km (${$("depthModel").value === "constant" ? `ρ = ${rhoOf("depthRho", 2700)} kg/m³` : L.DEPTH_MODELS[$("depthModel").value].name.toLowerCase()})`;
    };
    cv.addEventListener("pointermove", readout); cv.addEventListener("pointerdown", readout); // pointer events: mouse, pen and a tap on touch screens
    cv.addEventListener("pointerleave", () => { ro.textContent = PT_HINT; $("ptCrossX").hidden = $("ptCrossY").hidden = true; });
  }

  // ------------------------------------------------------------------ interpretation report (text built by lithopt-report.js)
  let lastReport = null;
  function buildReport() {
    const fresh = (x) => x && x.sig === sig(), solved = fresh(lastPt) && lastPt.det.converged;
    const sample = withOpt(state.sample);
    let ens = fresh(lastEns) ? lastEns : null;
    if (!ens && solved) { try { ens = L.ensemblePT(sample, { Pmin: lastPt.opt.Pmin, Pmax: lastPt.opt.Pmax, eqOpt: state.opt }); } catch (e) { ens = null; } }
    let figure = null;
    if (solved) { drawPt(1, null, true); figure = $("ptCanvas").toDataURL("image/png"); drawPt(); }
    const r = window.LithoPTReport.build({ L, sample: state.sample, system: state.system, cond: { P_kbar: condNow().P_kbar, T_C: condNow().T_K - 273.15 }, eqOpt: state.opt,
      label: ($("presetSelect").selectedOptions[0] && $("presetSelect").value ? $("presetSelect").selectedOptions[0].textContent : L.SYSTEMS[state.system].name), rho: rhoOf("depthRho", 2700), depth: { model: $("depthModel").value, ...depthOpt() },
      shareUrl: stateUrl(), figure, ens, figureNN: $("ptMl").checked, ml: typeof LithoPT_ML === "undefined" ? null : LithoPT_ML,
      pt: solved ? { tId: lastPt.tId, pId: lastPt.pId, det: lastPt.det, solveOpt: lastPt.opt,
        mc: { N: mcN(), ...mcErr() } } : null });
    r.html = window.LithoPTReport.toHtml(r.markdown); // escaped by toHtml
    r.stale = !!(lastPt && !solved && lastPt.det.converged);
    lastReport = r;
    return r;
  }
  function initReports() {
    const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    for (const card of document.querySelectorAll(".report-card")) {
      const pane = card.querySelector(".report-preview");
      const act = (btn, fn) => btn.addEventListener("click", () => busy(btn, () => {
        let r;
        try { r = buildReport(); } catch (e) { toast("Report could not be built: " + e.message); return; }
        if (r.stale) toast("Inputs changed since the last P–T solution: the report uses single-equation results. Solve again to include it.");
        fn(r);
      }));
      act(card.querySelector("[data-report=view]"), (r) => { pane.hidden = false; pane.innerHTML = r.html; pane.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" }); });
      act(card.querySelector("[data-report=md]"), (r) => download(`LithoPT_Report_${state.system}_${stamp()}.md`, r.markdown.replace(/!\[[^\]]*\]\(data:[^)]*\)\n\n[^\n]*\n\n/, ""), "text/markdown"));
      act(card.querySelector("[data-report=pdf]"), (r) => {
        $("printReport").innerHTML = r.html;
        document.body.classList.add("printing-report");
        setTimeout(() => window.print(), 50); // the browser's own "Save as PDF"
      });
    }
    addEventListener("afterprint", () => { document.body.classList.remove("printing-report"); $("printReport").textContent = ""; });
  }

  // ------------------------------------------------------------------ advisor: what the entered minerals unlock, and a ranked choice
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  let tabPop = false; // true while Back/Forward switches tabs, so no new history entry is made
  function goTab(id) { document.querySelector(`.tab-btn[data-tab="${id}"]`).click(); }
  function initAdvisor() {
    const chips = $("advChips"); let picked = new Set();
    const low = (c) => c.split("/").map((x) => L.MINERALS[x][0].toLowerCase()).join(" or ");
    const renderSystems = () => {
      const box = $("advSystems"); box.textContent = "";
      if (!picked.size) { box.appendChild(el("p", { class: "form-hint", text: "Tick the minerals of your rock to see which thermometers and barometers they allow. These are all the minerals LithoPT has equations for." })); return; }
      const { open, idle } = L.unlocks(picked), count = (g, kind) => g.eqs.filter((e) => e.kind === kind).length;
      for (const g of open) {
        const H = count(g, "H2O"), O = count(g, "fO2"), b = el("button", { type: "button", class: "adv-system" }, [el("strong", { text: subOx(g.name) }),
          el("span", { text: [[count(g, "T"), "thermometer"], [count(g, "P"), "barometer"], [O, "oxybarometer"], [H, "hygrometer"]].filter(([n]) => n).map(([n, w]) => plural(n, w)).join(" · ") }),
          g.absent.length ? el("span", { text: `also needed in the rock, without an analysis: ${g.absent.map(low).join("; ")}` }) : null, g.unnamed ? el("span", { text: "each made for one mineral that grew with the melt: tick it" }) : null]);
        b.addEventListener("click", () => {
          state.system = g.system; $("systemSelect").value = g.system; renderPhaseInputs();
          const at = g.system === "trace" ? document.querySelector(`#phaseInputs [aria-label$=" ${g.eqs[0].inputs[0]}"]`) : $("systemSelect"); // the field of the mineral clicked
          at.focus({ preventScroll: true }); at.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "center" });
        });
        box.appendChild(b);
      }
      for (const { mineral, add } of idle) box.appendChild(el("p", { class: "form-hint", text: `${L.MINERALS[mineral][0]}: no result yet. Add ${add.map((a) => a.map(low).join(" + ")).join(", or ")}.` }));
      if (!open.length) return;
      const nT = open.reduce((a, g) => a + count(g, "T"), 0), nP = open.reduce((a, g) => a + count(g, "P"), 0);
      box.appendChild(el("p", { class: "form-hint", text: nT && nP ? `A coupled P–T solution is possible (${nT} thermometers × ${nP} barometers). Click a system to enter its analyses.` : `No coupled P–T solution with these minerals alone: ${nT ? "no barometer" : "no thermometer"} is available. Results will need an assumed ${nT ? "pressure" : "temperature"}.` }));
    };
    const sync = () => { picked = L.mineralsIn(state.sample); chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", picked.has(b.dataset.ph))); renderSystems(); };
    for (const [ph, [name, note]] of Object.entries(L.MINERALS)) {
      const b = el("button", { type: "button", class: "chip", role: "checkbox", "data-ph": ph, "aria-checked": "false" }, [el("span", { class: "phase-abbr", text: ph }), el("span", {}, [name, el("small", { text: note })])]);
      b.addEventListener("click", () => { picked.has(ph) ? picked.delete(ph) : picked.add(ph); b.setAttribute("aria-checked", picked.has(ph)); renderSystems(); });
      chips.appendChild(b);
    }
    $("advisor").addEventListener("toggle", () => $("advisor").open && sync());
    $("advSyncBtn").addEventListener("click", sync);
    $("advRunBtn").addEventListener("click", () => busy($("advRunBtn"), () => {
      const out = $("advOut"); out.textContent = "";
      let r;
      try { r = L.recommendModels(withOpt(state.sample), { ...condNow(), eqOpt: state.opt, Pmin: readNum("ptPmin") ?? 0, Pmax: readNum("ptPmax") ?? 70 }); }
      catch (e) { out.appendChild(el("p", { class: "alert-box alert-warning", text: e.message })); return; }
      const badge = (sc, why) => { const dry = sc >= 60 && why.some((w) => /^⚠ (no (melt )?H₂O entered|needs the H₂O of the melt)/.test(w)); return el("span", { class: "badge " + (sc >= 80 && !dry ? "badge-success" : sc >= 60 ? "badge-warning" : "badge-danger"), text: `${sc} / 100 · ${dry ? "melt H₂O missing" : sc >= 80 ? "strong" : sc >= 60 ? "fair" : "weak"}` }); };
      const card = (title, value, sc, why, actions) => el("div", { class: "adv-card" }, [el("div", { class: "adv-head" }, [el("strong", { text: title }), badge(sc, why)]), el("div", { class: "adv-value", text: value }),
        el("ul", {}, why.map((w) => el("li", { text: w.replace(/^· /, "") }))), actions ? el("div", { class: "action-buttons-group" }, actions) : null]);
      const section = (title, items, none) => { out.appendChild(el("h3", { class: "section-heading", text: title })); out.appendChild(items.length ? el("div", { class: "adv-grid" }, items) : el("p", { class: "form-hint", text: none || "None can be evaluated for the analyses entered." })); };
      const apply = (p, thenReport) => {
        refreshPtSelects(); ptAuto = false; $("ptThermo").value = p.T; $("ptBaro").value = p.P; $("ptSummary").textContent = ""; goTab("tab-pt"); // no glimpse of the previous result
        busy($("runPtBtn"), () => { runPt(); if (thenReport) document.querySelector("#tab-pt [data-report=view]").click(); });
      };
      if (r.disagree) out.appendChild(el("p", { class: "alert-box alert-warning", text: `⚠ ${r.disagree[0].toUpperCase() + r.disagree.slice(1)}. ${DISAGREE}.` }));
      section("Thermometer–barometer pairs", r.pairs.slice(0, 3).map((p) => {
        const a = el("button", { type: "button", class: "btn btn-primary btn-sm" }, [el("span", { text: "Apply and solve P–T" })]), b = el("button", { type: "button", class: "btn btn-ghost btn-sm" }, [el("span", { text: "Solve and write report" })]);
        a.addEventListener("click", () => apply(p)); b.addEventListener("click", () => apply(p, true));
        return card(`${L.EQ[p.T].name} + ${L.EQ[p.P].name}`, `${fmt(p.T_C)} °C · ${fmt(p.P_kbar, 2)} kbar${L.pairErrorText(p) ? `, expected error ${L.pairErrorText(p)} (1σ)` : ""}`, p.score, p.why, [a, b]);
      }), r.missing && `${r.missing[0].toUpperCase() + r.missing.slice(1)}. ${/^no barometer/.test(r.missing) ? "If you know the pressure, enter it in the Calculator: the thermometers below are then read at that pressure." : ""}`);
      const one = (x) => card(L.EQ[x.id].name, `${displayValue(L.EQ[x.id], x.value)} (${x.see})`, x.score, x.why);
      section(state.P == null ? "Thermometers that need no pressure" : `Thermometers, at ${fmt(state.P, 1)} kbar`, r.thermometers.slice(0, 3).map(one));
      section(state.T == null ? "Barometers that need no temperature" : `Barometers, at ${fmt(state.T, 0)} °C`, r.barometers.slice(0, 3).map(one));
      out.appendChild(el("p", { class: "form-hint", text: "The score is a fixed, transparent heuristic: phases present and result plausible 25, calibration domain 30, analytical totals and Fe–Mg equilibrium tests 20, error (measured on independent experiments where available, else published; without melt H₂O, the error measured with the H₂O left out) 15, and for pairs the intersection angle 10. Among pairs with the same barometer that score within two points of the best, the thermometer with the smallest error comes first. The score ranks what the numbers can show; it cannot check that the minerals grew together or that buffering phases (quartz, Al₂SiO₅, rutile…) are present." }));
    }));
  }

  // ------------------------------------------------------------------ file import: Excel, one-analysis-per-row tables, clipboard
  // ponytail: reads the worksheets of an .xlsx with the browser's own inflate; no styles, dates or formulas without cached values.
  // Legacy .xls (binary) is not read. Upgrade path: a spreadsheet library, at the cost of the first runtime dependency.
  /** → { names: worksheets in tab order, rows: async (name) => cells }. */
  async function readXlsx(buf) {
    if (typeof DecompressionStream !== "function") throw new Error("this browser cannot unpack .xlsx files; save the sheet as CSV");
    const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("not an .xlsx file");
    const n = dv.getUint16(e + 10, true), files = {};
    for (let i = 0, p = dv.getUint32(e + 16, true); i < n; i++) {
      const nl = dv.getUint16(p + 28, true);
      files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    const get = async (name) => {
      const f = files[name]; if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), data = u8.subarray(start, start + f.size);
      return f.method === 0 ? td.decode(data) : new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    };
    const xml = (t) => new DOMParser().parseFromString(t, "application/xml");
    const tags = (node, name) => [...node.getElementsByTagNameNS("*", name)], sheets = new Map(), rels = {};
    const wb = await get("xl/workbook.xml"), rel = await get("xl/_rels/workbook.xml.rels");
    if (wb && rel) {
      for (const r of tags(xml(rel), "Relationship")) rels[r.getAttribute("Id")] = r.getAttribute("Target").replace(/^\/?(xl\/)?/, "xl/");
      for (const s of tags(xml(wb), "sheet")) { const id = [...s.attributes].find((a) => a.localName === "id"), f = id && rels[id.value]; if (f && files[f] && /worksheets\//.test(f)) sheets.set(s.getAttribute("name"), f); }
    }
    if (!sheets.size) for (const k of Object.keys(files).filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((a, b) => a.length - b.length || a.localeCompare(b))) sheets.set(k.replace(/^.*\/|\.xml$/g, ""), k);
    if (!sheets.size) throw new Error("no worksheet found");
    const ssText = await get("xl/sharedStrings.xml");
    const strings = ssText ? tags(xml(ssText), "si").map((si) => tags(si, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("")) : [];
    return { names: [...sheets.keys()], rows: async (name) => {
    const rows = [];
    for (const row of tags(xml(await get(sheets.get(name))), "row")) {
      const r = [];
      for (const c of tags(row, "c")) {
        const col = (c.getAttribute("r") || "").replace(/\d+/g, "").split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const v = tags(c, "v")[0], t = c.getAttribute("t");
        const val = t === "s" ? strings[+v.textContent] : t === "inlineStr" ? c.textContent : v ? v.textContent : "";
        r[col >= 0 ? col : r.length] = val ?? "";
      }
      rows.push(Array.from(r, (x) => x ?? ""));
    }
    return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
    } };
  }
  const nOxides = (row) => row.filter((h) => oxKey(h) || (colKey(String(h).trim()) || {}).ph).length;
  /** Several worksheets: start with the first that holds a table of oxides and let the user pick another. */
  async function chooseSheet(book) {
    let first = book.names[0];
    for (const n of book.names) { const r = (await book.rows(n)).slice(0, 15); if (r.some((x) => nOxides(x) >= 3) || nOxides(r.map((x) => x[0])) >= 3) { first = n; break; } }
    ingest(await book.rows(first));
    if (book.names.length < 2) return;
    const sel = el("select", { class: "select-input", id: "batchSheet" }, book.names.map((n) => el("option", { value: n, text: n }))); sel.value = first;
    sel.addEventListener("change", async () => { ingest(await book.rows(sel.value), true); });
    const box = $("batchSheetBox"); box.hidden = false;
    box.append(el("label", { for: "batchSheet", text: `Worksheet (1 of ${book.names.length} is read at a time)` }), sel);
  }
  /** Drop title rows above the header, and join a row of mineral names above it: "Clinopyroxene" over SiO2 … → Cpx_SiO2. */
  function normaliseTable(rows) {
    if (!rows.some((r) => nOxides(r) >= 3) && nOxides(rows.map((r) => r[0])) >= 3) { // oxides listed down the first column, one analysis per column
      const i0 = rows.findIndex((r) => oxKey(r[0])), n = Math.max(...rows.map((r) => r.length)), top = rows.slice(0, i0).filter((r) => r.slice(1).filter((c) => String(c ?? "").trim()).length >= Math.max(1, (n - 1) / 2)); // title lines are left out
      const isPhase = (r) => r.slice(1).some((c) => phaseCode(c ?? "")), body = [...top.map((r, i) => [isPhase(r) && top.findIndex(isPhase) === i ? "Phase" : NAME_COL.test(r[0]) || top.filter((x) => !isPhase(x))[0] === r ? "Sample" : r[0], ...r.slice(1)]), ...rows.slice(i0)];
      rows = Array.from({ length: n }, (_, j) => body.map((r) => r[j] ?? ""));
    }
    const h = Math.max(0, rows.slice(0, 15).findIndex((r) => nOxides(r) >= 3));
    if (!h) return rows;
    const labels = []; rows[h].forEach((_, i) => { const c = String(rows[h - 1][i] ?? "").trim(); labels[i] = c || labels[i - 1] || ""; });
    if (!labels.some((l, i) => phaseCode(l) && oxKey(rows[h][i]))) return rows.slice(h);
    const head = rows[h].map((c, i) => (oxKey(c) && labels[i] ? (phaseCode(labels[i]) ? `${phaseCode(labels[i])}_${String(c).trim()}` : `${labels[i]}: ${c}`) : c)); // a block without a mineral name (e.g. cation proportions) is not used
    return [head, ...rows.slice(h + 1)];
  }
  /** Decide the table layout: Phase_Oxide columns go straight to the batch; one analysis per row goes through the preview. */
  function ingest(rows, sameBook) {
    if (!sameBook) { $("batchSheetBox").textContent = ""; $("batchSheetBox").hidden = true; }
    rows = normaliseTable(rows);
    const prev = $("batchPreview"); prev.hidden = true; prev.textContent = "";
    if (!rows.length) { toast("The file is empty."); return; }
    const head = rows[0].map((h) => String(h).trim());
    if (head.some((h) => (colKey(h) || {}).ph)) { runBatch(rows); return; }
    const ox = head.map(oxKey).map((k, i, a) => (a.indexOf(k) === i ? k : null)), iPhase = head.findIndex((h) => /^(phase|mineral)s?$/i.test(h)), iSample = head.findIndex((h) => NAME_COL.test(h));
    if (ox.filter(Boolean).length < 3) { runBatch(rows); return; } // not an oxide table: let the batch report the unknown columns
    const cond = (k) => head.findIndex((h) => (colKey(h) || {}).k === k), iP = cond("P_kbar"), iT = cond("T_C"), items = []; let nMiss = 0, name = "";
    for (const r of rows.slice(1)) {
      const comp = {}; name = (iSample >= 0 && String(r[iSample] ?? "").trim()) || name; // a blank name below or beside a merged cell belongs to the name before it
      ox.forEach((k, i) => { const c = String(r[i] ?? "").trim(); if (k && MISSING.test(c)) nMiss++; const x = toNum(c); if (k && c !== "" && Number.isFinite(x) && x >= 0) comp[k] = x; });
      Object.assign(comp, totalIron(comp)); for (const k of IRON.slice(1)) delete comp[k];
      if (!Object.values(comp).some((v) => v > 0)) continue;
      const g = L.classifyMineral(comp), declared = iPhase >= 0 ? String(r[iPhase] ?? "").trim() : "", code = declared ? phaseCode(declared) : null;
      items.push({ sample: name, declared, comp, g, phase: STAT_ROW.test(name) ? "" : code || (g.supported && !(declared && g.phase === "Liq") ? g.phase : ""), P: iP >= 0 ? r[iP] : "", T: iT >= 0 ? r[iT] : "" });
    }
    if (!items.length) { toast("No oxide analyses were found in the file."); return; }
    prev.hidden = false;
    const unused = head.filter((h, i) => h && !ox[i] && ![iPhase, iSample, iP, iT].includes(i) && !/^total$/i.test(h));
    prev.appendChild(el("p", { class: "form-hint", text: `${items.length} analyses, one per row${iPhase >= 0 ? "" : "; no Phase column, so each mineral was guessed from its stoichiometry"}. Check the phase of each row, then run the batch. Rows with the same Sample name form one sample (several analyses of one phase are averaged, leaving out missing values)${iSample >= 0 ? "" : "; with no Sample column all rows are treated as one sample"}.${unused.length ? ` Columns not used: ${unused.slice(0, 15).join(", ")}${unused.length > 15 ? ` and ${unused.length - 15} more` : ""}.` : ""}${ox.some((k) => /^Fe2O3/.test(k || "")) ? (ox.includes("FeOt") ? " Total iron was taken from the FeOt column; Fe₂O₃ was not added." : " Fe₂O₃ was converted to FeO for total iron.") : ""}${nMiss ? ` ${nMiss} cells such as n.d. or b.d.l. were read as missing values, not 0.` : ""}` }));
    const tb = el("tbody");
    for (const it of items) {
      const sel = el("select", { class: "select-input", "aria-label": "Phase" }, [el("option", { value: "", text: "skip this row" })].concat(Object.keys(PHASE_LABEL).filter((p) => p !== "Trace").map((p) => el("option", { value: p, text: `${p} · ${phaseName(p)}` }))));
      sel.value = it.phase; sel.addEventListener("change", () => { it.phase = sel.value; });
      const note = it.declared ? (phaseCode(it.declared) ? `stated: ${it.declared}` : `"${it.declared}" not recognised; ${it.phase ? `guess: ${it.g.name}` : "row skipped unless you choose a phase"}`) : `guess: ${it.g.name}${it.g.supported ? "" : " (no equations for this mineral)"}`;
      tb.appendChild(el("tr", {}, [el("td", { text: it.sample || "—" }), el("td", {}, [sel]), el("td", { text: note }),
        el("td", {}, [el("span", { class: "badge " + (it.g.ambiguous || it.g.score < 0.85 ? "badge-warning" : "badge-success"), text: `${it.g.name} ${Math.round(it.g.score * 100)} %${it.g.ambiguous ? ", ambiguous" : ""}` })]), el("td", { text: it.g.total.toFixed(2) })]));
    }
    prev.appendChild(el("div", { class: "table-responsive" }, [el("table", { class: "data-table compact-table" }, [el("thead", {}, [el("tr", {}, ["Sample", "Use as", "Source", "Stoichiometric guess", "Total (wt%)"].map((t) => el("th", { text: t })))]), tb])]));
    const go = el("button", { type: "button", class: "btn btn-primary" }, [el("span", { text: "Run batch with these phases" })]);
    const match = el("button", { type: "button", class: "btn btn-ghost", id: "previewMatchBtn", title: "Each analysis stays its own row, and every mineral is tested against every melt of the table" }, [el("span", { text: "Match each mineral with the melts" })]);
    const run = (single) => {
      if (single && !(items.some((it) => it.phase === "Liq") && items.some((it) => L.MATCH_PHASES.includes(it.phase)))) { toast("Matching needs at least one melt (Liq) and one clinopyroxene, orthopyroxene, amphibole, olivine or plagioclase."); return; }
      const groups = new Map(), count = {};
      for (const it of items) { if (!it.phase) continue; let k = it.sample || (single ? "" : "Sample 1"); if (single) { const b = `${k} ${it.phase}`.trim(); count[b] = (count[b] || 0) + 1; k = `${b} ${count[b]}`; } if (!groups.has(k)) groups.set(k, { P: "", T: "", ph: {} }); const g = groups.get(k); (g.ph[it.phase] = g.ph[it.phase] || []).push(it.comp); for (const c of ["P", "T"]) if (String(g[c]).trim() === "") g[c] = it[c] ?? ""; }
      const phs = [...new Set(items.map((it) => it.phase).filter(Boolean))], cols = phs.flatMap((p) => PHASE_FIELDS(p).filter((f) => oxKey(f)).map((f) => [p, f]));
      const wide = [["Sample"].concat(iP >= 0 ? [head[iP]] : [], iT >= 0 ? [head[iT]] : [], cols.map(([p, f]) => `${p}_${f}`))];
      for (const [k, g] of groups) wide.push([k].concat(iP >= 0 ? [String(g.P)] : [], iT >= 0 ? [String(g.T)] : [], cols.map(([p, f]) => { const a = (g.ph[p] || []).map((c) => c[f]).filter(Number.isFinite); return a.length ? String(+(a.reduce((s, x) => s + x, 0) / a.length).toPrecision(8)) : ""; })));
      runBatch(wide).then(() => { if (single) matchBatch(); });
    };
    go.addEventListener("click", () => run(false)); match.addEventListener("click", () => run(true));
    prev.appendChild(el("div", { class: "action-buttons-group" }, [go, match]));
  }
  function openBatchSample(i) {
    const b = batchSamples[i]; if (!b) return;
    const sysKey = Object.keys(L.SYSTEMS).filter((k) => L.SYSTEMS[k].phases.every((p) => b.sample[p])).sort((x, y) => L.SYSTEMS[y].phases.length - L.SYSTEMS[x].phases.length)[0]; // the system that uses most of the phases
    if (!sysKey) { toast("No equation system matches the phases of this sample."); return; }
    restore({ system: sysKey, P: b.P, T: b.T, opt: state.opt, sample: JSON.parse(JSON.stringify(b.sample)) });
    $("presetSelect").value = ""; goTab("tab-calc"); toast(`Opened ${b.name || "sample"} in the calculator`);
  }

  // ------------------------------------------------------------------ catalogue
  function initCatalog() {
    const body = $("catalogBody"), sel = $("catalogEvidence"), plain = (t) => t.toLowerCase().replace(/&/g, "and").replace(/[‐-–]/g, "-");
    const ev = (e) => {
      const r = evidence[e.id]; if (!r) return el("span", { text: "–" });
      const [cls, text] = EVIDENCE_TEXT[r.level];
      return el("div", {}, [el("span", { class: "badge " + cls, text }), r.level === "printed" ? null : el("div", { class: "form-hint", text: r.source.join("; ") }), r.tests ? el("div", { class: "form-hint", text: "Compared with experiments or rocks: " + r.tests.join("; ") }) : null]);
    }, checkedBy = (r, k) => r.level === k || (k === "experiments" && !!r.tests);
    const domain = (e) => { const d = Object.values(L.DOMAINS() || {}).find((x) => x.equations.includes(e.id)); return d ? `Distance to calibration data: ${d.label} (n = ${d.n})` : L.statedRange(e.id, NaN) ? "Compared with the stated T or P range" : e.prange || e.field ? "Pressure compared with the calibration" : e.trange ? "Temperature compared with the calibration" : e.limit ? "Composition compared with the stated limits" : "Range not checked by the app"; };
    const render = () => {
      body.textContent = "";
      const words = plain($("catalogSearch").value).split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const e of L.EQUATIONS) {
        const r = evidence[e.id];
        if (sel.value && (!r || !checkedBy(r, sel.value))) continue;
        const txt = plain([e.name, KIND_NAME[e.kind], L.SYSTEMS[e.system].name, ...[...new Set([...L.mineralsOf(e), ...(e.sat || [])])].flatMap((m) => L.MINERALS[m]), e.range, e.doi || "", e.ref || ""].join(" "));
        if (!words.every((w) => txt.includes(w))) continue;
        shown++;
        body.appendChild(el("tr", {}, [
          el("td", { "data-label": "Equation" }, [el("div", { class: "eq-name" }, [el("span", { class: `kind-dot kind-${e.kind}` }), e.name]), el("div", { class: "form-hint", text: `${KIND_NAME[e.kind]} · ${L.SYSTEMS[e.system].name}` }),
            el("div", { class: "eq-doi" }, [e.doi ? el("a", { href: "https://doi.org/" + e.doi, target: "_blank", rel: "noopener noreferrer", text: e.doi }) : el("span", { text: e.ref || "" })])]),
          el("td", { "data-label": "Error (1σ)", text: L.errText(e) }), el("td", { "data-label": "How it was checked" }, [ev(e)]),
          el("td", { "data-label": "Calibration" }, [subOx(e.range), el("div", { class: "form-hint", text: domain(e) })])]));
      }
      if (!shown) body.appendChild(el("tr", {}, [el("td", { colspan: "4", class: "form-hint", text: "No equation matches. Try an author, a mineral or a DOI, or choose “All evidence levels”." })]));
      $("catalogCount").textContent = shown === L.EQUATIONS.length ? String(shown) : `${shown} of ${L.EQUATIONS.length}`;
    };
    $("catalogSearch").addEventListener("input", render); sel.addEventListener("change", render);
    render();
    fetch("docs/evidence.json").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j) return;
      evidence = j.equations;
      for (const [k, [, t]] of Object.entries(EVIDENCE_TEXT)) sel.appendChild(el("option", { value: k, text: `${t[0].toUpperCase()}${t.slice(1)} (${Object.values(evidence).filter((r) => checkedBy(r, k)).length})` }));
      render(); compute();
    }).catch(() => {}); // without it the evidence is not shown
  }

  // ------------------------------------------------------------------ dialogs (share, feedback)
  const enc = encodeURIComponent;
  const appUrl = () => `${location.origin}${location.pathname}`;
  const stateUrl = () => `${appUrl()}#state=${enc(JSON.stringify(snapshot()))}`;
  const icon = (id) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "ico"); s.innerHTML = `<use href="#${id}"/>`; return s; };
  function copyText(text, btn) {
    const done = () => {
      toast("Copied to the clipboard");
      if (!btn) return;
      const lab = btn.querySelector("span"), old = lab && lab.textContent;
      btn.classList.add("copied"); if (lab) lab.textContent = "Copied";
      setTimeout(() => { btn.classList.remove("copied"); if (lab) lab.textContent = old; }, 1600);
    };
    return (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done, () => prompt("Copy this text:", text));
  }
  // paste box (no clipboard permission prompt); prompt() would drop the line breaks of a table
  function pasteDialog(title, cb) {
    const d = $("pasteDialog"), t = $("pasteText"); $("pasteTitle").textContent = title; t.value = "";
    $("pasteOk").onclick = () => { d.close(); if (t.value.trim()) cb(t.value); };
    openDialog(d); t.focus();
  }
  function nameDialog(title, value, cb) {
    const d = $("nameDialog"), t = $("nameText"); $("nameTitle").textContent = title; t.value = value;
    $("nameOk").onclick = () => { const v = t.value.trim().slice(0, 80); if (!v) return; d.close(); cb(v); };
    t.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("nameOk").click(); } };
    openDialog(d); t.focus(); t.select();
  }
  function openDialog(d) { d.classList.remove("closing"); if (!d.open) d.showModal(); }
  function closeDialog(d) {
    if (REDUCED) { d.close(); return; }
    d.classList.add("closing");
    setTimeout(() => { d.classList.remove("closing"); d.close(); }, 180);
  }
  function initDialogs() {
    for (const d of document.querySelectorAll("dialog.modal")) {
      d.addEventListener("click", (ev) => { if (ev.target === d) closeDialog(d); }); // backdrop click
      d.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeDialog(d)));
      d.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copyText($(b.dataset.copy).value, b)));
    }
    document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const d = $(b.dataset.open);
      if (d.id === "feedbackDialog") refreshFeedback();
      openDialog(d);
    }));
  }

  function phasesEntered() { return L.SYSTEMS[state.system].phases.filter((ph) => state.sample[ph] && Object.values(state.sample[ph]).some((v) => v > 0)); }
  function summaryText() {
    const sys = L.SYSTEMS[state.system];
    const lines = [`LithoPT v${L.VERSION} · ${sys.name}`,
      `Evaluated with P ${state.P == null ? "not given" : `= ${state.P} kbar`} (thermometers) and T ${state.T == null ? "not given" : `= ${state.T} °C`} (barometers)`,
      `Phases: ${phasesEntered().map((ph) => PHASE_LABEL[ph]).join(", ") || "none entered"}`, "",
      "Results (error; calibration domain):"];
    for (const r of lastRows) lines.push(`• ${r.e.name}: ${r.txt}${r.note ? ` (${r.note})` : ` (error ${L.errText(r.e, prepared(), state.opt)}${r.a ? `; ${r.a.status}` : ""})`}`);
    const t = lastPt && lastPt.det.converged ? lastPt : null;
    if (t) {
      const z = depthOf(t.det.P_kbar);
      lines.push("", `P–T solution, ${L.EQ[t.tId].name} + ${L.EQ[t.pId].name}: ${fmt(t.det.T_K - 273.15)} °C, ${fmt(t.det.P_kbar, 2)} kbar${Number.isFinite(z) ? `, ≈ ${fmt(z, 1)} km` : ""}${t.sig !== sig() ? " (inputs changed since this solution)" : ""}`);
      if (t.mc && t.mc.T_C) lines.push(`Monte Carlo (N = ${t.mc.N}): T ${fmt(t.mc.T_C.median)} ± ${fmt(t.mc.T_C.sd)} °C, P ${fmt(t.mc.P_kbar.median, 2)} ± ${fmt(t.mc.P_kbar.sd, 2)} kbar, ρ = ${fmt(t.mc.rho, 3)}`);
    }
    const ml = mlEstimate();
    if (ml && !ml.tooDeep) lines.push(`Neural-network estimate (${ml.only ? "Cpx only" : "Cpx + melt"}, experimental): T ${fmt(ml.T_C, 0)} ± ${fmt(ml.T68, 0)} °C, P ${fmt(Math.max(0, ml.P_kbar), 1)} ± ${fmt(ml.P68, 1)} kbar; composition ${ml.status} the training data`.replace("marginal the", "marginal to the"));
    const eq = eqEstimate();
    if (eq && !eq.high && !(ml && ml.tooDeep)) lines.push(`Pressure equation found by data search (Cpx + melt, experimental, unpublished): P ${fmt(eq.P_kbar, 1)} ± ${fmt(eq.P68, 1)} kbar`);
    const ens = lastEns && lastEns.summaryInDomain;
    if (ens) lines.push(`Model ensemble, weighted by the errors of the equations, pairs within known calibration limits (n = ${ens.n}): T ${fmt(ens.T_C.median)} °C, P ${fmt(ens.P_kbar.median, 2)} kbar; ${lastEns.error ? L.ensembleErrorText(lastEns) : `spread of the pairs ${fmt(ens.T_C.sd)} °C and ${fmt(ens.P_kbar.sd, 2)} kbar, which is not the error`}${lastEns.conflictP || lastEns.conflictT ? " (the equations disagree by more than three times their combined error)" : ""}${lastEns.sig !== sig() ? " (inputs changed since this ensemble)" : ""}`);
    return lines.join("\n");
  }
  const freshPt = () => (lastPt && lastPt.det.converged && lastPt.sig === sig() ? lastPt : null); // the solution of the current inputs, which a link or citation describes
  function citationText() {
    const used = lastRows.filter((r) => !r.note).map((r) => r.e);
    if (freshPt()) used.push(L.EQ[lastPt.tId], L.EQ[lastPt.pId]);
    const bySource = new Map(); // one line per paper, listing the equations taken from it
    for (const e of used) {
      const k = e.doi ? `https://doi.org/${e.doi}` : e.ref || e.name;
      if (!bySource.has(k)) bySource.set(k, new Set());
      bySource.get(k).add(e.name);
    }
    const lines = [`Tiwari, K. (2027). LithoPT: browser-based thermobarometry with calibration-domain diagnostics and model-choice uncertainty (Version v${L.VERSION}) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24341232`, "",
      "Original calibrations used (cite each):", ...[...bySource].map(([k, n]) => `• ${[...n].join("; ")}: ${k}`)];
    return lines.join("\n");
  }
  function initShare() {
    $("shareBtn").addEventListener("click", () => {
      const url = stateUrl(), sum = summaryText(), sys = L.SYSTEMS[state.system].name;
      $("shareStateUrl").value = url; $("shareAppUrl").value = appUrl();
      $("shareStateInfo").textContent = `${L.SYSTEMS[state.system].phases.length} phases · ${(url.length / 1024).toFixed(1)} kB`;
      $("shareSummary").value = sum; $("shareCite").value = citationText();
      const t = freshPt() ? ` — ${fmt(lastPt.det.T_K - 273.15, 0)} °C, ${fmt(lastPt.det.P_kbar, 1)} kbar` : "";
      const short = `Thermobarometry with LithoPT: ${sys}${t}`;
      const via = $("shareVia"); via.textContent = "";
      for (const [name, ic, cls, href] of [
        ["Email", "i-mail", "sv-mail", `mailto:?subject=${enc(`LithoPT: ${sys}`)}&body=${enc(`${sum}\n\nOpen this calculation: ${url}`)}`],
        ["WhatsApp", "i-chat", "sv-wa", `https://api.whatsapp.com/send?text=${enc(`${short}\n${url}`)}`],
        ["Telegram", "i-send", "sv-tg", `https://t.me/share/url?url=${enc(url)}&text=${enc(short)}`],
        ["X", "i-x", "sv-x", `https://twitter.com/intent/tweet?text=${enc(short)}&url=${enc(url)}`],
        ["LinkedIn", "i-share", "sv-li", `https://www.linkedin.com/sharing/share-offsite/?url=${enc(appUrl())}`]])
        via.appendChild(el("a", { class: `share-tile ${cls}`, href, target: "_blank", rel: "noopener noreferrer" }, [icon(ic), el("span", { text: name })]));
      openDialog($("shareDialog"));
    });
    const ns = $("nativeShareBtn");
    ns.hidden = typeof navigator.share !== "function";
    ns.addEventListener("click", () => navigator.share({ title: "LithoPT calculation", text: $("shareSummary").value, url: $("shareStateUrl").value }).catch(() => {}));
    $("shareSummaryDl").addEventListener("click", () => download("LithoPT_summary.txt", `${$("shareSummary").value}\n\nOpen this calculation: ${$("shareStateUrl").value}\n\nHow to cite:\n${$("shareCite").value}\n`, "text/plain"));
  }

  // Feedback: LithoPT has no server, so the report goes out through the user's own mail program (or copy/download).
  const DEV_EMAIL = "kishantiwari@iitkgp.ac.in";
  const FB_CATS = [
    ["bug", "Bug or error", "i-bug", "What did you do, what did you expect, and what happened instead? Include any error message."],
    ["result", "Questionable result", "i-target", "Which value looks wrong, and what did you expect (e.g. from the paper or another program)?"],
    ["equation", "Request an equation", "i-bulb", "Which calibration (author, year, DOI) should LithoPT add, and for which rocks?"],
    ["data", "Calibration & data", "i-db", "Calibration ranges, domain checks, examples or reference data."],
    ["ux", "Interface & usability", "i-palette", "What was hard to find or use? What would make it easier?"],
    ["other", "General comment", "i-chat", "Anything else you would like to tell us."]];
  const RATING = ["", "Not useful yet", "Somewhat useful", "Useful", "Very useful", "Essential for my work"];
  const fb = { rating: 0, cat: "bug" };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: history not kept */ } } };
  function feedbackReport() {
    const cat = FB_CATS.find((c) => c[0] === fb.cat);
    const lines = [`LithoPT feedback — ${cat[1]}`, `Rating: ${fb.rating ? `${"★".repeat(fb.rating)}${"☆".repeat(5 - fb.rating)} (${fb.rating}/5, ${RATING[fb.rating]})` : "not given"}`];
    if ($("fbName").value.trim()) lines.push(`Name: ${$("fbName").value.trim()}`);
    if ($("fbEmail").value.trim()) lines.push(`Reply to: ${$("fbEmail").value.trim()}`);
    if (!$("fbEqBlock").hidden && $("fbEq").value) lines.push(`Equation: ${L.EQ[$("fbEq").value].name} (${$("fbEq").value})`);
    lines.push("", $("fbMsg").value.trim() || "(no message yet)");
    if ($("fbAttach").checked) lines.push("", "--- Current calculation ---", summaryText(), "", "State (paste into a .json file and use Load JSON):", JSON.stringify(snapshot()));
    if ($("fbEnv").checked) lines.push("", "--- Environment ---", `LithoPT v${L.VERSION}, ${L.EQUATIONS.length} equations`, `Browser: ${navigator.userAgent}`,
      `Screen ${screen.width}×${screen.height}, window ${innerWidth}×${innerHeight}, language ${navigator.language}, theme ${isDark() ? "dark" : "light"}`, `Sent ${new Date().toISOString()}`);
    return lines.join("\n");
  }
  function refreshFeedback() {
    $("fbStars").querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i < fb.rating));
    $("fbStars").dataset.label = RATING[fb.rating] || "Tap a star";
    $("fbCats").querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", b.dataset.cat === fb.cat));
    const cat = FB_CATS.find((c) => c[0] === fb.cat);
    $("fbMsg").placeholder = cat[3];
    $("fbEqBlock").hidden = !(fb.cat === "result" || fb.cat === "data");
    $("fbCount").textContent = `${$("fbMsg").value.length} / 3000`;
    $("fbPreview").textContent = feedbackReport();
    $("fbHistoryLabel").textContent = `History (${store.get("lithopt-feedback", []).length})`;
  }
  function initFeedback() {
    for (let i = 1; i <= 5; i++) {
      const b = el("button", { type: "button", role: "radio", "aria-label": `${i} of 5: ${RATING[i]}`, title: RATING[i] }, [icon("i-star")]);
      b.addEventListener("click", () => { fb.rating = i; refreshFeedback(); });
      $("fbStars").appendChild(b);
    }
    for (const [k, label, ic] of FB_CATS) {
      const b = el("button", { type: "button", class: "chip", role: "radio", "data-cat": k }, [icon(ic), el("span", { text: label })]);
      b.addEventListener("click", () => { fb.cat = k; refreshFeedback(); });
      $("fbCats").appendChild(b);
    }
    for (const e of L.EQUATIONS) $("fbEq").appendChild(el("option", { value: e.id, text: `${L.SYSTEMS[e.system].name}: ${e.name}` }));
    for (const id of ["fbMsg", "fbName", "fbEmail", "fbEq", "fbAttach", "fbEnv"]) $(id).addEventListener("input", refreshFeedback);
    $("fbCopy").addEventListener("click", () => copyText(feedbackReport(), $("fbCopy")));
    $("fbDownload").addEventListener("click", () => download("LithoPT_feedback.txt", feedbackReport(), "text/plain"));
    $("fbForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const msg = $("fbMsg"), mail = $("fbEmail");
      if (!msg.value.trim()) { msg.focus(); msg.classList.add("shake"); setTimeout(() => msg.classList.remove("shake"), 500); toast("Please describe your feedback first"); return; }
      if (!mail.checkValidity()) { mail.focus(); toast("The email address does not look valid"); return; }
      const cat = FB_CATS.find((c) => c[0] === fb.cat)[1], report = feedbackReport();
      const subject = `LithoPT feedback: ${cat}${fb.rating ? ` (${fb.rating}/5)` : ""}`;
      let body = report;
      // Mail programs truncate long mailto links; send the message itself and put the full report on the clipboard.
      if (enc(body).length > 1800) {
        body = `${$("fbMsg").value.trim()}\n\n[The full report, including the calculation, has been copied to your clipboard. Please paste it below.]\n\n`;
        copyText(report);
      }
      location.href = `mailto:${DEV_EMAIL}?subject=${enc(subject)}&body=${enc(body)}`;
      const hist = store.get("lithopt-feedback", []);
      hist.unshift({ date: new Date().toISOString(), cat, rating: fb.rating, message: $("fbMsg").value.trim() });
      store.set("lithopt-feedback", hist.slice(0, 20));
      msg.value = ""; refreshFeedback();
      toast("Your mail program should open with the report — press Send there");
    });
    $("fbHistoryBtn").addEventListener("click", () => {
      const box = $("fbHistory"), show = box.hidden;
      box.hidden = !show; $("fbForm").hidden = show;
      $("fbHistoryBtn").classList.toggle("active", show);
      box.textContent = "";
      const hist = store.get("lithopt-feedback", []);
      if (!hist.length) box.appendChild(el("p", { class: "empty-note", text: "No feedback sent from this browser yet." }));
      for (const h of hist) box.appendChild(el("div", { class: "hist-item" }, [
        el("div", { class: "hist-head" }, [el("span", { class: "badge badge-info", text: h.cat }), el("span", { class: "hist-stars", text: h.rating ? "★".repeat(h.rating) + "☆".repeat(5 - h.rating) : "" }),
          el("span", { class: "form-hint", text: new Date(h.date).toLocaleString() })]),
        el("p", { text: h.message })]));
    });
    refreshFeedback();
  }

  // ------------------------------------------------------------------ manual & glossary (generated by docs/build_manual.py)
  function loadDoc(url, box, onLoad) {
    return fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return url.endsWith(".json") ? r.json() : r.text(); }).then(onLoad).catch(() => {
      box.textContent = "";
      box.append(el("p", { class: "alert-box alert-info", text: "This view needs LithoPT to be served over http(s) (e.g. python -m http.server) or the hosted site. The PDF manual always works: " }),
        el("a", { class: "btn btn-primary btn-sm", href: "docs/LithoPT_User_Manual.pdf", target: "_blank", rel: "noopener" }, [icon("i-doc"), el("span", { text: "Open the PDF manual" })]));
    });
  }
  function scrollToEl(t, block = "start") {
    t.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block });
    t.classList.remove("hit-flash"); void t.offsetWidth; t.classList.add("hit-flash");
  }
  function initManual() {
    let loaded = false;
    const body = $("manualBody"), toc = $("manualToc");
    const load = () => {
      if (loaded) return; loaded = true;
      loadDoc("docs/manual.html", body, (html) => {
        body.innerHTML = html; // our own generated file, same origin
        const chapters = [...body.querySelectorAll("h2")];
        const links = new Map();
        for (const h of chapters) {
          const subs = [];
          for (let n = h.nextElementSibling; n && n.tagName !== "H2"; n = n.nextElementSibling) if (n.tagName === "H3") subs.push(n);
          const a = el("a", { href: `#${h.id}`, class: "toc-l1", text: h.textContent });
          const sub = el("div", { class: "toc-sub" }, subs.map((s) => { const x = el("a", { href: `#${s.id}`, class: "toc-l2", text: s.textContent }); links.set(s, x); return x; }));
          links.set(h, a);
          toc.appendChild(el("div", { class: "toc-group" }, [a, subs.length ? sub : null]));
        }
        toc.addEventListener("click", (ev) => {
          const a = ev.target.closest("a"); if (!a) return;
          ev.preventDefault(); setToc(false); scrollToEl(document.getElementById(a.getAttribute("href").slice(1)));
        });
        // highlight the section being read
        const io = new IntersectionObserver((ents) => {
          for (const en of ents) if (en.isIntersecting) {
            toc.querySelectorAll(".current").forEach((x) => x.classList.remove("current"));
            const a = links.get(en.target); if (!a) continue;
            a.classList.add("current");
            const grp = a.closest(".toc-group"); grp.querySelector(".toc-l1").classList.add("current");
            toc.querySelectorAll(".toc-group.open").forEach((g) => g !== grp && g.classList.remove("open"));
            grp.classList.add("open");
          }
        }, { rootMargin: "-80px 0px -70% 0px" });
        links.forEach((_, h) => io.observe(h));
      });
    };
    document.querySelector('.tab-btn[data-tab="tab-manual"]').addEventListener("click", load);
    // on narrow screens the contents list is collapsed behind a button
    const setToc = (open) => { $("manualTocToggle").setAttribute("aria-expanded", open); document.querySelector(".manual-toc").classList.toggle("toc-open", open); };
    $("manualTocToggle").addEventListener("click", () => setToc($("manualTocToggle").getAttribute("aria-expanded") !== "true"));
    // search: list matching passages; click to jump
    let timer, matches = [], cur = -1;
    const mark = (n) => { body.querySelectorAll(".hit-current").forEach((x) => x.classList.remove("hit-current")); if (n) n.classList.add("hit-current"); };
    const goTo = (i) => { cur = i; $("manualPos").textContent = `${cur + 1} / ${matches.length}`; const n = matches[cur].closest("tr") || matches[cur]; mark(n); scrollToEl(n, "center"); };
    const step = (d) => { if (matches.length) goTo((Math.max(cur, d < 0 ? 0 : -1) + d + matches.length) % matches.length); };
    $("manualPrev").addEventListener("click", () => step(-1)); $("manualNext").addEventListener("click", () => step(1));
    $("manualSearch").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); } });
    $("manualSearch").addEventListener("input", (ev) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const q = ev.target.value.trim().toLowerCase(), hits = $("manualHits");
        toc.querySelectorAll(".search-hit").forEach((x) => x.remove());
        toc.classList.toggle("searching", q.length >= 2);
        hits.textContent = ""; mark(null);
        if (q.length < 2) { matches = []; $("manualNav").hidden = true; return; }
        const found = [...body.querySelectorAll("p, li, td, h2, h3, h4, .m-eq")].filter((n) => n.textContent.toLowerCase().includes(q));
        matches = found; cur = -1; $("manualNav").hidden = !found.length; $("manualPos").textContent = found.length ? `0 / ${found.length}` : "";
        hits.textContent = found.length ? `${found.length} passage${found.length > 1 ? "s" : ""} found${found.length > 40 ? " (first 40 shown)" : ""}` : "No matches";
        for (const [idx, n] of found.slice(0, 40).entries()) {
          const t = n.textContent, i = t.toLowerCase().indexOf(q), from = Math.max(0, i - 40);
          let h = n; while (h && !/^H[234]$/.test(h.tagName)) h = h.previousElementSibling || h.parentElement;
          const a = el("button", { type: "button", class: "search-hit" }, [el("small", { text: h && h !== n ? h.textContent : "" }),
            el("span", {}, [(from ? "…" : "") + t.slice(from, i), el("mark", { text: t.slice(i, i + q.length) }), t.slice(i + q.length, i + q.length + 60) + "…"])]);
          a.addEventListener("click", () => { setToc(false); goTo(idx); });
          toc.appendChild(a);
        }
      }, 150);
    });
    const top = $("manualTop");
    addEventListener("scroll", () => top.classList.toggle("show", scrollY > 900 && $("tab-manual").classList.contains("active")), { passive: true });
    top.addEventListener("click", () => scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" }));
  }
  function initGlossary() {
    let items = null;
    const list = $("glossaryList");
    const render = () => {
      const q = $("glossarySearch").value.trim().toLowerCase();
      const plain = (h) => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };
      const shown = items.filter((g) => !q || (plain(g.term) + " " + plain(g.text)).toLowerCase().includes(q));
      list.textContent = "";
      $("glossaryCount").textContent = shown.length === items.length ? String(items.length) : `${shown.length} of ${items.length}`;
      const letters = new Set();
      shown.forEach((g, i) => {
        const L0 = plain(g.term).trim()[0].toUpperCase();
        const card = el("div", { class: "gl-card", style: `animation-delay:${Math.min(i, 20) * 18}ms` });
        if (!letters.has(L0)) { letters.add(L0); card.id = `gl-${L0}`; }
        const dt = el("h3"); dt.innerHTML = g.term; const dd = el("p"); dd.innerHTML = g.text; // generated, same-origin content
        card.append(dt, dd); list.appendChild(card);
      });
      if (!shown.length) list.appendChild(el("p", { class: "empty-note", text: "No term matches your search." }));
      const bar = $("glossaryLetters"); bar.textContent = "";
      for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
        const b = el("button", { type: "button", text: c });
        if (!letters.has(c)) b.disabled = true;
        b.addEventListener("click", () => scrollToEl($(`gl-${c}`)));
        bar.appendChild(b);
      }
    };
    document.querySelector('.tab-btn[data-tab="tab-glossary"]').addEventListener("click", () => {
      if (items) return;
      items = [];
      loadDoc("docs/glossary.json", list, (data) => { items = data.sort((a, b) => a.term.localeCompare(b.term)); render(); });
    });
    $("glossarySearch").addEventListener("input", () => items && items.length && render());
  }

  // ------------------------------------------------------------------ state I/O
  function download(name, text, type) {
    const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    toast(`Saved ${name} to your downloads`);
  }
  // P–T, Monte Carlo, depth and ensemble settings: saved with a calculation (only those changed) so that a link gives the same uncertainties
  const SET_NUM = { ptPmin: [-10, 200], ptPmax: [-10, 200], mcN: [100, 20000], mcRel: [0, 100], mcFloor: [0, 100], mcH2O: [0, 20], mcSeed: [-1e9, 1e9], depthRho: [1000, 6000], depthH1: [0, 700], depthRho2: [1000, 6000] };
  function settings() {
    const out = {};
    for (const id of Object.keys(SET_NUM)) if ($(id).value !== $(id).defaultValue && readNum(id) != null) out[id] = readNum(id);
    for (const id of ["mcCal", "ensRestricted"]) if ($(id).checked !== $(id).defaultChecked) out[id] = $(id).checked;
    if ($("depthModel").value !== "constant") out.depthModel = $("depthModel").value;
    if (ensExclude.size) out.exclude = [...ensExclude];
    if (Object.keys(ensChoice).length) out.systems = { ...ensChoice };
    return out;
  }
  function applySettings(o) {
    for (const [id, [lo, hi]] of Object.entries(SET_NUM)) $(id).value = Number.isFinite(o[id]) && o[id] >= lo && o[id] <= hi ? o[id] : $(id).defaultValue;
    for (const id of ["mcCal", "ensRestricted"]) $(id).checked = typeof o[id] === "boolean" ? o[id] : $(id).defaultChecked;
    $("depthModel").value = Object.keys(L.DEPTH_MODELS).includes(o.depthModel) ? o.depthModel : "constant"; $("depthLayer").hidden = $("depthModel").value !== "two_layer";
    ensExclude.clear(); if (Array.isArray(o.exclude)) for (const id of o.exclude) if (Object.hasOwn(L.EQ, id)) ensExclude.add(id);
    for (const k of Object.keys(ensChoice)) delete ensChoice[k];
    for (const k of Object.keys(L.SYSTEMS)) if (o.systems && typeof o.systems[k] === "boolean") ensChoice[k] = o.systems[k];
  }
  function snapshot() { return { set: settings(), lithopt: L.VERSION, system: state.system, P: state.P, T: state.T, opt: state.opt, sample: state.sample, pt: ptAuto && !(lastPt && lastPt.sig === sig()) ? null : [$("ptThermo").value, $("ptBaro").value], preset: $("presetSelect").value }; }
  function restore(obj) {
    if (!obj || !L.SYSTEMS[obj.system]) throw new Error("Not a LithoPT state");
    const clean = {};
    for (const [ph, comp] of Object.entries(obj.sample || {})) {
      if (!PHASE_LABEL[ph] || typeof comp !== "object") continue;
      clean[ph] = {};
      for (const f of PHASE_FIELDS(ph)) if (Number.isFinite(comp[f])) clean[ph][f] = comp[f];
    }
    if (obj.sample && obj.sample.Granite === true) clean.Granite = true;
    if (obj.sample && Object.hasOwn(L.AL2SIO5, obj.sample.Al2SiO5)) clean.Al2SiO5 = obj.sample.Al2SiO5;
    if (obj.sample && typeof obj.sample.MeltWith === "string") { const v = obj.sample.MeltWith.split("+").filter((k) => Object.hasOwn(L.MELT_MINERALS, k)).join("+"); if (v) clean.MeltWith = v; }
    // options come from untrusted links/files: accept only known keys with the expected type
    const o = obj.opt && typeof obj.opt === "object" ? obj.opt : {}, opt = { gammaGrs: 1, cpxFe2: "total" };
    for (const [k, [lo, hi]] of Object.entries(OPT_NUM)) if (Number.isFinite(o[k]) && o[k] >= lo && o[k] <= hi) opt[k] = o[k];
    if (o.cpxFe2 === "lindsley") opt.cpxFe2 = "lindsley";
    if (o.feMode && typeof o.feMode === "object") for (const [ph, m] of Object.entries(o.feMode)) {
      if (!(ph in L.FE3_PHASES) || !m) continue;
      if (m.mode === "droop" && L.FE3_PHASES[ph]) (opt.feMode = opt.feMode || {})[ph] = { mode: "droop" };
      else if (m.mode === "fixed" && Number.isFinite(m.ratio) && m.ratio >= 0 && m.ratio <= 1) (opt.feMode = opt.feMode || {})[ph] = { mode: "fixed", ratio: m.ratio };
    }
    const inR = (v, lo, hi, d) => Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : d; // links and files may carry absurd P or T
    Object.assign(state, { system: obj.system, P: obj.P === null ? null : inR(obj.P, 0, 200, 0), T: obj.T === null ? null : inR(obj.T, -273, 3000, 0), sample: clean, opt });
    $("systemSelect").value = state.system; $("condP").value = state.P; $("condT").value = state.T;
    $("condP").removeAttribute("aria-invalid"); $("condT").removeAttribute("aria-invalid");
    $("presetSelect").value = typeof obj.preset === "string" && PRESETS[obj.preset] ? obj.preset : "";
    if (obj.set && typeof obj.set === "object") applySettings(obj.set); // examples and older links have none: the user's settings stay
    renderPhaseInputs();
    ptAuto = !(Array.isArray(obj.pt) && obj.pt.some((id) => Object.hasOwn(L.EQ, id)));
    if (!ptAuto) { refreshPtSelects(); if (L.EQ[obj.pt[0]]) $("ptThermo").value = obj.pt[0]; if (L.EQ[obj.pt[1]]) $("ptBaro").value = obj.pt[1]; }
  }
  function loadPreset(key, quiet) {
    const p = PRESETS[key];
    restore({ system: p.system, P: p.P, T: p.T, sample: JSON.parse(JSON.stringify(p.sample)), pt: p.pt, preset: key });
    $("presetSelect").value = key;
    if (!quiet) toast(`Loaded: ${p.label}`);
  }

  // ------------------------------------------------------------------ init
  document.addEventListener("DOMContentLoaded", () => {
    $("versionLabel").textContent = `v${L.VERSION} · ${L.EQUATIONS.length} equations`;
    window.LithoPTApp = { snapshot }; // read-only hook used by the end-to-end tests
    document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-selected", x === b); });
      document.querySelectorAll(".tab-content").forEach((p) => p.classList.toggle("active", p.id === b.dataset.tab));
      const tt = document.querySelector(".topbar-title");
      $("pageTitle").textContent = b.dataset.title; $("pageSub").textContent = b.dataset.sub;
      tt.classList.remove("swap"); void tt.offsetWidth; tt.classList.add("swap"); // restart the title animation
      if (b.dataset.tab === "tab-pt") { autoPair(); drawPt(); $("ptStale").hidden = !(lastPt && lastPt.sig !== sig()); }
      if (scrollY > 0) scrollTo(0, 0); // each tab starts at its top, important on phones
      if (!tabPop && history.state?.tab !== b.dataset.tab) history.pushState({ tab: b.dataset.tab }, "", location.pathname + location.search + "#" + b.dataset.tab.slice(4));
    }));
    history.replaceState({ tab: document.querySelector(".tab-btn.active")?.dataset.tab }, "");
    const hashTab = location.hash.match(/^#(batch|calc|catalog|formula|glossary|manual|pt)$/); // deep links such as /#batch open that tab
    addEventListener("hashchange", () => { const h = location.hash.match(/^#(batch|calc|catalog|formula|glossary|manual|pt)$/); if (h && !document.querySelector(`.tab-btn.active[data-tab="tab-${h[1]}"]`)) goTab("tab-" + h[1]); });
    if (hashTab) { tabPop = true; goTab("tab-" + hashTab[1]); tabPop = false; history.replaceState({ tab: "tab-" + hashTab[1] }, ""); }
    addEventListener("popstate", (ev) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const t = ev.state && ev.state.tab; if (t) { tabPop = true; goTab(t); tabPop = false; } });
    $("themeToggleBtn").addEventListener("click", () => {
      const t = isDark() ? "light" : "dark";
      const root = document.documentElement;
      root.classList.add("theme-switching"); root.dataset.theme = t; // switch at once: colour transitions stall when no frames are drawn
      setTimeout(() => root.classList.remove("theme-switching"), 50);
      try { localStorage.setItem("lithopt-theme", t); } catch (e) { /* storage unavailable: theme lasts for this page only */ }
      drawPt();
    });
    const ps = $("presetSelect");
    for (const [k, p] of Object.entries(PRESETS)) ps.appendChild(el("option", { value: k, text: p.label }));
    const SAVED = "lithopt-saved";
    const savedGroup = el("optgroup", { label: "Saved in this browser" });
    const renderSaved = () => {
      savedGroup.textContent = "";
      for (const name of Object.keys(store.get(SAVED, {})).sort()) savedGroup.appendChild(el("option", { value: "saved:" + name, text: name }));
      savedGroup.appendChild(el("option", { value: "__save", text: "＋ Save current sample…" }));
      if (savedGroup.children.length > 1) savedGroup.appendChild(el("option", { value: "__delete", text: "✕ Delete a saved sample…" }));
    };
    ps.appendChild(savedGroup); renderSaved();
    let lastSaved = "";
    ps.addEventListener("change", () => {
      const v = ps.value; if (!v) return;
      if (v === "__save" || v === "__delete") {
        ps.value = "";
        nameDialog(v === "__save" ? "Save the current sample as" : "Delete the saved sample named", v === "__save" ? lastSaved : lastSaved || Object.keys(store.get(SAVED, {}))[0] || "", (name) => {
          const all = store.get(SAVED, {});
          if (v === "__save") { if (name in all && name !== lastSaved && !confirm(`Replace the saved sample “${name}”?`)) return; all[name] = snapshot(); lastSaved = name; toast(`Saved “${name}” in this browser`); }
          else if (name in all) { delete all[name]; toast(`Deleted “${name}”`); } else { toast(`No saved sample named “${name}”`); return; }
          store.set(SAVED, all); renderSaved(); if (v === "__save") ps.value = "saved:" + name;
        });
        return;
      }
      if (v.startsWith("saved:")) { const name = v.slice(6), st = store.get(SAVED, {})[name]; try { restore(st); lastSaved = name; toast(`Loaded “${name}”`); } catch (e) { toast("That saved sample could not be read"); } return; }
      loadPreset(v);
    });
    // keyboard: Ctrl/⌘+Enter solves P–T; 1–7 switch tabs; ? lists the shortcuts
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") { ev.preventDefault(); goTab("tab-pt"); $("runPtBtn").click(); return; }
      const t = ev.target, typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (typing || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector("dialog[open]")) return;
      const tabs = document.querySelectorAll(".tab-btn");
      if (/^[1-9]$/.test(ev.key) && tabs[+ev.key - 1]) { tabs[+ev.key - 1].click(); return; }
      if (ev.key === "?" || (ev.shiftKey && ev.code === "Slash")) openDialog($("keysDialog"));
    });
    buildSystemSelect();
    // each part of the page starts independently, so one failure cannot leave the rest unwired
    for (const init of [initFormula, initBatch, initCatalog, initDiagramTools, initReports, initAdvisor]) { try { init(); } catch (e) { console.error(e); } }
    $("batchPasteBtn").addEventListener("click", () => pasteDialog("Paste the table here (one row per line)", (t) => ingest(parseCsv(t))));
    for (const id of ["ptThermo", "ptBaro"]) $(id).addEventListener("change", () => { ptAuto = false; $("ptAutoHint").hidden = true; });
    $("runPtBtn").addEventListener("click", () => busy($("runPtBtn"), runPt));
    $("runEnsBtn").addEventListener("click", () => busy($("runEnsBtn"), runEnsemble));
    for (const [k, m] of Object.entries(L.DEPTH_MODELS)) $("depthModel").appendChild(el("option", { value: k, text: m.name }));
    $("depthModel").addEventListener("change", () => { $("depthLayer").hidden = $("depthModel").value !== "two_layer"; });
    for (const id of ["depthModel", "depthRho", "depthH1", "depthRho2"]) $(id).addEventListener("input", () => { if ($("ptDepth") && lastPt) $("ptDepth").textContent = depthText(lastPt.det.P_kbar); drawPt(); });
    $("exportPngBtn").addEventListener("click", () => { drawPt(1, null, true); const href = $("ptCanvas").toDataURL("image/png"); drawPt(); /* light, as the SVG and the report */ const a = el("a", { href, download: "LithoPT_PT.png" }); document.body.appendChild(a); a.click(); a.remove(); toast("Saved LithoPT_PT.png to your downloads"); });
    document.addEventListener("click", (ev) => { const a = ev.target.closest && ev.target.closest('a[href="#privacy"]'); if (a) { ev.preventDefault(); openDialog($("privacyDialog")); } });
    initDialogs(); initShare(); initFeedback(); initManual(); initGlossary();
    $("saveJsonBtn").addEventListener("click", () => download("LithoPT_state.json", JSON.stringify(snapshot(), null, 2), "application/json"));
    $("loadJsonInput").addEventListener("change", (ev) => {
      const f = ev.target.files[0]; if (!f) return; ev.target.value = "";
      f.text().then((t) => { try { restore(JSON.parse(t)); toast("State loaded"); } catch (e) { toast("This file is not a valid LithoPT state (.json saved with “Save JSON”)"); } });
    });
    let badLink = false;
    const fromHash = () => {
      const h = location.hash.match(/^#state=(.*)$/);
      if (!h) return false;
      try { restore(JSON.parse(decodeURIComponent(h[1]))); toast("Calculation restored from link"); return true; }
      catch (e) { history.replaceState(history.state, "", location.pathname + location.search); badLink = true; setTimeout(() => toast("The link is damaged or incomplete, so it was ignored"), 0); return false; }
    };
    const saved = store.get("lithopt-session", null);
    if (!fromHash()) { try { if (!saved) throw 0; restore(saved); if (!badLink) toast("Restored your last session"); } catch (e) { loadPreset("pelite", true); } } // first visit: no message over the header; the System card names the example
    const core = (x) => JSON.stringify([x.system, x.P, x.T, x.sample, x.opt, x.set]), first = core(snapshot()); // an untouched first visit is not saved, so the next load is not called a restored session
    const keep = () => { const sn = snapshot(); if (saved || core(sn) !== first) store.set("lithopt-session", sn); };
    addEventListener("pagehide", keep); document.addEventListener("visibilitychange", () => document.hidden && keep());
    // first-run guide: shown until dismissed (remembered per browser)
    const guide = $("firstRun"), seen = () => { try { return localStorage.getItem("lithopt-guide") === "1"; } catch (e) { return false; } };
    const hideGuide = () => { guide.hidden = true; try { localStorage.setItem("lithopt-guide", "1"); } catch (e) { /* not remembered */ } };
    guide.hidden = seen();
    $("guideDismiss").addEventListener("click", hideGuide);
    $("guideExample").addEventListener("click", () => { ps.value = "basalt"; loadPreset("basalt"); $("resultsBody").closest(".table-responsive").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" }); });
    window.addEventListener("hashchange", fromHash); // links opened while the app is already open
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  });
})();
