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

test("import: iron columns, other column names, missing values and absent phases", async ({ page }) => {
  const ox = ["SiO2", "TiO2", "Al2O3", "FeOt", "MgO", "CaO", "Na2O"], cpx = [51.5, 0.7, 3.5, 7.5, 16, 20, 0.35], liq = [50, 1.5, 15, 10, 7, 11, 2.6];
  const load = async (rows, preview) => {
    await page.click('[data-tab="tab-batch"]');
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

test("a share link carries the Monte Carlo, depth and ensemble settings", async ({ page, context }) => {
  await page.selectOption("#presetSelect", "basalt"); await page.click('[data-tab="tab-pt"]');
  const set = { mcN: "400", mcSeed: "7", mcRel: "5", ptPmax: "40", depthRho2: "3000" };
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

test("shallow sample: upper limit for P, also in the report; PNG is light in the dark theme", async ({ page }) => {
  const Cpx = { SiO2: 52.5, TiO2: 0.5, Al2O3: 2.2, FeOt: 7, MgO: 16.5, CaO: 20.5, Na2O: 0.22 };
  await page.goto("about:blank"); await page.goto("/#state=" + encodeURIComponent(JSON.stringify({ system: "cpx_only", P: 1, T: 1100, sample: { Cpx }, pt: ["T_Wang2021_eq2", "P_Wang2021_eq1"] })));
  await page.click('[data-tab="tab-pt"]'); await page.click("#runPtBtn");
  const m = L.monteCarloPT("T_Wang2021_eq2", "P_Wang2021_eq1", { Cpx }, { N: 1000, seed: 42, calibration: true, Pmin: 0, Pmax: 70 }), lim = `P < ${m.P_kbar.p95.toFixed(1)} kbar`;
  await expect(page.locator("#ptSummary")).toContainText("Close to the surface"); await expect(page.locator("#ptSummary")).toContainText(lim);
  const save = async (sel) => { const [d] = await Promise.all([page.waitForEvent("download"), page.click(sel)]); return require("fs").readFileSync(await d.path()); };
  expect((await save('#tab-pt [data-report="md"]')).toString()).toContain(lim);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const png = (await save("#exportPngBtn")).toString("base64");
  expect(await page.evaluate(async (b) => { const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data]; }, png)).toEqual([255, 255, 255, 255]);
  expect(page.errors).toEqual([]);
});
