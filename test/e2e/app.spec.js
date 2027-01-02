// The browser UI must give exactly the numbers the Node.js engine gives.
const { test, expect } = require("@playwright/test");
const L = require("../../lithopt-core.js");

const PRESETS = ["pelite", "twoMica", "chlorite", "lherzolite", "reeLherzolite", "eclogite", "granulite", "charnockite", "amphibolite", "spinel", "chromite", "chondrite", "basalt", "phonolite", "amphibole", "mantleGrt", "granite", "zircon", "graphite", "olNi", "ampLiq", "ampPlag", "feTi", "mtLiq"];

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.errors = errors;
  await page.goto("/");
  await expect(page.locator("#versionLabel")).toContainText(L.VERSION);
  await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" }); // on a slow machine a click can miss its button while the page still glides to it
});

for (const key of PRESETS) {
  test(`preset ${key}: results match the engine`, async ({ page }) => {
    await page.selectOption("#presetSelect", key);
    const system = await page.locator("#systemSelect").inputValue();
    const eqs = L.EQUATIONS.filter((e) => e.system === system);
    await expect(page.locator("#resultsBody tr")).toHaveCount(eqs.length);
    // every value shown in the page must equal the Node.js engine result for the same inputs
    const { sample, P, T, opt } = await page.evaluate(() => window.LithoPTApp.snapshot());
    const shown = await page.locator("#resultsBody tr td:nth-child(2) strong").allInnerTexts();
    const s = L.prepare(Object.assign({}, sample, { cpxFe2: opt.cpxFe2 }));
    const last = (e) => L.lacking(sample, e).length > 0 || (!!sample.MeltWith && L.unconfirmed(e, L.prepare(sample)).length > 0);
    eqs.sort((a, b) => last(a) - last(b)); // single values and named melt minerals: equations that can be used come first
    eqs.forEach((e, i) => {
      let v; try { v = L.evaluate(e.id, s, { P_kbar: P, T_K: T + 273.15, opt }); } catch (err) { v = NaN; }
      if (!Number.isFinite(v) || !L.plausible(e.id, v)) { expect(shown[i]).toBe("—"); return; }
      const txt = e.kind === "T" ? (v - 273.15).toFixed(1) : v.toFixed(e.kind === "P" || e.kind === "H2O" || e.kind === "fO2" ? 2 : 1);
      expect(shown[i]).toContain(txt);
    });
    expect(page.errors).toEqual([]);
  });
}

test("P–T solution and Monte Carlo are reproducible and match Node", async ({ page }) => {
  await page.selectOption("#presetSelect", "lherzolite");
  await page.click('[data-tab="tab-pt"]');
  await page.fill("#mcN", "300");
  await page.click("#runPtBtn");
  await expect(page.locator("#ptSummary")).toContainText("Deterministic T");
  const txt = await page.locator("#ptSummary").innerText();
  const { sample } = await page.evaluate(() => window.LithoPTApp.snapshot());
  const det = L.solvePT("T_NimisTaylor2000", "P_Brey1990", L.prepare(sample), { Pmin: 0, Pmax: 70 });
  expect(txt).toContain(`${(det.T_K - 273.15).toFixed(1)} °C`);
  expect(txt).toContain(`${det.P_kbar.toFixed(2)} kbar`);
  const mc = L.monteCarloPT("T_NimisTaylor2000", "P_Brey1990", Object.assign({}, sample, { cpxFe2: "total" }), { Pmin: 0, Pmax: 70, N: 300, rel: 0.02, floor: 0.02, seed: 42, calibration: true });
  expect(txt).toContain(`${mc.T_C.median.toFixed(1)} °C`);
  expect(page.errors).toEqual([]);
});

test("analytical error of single results matches Node and clears when the input changes", async ({ page }) => {
  await page.selectOption("#presetSelect", "feTi"); await page.click("#anErrBtn");
  const cell = page.locator('[data-err="T_GhiorsoEvans2008"] .an-err');
  await expect(cell).toHaveText(/^analysis ±\d+ °C$/); await expect(page.locator("#anErrNote")).toContainText("2 % of each value");
  const S = { Sp: { TiO2: 14.9, Al2O3: 3.99, FeOt: 71.89, MnO: 4.39, MgO: 0.09 }, Ilm: { TiO2: 45.45, Al2O3: 0.35, FeOt: 44.74, MnO: 5.84, MgO: 0.12 } };
  const ref = L.analyticalErrors(["T_GhiorsoEvans2008"], S, { P_kbar: 1.23, T_K: 1173.15 }).T_GhiorsoEvans2008.half;
  expect(+(await cell.textContent()).match(/\d+/)[0]).toBe(Math.round(ref));
  await page.fill("#condT", "850"); await expect(cell).toHaveCount(0);
});

/** Empties the batch table, so that a test cannot read the rows of the file before. */
const clearBatch = (page) => page.evaluate(() => { document.querySelector("#batchTable").tBodies[0].textContent = ""; });
/** Elements that make the page wider than the screen ([] when it fits); for the message of a failed test. */
const tooWide = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? [] : [`page ${document.documentElement.scrollWidth}`, ...[...document.body.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; })
  .map((e) => `${e.tagName}#${e.id}.${e.className.baseVal ?? e.className} ${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)} ${getComputedStyle(e).position}`).slice(0, 25), ...(() => { // the innermost element without which the page fits
    const path = []; let at = document.body;
    for (;;) { const c = [...at.children].find((e) => { const d = e.style.display; e.style.setProperty("display", "none", "important"); const fits = document.documentElement.scrollWidth <= innerWidth; e.style.display = d; return fits; }); if (!c) return [`from ${path.join(" > ")}`]; path.push(`${c.tagName}#${c.id}`); at = c; }
  })()]);

test("phone: result and error of an equation do not overlap and the page is not wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  for (const key of ["feTi", "mtLiq", "basalt", "granite", "ampPlag"]) {
    await page.selectOption("#presetSelect", key); await page.click("#anErrBtn");
    const bad = await page.evaluate(() => [...document.querySelectorAll("#resultsBody tr")].filter((r) => {
      const box = (el) => { const g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect(); }, a = box(r.children[1]), b = box(r.children[2]);
      return a.right > b.left + 1 || b.right > innerWidth;
    }).length);
    expect(bad, key).toBe(0); await expect.poll(() => tooWide(page), key).toEqual([]);
  }
});

test("model ensemble runs", async ({ page }) => {
  await page.selectOption("#presetSelect", "lherzolite");
  await page.click('[data-tab="tab-pt"]');
  for (const box of await page.locator("#ensSystems input").all()) await box.setChecked(["two_px", "grt_opx"].includes(await box.getAttribute("value")));
  await page.click("#runEnsBtn");
  await expect(page.locator("#ensSummary")).toContainText("All pairs: T");
  expect(page.errors).toEqual([]);
});

test("share link restores the calculation", async ({ page }) => {
  const st = { system: "trace", P: 10, T: 700, sample: { Trace: { Ti_zrc: 12, aTiO2: 1, aSiO2: 1 } } };
  await page.goto("/#state=" + encodeURIComponent(JSON.stringify(st)));
  await expect(page.locator("#systemSelect")).toHaveValue("trace");
  const ref = (L.evaluate("T_Watson2006_TiZrc", L.prepare(st.sample), {}) - 273.15).toFixed(1);
  await expect(page.locator("#resultsBody")).toContainText(`${ref} °C`);
});

test("batch CSV: numbers, rejected rows and ignored columns", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const csv = "Sample,P_kbar,T_C,Grt_SiO2,Grt_Al2O3,Grt_FeOt,Grt_MnO,Grt_MgO,Grt_CaO,Bt_SiO2,Bt_TiO2,Bt_Al2O3,Bt_FeOt,Bt_MgO,Bt_K2O,Foo\n" +
    "a,6,650,37.5,21.4,29.8,1.85,4.2,4.5,35.8,2.85,18.5,18.2,11.2,9.4,x\nb,6,650,abc,21.4,29.8,1.85,4.2,4.5,35.8,2.85,18.5,18.2,11.2,9.4,x\n";
  await page.setInputFiles("#csvFileInput", { name: "t.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#batchStatus")).toContainText("Ignored columns: Foo");
  const smp = { Grt: { SiO2: 37.5, Al2O3: 21.4, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5 }, Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MgO: 11.2, K2O: 9.4 } };
  const ref = (L.evaluate("T_FerrySpear1978", L.prepare(smp), { P_kbar: 6 }) - 273.15).toFixed(3);
  await expect(page.locator("#batchTable")).toContainText(String(+ref));
  await expect(page.locator("#batchTable")).toContainText("non-numeric value in Grt_SiO2");
});

test("single values: equations whose value was entered come first, the others name what they need", async ({ page }) => {
  await page.selectOption("#presetSelect", "graphite");
  const rows = page.locator("#resultsBody tr");
  await expect(rows.nth(0)).toContainText("Beyssac et al. (2002)"); await expect(rows.nth(0)).toContainText("459.9"); await expect(rows.nth(1)).toContainText("449.6");
  await expect(rows.nth(2)).toContainText("needs Ti in zircon (ppm)"); await expect(page.locator("#resultsBody")).not.toContainText("undefined for this composition");
  await page.click('[data-tab="tab-batch"]'); await clearBatch(page); await page.setInputFiles("#csvFileInput", { name: "raman.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,Trace_R2_Raman,FWHM_D1,P_kbar\nN30,0.504,,2\nTK22,,65.6,8\n") });
  const t = page.locator("#batchTable"); await expect(t).toContainText("416.72"); await expect(t).toContainText("336.96"); await expect(t).toContainText("T_Kouketsu2014_Raman"); await expect(t).not.toContainText("T_Watson2006_TiZrc"); // no empty columns
});
test("chlorite: no-solution message, batch with named columns and with a Mineral column", async ({ page }) => {
  await page.selectOption("#presetSelect", "chlorite"); await expect(page.locator("#systemOptions")).toContainText("must contain quartz");
  const c = { SiO2: 27.92, Al2O3: 21.72, FeOt: 23.3, MgO: 14.57 }, ref = L.evaluate("T_Bourdelle2013", L.prepare({ Chl: c }), { P_kbar: 1 }) - 273.15;
  await page.evaluate(() => { for (const [a, b] of [["27.92", 25], ["21.72", 17], ["23.3", 30], ["14.57", 14]]) { const i = [...document.querySelectorAll("#phaseInputs input")].find((x) => x.value === a); i.value = b; i.dispatchEvent(new Event("input", { bubbles: true })); } });
  await expect(page.locator("#resultsBody")).toContainText("octahedral vacancies");
  await page.click('[data-tab="tab-pt"]'); await page.click('[data-tab="tab-batch"]');
  const read = async (name, csv) => {
    await clearBatch(page); await page.setInputFiles("#csvFileInput", { name, mimeType: "text/csv", buffer: Buffer.from(csv) });
    if (/Mineral/.test(csv)) await page.locator("#batchPreview button.btn-primary").click(); // one row per analysis: the phases are shown first
    await expect(page.locator("#batchTable tbody tr")).toHaveCount(1);
    const head = await page.locator("#batchTable thead th").allTextContents();
    return +(await page.locator("#batchTable tbody tr td").nth(head.findIndex((h) => h.startsWith("T_Bourdelle2013"))).textContent());
  };
  expect(Math.abs(await read("wide.csv", "Sample,P_kbar,Chl_SiO2,Chl_Al2O3,Chl_FeOt,Chl_MgO\na,1,27.92,21.72,23.3,14.57\n") - ref)).toBeLessThan(0.01);
  expect(Math.abs(await read("long.csv", "Sample,Mineral,SiO2,Al2O3,FeOt,MgO,K2O\na,Clinochlore,27.92,21.72,23.3,14.57,0\na,Quartz,99.8,0,0,0,0\na,Chloritoid,24.5,40.5,25,2.5,0\n") - ref)).toBeLessThan(0.01);
  expect(page.errors).toEqual([]);
});

