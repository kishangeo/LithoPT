# LithoPT

Browser-based thermobarometry with source-verified equations, calibration-domain checks and correlated P–T uncertainty.

*Author: Kishan Tiwari, Department of Geology and Geophysics, IIT Kharagpur (kishantiwari@iitkgp.ac.in, ORCID [0000-0003-0014-914X](https://orcid.org/0000-0003-0014-914X))*

**Web app: https://lithopt.vercel.app/** · [![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24341232.svg)](https://doi.org/10.5281/zenodo.24341232)

[![tests](https://github.com/kishangeo/LithoPT/actions/workflows/ci.yml/badge.svg)](https://github.com/kishangeo/LithoPT/actions/workflows/ci.yml) ![licence: MIT](https://img.shields.io/badge/licence-MIT-blue)

LithoPT is an open-source thermobarometry program that runs entirely in the web browser. It takes oxide analyses (wt%) of coexisting phases and computes:

- temperatures, pressures, melt water contents and oxygen fugacity from 197 published equations in 34 equilibrium systems: mineral–mineral exchange and net-transfer equilibria (garnet–biotite, garnet–pyroxene, garnet–pyroxene–plagioclase–quartz, garnet–hornblende–plagioclase–quartz, garnet–biotite–plagioclase–quartz, GASP, biotite–muscovite, garnet–cordierite, calcite–dolomite, chlorite–quartz, two-pyroxene, olivine–spinel (chromite), magnetite–ilmenite), mineral–melt and melt-only equations (clinopyroxene, orthopyroxene, olivine, amphibole, plagioclase, alkali feldspar), amphibole and amphibole–plagioclase thermobarometers, two-feldspar, Ti-in-mica, trace-element and Ni-in-garnet thermometers;
- Fe–Mg equilibrium tests for mineral–melt pairs and a calibration-domain check that flags analyses unlike an equation's calibration data;
- intersections of any compatible thermometer–barometer pair;
- model-choice uncertainty from all compatible thermometer × barometer pairs;
- Monte Carlo propagation of analytical (and, optionally, calibration) uncertainty, done at the oxide level;
- pressure-to-depth conversion for a constant density;
- structural formulae with Droop (1987) Fe³⁺ estimation;
- batch processing of CSV files.

Every equation is implemented directly from its original publication and checked against the printed equation, including variable definitions and units. LithoPT contains no third-party thermobarometry code or data; molar masses are computed from IUPAC standard atomic weights. Where a paper and its authors' spreadsheet disagree, the choice made is recorded in `validation/CROSSCHECK.md`.

Your mineral data never leave the browser (see [Privacy](#privacy)), and after the first visit the app also works offline.

## Layout

| File | Purpose |
|---|---|
| `lithopt-core.js` | Calculation engine without any DOM code (stoichiometry, mineral components, equation registry, solver, Monte Carlo, ensembles). Works in browsers and in Node.js. |
| `lithopt-report.js` | Interpretation report: turns a calculation into a Markdown/HTML report (no DOM code; also runs in Node.js) |
| `app.js`, `index.html`, `styles.css` | User interface |
| `sw.js`, `manifest.webmanifest` | Offline cache and home-screen installation |
| `lithopt-domains.js`, `validation/make_domains.py` | Calibration-domain summaries (means, inverse covariances, D² percentiles; no experimental data) and the script that derives them from a published calibration dataset |
| `docs/` | User manual (PDF) and its builder, which also writes the in-app manual and glossary |
| `lithopt-ml.js`, `validation/train_ml.py`, `validation/ML_EVALUATION.md` | Experimental neural-network estimates for clinopyroxene with or without melt, the training script, and the test on studies left out of training |
| `validation/compare_ml_published.py`, `validation/ML_PUBLISHED.md` | Comparison of the network with two published machine-learning recipes |
| `validation/discover_eq.py`, `validation/EQUATION_DISCOVERY.md` | Search for a short, readable pressure equation, and its test on studies left out |
| `validation/blind_test.py`, `validation/BLIND_TEST.md` | Test of the network and the equation on experiments of 2021–2025 |
| `validation/training_table.py`, `validation/TRAINING_STUDIES.md`, `validation/training_references.json` | The 197 studies whose experiments trained the network and the pressure equation, with references (no analyses) |
| `test/evidence.test.js`, `docs/evidence.json` | How each equation was checked: against numbers computed or tabulated by its authors, against an independent calculation, against published experiments, or against the printed equation only |
| `test/core.test.js` | Unit tests: each equation against its printed form, Droop Fe³⁺, the solver and Monte Carlo reproducibility |
| `test/fuzz.js`, `test/e2e/` | Robustness test; browser tests (Playwright) that compare displayed values with the engine |
| `validation/crosscheck_thermobar.py`, `validation/crosscheck.js` | Optional: compares LithoPT with Thermobar run locally as an independent reference, on synthetic compositions only |

The calibration-domain check (shrinkage Mahalanobis D² of an analysis from an equation's calibration data) is built into the engine and is active for every equation with a summary in `lithopt-domains.js`; summaries are shipped for the Neave & Putirka (2017) clinopyroxene–liquid barometer and for the Wang et al. (2021) clinopyroxene-only barometer and thermometer. Every other equation is compared with the T or P range stated in its paper.

## Five-minute tutorial

1. Open the app. On first use a three-step guide appears; *Try an example* loads a clinopyroxene–liquid pair.
2. Choose an *Equilibrium system*. The line below it says which phases you need.
3. Type or paste oxide analyses (wt%). Every equation of the system is evaluated as you type, with its stated error, equilibrium tests and calibration-domain status.
4. Open *P–T & Monte Carlo*, pick one thermometer and one barometer, and press *Solve P–T* for the intersection and its correlated uncertainty. *Run model ensemble* solves all compatible pairs.
5. *Share* gives a link that reproduces the calculation exactly, and the list of papers to cite.
6. *Interpretation report* (below the results in either tab) explains the result in words and downloads it as Markdown or prints it to PDF.

### New in 4.16.0

- **Cordierite.** New mineral and new system garnet–cordierite, for metapelites, granulites and contact aureoles, with three Fe–Mg thermometers: Kaneko & Miyano ([2004](https://doi.org/10.1016/j.lithos.2003.12.009)), Dwivedi et al. ([1998](https://doi.org/10.1127/ejm/10/2/0281)) and Bhattacharya et al. (1988, American Mineralogist 73, 338–344). They were compared with 174 published experiments: Dwivedi et al., who fitted their equation to most of them, follow them best; Bhattacharya et al. are 60 °C too low on average and 160 °C too low at 1000 °C. In 61 natural rocks no one of the three separates the cooler from the hotter ones, so LithoPT calls the result a rough estimate.
- **Calcite with dolomite.** New mineral and new system for marbles and carbonatites: the calcite–dolomite thermometer of Anovitz & Essene ([1987](https://doi.org/10.1093/petrology/28.2.389)), with its correction for iron.
- **P–T tab.** It now says so when the minerals entered give only a temperature or only a pressure, and what to do then.
- **Olivine–spinel.** The temperature range shown for Li et al. (1995) and Ballhaus et al. (1991) now includes the peridotites their authors applied them to, from 800 °C.
- **Monazite next to xenotime.** The thermometer of Gratz & Heinrich ([1997](https://doi.org/10.2138/am-1997-7-816)) from the yttrium and heavy rare earth content of monazite, tested on 27 compositions from its experiments.

### New in 4.15.0

- **A second Fe–Mg thermometer for olivine with spinel, Li et al. ([1995](https://doi.org/10.1007/BF02840385)).** It was fitted to 51 experiments on natural peridotites at 880–1450 °C and is meant for Al-rich spinel, Cr/(Cr + Al + Fe³⁺) up to 0.45. In 16 spinel lherzolites it agrees with the two-pyroxene temperature on average (mean difference 5 °C, RMSE 75 °C), where Ballhaus et al. (1991) gives 118 °C less (RMSE 138 °C). Within its limits it now comes first.
- **Larger stated error for Ballhaus et al. (1991).** On 14 experiments from three other studies it reads 165 °C too low on average (RMSE 184 °C), so the error is now given as ±65–185 °C. On the experiments of Ballhaus et al., the new equation reads 131 °C too high. The two experimental data sets disagree, and LithoPT says so.
- **More careful wording about slow cooling.** When Fe–Mg temperatures are lower than the others, the report calls this a sign of exchange during cooling only if the difference is larger than the spread among the Fe–Mg equations themselves.
- **More of the evidence is shown.** For 28 equations LithoPT had compared results with experiments or rocks but showed only that the equation reproduces its authors' numbers. *Equations & references* and the badge in the Calculator now give these comparisons too, with mean difference and RMSE.

### New in 4.14.0

- **The Advisor lists every mineral LithoPT can use.** Before, only minerals with an oxide analysis could be ticked. Now zircon, rutile, titanite, quartz, graphite, apatite and kyanite, sillimanite or andalusite are there too, and chromite and magnetite are separate entries. Ticking a mineral shows its equations, which other minerals must be present in the rock, or what to add when it gives no result alone. The catalogue of equations can be searched by mineral names such as chromite, phengite, omphacite or sanidine.
- **Trace elements by mineral name in batch files.** Columns such as `Zircon_Ti_ppm`, `Zr in rutile (ppm)` or `Ti quartz (µg/g)` are now read. The unit is required, because a column named only "Zr-in-rutile" may hold a temperature.
- **Ti-in-quartz: the choice now depends on pressure.** The published equations disagree. Tested on the experiments of the other studies, Zhang et al. (2020) and Huang & Audétat (2012) fit below 5 kbar, Thomas et al. (2010) and Osborne et al. (2022) above. Before, Huang & Audétat came first up to 10 kbar, where it read about 100 °C too high.
- **Ti-in-zircon of Loucks et al. (2020): no longer recommended.** Its pressure term, as printed, lowers the temperature with pressure, against the experiments of Crisp et al. (2023). For 10 ppm Ti at 2 kbar it gives about 100 °C more than Crisp et al. It stays available to repeat published values. The oxygen fugacity from Ce, U and Ti is not affected.
- **Model ensemble weighted by the errors of the equations.** Until now every thermometer and barometer counted the same, so equations with errors of 100 °C or more could decide the median. Each pair now counts with the weight 1/(σT·σP)², and the weight of each equation is listed. On 697 experiments on magmas (Wieser et al., [2023](https://doi.org/10.1093/petrology/egad050)) the ensemble temperature was 48 °C too high on average and is now 12 °C too high; its error (RMSE) falls from 79 to 46 °C, and that of the pressure from 3.2 to 2.9 kbar. On 37 garnet lherzolite experiments it falls from 54 to 37 °C and from 4.5 to 3.0 kbar. In 214 metapelites, results far outside the field of the Al₂SiO₅ mineral of the rock fall from 7.5 to 0.5 %. Weights taken only from the errors on other studies give nearly the same result for the magmas (RMSE 48 °C and 2.9 kbar). **Ensemble medians therefore differ from 4.13.0.** The weights do not affect the recommended pair; the changes to it are listed below.
- **The ensemble median now has a tested error.** 1σ is ±29 °C and ±1.8 kbar when the ensemble pressure is below 5 kbar and ±44 °C and ±3.3 kbar above, from 1043 experiments on magmas (51 studies); 68–69 % of the runs of left-out studies lie within it. It is given for magma minerals with a melt analysis that includes H₂O. On 515 of these experiments the weighted median was slightly better than the recommended pair: RMSE 35 against 41 °C and 2.6 against 2.9 kbar. It is shown for comparison after every *Solve P–T*, in the report and, with its 1σ, in the batch table after *Plot on P–T diagram*.
- **Pairs far from the other equations are named.** After *Solve P–T*, LithoPT compares the result with the weighted median of all pairs and warns when T or P differs by more than twice the error of the equation. On 592 of these experiments, the RMSE of such pairs is 205 °C and 8.0 kbar, that of the others 86 °C and 3.0 kbar. For melts unlike the tested ones (for example lunar basalts) the warning is not given, and the ensemble says that it should not be relied on.
- **Better choice when the melt water is missing.** Without H₂O the equations do not suffer equally: the error of plagioclase–melt thermometers rises from 32 to 193 °C, of clinopyroxene–melt eq. 33 from 38 to 94 °C, of amphibole–melt only from 27 to 29 °C. With an empty H₂O field, the Advisor, the automatic pair and the ensemble weights now use the errors measured with the H₂O left out. With the other changes of this version, the error (RMSE) of the recommended pair falls from 120 to 88 °C and from 3.7 to 3.2 kbar on 1102 experiments with the H₂O left out, and from 62 to 52 °C on 258 others that never reported it. With H₂O entered this rule changes nothing. For clinopyroxene without a melt analysis, the thermometer of Wang et al. (2021) now goes before Putirka (2008) eq. 32d: read without H₂O it is ±143 °C, against ±160 °C (785 experiments with a clinopyroxene Mg number of at least 0.70), and it can be corrected when the H₂O is known. Melts unlike the tested magmas, such as most lunar and Martian ones, are usually dry and are not treated this way.
- **Very large thermometer errors now count.** All errors above 75 °C used to cost the same; now a thermometer keeps losing points up to 125 °C. With orthopyroxene, a two-pyroxene thermometer (±44 °C) therefore goes before clinopyroxene read without H₂O (±143 °C). With these changes the T error (RMSE) of the recommended pair falls from 121 to 106 °C on 207 experiments without a melt analysis, and from 131 to 111 °C on 770 hydrous ones with the melt left out; P does not change. With a melt and its H₂O entered, the pair changes in 8 of 1103 experiments.
- **Clinopyroxene from silicic melts is recognised without a melt analysis.** Of 169 experiments with a clinopyroxene Mg number below 0.70, 78 % had melts with at least 60 wt% SiO₂. There, Putirka (2008) eq. 32a reads 6 kbar too high and eq. 32d 181 °C too high on average, and Wang et al. (2021) eq. 2 65 °C too high even with the right H₂O. LithoPT now warns and leaves them out of the ensemble; the barometer of Wang et al. stays usable. With a melt analysis, eqs 32a and 32d now carry the same warning from 60 wt% SiO₂ on (5 kbar and 207 °C too high on average in 318 and 300 experiments).
- **The plagioclase–melt barometer comes last when a better one is there.** Putirka (2008) does not recommend eq. 25 beyond compositions like the experiments, but it was often chosen. With a pyroxene or an amphibole in the sample, LithoPT now prefers their barometers. On 1103 experiments the P error (RMSE) of the recommended pair falls from 3.1 to 2.8 kbar, and on the 101 with clinopyroxene, plagioclase and melt from 4.7 to 3.4 kbar.
- **Honest ± when the melt water is missing.** The total 1σ of T and P, the Advisor, the batch columns and the report now use the same larger errors. Before, only 37 % of the true temperatures were within 1σ when the water was missing; now 76 % are, and 97 % within 2σ (364 experiments). The total 1σ also changes in two other cases, where the Advisor already used another error: melt-only thermometers whose minerals are not confirmed, and amphibole + plagioclase with garnet.
- **Melt water from plagioclase.** When the H₂O of the melt was not entered but plagioclase was, LithoPT estimates it: the mean of the hygrometers of Waters & Lange (2015) and Putirka (2008, eq. 25b), solved together with P and T. One click enters the value and its 1σ of 1.3 wt%. In 595 experiments with a known H₂O content (43 studies), this lowered the error (RMSE) of T from 94 °C for an assumed dry melt to 49 °C; with 3 wt% for every sample it is 56 °C, with the true H₂O 38 °C. Above 6 wt% H₂O the estimate is 1.8 wt% too low on average. Batch files get the estimate, and T and P with it, as three number columns next to the dry result.
- **Expected error of a solved pair.** When two curves cross at a low angle, solving them together makes their errors larger. The Advisor, the P–T tab and the report now give the error of the solved T and P, calculated from the errors of both equations and the slopes of their curves, and warn when it is more than 1.5 times the error of an equation alone. Of 1103 experiments on magmas, 71 % lie within this 1σ and 93–94 % within 2σ. For garnet + orthopyroxene (105 mantle experiments) 90 % of the pressures lie within it, but only 47 % within the error of the barometer alone.
- **Hornblende in granites.** Tick *Granitoid near its solidus* in the Calculator (systems Amphibole-only and Amphibole–plagioclase; column `Granite` in batch files), and the choice of equations and their errors follow tests on such rocks: 13 plutons of known pressure (Hollister et al., 1987; Mutch et al., [2016](https://doi.org/10.1007/s00410-016-1298-9)) and the 17 granite experiments of Mutch et al. For nine of the plutons the error (RMSE) of the recommended pressure falls from 1.3 to 0.5 kbar, for the experiments from 1.5 to 1.0 kbar; the errors come from the same samples. Johnson & Rutherford (1989), often chosen before, reads 1.2 kbar too low in these rocks.
- **Pressure ranges of the amphibole barometers.** LithoPT now warns when a result lies outside the pressures an equation was calibrated for, such as 0.2 kbar from an equation made for 2–8 kbar, and ranks it lower.
- **Match minerals with melts** (Batch tab). Give a table with crystals and glasses or whole rocks in separate rows, and LithoPT tests every crystal against every melt, keeps the pairs that pass the K_D tests, and gives the middle T and P. In 762 experiments with clinopyroxene, using melts of the same study but not the crystal's own, the temperature error (RMSE) is 61 °C, against 142 °C without a melt; pressure stays at ±3 kbar. The middle over all melts kept is better than the single best match (60 against 68 °C). The app also says what matching cannot do: the temperature is that of the melts in the table and hardly separates single crystals.
- **Eclogites: corrected equations and errors.** The paper of Sudholz et al. ([2022](https://doi.org/10.1007/s00410-022-01944-3)) prints the coefficients of its two garnet thermometers cut off. With the authors' full coefficients, recovered from their supplementary file, LithoPT now gives all 88 of their temperatures; before, garnet–clinopyroxene temperatures were 8 °C too low at 25 kbar and about 30 °C at 60 kbar. Tests on 20 younger eclogite experiments (Beyer et al., [2015](https://doi.org/10.1007/s00410-015-1113-z); Shatskiy et al., [2023](https://doi.org/10.3390/min13010082)) change two errors: Nakamura (2009) has the smallest, 91 °C, and Ganguly et al. (1996) a larger one than stated before, 131 °C. On the nine high-temperature runs of Beyer et al. the error of the recommended pair falls from 84 to 52 °C and from 4.4 to 2.7 kbar. New warning: clinopyroxene with Ca + Na below 0.58 per 6 O, for which all these equations failed in experiments.
- **Mantle rocks: better choice of equations.** Tested on 113 experiments on peridotite (Brey et al., 1990; Taylor, 1998; Green et al., [2014](https://doi.org/10.1093/petrology/egu050), the last ones younger than the equations). Garnet + orthopyroxene: Harley (1984) now goes before Nimis & Grütter (2010), whose error is ±105 °C instead of ±75, and the error of the recommended pair falls from 140 to 89 °C and from 7.6 to 5.6 kbar. Two pyroxenes: Cr-poor peridotites are now recognised by orthopyroxene Mg# above 0.90 and no longer get equations made for magmas; the pressure error falls from 9.8 to 3.9 kbar. When no garnet is entered, LithoPT now says that the pressure from two pyroxenes is only an upper limit: for ten garnet-free experiments at 10–20 kbar it was 21–28 kbar. The barometers of Brey & Köhler (1990) and Nickel & Green (1985) are marked for orthopyroxene with more than 0.25 wt% TiO₂, and the eclogite barometer of Beyer et al. (2015) for garnet peridotite. Results for magmas do not change.
- **Cr-diopside alone, such as grains from kimberlite.** LithoPT used to put barometers made for magmas first. Clinopyroxene with Cr/(Cr + Al) from 0.10, Na₂O from 0.5 wt% and Mg# from 0.85 now gets the thermometer and barometer of Nimis & Taylor (2000). On 103 garnet peridotite experiments the error of the recommended pair falls from 23.7 to 5.7 kbar and from 62 to 49 °C; 1 of 956 magmatic clinopyroxenes is taken for a mantle one. The limits were set on these experiments.
- **Warning when the best pairs do not agree.** When the second or third pair differs from the first by more than 1.5 times their combined error, the P–T tab, the Advisor, the report and batch files say so. In 57 of 1568 experiments on magmas this was the case, and their pressure error was 5.5 kbar, against 2.7 for the others.
- **The garnet lherzolite example is now a real experiment** (Green et al., 2014, run P-8, 40 kbar and 1150 °C), so you can compare the result with the known values.
- **Olivine + chromite.** New: the olivine–spinel Fe–Mg thermometer of Ballhaus et al. ([1991](https://doi.org/10.1007/BF00311183)) for peridotites, chromitites and primitive basalts. It works with ordinary microprobe analyses; the two Al-in-olivine thermometers need precise Al₂O₃ in olivine. A bracket in the printed equation is misplaced. With the bracket as in the original equation of O'Neill & Wall ([1987](https://doi.org/10.1093/petrology/28.6.1169)), it fits the authors' 28 experiments (1040–1300 °C) with an error (RMSE) of 65 °C, as printed with 133 °C. On 16 spinel lherzolites (Witt-Eickschen & O'Neill, [2005](https://doi.org/10.1016/j.chemgeo.2005.04.005)) it gives on average 118 °C less than two pyroxenes, because Fe–Mg exchange goes on during cooling, while Al in olivine agrees with them within 45 °C (RMSE, 13 rocks). Wlotzka (2005) is now recommended only for olivine and chromite like those of chondrites; on the same 16 peridotites it reads 380 °C too low on average. Two new examples, and the system and the mineral now have chromite in their names. Olivine and chromite give no pressure, and the app says why.
- **The reason is given when nothing fits.** If every barometer or thermometer for your minerals is left out, the Advisor, the P–T tab and batch files now name them and say why. Before, the P–T tab solved with the first two equations of its lists.
- **Equilibrium tests for minerals and melts.** New: An–Ab exchange between plagioclase and melt (Putirka, 2008). Changed: when the Fe³⁺ of the melt was not entered, the olivine–melt tests allow for up to 30 % of it. Before, 57 % of 436 experimental olivine–melt pairs were reported as failing; now 15 %.
- **Uncertain melt water**: the Monte Carlo box has a field for the 1σ of the melt H₂O. Use it when the water content is an estimate.

### New in 4.13.0

- **Melt alone: a better choice of equation.** Before, the app put thermometers for dry Hawaiian glass first for almost any basaltic to andesitic melt, although they read 60–130 °C too high with more than 3 wt% H₂O. On 1470 experimental melts of known temperature (58 studies, compiled by Wieser et al., [2023](https://doi.org/10.1093/petrology/egad050)) the error of the first choice falls from 137 to 47 °C (RMSE). The same experiments gave the errors used for the ranking, so this is not an independent test. **If you used the recommended melt-only temperature, or a batch file with melts only, for a wet melt, calculate it again.**
- **Name the minerals that grew with the melt** (Calculator, system Liquid-only; column `Melt_minerals` in batch files). Each melt-only equation is right for one mineral or assemblage. The equations for the minerals you name come first, and the automatic choice uses no others.
- **New thermometer for wet melts with olivine**: Sugawara ([2000](https://doi.org/10.1029/2000JB900010), eqs 3 and 7a), with pressure and water. Its error is 32 °C on 409 experiments not used for it.
- **Pressure from a melt alone**: the barometer and thermometer of Higgins & Stock ([2024](https://doi.org/10.1093/petrology/egae043)) for melts that grew olivine, plagioclase and augite, dry or hydrous, 0.5–10 kbar (±1.14 kbar, ±36 °C). With the three minerals named, a glass analysis alone gives P and T, also in batch files. On other melts the pressure error is about 3.6 kbar, so without the three minerals the app shows the value with a warning and does not use it.
- **Measured errors for 14 melt-only thermometers**, from the same experiments. The largest changes: the glass thermometer of Montierth et al. (1995) from ±10 to ±27 °C, and Putirka (1999) from ±51 to ±99 °C. The published errors are still shown. Thermometers for basaltic glass now carry limits: at most 1 wt% H₂O, 2 kbar and (except Sugawara, eq. 1) 57 wt% SiO₂.
- **Hygrometers checked**: errors measured on experiments at known P and T are ±0.9 wt% H₂O for Waters & Lange (2015; published ±0.35), ±1.0 for Putirka (2008) eq. 25b and ±2.1 for the olivine hygrometer of Gavrilenko et al. (2016; published ±1.4–1.8). They include the error of the water contents of the experiments, about 0.7 wt%. Waters & Lange and Masotta & Mollo (2019) now warn outside the pressures, temperatures and compositions of their calibration: above 3.5 kbar Waters & Lange read 1.3 wt% too low on average.
- **Missing melt water is now visible.** An empty H₂O field means a dry melt. In 864 experiments with at least 2 wt% H₂O, leaving the water out made the recommended temperature 97 °C too high on average. When no H₂O is entered, the Calculator, the P–T tab, the report and the `Check` column of batch files now show what 3 wt% would change for your sample. Enter 0 if the melt was dry.
- **Better automatic choice for magmas.** Equations with errors measured on many experiments now count as much as those with a calibration-domain check, if your melt is like the melts of those experiments. The barometer of Higgins & Stock is used when olivine, plagioclase, augite and melt are all entered. On 1428 experiments the pressure error of the first choice falls from 2.7 to 2.4 kbar (68 %) and the temperature error from 62 to 55 °C (RMSE). The same experiments gave the errors used for the ranking, so this is not an independent test. **Recommended pairs, and batch results without P and T, can therefore differ from 4.12.0.**
- **The reported ± is realistic for magmas**: with measured errors, the total 1σ held the experimental temperature in 70 % and the pressure in 71 % of the 1428 experiments (ideal: 68 %), when the water content of the melt was entered. The errors come from the same experiments.
- The Martian clinopyroxene equations of Lessel & Putirka (2015) are no longer chosen for melts with more than 12 wt% Al₂O₃: on 65 Fe-rich terrestrial melts the barometer read 5 kbar too high on average.

### New in 4.12.0

- **Rocks below 350 °C**: chlorite is a new mineral in the app, with the chlorite + quartz thermometer of Bourdelle et al. ([2013](https://doi.org/10.1007/s00410-012-0832-7)) for diagenetic, hydrothermal and low-grade metamorphic rocks (50–350 °C, below 4 kbar). It needs no Fe³⁺ and hardly depends on pressure. On 38 analyses from wells at 102–232 °C that were not used in the calibration the error is 30 °C (RMSE; assuming the mean temperature for all of them gives 41 °C). The app gives no result for chlorite without octahedral vacancies, and leaves the thermometer out of the automatic choice when garnet, biotite, pyroxene, amphibole or a melt is entered, because chlorite in such rocks usually grew later. A chlorite of known temperature is a new example.
- **Graphite, Raman spectra**: three thermometers for the peak temperature of metasediments, for regional metamorphism (Beyssac et al., [2002](https://doi.org/10.1046/j.1525-1314.2002.00408.x), 330–650 °C), contact metamorphism (Aoya et al., [2010](https://doi.org/10.1111/j.1525-1314.2010.00896.x), 340–655 °C) and low grade (Kouketsu et al., [2014](https://doi.org/10.1111/iar.12057), 150–400 °C). Enter the area ratio R2 or the width of the D1 band under "Trace-element and Raman data", or in the batch columns `R2_Raman` and `FWHM_D1`. The result does not depend on mineral analyses and is a good check of garnet–biotite temperatures. Not for meteorites.
- **P–T tab**: trace-element and Raman thermometers are listed only when the values they need were entered; before, one value brought up all of them. In the Calculator the equations whose values were entered come first, and the others name what they need. The metapelite example now opens with the recommended pair.
- **Batch files**: serpentine and talc are no longer read as a melt when a table has no mineral names. Columns such as `Ti_zrc` are read without the prefix `Trace_`, and trace-element equations without data no longer add empty columns.
- **Metapelites without biotite**: the garnet–muscovite thermometer and the garnet–muscovite–plagioclase–quartz barometer (Mg and Fe reactions) of Wu & Zhao ([2006](https://doi.org/10.1093/petrology/egl047)), three equations in two new systems. The barometer needs no Al₂SiO₅ mineral and agrees with GASP as well as the biotite version does (0.2–0.4 kbar on 209 rocks). The thermometer is a rough estimate (±70 °C): in the same rocks its error is no smaller than that of assuming 600 °C for every rock. The app says so, and leaves it out when the analyses are outside its limits.
- **Ti in mica, checked on the authors' own tables** (Wu & Chen, 2015, two papers; 587 analyses, among them 188 that were not used in the calibrations). Both equations reproduce the tables. The error of Ti-in-biotite is now ±65 °C (before ±50–60 °C), as stated in the paper; that of the thermometer of Henry et al. (2005) is ±24–62 °C (before ±24–52 °C). Ti-in-muscovite is marked as a rough estimate too and must not be used for rocks without ilmenite.
- **Zircon saturation, checked on the authors' table** of 626 experiments (Crisp & Berry, [2022](https://doi.org/10.1007/s00410-022-01925-6), corrected in [2024](https://doi.org/10.1007/s00410-024-02145-w)). All three equations reproduce the authors' temperatures. Their errors are larger than stated before: ±70 °C for Crisp & Berry (before ±57 °C, an average misfit), up to ±70 °C for Watson & Harrison (before 52 °C) and up to ±90 °C for Boehnke et al. (before 73 °C).

### New in 4.11.0

- **Metapelites without garnet or plagioclase**: muscovite is a new mineral in the app, with five equations in three new systems: Ti-in-biotite (Wu & Chen, [2015](https://doi.org/10.1007/s11434-014-0674-y)), Ti-in-muscovite (Wu & Chen, [2015](https://doi.org/10.1016/j.lithos.2014.11.008)) and the biotite–muscovite barometer of Wu ([2020](https://doi.org/10.1016/j.lithos.2020.105668)), one equation each for rocks with andalusite, sillimanite and kyanite. A sillimanite schist is a new example.
- **What this barometer can and cannot do.** For the same rock its three equations give pressures typically 5 kbar apart (298 rocks of the author's table), and the analyses do not show which one is right. LithoPT therefore asks which Al₂SiO₅ mineral you see in the rock and gives no automatic pressure without it. The pressure then follows mainly from the temperature; the micas add little. With biotite and muscovite alone, the recommended pair misses garnet–biotite and GASP by 67 °C and 1.9 kbar (RMSE, 277 rocks, most of them calibration rocks). With garnet, the garnet barometers come first.
- **The Al₂SiO₅ mineral can be entered** (Calculator, metapelite systems; column `Al2SiO5` in batch files). The automatic choice and the ensemble then use only the equation made for that mineral, and no GASP if the rock has none.
- **New check for metapelites:** with the mineral entered, the P–T tab, the report and batch files say whether the result lies in the field of that mineral, and warn when it misses by more than 1 kbar. Of 575 metapelites with a known mineral only 0.5–3 % miss by that much, so a warning deserves attention.
- **Larger error for Ti-in-biotite of Henry et al.** ([2005](https://doi.org/10.2138/am.2005.1498)): 24–52 °C instead of 24 °C. On 129 metapelites within its limits it differs from garnet–biotite temperatures by 52 °C (RMSE). An independent test found about 50 °C as well (Hartmeier et al., [2025](https://doi.org/10.1111/jmg.70004)).

### New in 4.10.0

- **Eclogites and garnet peridotites without orthopyroxene, much better first choice.** With garnet and clinopyroxene only, the app could recommend a clinopyroxene barometer made for magmas, about 30 kbar too low on experiments at 28–60 kbar. Equations known to fail for the rock are now left out of the automatic choice and of the ensemble, and marked in the results table. Error of the recommended pair (RMSE), before and now:

  | Experiments (garnet + clinopyroxene) | Pressure | Temperature |
  |---|---|---|
  | 37 lherzolites ([Brey et al., 1990](https://doi.org/10.1093/petrology/31.6.1313)) | 30 → 3.2 kbar | 141 → 27 °C |
  | 10 eclogites at 60 kbar ([Shatskiy et al., 2023](https://doi.org/10.3390/min13010082)) | 36 → 13 kbar | 151 → 101 °C |
  | 12 eclogites and pyroxenites, 13–100 kbar ([Pickles et al., 2016](https://doi.org/10.2138/am-2016-5427)) | 24 → 13 kbar | 323 → 448 °C |

  The last set was not used to choose any rule. No pair is recommended for its two runs at 80 and 100 kbar, and its Fe–Mg temperatures are far too high because much of the iron is Fe³⁺: Fe–Mg temperatures of oxidised eclogites need care. Fe³⁺ from charge balance is not a remedy (tested on 22 runs; see the manual), and the Calculator now says so.
- **Garnet–clinopyroxene thermometer of Nakamura** ([2009](https://doi.org/10.1111/j.1525-1314.2009.00828.x)), made from 333 experiments in graphite capsules. On experiments not used by the author its error is 94 °C for ten eclogites (the other Fe–Mg thermometers: 111–146 °C) and 53 °C for 37 lherzolites. Among thermometers of the same minerals that score within two points, the one with the smallest error is now recommended. The thermometers of Ellis & Green, Powell and Krogh are now flagged for garnet with more than 50 % Ca end-member, where they read up to 300 °C too high.
- **Pressures for granulites and garnet amphibolites**, four barometers in three new systems: garnet–orthopyroxene–plagioclase–quartz and garnet–clinopyroxene–plagioclase–quartz (Eckert et al., [1991](http://www.minsocam.org/ammin/AM76/AM76_148.pdf)), and garnet–hornblende–plagioclase–quartz (Kohn & Spear, [1990](http://www.minsocam.org/ammin/AM75/AM75_89.pdf), Mg and Fe reactions), with an example rock for each kind.
- **Fixed: wrong barometers for these rocks.** For a rock with garnet, pyroxene and plagioclase LithoPT used to recommend GASP, which needs kyanite or sillimanite, and for garnet amphibolites barometers made for granites. On six garnet amphibolites (520–600 °C, 3.8–9 kbar) the amphibole equations made for magmas read 250–380 °C too high and miss the pressure by 2–17 kbar. They are now left out when garnet is present without melt, and the recommended pair gives the pressures of these rocks within 0.7 kbar (they belong to the calibration data of the barometer).
- **Pressure for metapelites without kyanite or sillimanite**: the garnet–biotite–plagioclase–quartz barometer of Wu et al. ([2004](https://doi.org/10.1093/petrology/egh038)), Mg and Fe reactions. GASP is only an upper limit when the rock has no Al₂SiO₅ mineral, and the app cannot know whether it has one, so with biotite this barometer now comes first and GASP carries that note. With the thermometer of Holdaway (2000) it puts 99 % of 199 kyanite rocks, 85–86 % of 338 sillimanite rocks and 84 % of 38 andalusite rocks in the right field (GASP: 95, 74 and 92 %; triple point of Pattison, 1992). It was fitted to GASP pressures, so it is not independent of them.
- **Corrected: garnet–biotite thermometer of Holdaway** ([2000](https://doi.org/10.2138/am-2000-0701)). Three small garnet terms that the paper mentions but does not print were missing; they are printed by Wu et al. (2004). Temperatures are now 2–17 °C lower (typically 5 °C) and agree with the values of the author for three localities within 3 °C (before: 10 °C), and with 682 values tabulated by Wu (2019), mostly within 0.2 °C.
- **Granulites with garnet and orthopyroxene**: two equations based on Al in orthopyroxene, the thermometer of Aranovich & Berman ([1997](https://doi.org/10.2138/am-1997-3-413)) and that of Harley & Green ([1982](https://doi.org/10.1038/300697a0)), the latter also as barometer. Al diffuses more slowly than Fe and Mg, so it stays closer to the peak of metamorphism. For the granulite of Pattison et al. ([2003](https://doi.org/10.1093/petrology/44.5.867), Table 4; new example) LithoPT gives 810 °C and 7.0 kbar; the authors obtained 807 °C and 7.6 kbar from Al, but only 703 °C from Fe–Mg exchange. In garnet–orthopyroxene rocks without clinopyroxene or amphibole, Fe–Mg thermometers are now ranked lower and carry a note.
- **Correction for late Fe–Mg exchange in granulites**, after the method of Pattison et al. ([2003](https://doi.org/10.1093/petrology/44.5.867)): garnet and orthopyroxene get back the Fe and Mg they exchanged during cooling, until Fe–Mg exchange and Al in orthopyroxene give the same temperature. For their granulite LithoPT gives 862 °C at 7.6 kbar, the authors’ program 868 °C.
- **No pairs of two Al-in-orthopyroxene equations** any more: their curves run nearly parallel and do not fix pressure and temperature.
- **Fixed: mantle barometers for crustal rocks.** The orthopyroxene barometers made for peridotite read 1–10 kbar too high for Fe-rich garnet–orthopyroxene pairs (80 experiments of Harley, 1984), and one mantle thermometer about 150 °C too low. Below orthopyroxene Mg# 0.8 they are now left out of the recommendation and marked.
- **Pressure for metapelites without plagioclase**: the garnet barometer of Wu ([2019](https://doi.org/10.3390/min9090540)), used with a garnet–biotite temperature. LithoPT reproduces all 644 pressures of the author's table. Together with the thermometer of Holdaway (2000) it puts 92 % of the kyanite rocks and 83 % of the sillimanite rocks of that table in the right field, about as many as GASP (95 and 74 %), but only 55 % of the 38 andalusite rocks. It was fitted to GASP pressures, so it does not confirm them independently.
- **Garnet–clinopyroxene thermometer of Ganguly et al.** ([1996](https://doi.org/10.1007/s004100050240)) for granulites, also with Mn-rich garnet. A sign in their eq. 8 is misprinted; with the right sign LithoPT gives all 12 temperatures of their Fig. 10a within 5 °C. The older equations, which have no term for Mn, are now flagged when garnet has more than 5 % Mn end-member.
- **Rare earth elements of garnet and clinopyroxene**, three equations: the thermometer and barometer of Sun & Liang ([2015](https://doi.org/10.1016/j.chemgeo.2014.11.014)) and the thermometer of Pickles et al. ([2016](https://doi.org/10.2138/am-2016-5427)) with the garnet components corrected by Abbott ([2018](https://doi.org/10.2138/am-2018-6487)). On the twelve experiments of Pickles et al. the errors (RMSE) are 132 °C for their thermometer, 257 °C for that of Sun & Liang and 29 kbar for the barometer, so LithoPT shows the last two but does not choose them automatically. The REE fields open below garnet and clinopyroxene, can be pasted, and are read from batch files (`Grt_La_ppm`).
- **Rare earth elements of two pyroxenes**: the error of the fit now follows the formula used in the paper and agrees with the printed errors within 3 °C. Temperatures do not change. The message about disturbed elements now appears above 25 °C and names the elements left out.
- **Fixed: pasting trace elements** into a mineral removed the oxides already entered. They now stay, so microprobe and laser-ablation data can be pasted one after the other.

### New in 4.9.0

- **Mantle rocks, two new equations** of Taylor ([1998](https://doi.org/10.1127/njma/172/1998/381)), made for fertile lherzolite, websterite and pyroxenite: a two-pyroxene thermometer and a new version of the Nickel & Green (1985) garnet–orthopyroxene barometer. LithoPT reproduces 34 of the 36 printed temperatures within 3 °C and 27 of the 28 printed pressures within 0.3 kbar; the other values do not follow from the printed analyses.
- **Rare earth elements of two pyroxenes** (Liang et al., [2013](https://doi.org/10.1016/j.gca.2012.10.035)): a thermometer that uses REE and Y instead of major elements, with the robust fit of the paper, which leaves out disturbed elements. It reproduces the four xenolith temperatures given in the paper within 3 °C. The REE fields open below each pyroxene, can be pasted, and are read from batch files (`Opx_La_ppm`); a new example (spinel lherzolite DW210) shows them. A message appears when the elements do not define one temperature.
- **Fixed: trace elements above 100 ppm** were rejected when typed or read from a batch file, because the 0–100 wt% limit of oxides was applied to them. Zircon saturation temperatures and Ni-in-olivine temperatures could therefore not be calculated for melts with more than 100 ppm Zr or Ni, unless an example or a saved file was loaded. No wrong value was shown.
- **Fixed: pasted values** keep all their digits (they were rounded to four decimals).
- **Better first choice for mantle rocks**: on 37 experiments with garnet (Taylor, 1998; [Brey et al., 1990](https://doi.org/10.1093/petrology/31.6.1313)) the pair the app recommends is now within 41 °C and 3.2 kbar (RMSE; before 86 °C and 8.4 kbar), and with the two pyroxenes alone, on 47 experiments, within 38 °C and 4.9 kbar (before 101 °C and 8.0 kbar). Some of these runs were used to calibrate the equations, so errors for natural rocks can be larger.
- **Errors of mantle equations** now include the misfit on these experiments. For example, the two-pyroxene thermometer of Brey & Köhler (1990) reads about 80 °C too high on Taylor's Na-rich pyroxenes. Results of the older equations do not change; their uncertainties are larger.
- **Peridotite without garnet**: pyroxene equations made for magmas are now also marked as outside their limits when only two pyroxenes are entered and both look like those of peridotite (orthopyroxene Mg# above 0.87 and clinopyroxene Cr₂O₃ above 0.5 wt%). There they give pressures 12–23 kbar too low and temperatures 140 °C or more too high.
- **Clearer message**: when an equation has no result because an oxide is zero or missing, the Calculator names it (for example Na₂O in Opx).

### New in 4.8.0

- **Neural-network estimate (experimental)** of P and T from clinopyroxene + melt, or clinopyroxene alone, for magmatic rocks. Trained on 2299 published experiments (197 studies, at or below 30 kbar). For studies left out of training the median error is 1.4 kbar and 26 °C with the melt, 1.8 kbar and 46 °C without it. It is shown beside the published equations and never replaces them, is not peer reviewed, and is withheld when the sample may be from deeper than the training data.
- **Pressure equation found by data search (experimental)** for clinopyroxene + melt: three composition terms, no temperature or melt H₂O needed; ±2.8 kbar (68 %); far too low for samples from more than about 20 kbar. Not peer reviewed.
- **Magnetite–ilmenite pairs (new system)**: temperature and oxygen fugacity of volcanic rocks with the model of Ghiorso & Evans ([2008](https://doi.org/10.2475/09.2008.01)), programmed from the original papers, and the Mg/Mn equilibrium test of Bacon & Hirschmann (1988, Am. Mineral. 73, 57–61). Temperatures are within about 30 °C on 13 experiments used for its calibration ([Evans et al., 2006](https://doi.org/10.1007/s00410-006-0098-z)), but on 31 independent experiments the error is about 80 °C, mostly too low; the oxygen fugacity is good to about 0.5 log units. Oxidised pairs, for which temperatures can be wrong by several hundred °C, are flagged. For natural pairs, temperatures are about 15 °C lower and oxygen fugacities about 0.25 log units higher than published values from the authors' program.
- **Magnetite–melt oxybarometer (new system)**: FeTiMM of Arató & Audétat ([2017](https://doi.org/10.7185/geochemlet.1740)), for rocks without ilmenite, with their Mn–Mg equilibrium test. LithoPT reproduces the authors' values for all 136 experiments of their table; the error on the 27 they did not use for calibration is about 0.8 log units, part of it from the experiments.
- **Batch, Fe–Ti oxides without a temperature**: the oxygen fugacity is now calculated at the temperature of the oxide pair (or the median of the thermometers) instead of being left blank.
- **Analytical error of single results**: a button in the Calculator shows how far each temperature, pressure or oxygen fugacity moves within the error of the analyses, also for systems without a barometer.
- **Paste** (corrected): a blank cell in a pasted analysis no longer moves the following values to the wrong oxide; lists of oxide names with values, title rows, unit rows and a Total row are read; when the layout is unclear nothing is pasted.
- **Batch, tables with a Phase column** (corrected): sphene, oligoclase and magnesiohornblende are no longer read as spinel or olivine, and quartz, titanite, chlorite and other minerals that LithoPT does not use are skipped instead of being averaged with the melt. More mineral names are recognised, and rows of standard deviations or detection limits are left out.
- **Batch, more table layouts**: tables with the oxides down the first column and one analysis per column, as in most papers, and tables separated by spaces. Total iron written as TFeO, T-FeO or Total FeO is read (it was ignored), as are headers such as `SiO2 (Cpx)`, `Cpx-SiO2` and `SiO2.cpx`; columns that are not used are listed.
- **Phones**: long error texts no longer overlap the results.
- **Zircon**: oxygen fugacity from Ce, U and Ti, and a Ti-in-zircon thermometer with a pressure correction (Loucks et al., [2020](https://doi.org/10.1093/petrology/egaa034)).
- **Measured errors for magmatic systems** (uncertainties and the automatic choice of equations change): for clinopyroxene, orthopyroxene, olivine, plagioclase and amphibole, with or without melt, and for two pyroxenes, LithoPT now uses the error of each equation measured on independent experiments (compiled by [Wieser et al., 2023](https://doi.org/10.1093/petrology/egad050)) instead of the published one, in the Monte Carlo error, the ranking and the ensemble. Some published errors are several times too small. Both numbers are shown. The equations themselves do not change; other systems keep the published errors.
- The P–T tab, the report and the manual say when the real error can still be larger.
- **Garnet lherzolites**: pyroxene barometers and thermometers made for magmas are now marked as outside their limits when garnet and orthopyroxene are both entered. On the experiments of [Brey et al. (1990)](https://doi.org/10.1093/petrology/31.6.1313) those barometers give pressures about 25–35 kbar too low, and the automatic choice could pick one.
- **Garnet–biotite**: two new thermometers, Bhattacharya et al. ([1992](https://doi.org/10.1007/BF00296580)), which correct for Ca and Mn in garnet. The composition limits stated by Ferry & Spear (1978) are now checked.
- **GASP**: the equation (kyanite or sillimanite) must match the field in which the solution lies; garnet or plagioclase too poor in Ca is flagged; and the P–T tab says how much the pressure depends on the activity coefficients, and the activity of anorthite is now calculated with the feldspar model of Fuhrman & Lindsley (1988, Am. Mineral. 73, 201–215) unless a γ is entered. **GASP pressures change**: ideal mixing, the earlier default, gave pressures about 1–2 kbar too high on 575 natural metapelites tabulated by [Wu (2019)](https://doi.org/10.3390/min9090540). Links and files saved earlier keep the γ stored in them.
- **Two feldspars**: new thermometers of Fuhrman & Lindsley (1988, Am. Mineral. 73, 201–215) and Elkins & Grove (1990, Am. Mineral. 75, 544–559) with the authors' search for concordant compositions, and an equilibrium test that compares the temperatures from Ab, Or and An. The equations of Putirka (2008) are marked as outside their limits for strongly ternary feldspars, for which they gave 100–300 °C less than other thermometers.
- **Eclogites and garnet peridotites**: the errors of the garnet–clinopyroxene thermometers and of Harley (1984) now include the misfit found by Sudholz et al. ([2022](https://doi.org/10.1007/s00410-022-01944-3)) on experiments: 93–138 °C instead of the published 50–65 °C. Temperatures from these equations are unchanged; their uncertainties are larger. Two new thermometers from the same study, garnet–clinopyroxene and garnet–orthopyroxene, are added.
- **Garnet–biotite with Al and Ti in biotite**: the average-garnet-model thermometer of Holdaway ([2000](https://doi.org/10.2138/am-2000-0701)) corrects for Ca and Mn in garnet and for Al(VI) and Ti in biotite, which natural metapelites need. It gives the published averages for three localities within 10 °C.
- **Ranking of melt-only thermometers corrected**: a result outside the stated range now lowers the score, so basalt-glass MgO thermometers no longer come first for a granite.
- **Zircon saturation from basalt to rhyolite**: Crisp & Berry ([2022](https://doi.org/10.1007/s00410-022-01925-6)), with the effects of water and pressure; up to 20 kbar.
- **Eclogite pressure**: the garnet–clinopyroxene barometer of Beyer et al. ([2015](https://doi.org/10.1007/s00410-015-1113-z)), for mantle eclogites without orthopyroxene. Garnet + clinopyroxene now give a coupled P–T solution.
- **Mantle rocks**: garnet–orthopyroxene and Ca-in-orthopyroxene thermometers of Nimis & Grütter ([2010](https://doi.org/10.1007/s00410-009-0455-9)).
- **Zircon and apatite saturation**: new apatite thermometer of Klein et al. ([2026](https://doi.org/10.1007/s00410-026-02300-5)), calibrated on 463 experiments and also valid for most peraluminous melts. The errors of the older equations now include the misfits found on large compilations by Klein et al. and by Crisp & Berry ([2022](https://doi.org/10.1007/s00410-022-01925-6)), and the ranges and melt compositions their authors state are checked. Harrison & Watson (1984) often gives too high temperatures, by about 110 °C on average for peraluminous melts.
- **Trace-element thermometers**: five newer calibrations: Ti-in-zircon with a pressure term (Crisp et al., [2023](https://doi.org/10.1016/j.gca.2023.04.031)), Zr-in-rutile for quartz and coesite (Kohn, [2020](https://doi.org/10.2138/am-2020-7091)) and Ti-in-quartz (Osborne et al., [2022](https://doi.org/10.1007/s00410-022-01896-8); Zhang et al., [2020](https://doi.org/10.1016/j.epsl.2020.116213)). The Ti-in-quartz calibrations disagree with each other by 100–200 °C; their errors now show this instead of ±20–30 °C. All of them have been checked against the full papers.
- **Pressure is now checked too**: the app warns when a trace-element or apatite thermometer is used at a pressure outside its calibration, when a Zr-in-rutile equation is used in the field of another SiO₂ polymorph, or when an activity below 1 is entered but the equation has no term for it.
- **Amphibole**: a barometer for amphibole + plagioclase and a thermometer for amphibole + melt that needs no melt H₂O (Molina et al., [2015](https://doi.org/10.1016/j.lithos.2015.06.027)), and the single-amphibole pressure of Ridolfi ([2021](https://doi.org/10.3390/min11030324)), which chooses among the five equations of Ridolfi & Renzulli (2012); a temperature-independent barometer for magmas with amphibole, plagioclase and biotite (Médard & Le Pennec, [2022](https://doi.org/10.1016/j.lithos.2022.106812)); and the first amphibole thermometer in the app for metamorphic rocks without plagioclase (Ti-in-amphibole, Liao et al., [2021](https://doi.org/10.2138/am-2020-7409); needs ilmenite, titanite or rutile). The app now warns when an Al-in-hornblende barometer is used far above the granite solidus (Anderson & Smith, 1995, reads about 5 kbar too low there) and when an analysis is outside the limits stated by Holland & Blundy (1994), Anderson & Smith (1995) or Ridolfi et al. (2010).
- **Amphibole–plagioclase temperature**: thermometers A2 and B2 of Molina et al. ([2021](https://doi.org/10.2138/am-2021-7400)), with the Fe³⁺ estimate of Dale et al. ([2005](https://doi.org/10.1111/j.1525-1314.2005.00609.x)). Their measured error (about 40 °C) is half that of Holland & Blundy (1994).
- **Two pyroxenes**: measured errors on experiments replace the published ones. The app now warns when eqs 37–39 of Putirka (2008) are used for clinopyroxene with Mg# below 0.75 (eq. 38 is then about 8 kbar too high) and when the thermometers of Brey & Köhler (1990) are used outside 10–60 kbar.
- **Meteorites**: the olivine–chromite thermometer of Wlotzka ([2005](https://doi.org/10.1111/j.1945-5100.2005.tb00138.x)) for equilibrated chondrites, with an example, and depths for Mars, the Moon and Vesta (gravity 3.73, 1.62 and 0.25 m/s²) instead of the Earth only. Set the density for the body you study. Four equations for Martian magmas (Lessel & Putirka, [2015](https://doi.org/10.2138/am-2015-4732)) are new. The clinopyroxene equations now give a warning for pigeonite and very Ca-poor augite (Ca/(Ca + Mg + Fe) below 0.25).
- **Calibration column**: a result with a warning can no longer show "inside stated range" next to it, and equations whose limits are checked no longer say "not checkable".
- The P–T diagram no longer fails to draw occasionally at the start of its animation on a busy computer.
- The engine (`lithopt-core.js`) now refuses a mineral with `FeO` or `Fe2O3` but no `FeOt`, instead of calculating without iron. The app itself was not affected.
- **Easier to read**: small grey text and the buttons of the dark theme have more contrast (at least 4.5:1).

### New in 4.7.3

- **Shallow samples, corrected uncertainty**: Monte Carlo draws whose solution falls below 0 kbar were left out, so the error of low pressures was too small and the median pressure too high. For 24 published experiments at up to 2 kbar the median σ of P was only about two thirds of its full value. These draws are now counted, and when they are more than 5% the pressure is reported as an upper limit. The solution itself (T and P) does not change.
- **P–T tab**: for your own sample, the best-ranked thermometer–barometer pair is now selected at first, the same pair as in the Advisor and the batch table. Before, the first equations of the lists were selected, for example a zircon thermometer for a clinopyroxene–melt sample. A pair that you choose, or that comes with an example or a link, is kept.
- **Report**: when P or T was left empty, the report says that it is unknown instead of printing "assumed —". The comment on the spread among thermometers now depends on whether they use the same minerals.
- **Two-layer depth model**: the report, the read-out on the P–T diagram and the reference gradients now use it as well. Before, they used a constant density, so the report could state another depth than the P–T tab.
- **PNG export** has a light background in the dark theme too, like the SVG. Saving under the name of another saved sample asks first.
- **Share**: the short text and the citation list no longer include a P–T solution of earlier inputs.
- **Values that are not possible** (activity coefficients, Ni in olivine, melt H₂O, Monte Carlo errors, layer thickness, negative oxides in the Structural formula tab) are marked and not used.

### New in 4.7.2

**Corrected import of tables and pasted analyses** (results can differ from 4.7.1)

- **Iron**: a table listing FeO, Fe2O3 and total iron had its iron counted more than once; a stated total is now used. `Cpx_FeO` and similar columns were left out, so iron was missing. Pasting FeO and Fe2O3 together kept only Fe2O3.
- **Missing values**: when several analyses of a mineral were averaged, `n.d.` or blank cells counted as 0. They are now left out.
- **Paste**: a pasted analysis replaces the earlier one; before, oxides it did not list kept their old values.
- **Absent minerals**: a mineral whose cells are all 0 no longer stops the whole row.
- **Empty P or T field in the Calculator** means unknown; before, some results and equilibrium tests used 0 kbar or 0 °C. Batch rows without a temperature no longer show tests at 0 °C.
- **Opening a batch sample** in the Calculator keeps the Fe³⁺ settings and chooses the system that uses most of its minerals.
- **Share links, saved samples and JSON files** now carry the P–T, Monte Carlo, depth and ensemble settings; before, a recipient could get other uncertainties from the same link.
- **CSV files** saved by Excel in the older Windows encoding, or with a title line, are read correctly, and an edited file can be chosen again.
- **P–T diagram**: ensemble pairs and batch points of earlier data are no longer drawn with a new solution.

**Easier and faster**

- Columns can be named `SiO2_Cpx` as well as `Cpx_SiO2`, and P and T can be in GPa, MPa or K.
- Workbooks with several worksheets: choose which one to read; before, only one was read without saying so. Title rows and a row of mineral names above the oxides, as in many published tables, are understood.
- *Plot on P–T diagram* adds each sample's P–T solution, 1σ errors and correlation to the batch table and its CSV export, and Excel now shows the column names of that file correctly.
- Large batch tables run about ten times faster, and the page shows progress.

### New in 4.7.1

- **Batch processing, corrected choice of equations**: when P and T are both blank, most barometers that depend on temperature were left out of the automatic choice, because it was made at 0 kbar and 0 °C. All suitable pairs are now ranked, so many such rows give a different P and T from 4.7.0. The Advisor did the same when both fields were empty.
- **Batch results name their limits**: a `Check` column reports unusual analytical totals and equations used outside their limits for a calculated P or T; the last column, `Outside limits`, lists every equation that does not cover the sample; `P–T from` gives the standard errors.
- **Batch processing, corrected**: the Fe³⁺ settings of the Calculator now also apply to batch results and to batch samples on the P–T diagram; before, they were ignored there. Results with the default settings do not change.
- **P–T tab**: warns when the solution is outside the T or P range stated for an equation, or when an equilibrium test of the phases used fails at the solved P and T.
- **Model ensemble, corrected**: pairs that break a compositional limit stated by the authors no longer count as within known limits (for example Wang et al. (2021) with a dacitic melt).

### New in 4.7

**Changed results and corrections** (values can differ from 4.6)

- **Batch tables, corrected**: a blank `P_kbar` or `T_C` cell is treated as unknown, not as 0. If only one of the two is given, the other is calculated at the given value; before, it came from a coupled solution at a different pressure or temperature.
- **Wang et al. (2021) eq. 2** uses the H₂O of the entered melt (before, 0 unless set by hand); warnings when Wang et al. or Nimis & Taylor (2000) equations are used outside the compositions their authors recommend.
- **Masotta & Mollo (2019) hygrometer, corrected**: coefficients of the authors' spreadsheet instead of the rounded printed ones; H₂O rises by about 0.17 wt% at 1000 °C.
- **P–T solver**: every intersection of the two curves in the pressure window is found and listed (before, only the first was reported); a jump in a curve is no longer taken for an intersection.
- **Advisor and automatic choice of equations**: an equation loses its calibration points when its result is outside the T or P range, or the sample outside the compositional limit, stated by its source; liquid-only saturation thermometers rank below thermometers that use the analysed minerals.
- **Alkaline melts**: the equations of Masotta et al. (2013) are checked against the melt limits stated in the paper (SiO₂ 53–69, Na₂O + K₂O 10–17 wt%) and join the ranking within them; the clinopyroxene–liquid K_D test then uses their eq. 35alk instead of the basaltic range.
- **Interpretation report**: corrected type of the amphibole–plagioclase thermometers; no geothermal gradient for magmatic assemblages.
- **User manual**: the search counter follows the passage you click, which stays marked; DOI links that contain brackets work.

**New features**

- **Model ensemble**: lists every barometer and thermometer with its median, warns when equations disagree by more than three combined standard errors, and lets you leave equations out.
- **Checks on the input**: two phases with the same analysis are pointed out; for a composition outside a calibration, the oxide responsible is named.
- **P–T diagram**: axis labels at round values.
- **Accessibility**: labels for the structural-formula inputs, system options and search fields.

**Verification**

- **Evidence for every equation**: a register, checked by the tests and shown in *Equations & references*, records whether an equation reproduces its authors' own numbers (60), agrees with an independent calculation (37), recovers the conditions of published experiments (14) or was compared with the printed equation only (11).

### New in 4.6

- **Second calibration-domain summary**: the clinopyroxene-only barometer and thermometer of Wang et al. (2021) are now checked against their 559 calibration and validation experiments (seven clinopyroxene oxides).
- **Stated-range check**: equations without published calibration data are compared with the T or P range stated in their paper.

### New in 4.5

- **Continental geotherms** (4.5.1): optional overlay on the P–T diagram of the Hasterok & Chapman (2011) geotherms, 40–90 mW/m², from the authors' tabulated P–T values (conductive lithosphere joined to their mantle adiabat).
- **Amphibole–plagioclase** system: Holland & Blundy (1994) thermometers A (edenite–tremolite, with quartz) and B (edenite–richterite), with their Fe³⁺ recalculation; built-in Yerington example (Mutch et al., 2016).
- **Olivine–liquid**: Pu et al. (2017) Mg- and Ni-thermometers (the Ni-thermometer, insensitive to melt H₂O, needs NiO in olivine and Ni ppm in the melt); built-in example reproduces Pu et al. (2021) run 22. New K_D(Fe–Mg) test after Toplis (2005), which depends on melt composition, Fo, T and P.
- **Plagioclase–liquid**: Waters & Lange (2015) hygrometer, following the authors' published code; reproduces their 214 calibration experiments to 0.35 wt% H₂O.
- **Garnet peridotite**: Nimis & Taylor (2000) Cr-in-Cpx barometer and enstatite-in-Cpx thermometer (clinopyroxene only), and the Nickel & Green (1985) garnet–orthopyroxene barometer.

### New in 4.4

- **Wang et al. (2021) eq. 2**: clinopyroxene-only thermometer, so clinopyroxene-only samples can be solved for P and T with Wang eq. 1; melt H₂O is set under the system options.
- **Two-layer crust** for pressure-to-depth conversion: upper-layer density and thickness, lower-layer density.
- **Clinopyroxene–liquid component tests**: measured EnFs and CaTs compared with those predicted by Putirka (1999) at the current P–T.
- **Amphibole–liquid** system (Putirka, 2016): barometers 7a and 7b, Na–K thermometer eq. 9 and the Fe–Mg K_D test; built-in Merapi example reproduces the paper's Table 4c.
- **Mutch et al. (2016)** Al-in-hornblende barometer for granitoids.

### New in 4.3

- **Phones and tablets** (4.3.1): larger diagram text on narrow screens, tap-to-read on the P–T diagram, decimal keypad for numbers, stacked mineral-card headers.
- **Shortcuts dialog** (4.3.2): `?` opens a list of keyboard shortcuts; robots.txt and sitemap.xml added.
- **Fe³⁺ per phase**: all Fe²⁺ (default, as calibrated), Droop (1987) or a fixed Fe³⁺/ΣFe on Fe-bearing mineral cards, as a sensitivity test; recorded in links, JSON and the report.
- **Saved samples**: save, reload and delete named samples in this browser from the example menu.
- **Keyboard shortcuts**: Ctrl/⌘+Enter solves P–T, 1–7 switch tabs, ? lists them.
- **Stated limits**: Ridolfi & Renzulli (2012) results carry a warning when the amphibole has Mg/(Mg + Fe²⁺) ≤ 0.5, the limit stated in the paper.
- **Reference phase boundaries** on the P–T diagram: quartz/coesite (Bose & Ganguly, 1995), graphite/diamond (Day, 2012) and the Al₂SiO₅ triple point (Pattison, 1992).
- **P–T diagram crosshair** following the pointer read-out (not included in exports).

### New in 4.2

- **Batch on the P–T diagram**: every batch sample solved and plotted with its 1σ Monte Carlo ellipse, optionally joined as a P–T path.
- **Convenience**: the last session is restored on the next visit; analyses move between the Calculator and Structural formula tabs; microprobe headers such as `Point_ID` and `Al2O3_wt%` are recognised.

### New in 4.1

- **Interpretation report**: compositions and stoichiometric flags, equilibrium tests, the type and limits of each equation, calibration-domain status, an uncertainty budget that separates analytical from calibration error (two Monte Carlo runs), intersection geometry, comparison with all other pairs, the P–T diagram, citations and the share link.
- **Advisor** (Calculator tab): tick the minerals you have to see which systems they unlock, or rank the equations that can be evaluated for the entered analyses (a transparent 0–100 heuristic: phases, calibration domain, totals and equilibrium tests, published error, intersection angle) and apply a pair with one click.
- **Import**: Excel `.xlsx` (first sheet, read in the browser without any library), pasted tables, and tables with one analysis per row; the mineral of each row is taken from a `Phase`/`Mineral` column or guessed from its stoichiometry and confirmed by you before the batch runs.
- **Mineral cards**: cation-sum badge, analytical-total badge with ranges for hydrous phases, and paste from a spreadsheet.
- **P–T diagram**: SVG export, pointer read-out of T, P and depth, optional reference gradients, and a measure of how well the two curves intersect.

The full user manual and a glossary are in the app (*User manual*, *Glossary*) and in `docs/LithoPT_User_Manual.pdf`. No dependencies are needed to use the app; Node.js ≥ 18 is needed only for the tests.

## Running

The app is a static site with no build step and no runtime dependencies. Serve the folder with any static web server:

```bash
git clone https://github.com/kishangeo/LithoPT.git
cd LithoPT
python -m http.server 8000      # then open http://localhost:8000
```

(Opening `index.html` directly from disk also works, but the offline cache and the in-app manual need a web server.)

### Deploying on Vercel

`vercel.json` configures a static deployment: no install or build step, the repository root as output, security headers (content security policy, no framing, no referrer) and a no-cache header for the service worker. `.vercelignore` keeps tests and validation scripts out of the deployment. Import the repository in Vercel with the framework preset *Other*, or run `npx vercel --prod` in the folder.

### Tests and reproduction

Requirements: Node.js ≥ 18; Python ≥ 3.9 with `numpy`, `pandas`, `openpyxl` and `matplotlib` for the optional scripts.

```bash
npm test                                   # unit and robustness tests
npx playwright test                        # browser tests
pip install thermobar==1.0.73 && npm run crosscheck   # optional external cross-check
python validation/make_domains.py <folder or zip with 5968_Appendix1.xlsx of Neave & Putirka (2017)> <folder or zip with Table S1.xlsx of Wang et al. (2021)>   # calibration-domain summaries
```

Using the engine from Node:

```js
const L = require("./lithopt-core.js");
const sample = { Cpx: {...}, Opx: {...}, Grt: {...} };
const s = L.prepare(sample);
L.evaluate("T_Brey1990", s, { P_kbar: 30 });              // kelvin
L.solvePT("T_Brey1990", "P_Brey1990", s, { Pmax: 70 });   // {T_K, P_kbar, converged}
L.monteCarloPT("T_Brey1990", "P_Brey1990", sample, { N: 1000, rel: 0.02, seed: 1, Pmax: 70 });
```

## Batch CSV format

The CSV needs one row per sample. Columns:

- `Sample`, `P_kbar` and `T_C`;
- one column per oxide, named `Phase_Oxide` or `Oxide_Phase`. Phase codes are `Grt Bt Ms Chl Crd Cpx Opx Liq Ol Pl Kfs Amp Sp Ilm Cal`, and oxides are `SiO2 TiO2 Al2O3 Cr2O3 FeOt MnO MgO CaO Na2O K2O`. Melts can also have `P2O5`, `H2O`, `Fe3Fet` and `Zr_ppm`, and garnet `Ni_ppm`;
- trace-element columns named `Trace_Ti_zrc`, `Trace_Zr_rt`, `Trace_Zr_ttn`, `Trace_Ti_qz`, `Trace_Ti_bt_apfu`, `Trace_XMg_bt`, `Trace_aTiO2` and `Trace_aSiO2`.

Headers with other units (`P (GPa)`, `T_K`) are converted. Iron can be `FeOt`, `FeO`, `Fe2O3` or both; a stated total is used first. Columns LithoPT doesn't recognise are listed back to you rather than guessed. A row with a non-numeric value in a recognised column is skipped and reported. See `sample_data.csv` for an example.

## Privacy

- **Your analyses stay on your device.** Compositions, results and saved sessions are processed and stored only in your browser; nothing is uploaded.
- **Usage statistics, only if you accept.** On first visit the hosted site (lithopt.vercel.app) asks for consent; only after **Accept** does it load Google Tag Manager to count visits and page events (page views, scrolling, device and approximate location from Google Analytics). This involves cookies and sends this usage information, not your data, to Google. See [Google's privacy policy](https://policies.google.com/privacy).
- **Opting out.** Click **Decline**, or later clear this site's data in your browser to be asked again. Self-hosted copies can drop analytics by deleting `gtm.js` and its line in `index.html`; the app works the same.

## Citing

> Tiwari, K. (2027). LithoPT: browser-based thermobarometry with calibration-domain diagnostics and model-choice uncertainty (Version v4.16.0) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24341232

Cite LithoPT **and** the original publication of every equation you use. The *Equations & references* tab lists each one with its DOI, and the Share dialog builds the citation list for your calculation.

## License

MIT
