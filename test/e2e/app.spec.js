// The browser UI must give exactly the numbers the Node.js engine gives.
const { test, expect } = require("@playwright/test");
const L = require("../../lithopt-core.js");

const PRESETS = ["pelite", "lherzolite", "eclogite", "spinel", "basalt", "phonolite", "amphibole", "mantleGrt", "granite", "zircon"];

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.errors = errors;
  await page.goto("/");
  await expect(page.locator("#versionLabel")).toContainText(L.VERSION);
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
  const det = L.solvePT("T_Brey1990", "P_Brey1990", L.prepare(sample), { Pmin: 0, Pmax: 70 });
  expect(txt).toContain(`${(det.T_K - 273.15).toFixed(1)} °C`);
  expect(txt).toContain(`${det.P_kbar.toFixed(2)} kbar`);
  const mc = L.monteCarloPT("T_Brey1990", "P_Brey1990", Object.assign({}, sample, { cpxFe2: "total" }), { Pmin: 0, Pmax: 70, N: 300, rel: 0.02, floor: 0.02, seed: 42, calibration: true });
  expect(txt).toContain(`${mc.T_C.median.toFixed(1)} °C`);
  expect(page.errors).toEqual([]);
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

test("batch CSV: a blank P or T is calculated at the given value of the other", async ({ page }) => {
  await page.click('[data-tab="tab-batch"]');
  const S = { Grt: { SiO2: 37.52, TiO2: 0.05, Al2O3: 21.4, FeOt: 29.8, MnO: 1.85, MgO: 4.2, CaO: 4.5 }, Bt: { SiO2: 35.8, TiO2: 2.85, Al2O3: 18.5, FeOt: 18.2, MnO: 0.15, MgO: 11.2, Na2O: 0.25, K2O: 9.4 }, Pl: { SiO2: 60.1, Al2O3: 25, CaO: 6.6, Na2O: 7.6, K2O: 0.15 } };
  const cols = Object.keys(S).flatMap((ph) => Object.keys(S[ph]).map((o) => [ph, o])), vals = cols.map(([ph, o]) => S[ph][o]);
  const csv = [["Sample", "P_kbar", "T_C", ...cols.map((c) => c.join("_"))], ["both", "", "", ...vals], ["P only", 6, "", ...vals], ["T only", "", 650, ...vals]].map((r) => r.join(",")).join("\n");
  await page.setInputFiles("#csvFileInput", { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const cell = (row, col) => page.locator("#batchTable tbody tr").nth(row).locator("td").nth(col);
  const s = L.prepare(S), q = L.solvePT("T_FerrySpear1978", "P_Koziol1988_GASP", s, { Pmax: 70 });
  await expect(cell(0, 1)).toHaveText(String(+q.P_kbar.toFixed(2)));
  await expect(cell(0, 2)).toHaveText(String(+(q.T_K - 273.15).toFixed(1)));
  await expect(cell(1, 1)).toHaveText("6");
  await expect(cell(1, 2)).toHaveText(String(+(L.evaluate("T_FerrySpear1978", s, { P_kbar: 6 }) - 273.15).toFixed(1)));
  await expect(cell(2, 1)).toHaveText(String(+L.evaluate("P_Koziol1988_GASP", s, { T_K: 923.15 }).toFixed(2)));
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
  const { count } = require("../../docs/evidence.json");
  for (const k of Object.keys(count)) { await page.selectOption("#catalogEvidence", k); await expect(page.locator("#catalogBody tr")).toHaveCount(count[k]); }
  await page.selectOption("#catalogEvidence", "");
  await page.fill("#catalogSearch", "spear and ferry");
  await expect(page.locator("#catalogBody tr")).toHaveCount(1);
});

test("ensemble: disagreeing barometers raise a warning and can be left out", async ({ page }) => {
  await page.selectOption("#presetSelect", "lherzolite");
  await page.click('[data-tab="tab-pt"]');
  await page.click("#runEnsBtn");
  await expect(page.locator(".ens-warning").first()).toContainText("barometers do not agree");
  for (const n of ["Putirka (2008) eq. 29c", "Putirka (2008) eq. 32a", "Putirka (2008) eq. 38", "Putirka (2008) eq. 39", "Wang et al. (2021) eq. 1"]) await page.locator(".ens-detail").first().getByRole("checkbox", { name: `Use ${n}` }).uncheck();
  await page.click("#runEnsBtn");
  await expect(page.locator(".ens-detail").first().locator("summary")).toHaveText("Barometers used (3)");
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
  const run = async () => { await page.click('[data-tab="tab-batch"]'); await page.setInputFiles("#csvFileInput", { name: "e.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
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