test("batch CSV: oxide pair without T gives T and the oxygen fugacity at that T", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const S = { Sp: { TiO2: 7.96, Al2O3: 2.07, Cr2O3: 0.08, FeOt: 81.449, MnO: 0.43, MgO: 1.28 }, Ilm: { TiO2: 43.25, Al2O3: 0.21, Cr2O3: 0.04, FeOt: 49.312, MnO: 0.63, MgO: 2.41 } };
  const cols = Object.keys(S).flatMap((ph) => Object.keys(S[ph]).map((o) => [ph, o])), vals = cols.map(([ph, o]) => S[ph][o]);
  const csv = [["Sample", "P_kbar", "T_C", ...cols.map((c) => c.join("_"))], ["none", "", "", ...vals], ["P", 2, "", ...vals], ["both", 2, 800, ...vals]].map((r) => r.join(",")).join("\n");
  await page.setInputFiles("#csvFileInput", { name: "o.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#batchStatus")).toContainText("3 samples processed");
  const head = await page.locator("#batchTable thead th").allTextContents(), col = (n) => head.findIndex((h) => h.startsWith(n));
  const cell = async (r, n) => (await page.locator("#batchTable tbody tr").nth(r).locator("td").nth(col(n)).textContent()).trim();
  const s = L.prepare(S);
  for (let r = 0; r < 3; r++) {
    const T = +(await cell(r, "T_GhiorsoEvans2008")), f = +(await cell(r, "fO2_GhiorsoEvans2008"));
    expect(T).toBeGreaterThan(790); expect(T).toBeLessThan(815);
    expect(Math.abs(f - L.evaluate("fO2_GhiorsoEvans2008", s, { P_kbar: r ? 2 : 5, T_K: (r === 2 ? 800 : T) + 273.15 }))).toBeLessThan(0.01);
    if (col("Outside limits") >= 0) expect(await cell(r, "Outside limits")).not.toContain("fO2_GhiorsoEvans2008");
  }
});

test("batch CSV: a blank P or T is calculated at the given value of the other", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const S = { Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5 }, Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, Na2O: 0.25, K2O: 9.4 }, Pl: { SiO2: 60.1, Al2O3: 25, CaO: 6.6, Na2O: 7.6, K2O: 0.15 } };
  const cols = Object.keys(S).flatMap((ph) => Object.keys(S[ph]).map((o) => [ph, o])), vals = cols.map(([ph, o]) => S[ph][o]);
  const csv = [["Sample", "P_kbar", "T_C", ...cols.map((c) => c.join("_"))], ["both", "", "", ...vals], ["P only", 6, "", ...vals], ["T only", "", 650, ...vals]].map((r) => r.join(",")).join("\n");
  await page.setInputFiles("#csvFileInput", { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const cell = (row, col) => page.locator("#batchTable tbody tr").nth(row).locator("td").nth(col);
  const s = L.prepare(S), top = L.recommendModels(S, { Pmin: 0, Pmax: 70, topOnly: true }).pairs[0], q = L.solvePT(top.T, top.P, s, { Pmax: 70 });
  expect(top.P).toBe("P_Wu2004_Fe"); // needs no Al2SiO5 mineral, unlike GASP
  await expect(cell(0, 1)).toHaveText(String(+q.P_kbar.toFixed(2)));
  await expect(cell(0, 2)).toHaveText(String(+(q.T_K - 273.15).toFixed(1)));
  await expect(cell(1, 1)).toHaveText("6");
  await expect(cell(1, 2)).toHaveText(String(+(L.evaluate(L.recommendModels(S, { P_kbar: 6 }).thermometers[0].id, s, { P_kbar: 6 }) - 273.15).toFixed(1)));
  await expect(cell(2, 1)).toHaveText(String(+L.evaluate("P_Wu2004_Fe", s, { T_K: 923.15 }).toFixed(2)));
  await expect(cell(2, 2)).toHaveText("650");
});

test("evidence: result badge opens the equation, filter and word search work", async ({ page }) => {
  await page.goto("/");
  await page.selectOption("#presetSelect", "basalt");
  const badge = page.locator(".results-table tr", { hasText: "Putirka (2008) eq. 31" }).locator("a.badge");
  await expect(badge).toHaveText("author's numbers");
  await badge.click();
  await expect(page.locator("#catalogBody tr")).toHaveCount(1);
  await page.fill("#catalogSearch", "");
  const { count, equations } = require("../../docs/evidence.json"), rows = (k) => Object.values(equations).filter((r) => r.level === k || (k === "experiments" && r.tests)).length; expect(rows("experiments")).toBeGreaterThan(count.experiments);
  for (const k of Object.keys(count)) { await page.selectOption("#catalogEvidence", k); await expect(page.locator("#catalogBody tr")).toHaveCount(rows(k)); if (k === "experiments") await expect(page.locator("#catalogBody")).toContainText("Compared with experiments or rocks: "); }
  await page.selectOption("#catalogEvidence", "");
  await page.fill("#catalogSearch", "spear and ferry");
  await expect(page.locator("#catalogBody tr")).toHaveCount(3); // the equation itself and the two that were tested on its experiments
  await expect(page.locator("#catalogBody tr", { hasText: "Ferry & Spear (1978)" })).toHaveCount(3);
});

test("melt alone: the minerals named with the melt decide which equations come first, in links and batch files too", async ({ page }) => {
  await page.selectOption("#presetSelect", "granite");
  await expect(page.locator('#meltWith input[value="Zrc"]')).toBeChecked(); await expect(page.locator("#resultsBody tr").first()).toContainText("Zircon saturation");
  await page.locator('#meltWith input[value="Zrc"]').uncheck(); await page.locator('#meltWith input[value="Ap"]').uncheck(); await page.locator('#meltWith input[value="Pl"]').check();
  await expect(page.locator("#resultsBody tr").first()).toContainText("plagioclase saturation");
  expect((await page.evaluate(() => window.LithoPTApp.snapshot())).sample.MeltWith).toBe("Pl");
  await page.click('[data-tab="tab-batch"]'); await clearBatch(page);
  const ox = "52,1,17,8,6,10,3,.7,4"; await page.setInputFiles("#csvFileInput", { name: "melts.csv", mimeType: "text/csv", buffer: Buffer.from(`Sample,Melt_minerals,P_kbar,Liq_SiO2,Liq_TiO2,Liq_Al2O3,Liq_FeOt,Liq_MgO,Liq_CaO,Liq_Na2O,Liq_K2O,Liq_H2O\na,ol + cpx,5,${ox}\nb,plagioclase,5,${ox}\nc,,5,${ox}\nd,rubbish,5,${ox}\ne,ol + pl + cpx,,${ox}\n`) });
  const row = (i) => page.locator("#batchTable tbody tr").nth(i);
  await expect(row(0)).toContainText("Sugawara (2000) eqs 3 and 7a"); await expect(row(0)).toContainText("olivine, clinopyroxene"); await expect(row(1)).toContainText("plagioclase saturation"); await expect(row(2)).toContainText("orthopyroxene saturation"); await expect(row(3)).toContainText("non-numeric value in Melt_minerals"); await expect(row(4)).toContainText("Higgins & Stock (2024) eq. 10a");
});

test("granitoid near its solidus: the tick changes errors and choice, and is kept in links and batch files", async ({ page }) => {
  await page.selectOption("#presetSelect", "ampPlag"); await expect(page.locator("#graniteTick input")).toBeChecked();
  await page.selectOption("#systemSelect", "amp_only"); const row = (t) => page.locator("#resultsBody tr").filter({ hasText: t });
  await expect(row("Schmidt (1992)")).toContainText("±1.2 kbar measured on granitoids near their solidus"); await expect(row("Johnson & Rutherford (1989)")).toContainText("P outside calibration");
  const on = await page.evaluate(() => window.LithoPTApp.snapshot()); expect(on.sample.Granite).toBe(true);
  await page.locator("#graniteTick input").uncheck(); await expect(row("Schmidt (1992)")).toContainText("±2.2 kbar measured"); expect((await page.evaluate(() => window.LithoPTApp.snapshot())).sample.Granite).toBeUndefined();
  await page.click('[data-tab="tab-batch"]'); await clearBatch(page); const ox = "44.3,1.2,9.9,17,.4,10.9,11.8,1.2,.9";
  await page.setInputFiles("#csvFileInput", { name: "granites.csv", mimeType: "text/csv", buffer: Buffer.from(`Sample,Granite,Amp_SiO2,Amp_TiO2,Amp_Al2O3,Amp_FeOt,Amp_MnO,Amp_MgO,Amp_CaO,Amp_Na2O,Amp_K2O\na,yes,${ox}\nb,,${ox}\nc,maybe,${ox}\n`) });
  const b = (i) => page.locator("#batchTable tbody tr").nth(i);
  await expect(b(0)).toContainText("granitoids near their solidus"); await expect(b(1)).not.toContainText("granitoids near their solidus"); await expect(b(2)).toContainText("non-numeric value in Granite");
});

test("GASP: activity effect is shown, and a solution in the other Al2SiO5 field is flagged", async ({ page }) => {
  await page.goto("/"); await page.selectOption("#presetSelect", "pelite"); await page.click('[data-tab="tab-pt"]');
  const sum = page.locator("#ptSummary"); await page.selectOption("#ptThermo", "T_FerrySpear1978"); await page.selectOption("#ptBaro", "P_Koziol1988_GASP");
  await page.click("#runPtBtn");
  await expect(sum).toContainText("(Fuhrman & Lindsley, 1988), γ Grs 1"); await expect(sum).toContainText("10 % more γ An changes P by -0.3"); await expect(sum).not.toContainText("polymorph");
  await page.locator("select", { has: page.locator('option[value="P_Koziol1988_GASP_sil"]') }).locator("visible=true").first().selectOption("P_Koziol1988_GASP_sil");
  await page.click("#runPtBtn");
  await expect(sum).toContainText("the solution lies in the kyanite field");
  const P = () => page.evaluate(() => document.querySelector("#ptSummary .kpi-P strong").textContent.replace(/[^0-9.]/g, "")), model = +(await P());
  await page.click('[data-tab="tab-calc"]'); await page.selectOption("#systemSelect", "gasp"); await page.getByLabel("γ An (plagioclase)").fill("1");
  await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(sum).toContainText("ideal mixing"); expect(+(await P())).toBeGreaterThan(model + 1);
});

test("two pyroxenes of peridotite: the reason is given when no barometer is left, and an upper limit without garnet", async ({ page }) => {
  const px = (Cr2O3) => ({ Opx: { SiO2: 56.73, TiO2: 0.2, Al2O3: 1.46, FeOt: 5.79, MgO: 33.19, CaO: 1.96, Na2O: 0.43 }, Cpx: { SiO2: 55.22, TiO2: 0.24, Al2O3: 2.42, FeOt: 4.74, MgO: 21.01, CaO: 14.54, Na2O: 1.4, ...(Cr2O3 ? { Cr2O3 } : {}) } });
  const open = async (s) => { await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "two_px", P: 30, T: 1100, sample: s }))); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); };
  const sum = page.locator("#ptSummary"); await open(px()); await expect(sum).toContainText("No automatic solution: no barometer can be recommended"); await expect(sum).toContainText("Cr₂O₃ not entered"); await expect(sum.locator(".kpi")).toHaveCount(0);
  await page.click('[data-tab="tab-calc"]'); await page.click("#advisor > summary"); await page.click("#advRunBtn"); await expect(page.locator("#advOut")).toContainText("If you know the pressure, enter it in the Calculator");
  await open(px(0.44)); await expect(sum.locator(".kpi-P")).toBeVisible(); await expect(sum).toContainText("only an upper limit");
  await page.click('[data-tab="tab-batch"]'); const s = px(), f = ["Opx", "Cpx"].flatMap((p) => Object.keys(s[p]).map((o) => [`${p}_${o}`, s[p][o]]));
  await page.setInputFiles("#csvFileInput", { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(`Sample,${f.map((x) => x[0])}\na,${f.map((x) => x[1])}\n`) });
  await expect(page.locator("#batchTable tbody tr").first()).toContainText("not solved: no barometer can be recommended"); expect(page.errors).toEqual([]);
});

