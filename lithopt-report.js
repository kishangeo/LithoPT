/**
 * LithoPT interpretation report v4.13.0
 * Author: Kishan Tiwari <kishantiwari@iitkgp.ac.in>
 *
 * DOM-free: builds a Markdown report from a calculation (and converts that Markdown to HTML for the
 * on-screen preview and the print/PDF view). All numbers come from lithopt-core.js; this file only
 * arranges and explains them. Runs in browsers (window.LithoPTReport) and Node.js (module.exports).
 * License: MIT
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LithoPTReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "—");
  const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => " --- ").join("|")}|`].concat(rows.map((r) => `| ${r.join(" | ")} |`)).join("\n");
  const given = (v, d, u) => (Number.isFinite(v) ? `an assumed ${f(v, d)} ${u}` : `an unknown ${u === "kbar" ? "pressure" : "temperature"} (field empty, so equations that need it give no result)`);
  const median = (a) => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };

  const BASIS_NAME = { Grt: "Garnet", Cpx: "Clinopyroxene", Opx: "Orthopyroxene", Ol: "Olivine", Sp: "Spinel", Ilm: "Ilmenite", Pl: "Plagioclase", Kfs: "Alkali feldspar", Bt: "Biotite", Ms: "Muscovite", Chl: "Chlorite", Crd: "Cordierite", Cal: "Calcite", Amp: "Amphibole" };
  const PHASE_NAME = Object.assign({ Liq: "Melt (glass)", Trace: "Trace-element and Raman data" }, BASIS_NAME);
  const METAMORPHIC = ["grt_bt", "gasp", "grt_bt_pl", "grt_ms", "grt_ms_pl", "bt_ms", "bt_only", "ms_only", "grt_crd", "cal_dol", "chl_qz", "grt_cpx", "grt_opx", "grt_cpx_pl", "grt_opx_pl", "grt_amp_pl"], MANTLE = ["two_px", "ol_sp", "grt_only"];
  const REE = (e) => /(Liang20\d\d|Pickles2016)$/.test(e.id);
  const AL_IN_OL = /^T_(Wan2008|Coogan2014)$/, EXCHANGE_T = (e) => e.kind === "T" && !REE(e) && !AL_IN_OL.test(e.id) && (["grt_bt", "grt_ms", "grt_crd", "grt_cpx", "ol_sp"].includes(e.system) || /^T_(Harley1984|Sudholz2022_GrtOpx|Nimis2010_GrtOpx)$/.test(e.id));

  /** What kind of equilibrium an equation records, and what that implies for its use. */
  function mechanism(e) {
    if (REE(e)) return ["Rare earth element partitioning", "Each rare earth element is distributed between the two minerals according to its ionic radius, temperature and, with garnet, pressure; one line through all elements gives the result. These elements diffuse more slowly than Fe, Mg and Ca, so in rocks that cooled slowly they record an earlier, higher temperature than exchange thermometers. Alteration and melts passing through the rock change the light rare earth elements first."];
    if (/^T_(HarleyGreen1982|AranovichBerman1997|Pattison2003)$/.test(e.id)) return ["Al in orthopyroxene with garnet", "Orthopyroxene takes up more Al as temperature rises and less as pressure rises. Al diffuses much more slowly than Fe and Mg, so in slowly cooled granulites the result is usually closer to the peak than Fe–Mg exchange temperatures. It needs a good Al analysis: 0.01 in Al/2 per 6 oxygens changes the result by 15–50 °C, most where Al is low. Aranovich & Berman (1997) rests on reversed experiments but uses the Fe end-members, so late Fe–Mg exchange lowers it too; Harley & Green (1982) reacts less to that, and the method of Pattison et al. (2003) corrects for it."];
    if (AL_IN_OL.test(e.id)) return ["Al in olivine with spinel", "Olivine takes up more Al from spinel or chromite as temperature rises. Al is expected to diffuse much more slowly in olivine than Fe and Mg, so the result keeps a higher temperature than Fe–Mg exchange. Olivine holds little Al (often below 0.1 wt% Al₂O₃), so the quality of that analysis decides."];
    if (EXCHANGE_T(e)) return ["Fe–Mg cation exchange", "Exchange reactions have a small volume change and a large entropy change, so they are sensitive to temperature and only weakly to pressure. Fe–Mg diffusion continues during slow cooling, so the result can record a closure temperature below the peak."];
    if (e.kind === "P" && ["grt_bt", "gasp", "grt_bt_pl", "grt_ms_pl", "grt_opx", "grt_cpx_pl", "grt_opx_pl", "grt_amp_pl"].includes(e.system)) return ["Net-transfer reaction", "Net-transfer reactions change the modes of the phases and involve a large volume change, which makes them pressure-sensitive. Resetting them requires reaction progress, not only diffusion, so they tend to retain conditions closer to the peak than exchange thermometers."];
    if (e.system === "bt_ms") return ["Net-transfer reaction between two micas", "The reaction annite + 3 rutile + Al₂SiO₅ = 3 ilmenite + quartz + muscovite was fitted to the pressures of natural metapelites. In those rocks pressure, temperature and the Al₂SiO₅ mineral go together, so the result follows mainly from the temperature and from the mineral entered; the micas add little. Read it as the usual pressure of such a rock at this temperature, not as a separate measurement. Without rutile it is an upper limit."];
    if (["bt_only", "ms_only"].includes(e.system)) return ["Ti content of mica", "Mica in a rock with ilmenite or rutile takes up more Ti as temperature rises. The equation was fitted to the garnet–biotite temperatures of natural metapelites. Biotite can lose or gain Ti during retrogression, and chloritised grains must be avoided."];
    if (e.system === "chl_qz") return ["Chlorite + quartz equilibrium", "With rising temperature chlorite next to quartz loses Si and octahedral vacancies and gains tetrahedral Al. The equation combines these changes in one equilibrium constant, fitted to 161 natural chlorites of known temperature. Below about 350 °C chlorite grows in small steps and old grains survive, so one rock can hold several temperatures: analyse rims and cores separately and do not average them. Layers of smectite, mica or berthierine in the grain change the result; much K₂O, Na₂O or CaO shows the first two."];
    if (["two_px", "two_fsp"].includes(e.system)) return ["Solvus (miscibility gap)", "The compositions of two coexisting minerals of the same family approach each other as temperature rises. Both must have grown together and escaped later exsolution."];
    if (e.system === "cal_dol" || e.id === "T_Gratz1997_Mnz") return ["Miscibility gap", `The Mg of calcite next to dolomite, like the yttrium of monazite next to xenotime, rises with temperature. The result is real only if both minerals grew together; without the second mineral it is a minimum. ${e.system === "cal_dol" ? "Calcite exchanges Mg easily and forms dolomite lamellae on cooling, so in slowly cooled marble the result is often well below the peak." : "Monazite grows in zones that are hardly reset later: analyse the zone that grew with xenotime."}`];
    if (e.system === "fe_ti") return e.kind === "T" ? ["Exchange of Fe²⁺Ti for 2 Fe³⁺ between two oxides", "The temperature follows from the exchange of ulvöspinel and hematite against ilmenite and magnetite. Oxides re-equilibrate within days to years on cooling or heating, so the result is the last magmatic temperature, and only for unexsolved grains of quenched rocks."] : ["Redox equilibrium", "The oxygen fugacity is that of 6 Fe₂O₃ = 4 Fe₃O₄ + O₂ between the two oxides. It is much less sensitive to analytical error than the temperature from the same pair."];
    if (e.id === "fO2_Arato2017") return ["Redox-dependent partitioning between magnetite and melt", "The ratio of the magnetite–melt partition coefficients of Fe and Ti rises with oxygen fugacity and depends little on temperature. Magnetite and melt must have been in equilibrium (see the Mn–Mg test); TiO₂ in the melt is low and needs a precise analysis."];
    if (e.id === "fO2_Loucks2020") return ["Trace-element oxybarometry", "Ce⁴⁺ enters zircon far more easily than Ce³⁺, so the Ce content relative to U and Ti records the oxidation state of the melt. Inclusions of apatite, titanite or glass raise Ce and must be excluded."];
    if (/_Raman$/.test(e.id)) return ["Ordering of carbon", "Organic matter in a sediment turns into graphite on heating, and its Raman spectrum shows how far this has gone. The change is not reversed on cooling, so the result is the peak temperature and hardly depends on pressure. It needs time: next to an intrusion the carbon may not have reached the order that belongs to the temperature. Graphite deposited from a fluid, detrital graphite and polished surfaces give wrong values, and the band areas and widths depend on the laser, the instrument and the way the bands are fitted. Use grains below the surface of the section, fit the spectra as in the paper cited and enter the mean of many spectra."];
    if (["trace", "grt_only"].includes(e.system)) return ["Trace-element solubility or partitioning", "The concentration of a trace element in a single mineral depends on temperature when the mineral coexists with the buffering phases named in the calibration (and, for partitioning, a partner of assumed composition). The result is only as good as that assumption."];
    if (e.kind === "fO2") return ["Redox equilibrium", "The oxygen fugacity is obtained from the Fe3+ content of spinel, itself estimated from stoichiometry; analytical error in the spinel total therefore dominates."];
    if (e.system === "liq_only" && e.kind === "P") return ["Melt saturated in three minerals", "The composition of a melt that grows olivine, plagioclase and augite together shifts with pressure, mainly because augite grows more readily at higher pressure. The equation is an empirical fit to experiments. The pressure is real only if all three minerals grew from this melt; use clean glass, not a rock with accumulated crystals."];
    if (e.system === "liq_only") return ["Melt saturation", "The equation gives the temperature at which the melt would be saturated in the phase concerned. It is a real temperature only if that phase was present and in equilibrium with the melt."];
    if (e.id === "P_Molina2015") return ["Partitioning of Al and Si between two minerals", "The barometer is an empirical fit to experiments: with rising pressure amphibole takes up Al relative to plagioclase. It needs the temperature and rims in contact."];
    if (e.system === "amp_plag") return ["Net-transfer and exchange reaction between two minerals", "The thermometer is based on reactions between amphibole and plagioclase end members, with a non-ideal mixing model fitted to experiments and natural rocks. Both minerals must have been in equilibrium; use compositions of rims in contact."];
    if (e.system.endsWith("_liq")) return ["Mineral–melt equilibrium", "The partitioning of components between a mineral and its host melt was fitted to experiments. The mineral and the melt must have been in equilibrium (see the Fe–Mg exchange tests) and resemble the calibration compositions."];
    return ["Empirical single-phase calibration", "The equation was fitted to the composition of a single mineral in experiments; it assumes the mineral grew with the phases present in those experiments."];
  }

  /**
   * ctx: { L, sample, system, cond: {P_kbar, T_C}, eqOpt, label, date, shareUrl, figure (PNG data URL),
   *        rho (kg/m³), pt: { tId, pId, det, solveOpt, mc: {N, rel, floor, seed, calibration} }, ens (result of L.ensemblePT) }
   * Returns { title, markdown }.
   */
  function build(ctx) {
    const L = ctx.L, sample = ctx.sample, s = L.prepare(Object.assign({}, sample, { cpxFe2: (ctx.eqOpt && ctx.eqOpt.cpxFe2) || "total", feMode: ctx.eqOpt && ctx.eqOpt.feMode }));
    const pt = ctx.pt && ctx.pt.det && ctx.pt.det.converged ? ctx.pt : null;
    const rho = ctx.rho || 2700, dm = ctx.depth || { model: "constant" }, two = dm.model === "two_layer", g = L.DEPTH_MODELS[dm.model].g, sys = L.SYSTEMS[ctx.system], out = [];
    const P = pt ? pt.det.P_kbar : ctx.cond.P_kbar, Tc = pt ? pt.det.T_K - 273.15 : ctx.cond.T_C;
    const phases = Object.keys(PHASE_NAME).filter((ph) => sample[ph] && Object.values(sample[ph]).some((v) => v > 0));
    const avail = L.EQUATIONS.filter((e) => L.phasesPresent(sample, e));
    const title = `LithoPT report: ${ctx.label || sys.name}`;
    out.push(`# ${title}`, `LithoPT v${L.VERSION} · generated ${ctx.date || new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · phases entered: ${phases.map((p) => PHASE_NAME[p]).join(", ") || "none"}`);

    // ---- 1. summary
    out.push("## 1. Summary and geological meaning");
    let eT, eP, geo = null, mcA = null, mcT = null;
    if (pt) {
      eT = L.EQ[pt.tId]; eP = L.EQ[pt.pId];
      const depth = L.pressureToDepth(P, dm.model, rho, dm);
      out.push(`The ${eT.name} thermometer and the ${eP.name} barometer intersect at **${f(Tc)} °C (${f(Tc + 273.15)} K) and ${f(P, 2)} kbar (${f(P / 10, 3)} GPa)**.`);
      if (P > 0) {
        out.push(`For ${two ? `a two-layer crust (${rho} kg/m³ down to ${dm.h1} km, ${dm.rho2} kg/m³ below)` : `a constant overburden density of ${rho} kg/m³${g ? ` on ${L.DEPTH_MODELS[dm.model].name}` : ""}`} this pressure corresponds to a depth of **${Number.isFinite(depth) ? `${f(depth)} km` : "(outside the range of the depth model)"}**${!g && [eT, eP].some((e) => METAMORPHIC.concat(MANTLE).includes(e.system)) ? `, and to an apparent average gradient of ${f(Tc / depth)} °C/km (${f(Tc / (P / 10), 0)} °C/GPa) between the surface and that depth. The gradient is an average along an assumed lithostatic column, not a measured geotherm` : ""}.`);
        if (g) out.push("Terms such as upper crust or geothermal gradient are defined for the Earth and are not used here.");
        else if (METAMORPHIC.includes(eT.system) || METAMORPHIC.includes(eP.system)) {
          const g = Tc / (P / 10), cls = g < 375 ? ["low", "the cold conditions of subduction (blueschist to eclogite)"] : g <= 775 ? ["intermediate", "thickened crust, as in collisional (Barrovian-type) belts"] : ["high", "hot crust, as in arcs, back-arcs and extensional settings (Buchan-type to granulite)"];
          out.push(`In the thermobaric-ratio classification of metamorphism (Brown & Johnson, 2018, Am. Mineral. 103, 181–196, https://doi.org/10.2138/am-2018-6166: low T/P below 375 °C/GPa, high above 775 °C/GPa), ${f(g, 0)} °C/GPa is **${cls[0]} T/P** metamorphism, typical of ${cls[1]}. A single P–T point does not define a P–T path: whether it records the peak depends on the textural position of the analysed compositions.`);
        } else if (MANTLE.includes(eT.system) || MANTLE.includes(eP.system)) {
          out.push(`For mantle assemblages the depth should be compared with the local crustal thickness and a conductive geotherm; LithoPT does not fit a geotherm. A density of ${two ? dm.rho2 : rho} kg/m³ underestimates the density of the mantle column, so the depth above is a maximum for the mantle part of the path.`);
        } else {
          const z = depth < 10 ? "upper crust (< 10 km)" : depth < 25 ? "middle crust (10–25 km)" : depth < 40 ? "lower crust (25–40 km)" : "below a nominal 40 km Moho";
          out.push(`For a magmatic assemblage this is a storage or crystallisation depth in the **${z}** of a nominal continental section. The value applies to the moment the analysed mineral composition last equilibrated with the melt (or, for single-phase equations, grew), which for zoned crystals differs between core and rim.`);
        }
      } else out.push("The pressure is not positive, so no depth or gradient is given. Check the barometer's requirements and the analyses.");
      try { geo = L.intersectionGeometry(pt.tId, pt.pId, s, pt.det, pt.solveOpt); } catch (e) { geo = null; }
      const split = L.recommendModels(sample, { ...pt.solveOpt, topOnly: true }).disagree;
      if (split) out.push(`**${split[0].toUpperCase() + split.slice(1)}.** Such a difference is a sign of a larger error than stated: check the analyses, the rock type each equation is for and whether the minerals grew together.`);
    } else {
      out.push(`No coupled P–T solution is available. The results below are single-equation estimates: thermometers evaluated at ${given(ctx.cond.P_kbar, 2, "kbar")} and barometers at ${given(ctx.cond.T_C, 1, "°C")}. ` + (["T", "P"].every((k) => L.EQUATIONS.some((e) => e.kind === k && L.phasesPresent(sample, e))) ? "Solve a thermometer–barometer pair in the P–T tab to remove that assumption and to obtain depth, gradient and uncertainty sections."
        : "The phases entered allow no thermometer–barometer pair, so the assumed value has to come from other evidence."));
    }

    // ---- 2. inputs
    out.push("## 2. Compositions, stoichiometry and equilibrium");
    const oxides = L.LIQUID_OXIDES.concat(["H2O"]), minerals = phases.filter((p) => p !== "Trace");
    if (minerals.length) {
      const tot = (p) => oxides.reduce((a, o) => a + (+sample[p][o] || 0), 0);
      const fm = (ctx.eqOpt && ctx.eqOpt.feMode) || {}, fmTxt = Object.keys(fm).filter((p) => sample[p]).map((p) => `${PHASE_NAME[p]}: ${fm[p].mode === "droop" ? "Fe³⁺ by Droop (1987)" : `Fe³⁺/ΣFe = ${f(+fm[p].ratio, 2)} (fixed)`}`);
      if (fmTxt.length) out.push(`**Fe³⁺ treatment (non-default):** ${fmTxt.join("; ")}. The Fe³⁺ share is removed from FeO before the components are computed; equations calibrated on total Fe are then applied outside their own convention, so read this as a sensitivity test.`);
      out.push("Oxides in wt%; total iron as FeOt.", table(["Oxide"].concat(minerals), oxides.filter((o) => minerals.some((p) => +sample[p][o] > 0)).map((o) => [o].concat(minerals.map((p) => (sample[p][o] > 0 ? f(+sample[p][o], 2) : "—"))))
        .concat([["**Total**"].concat(minerals.map((p) => `**${f(tot(p), 2)}**`))])));
      const ppm = [...new Set(minerals.flatMap((p) => Object.keys(sample[p]).filter((k) => /_ppm$/.test(k) && sample[p][k] > 0)))];
      if (ppm.length) out.push("Trace elements, ppm.", table(["Element"].concat(minerals), ppm.map((k) => [k.replace("_ppm", "")].concat(minerals.map((p) => (sample[p][k] > 0 ? String(+(+sample[p][k]).toPrecision(4)) : "—"))))));
      const withBasis = minerals.filter((p) => BASIS_NAME[p]), sf = {}, flags = [];
      for (const p of withBasis) { try { sf[p] = L.structuralFormula(BASIS_NAME[p], sample[p]); } catch (e) { /* empty analysis */ } }
      const keys = ["Si", "Ti", "Al", "Cr", "Fe3", "Fe2", "Mn", "Mg", "Ca", "Na", "K"], cols = withBasis.filter((p) => sf[p]);
      if (cols.length) {
        out.push("Cations per formula unit, for checking the analyses only. In this table Fe³⁺ is estimated by the charge balance of Droop (1987) where the ideal cation total is fixed (all Fe as Fe²⁺ in micas, chlorite and amphibole). The equations do not use these Fe³⁺ values: they use the Fe³⁺ treatment set in the calculator, by default all Fe as Fe²⁺.",
          table(["Cation"].concat(cols.map((p) => `${p} (${sf[p].basis.nOx} O)`)), keys.map((k) => [k.replace(/^Fe(\d)$/, "Fe$1+")].concat(cols.map((p) => f(sf[p].cat[k], 3))))
            .concat([["Σ cations (all Fe²⁺)"].concat(cols.map((p) => f(sf[p].observedSum, 3))), ["Fe³⁺/ΣFe"].concat(cols.map((p) => (sf[p].basis.nCat && sf[p].cat.Fe > 0 ? f(sf[p].cat.Fe3 / sf[p].cat.Fe, 3) : "—")))])));
      }
      const comp = [];
      if (s.Grt) comp.push(`Garnet: X_Alm ${f(s.Grt.XAlm, 3)}, X_Prp ${f(s.Grt.XPrp, 3)}, X_Grs ${f(s.Grt.XGrs, 3)}, X_Sps ${f(s.Grt.XSps, 3)}, Mg# ${f(s.Grt.MgNo, 3)}`);
      if (s.Bt) comp.push(`Biotite: X_Mg ${f(s.Bt.XMg, 3)}, Ti ${f(s.Bt.cat.Ti, 3)} apfu (22 O)`);
      if (s.Ms) comp.push(`Muscovite: Si ${f(s.Ms.cat.Si, 3)}, Al ${f(s.Ms.cat.Al, 3)}, Ti ${f(s.Ms.cat.Ti, 3)} apfu (11 O)`);
      if (s.Chl) comp.push(`Chlorite: Si ${f(s.Chl.cat.Si, 3)}, Al(IV) ${f(s.Chl.Al_IV, 3)}, Al(VI) ${f(s.Chl.Al_VI, 3)}, octahedral vacancies ${f(s.Chl.vac, 3)} apfu (14 O, all Fe as Fe²⁺), X_Mg ${f(s.Chl.XMg, 3)}`);
      if (s.Crd) comp.push(`Cordierite: Si ${f(s.Crd.cat.Si, 3)}, Al ${f(s.Crd.cat.Al, 3)} apfu (18 O, all Fe as Fe²⁺), X_Mg ${f(s.Crd.XMg, 3)}`);
      if (s.Cal) comp.push(`Calcite: MgCO₃ ${f(100 * s.Cal.XMg, 1)}, FeCO₃ ${f(100 * s.Cal.XFe, 1)} mol% of Ca + Mg + Fe`);
      if (L.AL2SIO5[sample.Al2SiO5]) comp.push(`Al₂SiO₅ mineral seen in the rock, as entered: ${L.AL2SIO5[sample.Al2SiO5]}`);
      if (sample.Granite === true) comp.push("Entered as a granitoid near its solidus, with quartz, K-feldspar, plagioclase and biotite");
      if (sample.MeltWith) comp.push(`Minerals seen with the melt, as entered: ${sample.MeltWith.split("+").map((k) => L.MELT_MINERALS[k]).filter(Boolean).join(", ")}`);
      if (s.Cpx) comp.push(`Clinopyroxene: Al(IV) ${f(s.Cpx.cat.Al_IV, 3)}, Al(VI) ${f(s.Cpx.cat.Al_VI, 3)}, jadeite ${f(s.Cpx.P.Jd, 3)}, DiHd ${f(s.Cpx.P.DiHd, 3)}, EnFs ${f(s.Cpx.P.EnFs, 3)}, Mg# ${f(s.Cpx.cat.Mg / (s.Cpx.cat.Mg + s.Cpx.cat.Fe), 3)}`);
      if (s.Opx) comp.push(`Orthopyroxene: Mg# ${f(s.Opx.cat.Mg / (s.Opx.cat.Mg + s.Opx.cat.Fe), 3)}, Ca ${f(s.Opx.cat.Ca, 3)}, Al ${f(s.Opx.cat.Al, 3)} apfu`);
      if (s.Pl) comp.push(`Plagioclase: X_An ${f(s.Pl.An, 3)}, X_Ab ${f(s.Pl.Ab, 3)}, X_Or ${f(s.Pl.Or, 3)}`);
      if (s.Kfs) comp.push(`Alkali feldspar: X_Or ${f(s.Kfs.Or, 3)}, X_Ab ${f(s.Kfs.Ab, 3)}, X_An ${f(s.Kfs.An, 3)}`);
      if (s.Ol) comp.push(`Olivine: Fo ${f(s.Ol.Fo, 3)}`);
      if (s.Ilm) comp.push(`Ilmenite: ilmenite share ${f(s.Ilm.XIlm, 3)}, Fe³⁺ ${f(s.Ilm.Fe3, 3)} apfu (3 O)`);
      if (s.Sp && s.Ilm) comp.push(`Spinel (magnetite): Ti (ulvöspinel share) ${f(s.Sp.XUsp, 3)}, Fe³⁺ ${f(s.Sp.Fe3, 3)} apfu (4 O)`);
      else if (s.Sp) comp.push(`Spinel: Cr# ${f(s.Sp.CrNo, 3)}, Fe³⁺/ΣR³⁺ ${f(s.Sp.XFe3, 3)}`);
      if (s.Amp) comp.push(`Amphibole: Si ${f(s.Amp.c23.Si, 2)}, Al ${f(s.Amp.c23.Al, 2)} apfu (23 O), Mg# ${f(s.Amp.MgNo, 3)}`);
      if (s.Liq) comp.push(`Melt: Mg# ${f(s.Liq.MgNo, 3)}, H₂O ${f(s.Liq.H2O, 2)} wt%`);
      out.push("Components used by the equations:", comp.map((c) => `- ${c}`).join("\n"));
      for (const p of minerals) if (!L.totalOk(p, sample[p])) flags.push(`${PHASE_NAME[p]}: analytical total ${f(tot(p), 2)} wt% is outside the range usual for this phase. Check for a missing element, beam damage or a mixed analysis.`);
      for (const p of cols) { const n = sf[p].basis.nCat, d = n ? sf[p].observedSum - n : 0; if (n && Math.abs(d) > 0.03) flags.push(`${PHASE_NAME[p]}: ${f(sf[p].observedSum, 3)} cations per ${sf[p].basis.nOx} O against an ideal ${n}. ${d > 0 ? "The excess is assigned to Fe³⁺ by charge balance; a large excess can also indicate an analytical problem." : "A deficit cannot be explained by Fe³⁺ and points to vacancies, an unanalysed element or a poor analysis."}`);
      }
      out.push(flags.length ? "**Stoichiometric flags**\n\n" + flags.map((x) => `- ${x}`).join("\n") : "No stoichiometric flags: totals and cation sums are within the usual ranges.");
    }
    if (sample.Trace && phases.includes("Trace")) out.push("Trace-element and Raman inputs: " + Object.entries(sample.Trace).filter(([, v]) => v > 0).map(([k, v]) => `${k} = ${v}`).join(", ") + ".");
    const tests = L.equilibriumTests(s, { T_K: Tc + 273.15, P_kbar: P });
    if (tests.length) {
      out.push(`Tests of equilibrium: Fe–Mg exchange (source of each range in the table)${tests.some((t) => /1999/.test(t.name)) ? `; clinopyroxene EnFs and CaTs predicted by Putirka (1999) at ${f(Tc, 0)} °C, ${f(P, 1)} kbar, ± 2 SEE` : ""}:`, table(["Test", "Value", "Accepted", "Result"], tests.map((t) => [t.name, f(t.value, 3), `${t.lo}–${t.hi}`, t.pass ? "pass" : "**fail**"])));
      out.push(tests.every((t) => t.pass) ? "All tests pass. This is necessary but not sufficient evidence of equilibrium: it does not test every exchange (Na, Ti and DiHd are not tested)."
        : "At least one pair fails. The analysed compositions were probably not in equilibrium with each other: the crystal may be an antecryst or xenocryst, the analysis may be from a zone that did not grow from this melt, or the pair re-equilibrated after the peak. Results from equations that combine these phases should not be used without further evidence.");
    } else out.push("No equilibrium test applies to the phases entered.");

    // ---- 3. equations
    out.push("## 3. Equations, their basis and calibration domain");
    const used = pt ? [eT, eP] : avail.filter((e) => e.system === ctx.system);
    if (pt) out.push("The coupled solution uses the two equations described first; all other equations that can be evaluated for the phases entered are listed in the table that follows.");
    const srTxt = (e) => {
      let v; try { v = L.evaluate(e.id, s, { P_kbar: P, T_K: Tc + 273.15, opt: ctx.eqOpt }); } catch (err) { v = NaN; }
      const st = L.limitStatus(e.id, s, v, P, Tc + 273.15);
      return st ? `${st.text}: ${st.why}. No calibration data set is distributed, so the composition itself was not compared with the experiments.`
        : "not checkable. No calibration data set is distributed and the paper states no T or P range, so compare the composition with the calibration range above by hand.";
    };
    for (const e of used) {
      const [kind, why] = mechanism(e), a = L.applicability(e.id, sample);
      let v0; try { v0 = L.evaluate(e.id, s, { P_kbar: P, T_K: Tc + 273.15, opt: ctx.eqOpt }); } catch (err) { v0 = NaN; }
      const lw = L.limitWarning(e.id, s, P, e.kind === "T" ? v0 : Tc + 273.15);
      out.push(`### ${e.name}`, `- Identifier: ${e.id} · system: ${L.SYSTEMS[e.system].name}\n- Source: ${e.doi ? "https://doi.org/" + e.doi : e.ref || "see the Equations tab"}\n- Standard error: ${L.errText(e, s, ctx.eqOpt)}${L.testedOf(e) ? ` (measured on ${L.testedOf(e).n} experiments of ${L.testedOf(e).studies} studies, compiled by Wieser et al., 2023, https://doi.org/10.1093/petrology/egad050)` : ""}\n- Calibration range: ${e.range}\n${lw ? `- **Warning:** ${lw}\n` : ""}- Type: ${kind}. ${why}\n- Calibration domain: ${a
        ? `${a.status} the ${a.dataset} (n = ${a.n}); squared Mahalanobis distance D² = ${f(a.d2)} against the 95th and 99th percentiles of the calibration data, ${f(a.p95)} and ${f(a.p99)}. ${a.status === "inside" ? "The composition resembles the calibration experiments." : a.status === "marginal" ? "The composition lies at the edge of the calibration data; expect an error larger than the published one." : "The composition is unlike the calibration experiments: the equation is being extrapolated and its published error does not apply."}${a.status === "inside" ? "" : ` Most unusual: ${a.main.phase} ${a.main.oxide}, ${f(a.main.value, 2)} wt% where the other oxides suggest about ${f(a.main.expected, 2)}.`}`
        : srTxt(e)}`);
    }
    const cond = { P_kbar: P, T_K: Tc + 273.15, opt: ctx.eqOpt }, rows = [], thermo = [];
    for (const e of avail) {
      let v; try { v = L.evaluate(e.id, s, cond); } catch (err) { v = NaN; }
      const ok = L.plausible(e.id, v), a = L.applicability(e.id, sample);
      if (ok && e.kind === "T" && e.system !== "liq_only" && !L.limitWarning(e.id, s)) thermo.push({ e, T: v - 273.15 });
      const st = !a && ok ? L.limitStatus(e.id, s, v, P, Tc + 273.15) : null;
      rows.push([e.name, L.SYSTEMS[e.system].name, !ok ? "—" : e.kind === "T" ? `${f(v - 273.15)} °C` : e.kind === "P" ? `${f(v, 2)} kbar` : e.kind === "H2O" ? `${f(v, 2)} wt% H₂O` : `${f(v, 2)} ΔFMQ`, e.see, a ? a.status : st ? st.text : "not checkable"]);
    }
    out.push(`All equations for the phases entered, thermometers at ${Number.isFinite(P) ? `${f(P, 2)} kbar` : "an unknown pressure"} and barometers at ${Number.isFinite(Tc) ? `${f(Tc)} °C` : "an unknown temperature"}:`, table(["Equation", "System", "Result", "SEE (1σ)", "Calibration domain"], rows));

    // ---- 4. uncertainty
    out.push("## 4. Uncertainty");
    if (pt) {
      const o = Object.assign({}, pt.solveOpt, pt.mc), base = Object.assign({}, sample, { cpxFe2: (ctx.eqOpt && ctx.eqOpt.cpxFe2) || "total", feMode: ctx.eqOpt && ctx.eqOpt.feMode });
      mcA = L.monteCarloPT(pt.tId, pt.pId, base, Object.assign({}, o, { calibration: false }));
      mcT = L.monteCarloPT(pt.tId, pt.pId, base, Object.assign({}, o, { calibration: true }));
      out.push("Three sources of uncertainty are kept apart.",
        `- **Error of the equations**: ${eT.name} ${L.errText(eT, s, ctx.eqOpt)}; ${eP.name} ${L.errText(eP, s, ctx.eqOpt)}. A published error is the scatter of the calibration data about the equation; a measured error is the misfit to experiments compiled by Wieser et al. (2023; for Fe–Ti oxides by Arató & Audétat, 2017), and is used where it is given. It contains experimental error, the imperfect activity model and components the equation ignores, and it does not shrink with better analyses. For samples unlike the data behind either number, above all for pressure, the real error is often larger, so the total below is best read as a minimum.\n- **Analytical**: the effect of microprobe precision, obtained by Monte Carlo: ${o.N} draws, each oxide of each phase perturbed independently with σ = max(${f(o.rel * 100, 1)} % of the value, ${o.floor} wt%)${o.h2o ? ` and at least ${o.h2o} wt% for the H₂O of the melt` : ""}, seed ${o.seed}; the coupled system is solved again for every draw.\n- **Model choice**: the spread among different published equations for the same assemblage (section 5).`);
      const dry = L.waterEffect(pt.tId, pt.pId, base, pt.det, pt.solveOpt);
      if (dry) out.push(`**Water.** ⚠ ${dry.text[0].toUpperCase() + dry.text.slice(1)}. ${[eT, eP].some((e) => /without the melt/.test(L.errText(e, s, ctx.eqOpt))) ? "The errors of the equations below were measured with the H₂O left out, so they include this effect; they become smaller when the H₂O is entered." : "This error is not part of the numbers below."}`);
      if (mcA.T_C && mcT.T_C) {
        const row = (n, m) => [n, `${f(m.T_C.mean)} / ${f(m.T_C.median)}`, f(m.T_C.sd), `${f(m.T_C.mean - 2 * m.T_C.sd)} to ${f(m.T_C.mean + 2 * m.T_C.sd)}`, `${f(m.P_kbar.mean, 2)} / ${f(m.P_kbar.median, 2)}`, f(m.P_kbar.sd, 2), `${f(m.P_kbar.mean - 2 * m.P_kbar.sd, 2)} to ${f(m.P_kbar.mean + 2 * m.P_kbar.sd, 2)}`, f(m.rho, 3), `${m.points.length}/${m.N}`];
        out.push(table(["Monte Carlo run", "T mean / median (°C)", "σ_T", "T ±2σ", "P mean / median (kbar)", "σ_P", "P ±2σ", "ρ(T,P)", "Draws solved"], [row("Analytical only", mcA), row("Analytical + calibration", mcT)]));
        const share = (a, t) => (t > 0 ? Math.max(0, Math.min(100, (100 * a * a) / (t * t))) : NaN), aT = share(mcA.T_C.sd, mcT.T_C.sd), aP = share(mcA.P_kbar.sd, mcT.P_kbar.sd);
        out.push(`**Variance budget.** Taking σ²(total) ≈ σ²(analytical) + σ²(calibration), analytical noise accounts for ${f(aT, 0)} % of the variance of T and ${f(aP, 0)} % of the variance of P; the calibration accounts for the remaining ${f(100 - aT, 0)} % and ${f(100 - aP, 0)} %. ${aT < 25 && aP < 25 ? "Better analyses would therefore hardly improve this result: it is limited by the equations." : aT > 75 || aP > 75 ? "Analytical precision is the main limit for at least one variable: more or better analyses would help." : "Both sources matter."}`);
        const r = mcT.rho;
        out.push(`**Correlation.** With both sources included, ρ(T,P) = ${f(r, 3)}. ${!Number.isFinite(r) ? "The correlation is undefined because one variable does not vary." : Math.abs(r) > 0.7 ? `The errors in T and P are strongly ${r > 0 ? "positively" : "negatively"} coupled: the solutions lie along a narrow ${r > 0 ? "rising" : "falling"} band in the P–T plane, so the separate ±σ values overstate the area of P–T space that is allowed. Quote the ellipse, not a rectangle.` : Math.abs(r) > 0.3 ? "The errors are moderately coupled; the 1σ ellipse is tilted and somewhat smaller than the rectangle given by the separate ±σ values." : "The errors are nearly independent; the separate ±σ values describe the uncertainty adequately."}`);
        if (mcT.below > 0.05 * mcT.points.length) out.push(`**Close to the surface.** ${f((100 * mcT.below) / mcT.points.length, 0)} % of the draws give a pressure below 0 kbar, which is not physical but shows the size of the error. The pressure cannot be told from zero; report it as an upper limit, P < ${f(Math.max(0, mcT.P_kbar.p95), 1)} kbar (95 % of the draws).`);
        if (mcT.failed) out.push(`${mcT.failed} of ${mcT.N} draws gave no solution in the pressure window (the curves did not cross, or an equation could not be evaluated for the perturbed analysis) and are not in the statistics; if this fraction is large the statistics are biased towards the solvable side.`);
      } else out.push("Too few Monte Carlo draws produced a solution to give statistics.");
    } else out.push(`Without a coupled solution only the published standard errors in the table above apply, and they exclude the error of the assumed pressure or temperature.`);

    // ---- 5. solver, ensemble, discrepancy
    out.push("## 5. Coupled solution and dependence on the choice of equations");
    if (pt) {
      out.push(`The thermometer gives T as a function of P and the barometer P as a function of T. LithoPT finds the pressure at which the two agree, P = P_baro(T_thermo(P)), by bracketing a sign change on a grid between ${pt.solveOpt.Pmin} and ${pt.solveOpt.Pmax} kbar and bisecting (${pt.det.iterations} iterations).`);
      if (pt.det.roots && pt.det.roots.length > 1) out.push(`**The curves cross ${pt.det.roots.length} times** in this pressure window: ${pt.det.roots.map((r) => `${f(r.T_K - 273.15, 0)} °C, ${f(r.P_kbar, 2)} kbar`).join("; ")}. The lowest-pressure intersection is used here; independent evidence is needed to choose between them.`);
      if (geo) out.push(`At the solution the thermometer changes by ${f(geo.dTdP, 2)} °C per kbar and the barometer by ${f(geo.dPdT * 100, 2)} kbar per 100 °C. After scaling T by ${f(geo.scaleT, 0)} °C and P by ${f(geo.scaleP, 2)} kbar (the standard errors of the two equations) the curves cross at **${f(geo.angle, 0)}°**: the intersection is **${geo.condition}**. ${geo.condition === "well-conditioned" ? "Errors in one equation are not strongly amplified by the other." : "The curves are close to parallel, so a small shift of either one moves the intersection a long way; the Monte Carlo spread, not the published SEE, is the realistic error."}${L.pairErrorText(geo) ? ` The errors of the two equations, carried through this crossing, give an expected error of **${L.pairErrorText(geo)}** (1σ), before any error of the analyses.` : ""}`);
      const seen = L.mineralCheck(sample.Al2SiO5, pt.det.T_K, P, pt.pId);
      if (seen) out.push(`**Al₂SiO₅ mineral of the rock.** With the lines of Pattison (1992), ${seen.text}.`);
    }
    const ens = ctx.ens;
    if (ens && ens.summary) {
      const m = ens.summary;
      out.push(`**Model-choice ensemble.** ${ens.nSolved} of ${ens.pairs.length} compatible thermometer–barometer pairs gave a plausible solution. Each counts with the weight 1/(σT·σP)² of the errors of its two equations: T median ${f(m.T_C.median)} °C (16th–84th percentile ${f(m.T_C.p16)}–${f(m.T_C.p84)}), P median ${f(m.P_kbar.median, 2)} kbar (${f(m.P_kbar.p16, 2)}–${f(m.P_kbar.p84, 2)}). ${ens.error ? `For the pairs within known limits: ${f(ens.summaryInDomain.T_C.median)} °C and ${f(ens.summaryInDomain.P_kbar.median, 2)} kbar, with an error of ${L.ensembleErrorText(ens)}.` : "The percentiles show how far the equations differ; they are not the error."}` + (pt ? ` The selected pair lies ${f(Tc - m.T_C.median)} °C and ${f(P - m.P_kbar.median, 2)} kbar from the ensemble medians.${L.farFromEnsemble(pt.tId, pt.pId, Tc, P, ens) ? " **⚠ This is more than twice the error of the equation.** In experiments on magmas such pairs had more than twice the error of the others, so do not report this pair without a reason to trust it more than the rest." : ""}` : "")
        + [[ens.conflictP, "barometers", "kbar", 1], [ens.conflictT, "thermometers", "°C", 0]].filter(([c]) => c).map(([c, what, u, d]) => ` **The ${what} do not agree:** ${L.EQ[c.low.id].name} gives a median of ${f(c.low.median, d)} ${u} and ${L.EQ[c.high.id].name} ${f(c.high.median, d)} ${u}, more than three times their combined error, so the ensemble median mixes them and may describe neither. Compare only equations calibrated for this rock type.`).join(""),
        table(["Thermometer", "Barometer", "T (°C)", "P (kbar)", "Weight (%)", "Within known limits"], ens.pairs.filter((q) => q.plausible).sort((a, b) => b.weight - a.weight).slice(0, 40).map((q) => [L.EQ[q.T].name, L.EQ[q.P].name, f(q.T_C), f(q.P_kbar, 2), f(100 * q.weight, 1), q.inDomain ? ([q.T, q.P].some((id) => L.applicability(id, sample) || L.statedRange(id, NaN)) ? "yes" : "not assessed") : "no"])));
    } else out.push(ens ? "**Model-choice ensemble.** Fewer than two compatible pairs could be solved, so no spread is reported." : "**Model-choice ensemble.** Not run.");
    const nn = ctx.ml && ctx.ml.predict(sample);
    if (nn) {
      const i = nn.only ? ctx.ml.info.only : ctx.ml.info, what = nn.only ? "the clinopyroxene analysis alone" : "the clinopyroxene and melt analyses";
      if (nn.tooDeep) out.push(`**Neural-network estimate (experimental).** Not given: the sample may come from more than ${i.Pmax} kbar, where the network was not trained.`);
      else {
        const s = ctx.ml.sensitivity(sample), Pn = Math.max(0, nn.P_kbar), top = s.P.slice(0, 3).map((e) => `${e.oxide} of the ${e.phase === "Cpx" ? "clinopyroxene" : "melt"}`).join(", ");
        out.push(`**Neural-network estimate (experimental).** From ${what}, a network trained on ${i.n} published experiments (${i.studies} studies, at most ${i.Pmax} kbar) gives ${f(nn.T_C, 0)} ± ${f(nn.T68, 0)} °C and ${f(Pn, 1)} ± ${f(nn.P68, 1)} kbar (68 % intervals; 90 %: ± ${f(nn.T90, 0)} °C and ± ${f(nn.P90, 1)} kbar). The composition is ${nn.status === "marginal" ? "marginal to" : nn.status} the training data.`
          + (pt ? (Math.abs(Tc - nn.T_C) <= nn.T90 && Math.abs(P - nn.P_kbar) <= nn.P90 ? " The solution above lies within its 90 % intervals." : " **The solution above lies outside its 90 % intervals**, so the choice of method matters for this sample.") : "")
          + ` The pressure is most sensitive to ${top}. The network is not peer reviewed: report a published equation as the main result.` + (nn.only ? " Without a melt analysis it applies only to crystals that grew from melt." : ""));
      }
    }
    const ex = thermo.filter((x) => EXCHANGE_T(x.e)).map((x) => x.T), other = thermo.filter((x) => !EXCHANGE_T(x.e)).map((x) => x.T);
    if (ex.length && other.length) {
      const d = median(other) - median(ex);
      const span = Math.max(...ex) - Math.min(...ex);
      out.push(`**Exchange against other thermometers.** Fe–Mg exchange thermometers give a median of ${f(median(ex))} °C (n = ${ex.length}); thermometers of other types give ${f(median(other))} °C (n = ${other.length}). ${d > 60 && span >= d ? `The exchange temperatures are ${f(d, 0)} °C lower, but the exchange thermometers differ by up to ${f(span, 0)} °C among themselves. The difference can come from the calibrations and does not show by itself that exchange continued during cooling.` : d > 60 ? `The exchange temperatures are ${f(d, 0)} °C lower. This pattern is the usual signature of Fe–Mg exchange continuing during cooling after the peak; the higher temperatures are then closer to peak conditions. Confirm with compositional profiles across grain contacts.` : Math.abs(d) < 30 ? "The two groups agree within 30 °C, which supports (but does not prove) that peak compositions are preserved." : `The groups differ by ${f(d, 0)} °C, within what their calibration errors allow; no systematic resetting can be inferred.`}`);
    } else if (thermo.length > 1) {
      const t = thermo.map((x) => x.T);
      out.push(`**Spread among thermometers.** The ${t.length} thermometers${Number.isFinite(P) ? ` evaluated at ${f(P, 2)} kbar` : ""} span ${f(Math.min(...t))}–${f(Math.max(...t))} °C. ${thermo.every((x) => x.e.system === thermo[0].e.system) && thermo[0].e.system !== "trace" ? "They use the same minerals, so the spread mainly reflects differences between the calibrations." : "They use different minerals or reactions, so the spread can reflect growth or closure at different temperatures as well as differences between the calibrations."}`);
    }

    // ---- 6. figure, citations, reproducibility
    out.push("## 6. Diagram, sources and reproducibility");
    if (ctx.figure) out.push(`![P–T diagram](${ctx.figure})`, "Thermometer and barometer curves, Monte Carlo draws with 1σ (solid) and 2σ (dashed) ellipses, ensemble pairs (diamonds) and the deterministic solution." + (ctx.figureNN && nn && !nn.tooDeep ? " The square is the neural-network estimate with its 68 % intervals." : ""));
    const src = new Map();
    for (const e of pt ? [eT, eP] : used) src.set(e.doi ? `https://doi.org/${e.doi}` : e.ref || e.name, e.name);
    out.push("Cite the original calibrations and the software:", [...src].map(([k, n]) => `- ${n}: ${k}`).concat([`- Tiwari, K. (2027). LithoPT: browser-based thermobarometry with calibration-domain diagnostics and model-choice uncertainty (Version v${L.VERSION}) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24341232`]).join("\n"));
    if (ctx.shareUrl) out.push("Open this calculation again (all inputs are in the link):", ctx.shareUrl);
    out.push("*The text of this report is generated from the numbers by fixed rules. It describes what the calculation implies; it cannot see the thin section. Textural evidence decides which compositions were in equilibrium.*");
    return { title, markdown: out.join("\n\n") + "\n", geometry: geo, mcAnalytical: mcA, mcTotal: mcT };
  }

  /** Minimal Markdown → HTML for the subset used above (headings, tables, lists, images, bold, italic). Input is escaped. */
  function toHtml(md) {
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const inline = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>").replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    const html = [];
    for (const block of md.split(/\n{2,}/)) {
      const b = block.trim(), lines = b.split("\n");
      if (!b) continue;
      const h = b.match(/^(#{1,3}) (.*)$/), img = b.match(/^!\[([^\]]*)\]\((data:image\/png;base64,[A-Za-z0-9+/=]+)\)$/);
      if (h) html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      else if (img) html.push(`<figure><img alt="${esc(img[1])}" src="${img[2]}"></figure>`);
      else if (lines.every((l) => l.startsWith("|"))) {
        const cells = (l) => l.slice(1, -1).split("|").map((c) => c.trim());
        html.push(`<table><thead><tr>${cells(lines[0]).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${lines.slice(2).map((l) => `<tr>${cells(l).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      } else if (lines.every((l) => l.startsWith("- "))) html.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`);
      else html.push(`<p>${inline(lines.join(" "))}</p>`);
    }
    return html.join("\n");
  }

  return { build, toHtml, mechanism };
});
