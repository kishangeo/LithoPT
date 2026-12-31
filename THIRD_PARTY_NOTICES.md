# Third-party notices

*LithoPT v4.10.0 · Kishan Tiwari (kishantiwari@iitkgp.ac.in)*

LithoPT contains no third-party source code. Published data that it uses are listed under *Published data*.

- **Equations.** Every thermometer, barometer and oxybarometer is implemented directly from its original
  publication, which is cited with its DOI in the software and the user manual. Users must cite those
  publications for every equation they use.
- **Molar masses** are computed from the IUPAC (CIAAW) standard atomic weights.
- **Random numbers.** The seeded generator `mulberry32` is a short public-domain algorithm.

## Relation to Thermobar

Versions of LithoPT up to 3.2.0 (never publicly released) contained equations, component calculations and
calibration-domain summaries ported from Thermobar (Wieser et al., 2022, Volcanica 5, 349–384,
https://doi.org/10.30909/vol.05.02.349384). Version 4.0.0 removes all of that material: the engine was rewritten
from the original papers, and the Thermobar-derived calibration-domain summaries, benchmark data and example
analyses were deleted.

Thermobar is used only as an optional, independent reference in `validation/crosscheck_thermobar.py`, which
runs a locally installed copy on synthetic compositions; neither Thermobar nor its outputs are distributed with
LithoPT.

## Published data

`lithopt-geotherms.js` contains P–T values sampled (every 2 km) from the supplementary geotherm file
(ESL10914-mmc1) of Hasterok, D., Chapman, D.S., 2011. Heat production and geotherms for the continental
lithosphere. Earth and Planetary Science Letters 307, 59–70. https://doi.org/10.1016/j.epsl.2011.04.034.
Please cite that paper when using these curves.

`lithopt-ml.js` contains the weights of two sets of neural networks and the coefficients of a pressure equation,
fitted by the author to experiments compiled by Neave and Putirka (2017, https://doi.org/10.2138/am-2017-5968),
Petrelli et al. (2020, https://doi.org/10.1029/2020JB020130; data https://doi.org/10.5281/zenodo.3972790), Wang et al.
(2021, https://doi.org/10.5194/ejm-33-621-2021), Jorgenson et al. (2022, https://doi.org/10.1029/2021JB022904; data
https://doi.org/10.5281/zenodo.5838122) and Wieser et al. (2023, https://doi.org/10.1093/petrology/egad050). The test on
later studies uses the compilation of Guo and Wang (2026, https://doi.org/10.60520/IEDA/114343, CC-BY-4.0). The
analyses are not distributed; the 197 original studies are listed in `validation/TRAINING_STUDIES.md`.