test("best pairs that do not agree: warned in the P–T tab, the Advisor, the report and batch files", async ({ page }) => {
  const s = { Amp: { SiO2: 42.2, TiO2: 0.3, Al2O3: 17.61, FeOt: 17.37, MnO: 0.29, MgO: 7.01, CaO: 11.05, Na2O: 1.25, K2O: 0.29 }, Pl: { SiO2: 53.05, Al2O3: 29.95, CaO: 12.33, Na2O: 4.55, K2O: 0.05 } }, W = "best pairs do not agree";
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "amp_plag", P: 5, T: 700, sample: s }))); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText(W); await expect(page.locator("#ptSummary")).toContainText("but 837 °C");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#tab-pt [data-report="md"]')]); expect(require("fs").readFileSync(await dl.path(), "utf8")).toContain(W);
  await page.click('[data-tab="tab-calc"]'); await page.click("#advisor > summary"); await page.click("#advRunBtn"); await expect(page.locator("#advOut")).toContainText(W);
  await page.click('[data-tab="tab-batch"]'); const f = ["Amp", "Pl"].flatMap((p) => Object.keys(s[p]).map((o) => [`${p}_${o}`, s[p][o]]));
  await page.setInputFiles("#csvFileInput", { name: "a.csv", mimeType: "text/csv", buffer: Buffer.from(`Sample,${f.map((x) => x[0])}\na,${f.map((x) => x[1])}\n`) }); await expect(page.locator("#batchTable tbody tr").first()).toContainText(W); expect(page.errors).toEqual([]);
});

test("two-mica schist: no pressure without the Al2SiO5 mineral; the choice is kept in links, report and batch files", async ({ page }) => {
  await page.selectOption("#presetSelect", "twoMica"); const al = page.getByLabel("Al₂SiO₅ mineral seen in the rock"), sum = page.locator("#ptSummary");
  await expect(al).toHaveValue("sil"); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(sum).toContainText("594.9 °C"); await expect(sum).toContainText("4.69 kbar");
  const snap = await page.evaluate(() => window.LithoPTApp.snapshot()); expect(snap.sample.Al2SiO5).toBe("sil");
  await page.click('[data-tab="tab-calc"]'); await al.selectOption(""); await expect(page.locator("#resultsBody")).toContainText("which Al₂SiO₅ mineral the rock has");
  await page.click('[data-tab="tab-batch"]');
  const csv = "Sample,Al2SiO5,Bt_SiO2,Bt_TiO2,Bt_Al2O3,Bt_FeOt,Bt_MgO,Bt_Na2O,Bt_K2O,Ms_SiO2,Ms_TiO2,Ms_Al2O3,Ms_FeOt,Ms_MgO,Ms_Na2O,Ms_K2O\n" + ["a,Sil", "b,", "c,kyanite", "d,rubbish"].map((x) => `${x},39.4,2.2,18.9,17.5,10,.26,8.7,45.8,.66,36.5,1,.19,1.2,9.4`).join("\n");
  await page.setInputFiles("#csvFileInput", { name: "m.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const row = (i) => page.locator("#batchTable tbody tr").nth(i);
  await expect(row(0)).toContainText("Wu (2020) biotite–muscovite, sillimanite"); await expect(row(1)).toContainText("not solved"); await expect(row(2)).toContainText("Wu (2020) biotite–muscovite, kyanite"); await expect(row(3)).toContainText("non-numeric value in Al2SiO5");
  await row(1).getByRole("button").first().click(); await expect(al).toHaveValue(""); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(sum).toContainText("No pressure yet");
  await page.click('[data-tab="tab-batch"]'); await row(2).getByRole("button").first().click(); await expect(al).toHaveValue("ky"); expect(page.errors).toEqual([]);
});

test("metapelite: the result is compared with the Al2SiO5 mineral entered", async ({ page }) => {
  await page.selectOption("#presetSelect", "pelite"); const al = page.getByLabel("Al₂SiO₅ mineral seen in the rock"), sum = page.locator("#ptSummary");
  await expect(al).toHaveValue("ky"); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(sum).toContainText("like the mineral entered");
  await page.click('[data-tab="tab-calc"]'); await al.selectOption("and"); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(sum).toContainText("⚠ Al₂SiO₅ mineral of the rock"); await expect(sum).toContainText("kbar above the andalusite field");
  expect(page.errors).toEqual([]);
});

test("ensemble: disagreeing barometers raise a warning and can be left out", async ({ page }) => {
  await page.selectOption("#presetSelect", "lherzolite");
  await page.click('[data-tab="tab-pt"]');
  await page.click("#runEnsBtn"); // equations known to fail for garnet lherzolite are left out unless asked for
  await expect(page.locator(".ens-detail").first().locator("summary")).toHaveText("Barometers used (5)");
  await page.locator("label.switch", { has: page.locator("#ensRestricted") }).click(); await page.click("#runEnsBtn"); await expect(page.locator(".ens-detail").first().locator("summary")).toHaveText("Barometers used (11)");
  await expect(page.locator(".ens-warning").first()).toContainText("barometers do not agree");
  await expect(page.locator("#ensSummary")).toContainText("weighted median"); // the weights of the equations are listed and add up to about 100 %
  const w = await page.locator(".ens-detail").first().locator("tbody tr td:last-child").allInnerTexts(); expect(Math.abs(w.reduce((a, x) => a + parseFloat(x), 0) - 100)).toBeLessThan(7);
  const size = page.viewportSize(); await page.setViewportSize({ width: 375, height: 812 }); expect(await tooWide(page)).toEqual([]); await page.setViewportSize(size); // the tables fit on a phone
  for (const n of ["Beyer et al. (2015)", "Putirka (2008) eq. 29c", "Putirka (2008) eq. 32a", "Putirka (2008) eq. 38", "Putirka (2008) eq. 39", "Wang et al. (2021) eq. 1"]) await page.locator(".ens-detail").first().getByRole("checkbox", { name: `Use ${n}` }).uncheck();
  await page.click("#runEnsBtn");
  await expect(page.locator(".ens-detail").first().locator("summary")).toHaveText("Barometers used (5)");
  await expect(page.locator(".ens-detail").first()).toContainText("left out");
  expect(page.errors).toEqual([]);
});

test("batch CSV: unusual totals and equations outside their limits are named", async ({ page }) => {
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MnO: 0.2, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 };
  const row = (n, c, l) => [n, 2, 1150, ...Object.values(c), ...Object.values(l)], head = ["Sample", "P_kbar", "T_C", ...Object.keys(Cpx).map((o) => "Cpx_" + o), ...Object.keys(Liq).map((o) => "Liq_" + o)];
  const csv = [head, row("good", Cpx, Liq), row("bad", { ...Cpx, CaO: 10 }, { ...Liq, K2O: 9 })].map((r) => r.join(",")).join("\n");
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "l.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const cols = await page.locator("#batchTable th").evaluateAll((h) => h.map((x) => x.textContent)), at = (r, c) => page.locator("#batchTable tbody tr").nth(r).locator("td").nth(cols.indexOf(c));
  await expect(at(0, "Check")).toHaveText("");
  await expect(at(1, "Check")).toContainText("Clinopyroxene total 89.8 wt%");
  await expect(at(1, "Outside limits")).toContainText("P_Neave2017");
  await expect(page.locator("#batchStatus")).toContainText("1 of 2 rows");
  expect(page.errors).toEqual([]);
});

test("batch CSV: the Fe3+ setting of the calculator applies", async ({ page }) => {
  await page.selectOption("#presetSelect", "eclogite");
  const { sample } = await page.evaluate(() => window.LithoPTApp.snapshot()), S = { Grt: sample.Grt, Cpx: sample.Cpx };
  const cols = Object.keys(S).flatMap((ph) => Object.keys(S[ph]).filter((o) => S[ph][o] > 0).map((o) => [ph, o]));
  const csv = [["Sample", "P_kbar", "T_C", ...cols.map((c) => c.join("_"))], ["e", 20, 600, ...cols.map(([p, o]) => S[p][o])]].map((r) => r.join(",")).join("\n");
  const run = async () => { await page.click('[data-tab="tab-batch"]'); await clearBatch(page); await page.setInputFiles("#csvFileInput", { name: "e.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }); await page.locator("#batchTable tbody tr").first().waitFor();
    const h = await page.locator("#batchTable th").evaluateAll((x) => x.map((y) => y.textContent)); return page.locator("#batchTable tbody tr").first().locator("td").nth(h.indexOf("T_EllisGreen1979 [T_C]")).innerText(); };
  const want = (feMode) => String(+(L.evaluate("T_EllisGreen1979", L.prepare({ ...S, feMode }), { P_kbar: 20, T_K: 873.15 }) - 273.15).toFixed(3));
  expect(await run()).toBe(want());
  await page.click('[data-tab="tab-calc"]');
  await page.locator('select[aria-label*="Clinopyroxene"][aria-label*="Fe3+"]').selectOption("droop");
  const got = await run();
  expect(got).toBe(want({ Cpx: { mode: "droop" } })); expect(got).not.toBe(want());
  await expect(page.locator("#batchStatus")).toContainText("Fe³⁺ settings");
  expect(page.errors).toEqual([]);
});

test("batch CSV: the same analysis in two phases is pointed out", async ({ page }) => {
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 };
  const head = ["Sample", "P_kbar", "T_C", ...Object.keys(Cpx).map((o) => "Cpx_" + o), ...Object.keys(Liq).map((o) => "Liq_" + o)];
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from([head, ["copy", 2, 1150, ...Object.values(Cpx), ...Object.keys(Liq).map((o) => Cpx[o] || 0)]].map((r) => r.join(",")).join("\n")) });
  await expect(page.locator("#batchTable tbody")).toContainText("have the same analysis");
  await page.locator("#batchTable .link-btn").first().click();
  await expect(page.locator("#calcErrors")).toContainText("same analysis");
  expect(page.errors).toEqual([]);
});

test("P-T tab: a solution outside a stated range and a failed equilibrium test are named", async ({ page }) => {
  await page.selectOption("#presetSelect", "basalt");
  const solve = async () => { await page.click('[data-tab="tab-pt"]'); await page.selectOption("#ptThermo", "T_Put2008_eq33"); await page.selectOption("#ptBaro", "P_Neave2017"); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("Deterministic T"); };
  await solve();
  await expect(page.locator("#ptSummary")).not.toContainText("fails at this P and T");
  await page.click('[data-tab="tab-calc"]');
  const fe = page.getByLabel("Clinopyroxene FeOt", { exact: true }); await fe.fill("10.5"); await fe.blur();
  await solve();
  await expect(page.locator("#ptSummary")).toContainText("fails at this P and T");
  expect(page.errors).toEqual([]);
});

test("manual search: a result card moves the counter and marks the passage", async ({ page }) => {
  await page.click('[data-tab="tab-manual"]');
  await page.locator("#manualBody h2").first().waitFor();
  await page.fill("#manualSearch", "garnet");
  await page.locator(".search-hit").nth(4).click();
  await expect(page.locator("#manualPos")).toHaveText(/^5 \/ /);
  await expect(page.locator("#manualBody .hit-current")).toHaveCount(1);
  await expect(page.locator("#manualBody .hit-current")).toBeInViewport();
  await page.click("#manualNext");
  await expect(page.locator("#manualPos")).toHaveText(/^6 \/ /);
  for (const a of await page.locator('#manualBody a[href*="doi.org"]').evaluateAll((x) => x.map((n) => n.href))) expect((a.match(/\(/g) || []).length).toBe((a.match(/\)/g) || []).length);
});

test("import: iron columns, other column names, missing values and absent phases", async ({ page }) => {
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"], cpx = [51.5, 0.7, 3.5, 7.5, 16, 20, 0.35], liq = [50, 1.5, 15, 10, 7, 11, 2.6];
  const load = async (rows, preview) => {
    await page.click('[data-tab="tab-batch"]');
    await page.locator("#batchStatus").evaluate((e) => { e.textContent = ""; }); // or the wait below can see the previous file's status
    await page.setInputFiles("#csvFileInput", { name: "i.csv", mimeType: "text/csv", buffer: Buffer.from(rows.map((r) => r.join(",")).join("\n")) });
    if (preview) await page.getByText("Run batch with these phases").click();
    await expect(page.locator("#batchStatus")).toContainText("processed");
    return page.locator("#batchTable").evaluate((t) => { const h = [...t.tHead.rows[0].cells].map((c) => c.textContent); return Object.fromEntries([...t.tBodies[0].rows[0].cells].map((c, i) => [h[i], c.textContent])); });
  };
  const wide = (name) => [["Sample", ...ox.map((o) => name("Cpx", o)), ...ox.map((o) => name("Liq", o))], ["a", ...cpx, ...liq]];
  const ref = await load(wide((p, o) => `${p}_${o}`)), same = (r) => { for (const k of ["T_C", "P_kbar", "P_Neave2017 [P_kbar]"]) expect(r[k]).toBe(ref[k]); };
  expect(+ref["P_Neave2017 [P_kbar]"]).toBeGreaterThan(0);
  same(await load(wide((p, o) => `${p}_${o === "FeOt" ? "FeO" : o}`)));
  same(await load(wide((p, o) => `${o}_${p}`)));
  const zero = wide((p, o) => `${p}_${o}`); zero[0].push("Opx_SiO2", "Opx_MgO", "Cpx_FeO_error"); zero[1].push(0, 0, 0.1); same(await load(zero));
  const rowHead = ["Sample", "Phase", "SiO2", "TiO2", "Al2O3", "FeO", "Fe2O3", "FeOt", "FeO error", "MgO", "CaO", "Na2O"];
  const line = (ph, v, na = v[6]) => ["a", ph, ...v.slice(0, 3), v[3] - 1, 1.1113, v[3], 0.1, v[4], v[5], na];
  same(await load([rowHead, line("Cpx", cpx), line("Cpx", cpx, "n.d."), line("Liq", liq)], true));
  // units in the P and T headers
  const cond = wide((p, o) => `${p}_${o}`), at = (h, v) => cond.map((r, i) => [r[0], ...(i ? v : h), ...r.slice(1)]);
  const a = await load(at(["P_kbar", "T_C"], [2, 1150])), b = await load(at(["P (GPa)", "T_K"], [0.2, 1423.15]));
  expect([b.P_kbar, b.T_C]).toEqual(["2", "1150"]); expect(b["P_Neave2017 [P_kbar]"]).toBe(a["P_Neave2017 [P_kbar]"]);
  expect(page.errors).toEqual([]);
});

test("batch: a sample opens in the calculator with the same Fe3+ settings and results", async ({ page }) => {
  await page.selectOption("#presetSelect", "eclogite");
  await page.locator('select[aria-label*="Clinopyroxene"][aria-label*="Fe3+"]').selectOption("droop");
  const { sample } = await page.evaluate(() => window.LithoPTApp.snapshot()), cols = ["Grt", "Cpx"].flatMap((ph) => Object.keys(sample[ph]).filter((o) => sample[ph][o] > 0).map((o) => [ph, o]));
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "e.csv", mimeType: "text/csv", buffer: Buffer.from([["Sample", "P_kbar", "T_C", ...cols.map((c) => c.join("_"))], ["e", 20, 600, ...cols.map(([p, o]) => sample[p][o])]].map((r) => r.join(",")).join("\n")) });
  await page.locator("#batchTable .link-btn").first().click();
  expect((await page.evaluate(() => window.LithoPTApp.snapshot())).opt.feMode).toEqual({ Cpx: { mode: "droop" } });
  const v = L.evaluate("T_EllisGreen1979", L.prepare({ Grt: sample.Grt, Cpx: sample.Cpx, feMode: { Cpx: { mode: "droop" } } }), { P_kbar: 20, T_K: 873.15 }) - 273.15;
  await expect(page.locator("#resultsBody")).toContainText(v.toFixed(1));
});

test("an empty T or P field is unknown, not zero, also after reopening a share link", async ({ page }) => {
  const clear = async (key, id) => { await page.selectOption("#presetSelect", key); await page.fill(id, ""); await page.locator(id).blur(); };
  const result = (name) => page.locator("#resultsBody tr", { hasText: name }).first().locator("td").nth(1);
  await clear("basalt", "#condT");
  await expect(page.locator("#eqTests")).not.toContainText("EnFs");
  await expect(page.locator("#eqTests")).toContainText("Putirka (2008)");
  await expect(result("Putirka (2008) eq. 31")).toContainText("needs a temperature");
  await clear("pelite", "#condP");
  await expect(result("Ferry & Spear (1978)")).toContainText("needs a pressure");
  const st = await page.evaluate(() => JSON.stringify(window.LithoPTApp.snapshot()));
  expect(JSON.parse(st).P).toBeNull();
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(st));
  await expect(page.locator("#condT")).toHaveValue(String(JSON.parse(st).T));
  await expect(page.locator("#condP")).toHaveValue("");
  expect(page.errors).toEqual([]);
});

test("batch: other minerals in a Phase column are left out, not read as melt, spinel or olivine", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const rows = [["Sample", "Phase", "SiO2", "TiO2", "Al2O3", "FeO", "MgO", "CaO", "Na2O", "K2O"], ["a", "Sphene", 30.65, 40.75, 0, 0, 0, 28.6, 0, 0], ["a", "Quartz", 99.8, 0, 0, 0, 0, 0, 0, 0], ["a", "Epidote", 38, 0, 24, 10.5, 0, 23.5, 0, 0],
    ["a", "Oligoclase", 62, 0, 24, 0, 0, 5, 8.5, 0.4], ["a", "Magnesiohornblende", 48, 1, 8, 12, 15, 12, 1, 0.5], ["a", "Matrix glass", 72, 0.3, 14, 2, 0.4, 1.5, 4, 4]];
  await page.setInputFiles("#csvFileInput", { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(rows.map((r) => r.join(",")).join("\n")) });
  const sel = page.locator('#batchPreview select[aria-label="Phase"]'); await expect(sel).toHaveCount(6);
  expect(await sel.evaluateAll((a) => a.map((s) => s.value))).toEqual(["", "", "", "Pl", "Amp", "Liq"]);
  await expect(page.locator("#batchPreview")).toContainText('"Sphene" not recognised; row skipped');
  expect(page.errors).toEqual([]);
});

test("batch: minerals are matched with the melts of the table, plotted and exported", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const rows = ["Sample,Phase,SiO2,TiO2,Al2O3,FeO,MnO,MgO,CaO,Na2O,K2O,H2O", "A,Cpx,50.9,0.38,4.37,4.56,,15.4,23.1,0.2,,", "A,Cpx,51,0.5,4.69,5.14,0.1,15.5,22.1,0.21,,", "A,Ol,39.9,,0.04,14.6,0.26,45.5,0.41,,,", "A,Pl,44.6,,35.3,0.57,,0.12,18.9,0.75,,", "g1,glass,49.4,0.72,19.2,8.28,0.15,6.58,12.6,2.77,0.12,6", "g2,glass,52.5,0.98,19.2,8.04,0.2,4.99,9.64,4.15,0.21,6", "g3,glass,76,0.1,13,0.8,,0.1,0.8,4,4.6,"];
  await page.setInputFiles("#csvFileInput", { name: "m.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  const st = page.locator("#batchStatus"), cell = (i, name) => page.locator("#batchTable").evaluate((t, [i, name]) => t.tBodies[0].rows[i].cells[[...t.tHead.rows[0].cells].findIndex((c) => c.textContent === name)].textContent, [i, name]);
  await page.click("#previewMatchBtn"); await expect(st).toContainText("4 of 4 minerals matched with at least one of 3 melts", { timeout: 15000 }); await expect(st).toContainText("1 of 3 melts have no H₂O");
  await expect(page.locator("#batchTable tbody tr")).toHaveCount(7); expect(await cell(0, "Sample")).toBe("A Cpx 1"); expect(await cell(1, "Sample")).toBe("A Cpx 2"); // not averaged
  for (const i of [0, 1, 2, 3]) { const t = +(await cell(i, "Matched T_C")); expect(t).toBeGreaterThan(990); expect(t).toBeLessThan(1110); expect(await cell(i, "Closest melts")).not.toContain("g3"); }
  expect(await cell(3, "Matched P_kbar")).toContain("middle of the matched Cpx, Opx, Amp"); expect(await cell(0, "Matched T 1σ")).toBe("70");
  await page.click("#batchPlotBtn"); await expect(page.locator("#ptBatchList")).toContainText("1. A Cpx 1: "); await expect(page.locator("#ptBatchList li").first()).toContainText("± 70.0 °C");
  await page.click('[data-tab="tab-batch"]'); await clearBatch(page); // the same through Phase_Oxide columns; without separate melts no button
  const wide = (r) => page.setInputFiles("#csvFileInput", { name: "w.csv", mimeType: "text/csv", buffer: Buffer.from(["Sample,Cpx_SiO2,Cpx_Al2O3,Cpx_FeOt,Cpx_MgO,Cpx_CaO,Cpx_Na2O,Liq_SiO2,Liq_Al2O3,Liq_FeOt,Liq_MgO,Liq_CaO,Liq_Na2O,Liq_H2O", ...r].join("\n")) });
  await wide(["c,50.9,4.37,4.56,15.4,23.1,0.2,,,,,,,", "g,,,,,,,49.4,19.2,8.28,6.58,12.6,2.77,6"]); const b = page.locator("#batchMatchBtn"); await expect(b).toHaveText("Match 1 mineral with 1 melt"); await b.click(); await expect(st).toContainText("1 of 1 mineral matched"); expect(await cell(0, "Closest melts")).toBe("g");
  await wide(["c,50.9,4.37,4.56,15.4,23.1,0.2,49.4,19.2,8.28,6.58,12.6,2.77,6"]); await expect(st).toContainText("1 sample processed"); await expect(b).toBeHidden();
  expect(page.errors).toEqual([]);
});

test("batch: oxides in rows, space-separated tables, merged sample names and rows of statistics", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const read = async (t) => { await page.click("#batchPasteBtn"); await page.fill("#pasteText", t); await page.click("#pasteOk"); return page.locator("#batchPreview tbody tr").evaluateAll((a) => a.map((r) => [r.cells[0].textContent, r.querySelector("select").value, r.cells[4].textContent].join(" "))); };
  const ox = "SiO2\t51\t50\t52\t51\nTiO2\t\t1\t0.4\t1\nAl2O3\t5\t15\t4\t15\nFeO\t7\t9\t7\t9\nMgO\t16\t8\t16\t8\nCaO\t20\t11\t20\t11\nTotal\t99.5\t94\t99\t95";
  const want = ["A1 Cpx 99.00", "A1 Liq 94.00", "B2 Cpx 99.40", "B2 Liq 95.00"];
  expect(await read("Table 2. Analyses\nSample\tA1\tA1\tB2\tB2\nMineral\tCpx\tGlass\tCpx\tGlass\n" + ox)).toEqual(want);
  expect(await read("Sample\tA1\t\tB2\t\nMineral\tCpx\tGlass\tCpx\tGlass\n" + ox)).toEqual(want);
  expect(await read("Sample Phase SiO2 Al2O3 FeO MgO CaO\na Cpx 51 5 7 16 20\na Glass 50 15 9 8 11")).toEqual(["a Cpx 99.00", "a Liq 93.00"]);
  expect(await read("Sample\tPhase\tSiO2\tAl2O3\tFeO\tMgO\tCaO\nx\tCpx\t51\t5\t7\t16\t20\n\tGlass\t50\t15\t9\t8\t11\nStdev\tCpx\t0.4\t0.1\t0.2\t0.3\t0.2")).toEqual(["x Cpx 99.00", "x Liq 93.00", "Stdev  1.20"]);
  expect(page.errors).toEqual([]);
});

test("batch: header variants of other programs give the same result; the template has no unknown column", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const status = page.locator("#batchStatus"), v = "51,5,7,16,20,1,1200";
  const run = async (head) => { await clearBatch(page); await page.setInputFiles("#csvFileInput", { name: "h.csv", mimeType: "text/csv", buffer: Buffer.from(["Sample," + head, "a," + v].join("\n")) }); await expect(status).toContainText("Ignored columns: none", { timeout: 15000 }); return page.locator("#batchTable tbody tr").first().innerText(); };
  const want = await run("Cpx_SiO2,Cpx_Al2O3,Cpx_FeOt,Cpx_MgO,Cpx_CaO,P (GPa),T_C");
  for (const h of ["SiO2 (Cpx),Al2O3 (Cpx),TFeO (Cpx),MgO (Cpx),CaO (Cpx),P [GPa],Temp (C)", "SiO2.cpx,Al2O3.cpx,FeOt.cpx,MgO.cpx,CaO.cpx,Pressure (GPa),T (oC)", "Cpx-SiO2 (mass%),Cpx-Al2O3 (mass%),Cpx-Total FeO (mass%),Cpx-MgO %,Cpx-CaO %,P_GPa,T degC"]) expect(await run(h), h).toBe(want);
  await page.setInputFiles("#csvFileInput", { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,Phase,SiO2,Al2O3,T-FeO,MgO,CaO,NiO (ppm),Total\na,Cpx,51,5,7,16,20,300,99") });
  await expect(page.locator("#batchPreview tbody td").last()).toHaveText("99.00");
  await expect(page.locator("#batchPreview")).toContainText("Columns not used: NiO (ppm).");
  const [d] = await Promise.all([page.waitForEvent("download"), page.click("#batchTemplateBtn")]);
  await page.setInputFiles("#csvFileInput", { name: "t.csv", mimeType: "text/csv", buffer: require("fs").readFileSync(await d.path()) });
  await expect(status).toContainText("Ignored columns: none");
  expect(page.errors).toEqual([]);
});

test("a pasted analysis replaces the previous one and is no longer called an example", async ({ page }) => {
  await page.selectOption("#presetSelect", "basalt");
  const cpx = () => page.evaluate(() => window.LithoPTApp.snapshot().sample.Cpx);
  const paste = async (t) => { await page.getByLabel("Paste Clinopyroxene analysis").click(); await page.fill("#pasteText", t); await page.click("#pasteOk"); };
  expect((await cpx()).Na2O).toBeGreaterThan(0);
  await paste("SiO2\tAl2O3\tFeO\tFe2O3\tMgO\tCaO\n50\t4\t6\t2\t15\t21");
  await expect.poll(cpx).toEqual({ SiO2: 50, Al2O3: 4, FeOt: 7.7996, MgO: 15, CaO: 21 }); // 6 + 2 x 0.8998
  await expect(page.locator("#presetSelect")).toHaveValue("");
  await expect(page.locator("#calcStats")).not.toContainText("Example");
  await paste("Na2O\t0.4"); // a single oxide is added to the analysis
  await expect.poll(cpx).toEqual({ SiO2: 50, Al2O3: 4, FeOt: 7.7996, MgO: 15, CaO: 21, Na2O: 0.4 });
  const want = { SiO2: 51, Al2O3: 5, MgO: 16, CaO: 20 };
  for (const t of ["SiO2\tTiO2\tAl2O3\tMgO\tCaO\n51\t\t5\t16\t20", "\tSiO2\tAl2O3\tMgO\tCaO\nA1\t51\t5\t16\t20", "Table 1\nSiO2,TiO2,Al2O3,MgO,CaO\nwt%,wt%,wt%,wt%,wt%\n51,,5,16,20", // blank cell, corner cell, title and units
    "Oxide\tcpx-1\nSiO2\t51\nTiO2\t\nAl2O3\t5\nMgO\t16\nCaO\t20\nTotal\t92", "SiO2 51\nAl2O3 5\nMgO 16\nCaO 20\nTotal 92", "51\t\t5\t\t\t\t16\t20"]) {
    await paste("SiO2\t40\nK2O\t1"); await expect.poll(cpx).toEqual({ SiO2: 40, K2O: 1 });
    await paste(t); await expect.poll(cpx, t).toEqual(want);
  }
  for (const t of ["SiO2 Al2O3\nA1 40 1", "A1\t40\t1\t2"]) { await paste(t); await expect(page.locator("#toastNotification")).toContainText("Nothing pasted"); expect(await cpx()).toEqual(want); } // unclear layout: nothing is changed
  expect(page.errors).toEqual([]);
});

test("diagram: no ensemble pairs or batch points left over from other data", async ({ page }) => {
  const orange = async () => { const [d] = await Promise.all([page.waitForEvent("download"), page.click("#exportSvgBtn")]); return (require("fs").readFileSync(await d.path(), "utf8").match(/stroke="#d97706"/g) || []).length; }; // ensemble diamonds in the exported figure; pixels differ between browsers
  const solve = async () => { await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("Deterministic T"); await page.waitForTimeout(1200); };
  await page.selectOption("#presetSelect", "pelite"); await solve();
  await page.click("#runEnsBtn"); await expect(page.locator("#ensSummary")).toContainText("Pairs solved"); await page.waitForTimeout(1200);
  expect(await orange()).toBeGreaterThan(0);
  await page.click('[data-tab="tab-calc"]'); const x = page.getByLabel("Garnet MgO", { exact: true }); await x.fill("4.4"); await x.blur(); await solve();
  expect(await orange()).toBe(0);
  const { sample } = await page.evaluate(() => window.LithoPTApp.snapshot()), cols = ["Grt", "Bt", "Pl"].flatMap((ph) => Object.keys(sample[ph]).map((o) => [ph, o]));
  const file = { name: "b.csv", mimeType: "text/csv", buffer: Buffer.from([["Sample", ...cols.map((c) => c.join("_"))], ["s", ...cols.map(([p, o]) => sample[p][o])]].map((r) => r.join(",")).join("\n")) };
  await page.click('[data-tab="tab-batch"]'); await page.setInputFiles("#csvFileInput", file); await page.click("#batchPlotBtn");
  await expect(page.locator("#ptBatchList li")).toHaveCount(1); await expect(page.locator("#ptBatchBox")).toBeVisible();
  // the plotted solution and its uncertainty are in the table: same numbers as the engine
  const added = await page.locator("#batchTable").evaluate((t) => { const h = [...t.tHead.rows[0].cells].map((c) => c.textContent); return Object.fromEntries([...t.tBodies[0].rows[0].cells].map((c, i) => [h[i], c.textContent])); });
  const ref = L.monteCarloPT(await page.inputValue("#ptThermo"), await page.inputValue("#ptBaro"), Object.fromEntries(["Grt", "Bt", "Pl"].map((ph) => [ph, sample[ph]])), { N: 200, rel: 0.02, floor: 0.02, seed: 42, calibration: true, Pmin: 0, Pmax: 70 });
  await page.click('[data-tab="tab-batch"]');
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#batchExportBtn")]), csv = require("fs").readFileSync(await dl.path(), "utf8");
  expect(csv.startsWith("\ufeffSample,")).toBe(true); expect(csv).toContain("T 1σ"); // the byte-order mark makes Excel read the names correctly
  expect([added["T 1σ"], added["P 1σ"], added["ρ(T,P)"]]).toEqual([String(+ref.T_C.sd.toFixed(1)), String(+ref.P_kbar.sd.toFixed(2)), String(+ref.rho.toFixed(3))]);
  expect(parseFloat(added["Ensemble T_C"])).toBeGreaterThan(400); expect(parseFloat(added["Ensemble P_kbar"])).toBeGreaterThan(2); // ensemble of the metapelite
  await page.click('[data-tab="tab-batch"]'); await page.setInputFiles("#csvFileInput", { ...file, name: "c.csv" });
  await page.click('[data-tab="tab-pt"]'); await expect(page.locator("#ptBatchBox")).toBeHidden();
  expect(page.errors).toEqual([]);
});

/** Smallest .xlsx the app reads: uncompressed zip, inline strings. sheets: [name, rows]; file numbers run backwards, so tab order must come from the workbook. */
function xlsx(sheets) {
  const x = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;"), n = sheets.length, col = (i) => (i > 25 ? "A" : "") + String.fromCharCode(65 + (i % 26));
  const files = { "xl/workbook.xml": `<workbook xmlns:r="r"><sheets>${sheets.map(([s], i) => `<sheet name="${x(s)}" r:id="r${i}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/sheet${n - i}.xml"/>`).join("")}</Relationships>` };
  sheets.forEach(([, rows], i) => { files[`xl/worksheets/sheet${n - i}.xml`] = `<worksheet><sheetData>${rows.map((r, j) => `<row>${r.map((v, k) => (v === "" ? "" : typeof v === "number" ? `<c r="${col(k)}${j + 1}"><v>${v}</v></c>` : `<c r="${col(k)}${j + 1}" t="inlineStr"><is><t>${x(v)}</t></is></c>`)).join("")}</row>`).join("")}</sheetData></worksheet>`; });
  const local = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nm = Buffer.from(name), d = Buffer.from(text), l = Buffer.alloc(30), e = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(d.length, 22); l.writeUInt16LE(nm.length, 26);
    e.writeUInt32LE(0x02014b50, 0); e.writeUInt32LE(d.length, 20); e.writeUInt32LE(d.length, 24); e.writeUInt16LE(nm.length, 28); e.writeUInt32LE(off, 42);
    local.push(l, nm, d); central.push(e, nm); off += 30 + nm.length + d.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, c, end]);
}

test("workbook: tab order, worksheet choice, title rows, mineral names above the oxides", async ({ page }) => {
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"], cpx = [51.5, 0.7, 3.5, 7.5, 16, 20, 0.35], liq = [50, 1.5, 15, 10, 7, 11, 2.6], pad = ox.map(() => "").slice(1);
  const pairs = [["Table S1. Experiments"], ["", "Liquid (glass) composition", ...pad, "Clinopyroxene composition", ...pad, "Cation proportions", ...pad], ["Experiment", ...ox, ...ox, ...ox, "P (GPa)", "T_K"], ["run group A"], ["A1", ...liq, ...cpx, ...cpx.map((v) => v / 60), 0.2, 1423.15]];
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "w.xlsx", mimeType: "application/zip", buffer: xlsx([["Read me", [["Notes"]]], ["Pairs", pairs], ["Cpx only", [["Sample", ...ox.map((o) => `${o}_Cpx`)], ["B1", ...cpx]]]]) });
  const status = page.locator("#batchStatus"), row = () => page.locator("#batchTable").evaluate((t) => { const h = [...t.tHead.rows[0].cells].map((x) => x.textContent); return Object.fromEntries([...t.tBodies[0].rows[0].cells].map((x, i) => [h[i], x.textContent])); });
  await expect(status).toContainText("1 sample processed"); await expect(status).toContainText("1 row without data left out");
  await expect(page.locator("#batchSheet")).toHaveValue("Pairs");
  await expect(page.locator("#batchSheet option")).toHaveText(["Read me", "Pairs", "Cpx only"]);
  const obj = (v) => Object.fromEntries(ox.map((o, i) => [o, v[i]])), r = await row(), want = L.evaluate("P_Neave2017", L.prepare({ Cpx: obj(cpx), Liq: obj(liq) }), { T_K: 1423.15 });
  expect([r.Sample, r.P_kbar, r.T_C, r["P_Neave2017 [P_kbar]"]]).toEqual(["A1", "2", "1150", String(+want.toFixed(3))]);
  await page.selectOption("#batchSheet", "Cpx only");
  await expect.poll(async () => (await row()).Sample).toBe("B1");
  await page.setInputFiles("#csvFileInput", { name: "n.csv", mimeType: "text/csv", buffer: Buffer.from([["Sample", ...ox.map((o) => `Cpx_${o}`)], ["C1", ...cpx]].map((q) => q.join(",")).join("\n")) });
  await expect.poll(async () => (await row()).Sample).toBe("C1"); await expect(page.locator("#batchSheetBox")).toBeHidden();
  expect(page.errors).toEqual([]);
});

test("a pair far from the other equations is named after solving", async ({ page }) => {
  const row = page.locator("#ptSummary .conv-item", { hasText: "Far from the other equations" });
  await page.selectOption("#presetSelect", "basalt"); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("Draws solved"); await expect(row).toHaveCount(0);
  await expect(page.locator("#ptSummary")).toContainText(/ensemble within known limits\s*[\d.]+ °C, [\d.]+ kbar \(weighted median of \d+ pairs\)/); await page.click("#runEnsBtn"); await expect(page.locator("#ensSummary")).toContainText("Pairs solved");
  const melt = await page.evaluate(() => LithoPT.ensemblePT({ Cpx: { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq: { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3, H2O: 3 } }, { Pmin: 0, Pmax: 70 }).error); expect(melt.runs).toBeGreaterThan(400);
  await page.selectOption("#presetSelect", "lherzolite"); await page.selectOption("#ptBaro", "P_Put2008_eq32a"); await page.click("#runPtBtn"); await expect(row).toContainText("T and P differ from it by more than twice");
  expect(page.errors).toEqual([]);
});

test("a share link carries the Monte Carlo, depth and ensemble settings", async ({ page, context }) => {
  await page.selectOption("#presetSelect", "basalt"); await page.click('[data-tab="tab-pt"]');
  const set = { mcN: "400", mcSeed: "7", mcRel: "5", mcH2O: "0.8", ptPmax: "40", depthRho2: "3000" };
  await page.selectOption("#depthModel", "two_layer");
  for (const [k, v] of Object.entries(set)) await page.fill("#" + k, v);
  const solve = async (p) => { await p.click('[data-tab="tab-pt"]'); await p.click("#runPtBtn"); await expect(p.locator("#ptSummary")).toContainText("Draws solved"); return p.locator("#ptSummary").innerText(); };
  const sent = await solve(page); expect(sent).toContain("/ 400");
  await page.click("#shareBtn"); const url = await page.inputValue("#shareStateUrl");
  const other = await context.browser().newContext(), q = await other.newPage(); await q.goto(url);
  expect(await solve(q)).toBe(sent);
  // hostile values fall back to the defaults
  const bad = JSON.parse(decodeURIComponent(url.split("#state=")[1])); bad.set = { mcN: 1e9, mcRel: "<b>", depthModel: "__proto__", exclude: ["constructor", 3], systems: 5 };
  await q.goto("about:blank"); await q.goto("/#state=" + encodeURIComponent(JSON.stringify(bad)));
  await expect(q.locator("#mcN")).toHaveValue("1000"); await expect(q.locator("#depthModel")).toHaveValue("constant");
  expect(await q.evaluate(() => window.LithoPTApp.snapshot().set)).toEqual({});
  await other.close();
});

test("CSV: Windows encoding, title line with semicolons, choosing the same file again", async ({ page }) => {
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"], v = [51.5, 0.7, 3.5, 7.5, 16, 20, 0.35], load = (buffer) => page.setInputFiles("#csvFileInput", { name: "x.csv", mimeType: "text/csv", buffer });
  const cells = page.locator("#batchTable tbody tr").first().locator("td");
  await page.click('[data-tab="tab-batch"]');
  await load(Buffer.from(["Sample,T (°C),P_kbar," + ox.map((o) => "Cpx_" + o), "Käse,1150,2," + v].join("\n"), "latin1"));
  await expect(cells.nth(0)).toHaveText("Käse"); await expect(cells.nth(2)).toHaveText("1150");
  await expect(page.locator("#csvFileInput")).toHaveValue("");
  await load(Buffer.from(["Table S1, my data", "Sample;T_C;P_kbar;" + ox.map((o) => "Cpx_" + o).join(";"), "b;1100;3;" + v.map((x) => String(x).replace(".", ",")).join(";")].join("\n")));
  await expect(cells.nth(0)).toHaveText("b"); await expect(cells.nth(1)).toHaveText("3");
  await expect(page.locator("#batchTable tbody")).toContainText(String(+L.evaluate("P_Wang2021_eq1", L.prepare({ Cpx: Object.fromEntries(ox.map((o, i) => [o, v[i]])) }), { T_K: 1373.15 }).toFixed(3)));
  expect(page.errors).toEqual([]);
});

test("P-T tab: a sensible pair is preselected for the user's own sample", async ({ page }) => {
  const sample = { Cpx: { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq: { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 } };
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_liq", P: 5, T: 1000, sample })));
  await page.click('[data-tab="tab-pt"]');
  const want = L.recommendModels(sample, { P_kbar: 5, T_K: 1273.15, Pmin: 0, Pmax: 70 }).pairs[0], pair = async () => [await page.inputValue("#ptThermo"), await page.inputValue("#ptBaro")];
  expect(await pair()).toEqual([want.T, want.P]); await expect(page.locator("#ptAutoHint")).toBeVisible();
  await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText(`${want.P_kbar.toFixed(2)} kbar`);
  expect((await page.evaluate(() => window.LithoPTApp.snapshot())).pt).toEqual([want.T, want.P]); // a link keeps the pair that was solved
  // a pair chosen by hand stays, also when an analysis is edited
  await page.selectOption("#ptThermo", "T_Put2008_eq33"); await expect(page.locator("#ptAutoHint")).toBeHidden();
  await page.click('[data-tab="tab-calc"]'); await page.getByLabel("Clinopyroxene CaO", { exact: true }).fill("20.2"); await page.click('[data-tab="tab-pt"]');
  expect(await pair()).toEqual(["T_Put2008_eq33", want.P]);
  await page.selectOption("#presetSelect", "amphibolite"); // barometers made for granites are marked, the one for garnet amphibolites is not
  await expect(page.locator('#ptBaro option[value="P_Schmidt1992"]')).toHaveText(/^⚠ /); await expect(page.locator('#ptBaro option[value="P_KohnSpear1990_Mg"]')).toHaveText(/^Kohn/);
  expect(page.errors).toEqual([]);
});

test("two-layer depth model: same depth in the P-T tab and the report; old solutions are not shared", async ({ page }) => {
  await page.selectOption("#presetSelect", "eclogite"); await page.click('[data-tab="tab-pt"]');
  await page.selectOption("#depthModel", "two_layer"); await page.fill("#depthRho2", "3300");
  await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("Two-layer crust");
  const P = L.solvePT(await page.inputValue("#ptThermo"), await page.inputValue("#ptBaro"), L.prepare((await page.evaluate(() => window.LithoPTApp.snapshot())).sample), { Pmin: 0, Pmax: 70 }).P_kbar;
  const km = L.pressureToDepth(P, "two_layer", 2700, { h1: 15, rho2: 3300 }).toFixed(1);
  await expect(page.locator("#ptSummary")).toContainText(`${km} km`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#tab-pt [data-report="md"]')]), md = require("fs").readFileSync(await dl.path(), "utf8");
  expect(md).toContain(`depth of **${km} km**`); expect(md).toContain("two-layer crust (2700 kg/m³ down to 15 km, 3300 kg/m³ below)");
  await page.fill("#depthRho2", "2800"); await expect(page.locator("#ptDepth")).toContainText(`${L.pressureToDepth(P, "two_layer", 2700, { h1: 15, rho2: 2800 }).toFixed(1)} km`); // without solving again
  await page.fill("#depthRho2", "3300");
  // out of range: flagged, default used
  await page.fill("#depthH1", "-5"); await page.fill("#mcRel", "-3"); await page.click("#runPtBtn");
  await expect(page.locator("#depthH1")).toHaveAttribute("aria-invalid", "true"); await expect(page.locator("#mcRel")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#ptSummary")).toContainText(`${km} km`);
  const via = () => page.locator("#shareVia a").nth(1).getAttribute("href");
  await page.click("#shareBtn"); expect(decodeURIComponent(await via())).toContain(" kbar"); await page.keyboard.press("Escape");
  await page.click('[data-tab="tab-calc"]'); await page.getByLabel("Clinopyroxene CaO", { exact: true }).fill("12");
  await page.click("#shareBtn"); expect(decodeURIComponent(await via()).split("\n")[0]).not.toContain(" kbar");
  expect(page.errors).toEqual([]);
});

test("system options: labelled, impossible values are flagged and not used", async ({ page }) => {
  await page.selectOption("#systemSelect", "gasp"); const g = page.getByLabel("γ Grs (garnet)"), opt = () => page.evaluate(() => window.LithoPTApp.snapshot().opt.gammaGrs);
  await g.fill("1.3"); expect(await opt()).toBe(1.3);
  await g.fill("-2"); await expect(g).toHaveAttribute("aria-invalid", "true"); expect(await opt()).toBe(1);
  await page.selectOption("#systemSelect", "cpx_only"); await page.getByLabel(/coexisting melt/).fill("3"); expect(await page.evaluate(() => window.LithoPTApp.snapshot().opt.meltH2O)).toBe(3);
  await page.getByLabel(/coexisting melt/).fill("50"); expect(await page.evaluate(() => "meltH2O" in window.LithoPTApp.snapshot().opt)).toBe(false);
  await page.selectOption("#systemSelect", "grt_only"); await page.getByLabel(/coexisting olivine/).fill("2500"); expect(await page.evaluate(() => window.LithoPTApp.snapshot().opt.niOl)).toBe(2500);
  await page.click('[data-tab="tab-formula"]'); await page.fill("#sf_SiO2", "-4"); await expect(page.locator("#sf_SiO2")).toHaveAttribute("aria-invalid", "true");
  expect(page.errors).toEqual([]);
});

test("a melt without H2O: the effect of 3 wt% is shown in the calculator, P–T tab, report and batch table", async ({ page }) => {
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 52, TiO2: 1, Al2O3: 17, FeOt: 8, MnO: 0.2, MgO: 5, CaO: 9, Na2O: 3, K2O: 0.8 };
  const open = async (l) => { await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_liq", P: 5, T: 1100, sample: { Cpx, Liq: l }, pt: ["T_Put2008_eq33", "P_Neave2017"] }))); };
  await open(Liq); await expect(page.locator("#tab-calculator, #tab-calc").first()).toContainText("no melt H₂O entered; with 3 wt%");
  await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("Melt H₂O not entered"); await expect(page.locator("#ptSummary")).toContainText(/with 3 wt% H₂O, T is \d+ °C lower/);
  const [d] = await Promise.all([page.waitForEvent("download"), page.click('#tab-pt [data-report="md"]')]); expect(require("fs").readFileSync(await d.path()).toString()).toContain("**Water.** ⚠ No melt H₂O entered");
  await open({ ...Liq, H2O: 0 }); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); await expect(page.locator("#ptSummary")).toContainText("The real error can be larger"); await expect(page.locator("#ptSummary")).not.toContainText("Melt H₂O not entered");
});

test("a melt without H2O but with plagioclase: the hygrometer estimate is offered and used", async ({ page }) => {
  const sample = { Cpx: { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MnO: 0.2, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq: { SiO2: 56, TiO2: 0.9, Al2O3: 18, FeOt: 7, MnO: 0.2, MgO: 3.5, CaO: 7.5, Na2O: 3.8, K2O: 1.4 }, Pl: { SiO2: 52, Al2O3: 30, FeOt: 0.6, CaO: 12.5, Na2O: 4.2, K2O: 0.2 } };
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_liq", P: 5, T: 1100, sample, pt: ["T_Put2008_eq33", "P_Neave2017"] })));
  await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn"); const w = L.waterFromPlagioclase("T_Put2008_eq33", "P_Neave2017", sample, { Pmin: 0, Pmax: 70 }), h = +w.h2o.toFixed(1);
  await expect(page.locator("#ptSummary")).toContainText(`plagioclase and melt give ${w.h2o.toFixed(1)} ± 1.3 wt% H₂O`); await page.click("#useH2O"); await expect(page.locator("#ptSummary")).toContainText("Draws solved"); await expect(page.locator("#useH2O")).toHaveCount(0);
  expect((await page.evaluate(() => window.LithoPTApp.snapshot())).sample.Liq.H2O).toBe(h); await expect(page.locator("#mcH2O")).toHaveValue("1.3"); await expect(page.locator("#ptThermo")).toHaveValue("T_Put2008_eq33"); await expect(page.locator("#ptSummary")).not.toContainText("Melt H₂O not entered");
  const T = L.solvePT("T_Put2008_eq33", "P_Neave2017", L.prepare({ ...sample, Liq: { ...sample.Liq, H2O: h } }), { Pmin: 0, Pmax: 70 }).T_K - 273.15; await expect(page.locator("#ptSummary")).toContainText(`${T.toFixed(1)} °C`);
  // before that, the total 1 sigma of T held the error without the melt H2O
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_liq", P: 5, T: 1100, sample, pt: ["T_Put2008_eq33", "P_Neave2017"] }))); await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn");
  await expect(page.locator("#ptSummary")).toContainText("T ±94 °C without the melt H₂O, ±40 with it"); expect(+(await page.locator(".kpi-T small").innerText()).match(/± ([\d.]+)/)[1]).toBeGreaterThan(80);
  // the Advisor gives the error without the melt H2O, and does not call such a pair strong
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_liq", P: 5, T: 1100, sample }))); await page.click("#advisor > summary"); await page.click("#advRunBtn");
  await expect(page.locator("#advOut .adv-card").first()).toContainText("±94 °C without the melt H₂O, ±40 with it"); await expect(page.locator("#advOut .adv-card .badge").first()).toHaveText(/melt H₂O missing/);
  // the same sample in a batch file: H2O, T and P as numbers, next to the dry result; a row with H2O entered has none
  const cols = Object.entries(sample).flatMap(([ph, c]) => Object.entries(c).map(([o, v]) => [`${ph}_${o}`, v])), row = cols.map((c) => c[1]).join(",");
  await page.click('[data-tab="tab-batch"]'); await page.setInputFiles("#csvFileInput", { name: "dry.csv", mimeType: "text/csv", buffer: Buffer.from(`Sample,${cols.map((c) => c[0]).join(",")},Liq_H2O\nA,${row},\nB,${row},3\n`) });
  await expect(page.locator("#batchTable tbody tr")).toHaveCount(2); const cells = await page.evaluate(() => { const h = [...document.querySelectorAll("#batchTable thead th")].map((x) => x.innerText.trim()); return [...document.querySelectorAll("#batchTable tbody tr")].map((r) => Object.fromEntries([...r.cells].map((c, i) => [h[i], c.innerText.trim()]))); });
  const top = L.recommendModels(sample, { eqOpt: { gammaGrs: 1, cpxFe2: "total" }, Pmin: 0, Pmax: 70, topOnly: true }).pairs[0], b = L.waterFromPlagioclase(top.T, top.P, sample, { Pmin: 0, Pmax: 70 });
  expect(cells[0]["P–T from"]).toContain(L.EQ[top.T].name); expect(+cells[0]["H2O from Pl + melt"]).toBe(+b.h2o.toFixed(1)); expect(Math.abs(+cells[0]["T_C with this H2O"] - (b.T_K - 273.15))).toBeLessThan(0.11); expect(Math.abs(+cells[0]["P_kbar with this H2O"] - b.P_kbar)).toBeLessThan(0.011); expect(+cells[0].T_C).toBeGreaterThan(+cells[0]["T_C with this H2O"] + 20); expect(cells[1]["T_C with this H2O"]).toBe("");
  expect(page.errors).toEqual([]);
});

test("shallow sample: upper limit for P, also in the report; PNG is light in the dark theme", async ({ page }) => {
  const Cpx = { SiO2: 52.5, TiO2: 0.5, Al2O3: 2.2, FeOt: 7, MgO: 16.5, CaO: 20.5, Na2O: 0.22 };
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_only", P: 1, T: 1100, sample: { Cpx }, pt: ["T_Wang2021_eq2", "P_Wang2021_eq1"] })));
  await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn");
  const m = L.monteCarloPT("T_Wang2021_eq2", "P_Wang2021_eq1", { Cpx }, { N: 1000, seed: 42, calibration: true, Pmin: 0, Pmax: 70 }), lim = `P < ${m.P_kbar.p95.toFixed(1)} kbar`;
  await expect(page.locator("#ptSummary")).toContainText("The real error can be larger"); await expect(page.locator("#ptSummary")).toContainText("Close to the surface"); await expect(page.locator("#ptSummary")).toContainText(lim); await expect(page.locator("#ptSummary")).toContainText("In 785 experiments with clinopyroxene, reading it without H₂O made T 106 °C too high");
  const save = async (sel) => { const [d] = await Promise.all([page.waitForEvent("download"), page.click(sel)]); return require("fs").readFileSync(await d.path()); };
  expect((await save('#tab-pt [data-report="md"]')).toString()).toContain(lim);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const png = (await save("#exportPngBtn")).toString("base64");
  expect(await page.evaluate(async (b) => { const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data]; }, png)).toEqual([255, 255, 255, 255]);
  expect(page.errors).toEqual([]);
});

test("contrast: small text and primary buttons reach 4.5:1 in both themes", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    const worst = await page.evaluate((theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      const probe = document.createElement("i"); probe.style.transition = "none"; document.body.appendChild(probe);
      const lum = (css) => { probe.style.color = css; const v = getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const btn = document.createElement("button"); btn.className = "btn btn-primary"; btn.style.transition = "none"; document.body.appendChild(btn);
      const r = [...["--bg", "--surface", "--surface-2", "--subtle"].map((b) => ratio("var(--muted)", `var(${b})`)), ratio(getComputedStyle(btn).color, "var(--accent)")];
      probe.remove(); btn.remove(); return Math.min(...r);
    }, theme);
    expect(worst).toBeGreaterThanOrEqual(4.5);
  }
});

test("neural-network estimate equals Node, with and without melt, and reaches the diagram and report", async ({ page }) => {
  await page.selectOption("#presetSelect", "pelite");
  await expect(page.locator("#mlCard")).toBeHidden();
  await page.selectOption("#presetSelect", "basalt");
  const { sample } = await page.evaluate(() => window.LithoPTApp.snapshot());
  const ml = require("../../lithopt-ml.js"), node = ml.predict(sample), eq = ml.equation(sample);
  await expect(page.locator("#mlCard .ml-value").first()).toHaveText(`${node.P_kbar.toFixed(1)} ± ${node.P68.toFixed(1)} kbar`);
  await expect(page.locator("#mlCard .ml-value").last()).toHaveText(`${eq.P_kbar.toFixed(1)} ± ${eq.P68.toFixed(1)} kbar`);
  await expect(page.locator("#mlCard .ml-why")).toContainText("Pressure:");
  await page.click('[data-tab="tab-pt"]');
  await page.click("#runPtBtn");
  await expect(page.locator("#ptSummary")).toContainText("Deterministic T");
  const pic = () => page.evaluate(() => document.getElementById("ptCanvas").toDataURL()), before = await pic();
  await page.locator("#ptMlBox .switch").click();
  expect(await pic()).not.toBe(before);
  const only = await page.evaluate(() => window.LithoPTReport.build({ L: LithoPT, ml: LithoPT_ML, sample: { Cpx: window.LithoPTApp.snapshot().sample.Cpx }, system: "cpx_only", cond: { P_kbar: 5, T_C: 1100 }, eqOpt: {}, rho: 2700, pt: null }).markdown);
  expect(only).toContain("the clinopyroxene analysis alone");
  expect(page.errors).toEqual([]);
});

test("batch CSV: neural-network columns for rows with clinopyroxene, with or without melt", async ({ page }) => {
  const ML = require("../../lithopt-ml.js");
  const Cpx = { SiO2: 51.5, TiO2: 0.7, Al2O3: 3.5, FeOt: 7.5, MgO: 16, CaO: 20, Na2O: 0.35 }, Liq = { SiO2: 50, TiO2: 1.5, Al2O3: 15, FeOt: 10, MgO: 7, CaO: 11, Na2O: 2.6, K2O: 0.3 };
  const deepC = { SiO2: 55, TiO2: 0.1, Al2O3: 10, FeOt: 4, MgO: 15, CaO: 10, Na2O: 5 }, deepL = { SiO2: 45, TiO2: 1, Al2O3: 9, FeOt: 10, MgO: 24, CaO: 9, Na2O: 1, K2O: 0.1 };
  expect(ML.predict({ Cpx: deepC, Liq: deepL }).tooDeep).toBe(true);
  const head = ["Sample", "P_kbar", "T_C", ...Object.keys(Cpx).map((o) => "Cpx_" + o), ...Object.keys(Liq).map((o) => "Liq_" + o)];
  const csv = [head, ["a", 2, 1150, ...Object.values(Cpx), ...Object.values(Liq)], ["cpx only", 2, 1150, ...Object.values(Cpx), ...Object.keys(Liq).map(() => "")], ["deep", 2, 1150, ...Object.values(deepC), ...Object.values(deepL)]].map((r) => r.join(",")).join("\n");
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "b.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#batchTable tbody tr")).toHaveCount(3); // the headings are read once: wait until the table is there
  const cols = await page.locator("#batchTable th").allInnerTexts(), at = (row, name) => page.locator("#batchTable tbody tr").nth(row).locator("td").nth(cols.findIndex((c) => c.toLowerCase() === name.toLowerCase()));
  const m = ML.predict({ Cpx, Liq });
  await expect(at(0, "NN P_kbar")).toHaveText(String(+Math.max(0, m.P_kbar).toFixed(2)));
  await expect(at(0, "NN T 1σ")).toHaveText(String(+m.T68.toFixed(0)));
  await expect(at(1, "NN P_kbar")).toHaveText(String(+Math.max(0, ML.predict({ Cpx }).P_kbar).toFixed(2)));
  await expect(at(1, "NN input")).toHaveText("Cpx");
  await expect(at(2, "NN P_kbar")).toHaveText("");
  await expect(at(0, "EQ P_kbar")).toHaveText(String(+ML.equation({ Cpx, Liq }).P_kbar.toFixed(2)));
  await expect(at(2, "EQ P_kbar")).toHaveText("");
  await expect(at(2, "NN check")).toContainText("withheld");
  await page.setInputFiles("#csvFileInput", { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from([head, ["copy", 2, 1150, ...Object.values(Cpx), ...Object.keys(Liq).map((o) => Cpx[o] || 0)]].map((r) => r.join(",")).join("\n")) });
  await expect(page.locator("#batchTable tbody")).toContainText("have the same analysis");
  await page.locator("#batchTable .link-btn").first().click();
  await expect(page.locator("#calcErrors")).toContainText("same analysis");
  expect(page.errors).toEqual([]);
});

test("trace elements in ppm: no 100 limit; REE typed, pasted, in batch files, share link and report", async ({ page, context }) => {
  // melt Zr and Ni above 100 ppm are normal; oxides keep their 0–100 wt% limit
  await page.selectOption("#presetSelect", "granite");
  const zr = page.getByLabel("Melt (glass) Zr_ppm").or(page.locator('input[aria-label$=" Zr_ppm"]')).first(), row = (t) => page.locator("#phaseInputs, #tab-calc").locator("tbody tr").filter({ hasText: t }).first();
  await zr.fill("151"); await expect(zr).toHaveAttribute("aria-invalid", "false");
  await expect(row("Watson & Harrison (1983)")).toContainText("°C");
  const si = page.locator('input[aria-label$=" SiO2"]').first(); await si.fill("172"); await expect(si).toHaveAttribute("aria-invalid", "true");
  // REE: the example gives the temperature of the paper (933 ± 18 °C), three elements give a message
  await page.selectOption("#presetSelect", "reeLherzolite");
  const liang = row("Liang et al. (2013)"), T = async () => parseFloat(await liang.locator("strong").innerText());
  expect(Math.abs(await T() - 933)).toBeLessThan(3);
  await expect(page.locator(".ree-box[open]")).toHaveCount(2);
  await page.click("#shareBtn"); const url = await page.inputValue("#shareStateUrl"), other = await context.newPage(); await other.goto(url);
  await expect(other.locator("#resultsBody tr", { hasText: "Liang et al. (2013)" }).locator("strong")).toHaveText(await liang.locator("strong").innerText());
  expect(await other.evaluate(() => { const s = window.LithoPTApp.snapshot(); return window.LithoPTReport.build({ L: LithoPT, sample: s.sample, system: s.system, cond: { P_kbar: s.P, T_C: s.T }, eqOpt: s.opt }).markdown; })).toMatch(/Trace elements, ppm[\s\S]*\| La \|[^\n]*15\.44/);
  await other.close(); await page.keyboard.press("Escape");
  const paste = async (ph, t) => { await page.getByLabel(`Paste ${ph} analysis`).click(); await page.fill("#pasteText", t); await page.click("#pasteOk"); };
  const sample = { Opx: { La: 0.021, Ce: 0.074, Nd: 0.036, Sm: 0.012, Gd: 0.016, Y: 0.44, Yb: 0.00012 } };
  await paste("Orthopyroxene", Object.entries(sample.Opx).map((q) => q.join("\t")).join("\n"));
  await expect(page.locator('input[aria-label="Orthopyroxene Yb_ppm"]')).toHaveValue("0.00012");
  await expect(page.locator('input[aria-label="Orthopyroxene Y_ppm"]')).toHaveValue("0.44");
  await paste("Orthopyroxene", "SiO2\tMgO\tX\tY\n55.1\t34\t1200\t3400"); // stage coordinates are not yttrium
  await expect(page.locator('input[aria-label="Orthopyroxene Y_ppm"]')).toHaveValue("0.44");
  for (const k of ["La", "Ce", "Nd", "Sm", "Eu", "Gd", "Dy", "Ho", "Er"]) await page.locator(`input[aria-label="Orthopyroxene ${k}_ppm"]`).fill("");
  await expect(liang).toContainText("needs at least four rare earth elements");
  // garnet + clinopyroxene (Sun & Liang, 2015): same fields, T and P; REE calculated from its eqs 6–8 for 900 °C and 30 kbar
  await page.selectOption("#presetSelect", "eclogite");
  const sl = page.locator("#resultsBody tr", { hasText: "Sun & Liang (2015)" }); await expect(sl).toHaveCount(2); await expect(sl.first()).toContainText("needs at least five rare earth elements");
  const pk = page.locator("#resultsBody tr", { hasText: "Pickles et al. (2016) REE" }); await expect(pk).toContainText("needs at least five rare earth elements from Nd to Lu");
  const els = ["La", "Ce", "Nd", "Sm", "Gd", "Dy", "Er", "Yb"], ppm = await page.evaluate((els) => {
    const rad = { La: 1.16, Ce: 1.143, Nd: 1.109, Sm: 1.079, Gd: 1.053, Dy: 1.027, Er: 1.004, Yb: 0.985 }, s = LithoPT.prepare(window.LithoPTApp.snapshot().sample), g = s.Grt.cat, c = s.Cpx.cat, T = 1173.15;
    const aT = Math.max(0, 2 - c.Si), m2 = Math.max(0, 1 - c.Ca - c.Na - c.Mn) * c.Mg / (c.Mg + c.Fe), rc = 1.066 - 0.104 * (c.Al - aT) - 0.212 * m2, rg = 0.785 + 0.153 * g.Ca, G = (r0, E, r) => E * ((r0 / 2) * (r0 - r) ** 2 - (r0 - r) ** 3 / 3);
    return els.map((k) => +Math.exp(5.13 - 1.04 * g.Ca - 4.37 * aT - 1.98 * m2 + (2210 + 909.85 * (G(rc, 2270 * rc - 2000, rad[k]) - G(rg, 2350 * rg - 1670, rad[k])) - (422.66 * 3 - 11.19 * 9)) / T).toPrecision(6));
  }, els);
  await paste("Garnet", els.map((k, i) => `${k}\t${ppm[i]}`).join("\n")); await paste("Clinopyroxene", els.map((k) => `${k}\t1`).join("\n"));
  await expect(page.locator('input[aria-label="Garnet SiO2"]')).toHaveValue("38.9"); // trace elements alone leave the oxides
  await page.fill("#condP", "30"); const val = async (i) => parseFloat(await sl.nth(i).locator("strong").innerText());
  await expect.poll(async () => Math.abs(await val(0) - 900)).toBeLessThan(3); expect(Math.abs(await val(1) - 30)).toBeLessThan(0.5);
  await expect(pk.locator("strong")).toHaveText(/^\d{3,4}/);
  // batch file: header "La (ppm)" style, Zr above 100 ppm
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "z.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,P_kbar,T_C,Liq_SiO2,Liq_Al2O3,Liq_FeOt,Liq_CaO,Liq_Na2O,Liq_K2O,Liq Zr (ppm)\ng,2,800,74,14,2,1.5,3.8,4.2,250") });
  await expect(page.locator("#batchTable tbody")).toContainText("g"); await expect(page.locator("#batchTable tbody")).not.toContainText("ignored");
  await expect(page.locator("#batchTable thead")).toContainText("Watson");
  expect(page.errors).toEqual([]);
});

test("the app opens offline after the first visit", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service workers are tested in Chromium only");
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("body")).toContainText(/\d+ equations/);
  await page.selectOption("#presetSelect", "charnockite");
  await expect(page.locator("body")).toContainText("Aranovich & Berman (1997)");
});

test("Advisor: every mineral with equations can be ticked, also those without an oxide analysis", async ({ page }) => {
  await page.goto("/"); await page.click("#advisor > summary"); const chip = (c) => page.locator(`#advChips [data-ph="${c}"]`), box = page.locator("#advSystems");
  await expect(page.locator("#advChips .chip")).toHaveCount(25); await page.$$eval('#advChips [aria-checked="true"]', (bs) => bs.forEach((b) => b.click()));
  await chip("Sp").click(); await expect(box).toContainText("Chromite and spinel: no result yet. Add olivine."); await chip("Ol").click(); await expect(box).toContainText("5 thermometers · 1 oxybarometer"); await chip("Ol").click(); await chip("Sp").click();
  await chip("Grt").click(); await chip("Pl").click(); await expect(box).toContainText("also needed in the rock, without an analysis: kyanite, sillimanite or andalusite; quartz"); await chip("Grt").click(); await chip("Pl").click();
  await chip("Rt").click(); await page.click("#advSystems .adv-system"); await expect(page.locator("#systemSelect")).toHaveValue("trace"); await expect(page.locator('#phaseInputs [aria-label$=" Zr_rt"]')).toBeFocused();
  await page.keyboard.type("500"); await page.click("#advSyncBtn"); await expect(chip("Rt")).toHaveAttribute("aria-checked", "true");
  await page.click('[data-tab="tab-catalog"]'); await page.fill("#catalogSearch", "chromite"); await expect(page.locator("#catalogBody tr")).toHaveCount(6); expect(page.errors).toEqual([]);
});

test("batch: cordierite columns are read and give the garnet–cordierite temperature", async ({ page }) => {
  const Grt = { SiO2: 38.15, Al2O3: 21.58, FeOt: 30.15, MnO: 0.9, MgO: 7.37, CaO: 1.1 }, Crd = { SiO2: 49.56, Al2O3: 33.64, FeOt: 6.26, MgO: 9.79 }, t = (L.evaluate("T_Kaneko2004", L.prepare({ Grt, Crd }), { P_kbar: 6 }) - 273.15).toFixed(1);
  await page.goto("/"); await page.click('[data-tab="tab-batch"]');
  const csv = [["Sample", "P_kbar", ...Object.keys(Grt).map((o) => "Grt_" + o), ...Object.keys(Crd).map((o) => "Cordierite " + o)], ["a", 6, ...Object.values(Grt), ...Object.values(Crd)]].map((r) => r.join(",")).join("\n");
  await page.setInputFiles("#csvFileInput", { name: "crd.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#batchTable tbody tr")).toHaveCount(1); await expect(page.locator("#batchTable tbody")).toContainText(t); await expect(page.locator("#batchTable tbody")).toContainText("Kaneko & Miyano (2004)");
  await page.locator("#batchTable .link-btn").first().click(); await expect(page.locator("#systemSelect")).toHaveValue("grt_crd"); expect(page.errors).toEqual([]);
});

test("calcite with dolomite, and monazite next to xenotime", async ({ page }) => {
  await page.goto("/"); await page.selectOption("#presetSelect", "marble");
  await expect(page.locator("#systemSelect")).toHaveValue("cal_dol"); await expect(page.locator("#tab-calc")).toContainText("calcite–dolomite: 522.8 °C"); await expect(page.locator("#tab-calc")).not.toContainText("unreliable"); await page.click('[data-tab="tab-pt"]'); await expect(page.locator("#ptBaro")).toContainText("No barometer for the minerals entered"); await page.getByRole("button", { name: "Solve P–T" }).click(); await expect(page.locator("#ptSummary")).toContainText("a temperature but no pressure"); // 800 K in the paper, printed to 10 K
  await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "acc.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,P_kbar,XY_mnz,Calcite MgO,Calcite CaO\nm,2,0.08,,\nc,2,,2.0,53.0\n") });
  await expect(page.locator("#batchTable tbody tr")).toHaveCount(2); await expect(page.locator("#batchTable tbody")).toContainText("Gratz & Heinrich"); await expect(page.locator("#batchTable tbody")).toContainText("Anovitz & Essene"); await expect(page.locator("#batchTable tbody")).not.toContainText("unusual"); expect(page.errors).toEqual([]);
});

test("batch: trace elements are read from columns named by mineral, only with their unit", async ({ page }) => {
  await page.goto("/"); await page.click('[data-tab="tab-batch"]');
  await page.setInputFiles("#csvFileInput", { name: "t.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,P_kbar,Zircon_Ti_ppm,Zr in rutile (ppm),Ti quartz (µg/g),Zr-in-rutile,Zr-in-rutile T (°C)\na,10,20,600,60,700,710\n") });
  const row = page.locator("#batchTable tbody tr").first(); await expect(row).toBeVisible(); const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#batchExportBtn")]), csv = require("fs").readFileSync(await dl.path(), "utf8");
  for (const c of ["T_Watson2006_TiZrc", "T_Kohn2020_qtz", "T_Thomas2010_TiQz", ",805.642,", ",702.439,"]) expect(csv).toContain(c);
  await expect(page.locator("#tab-batch")).toContainText("Zr-in-rutile, Zr-in-rutile T (°C)"); expect(page.errors).toEqual([]);
});
