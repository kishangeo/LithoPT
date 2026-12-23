# Contributing to LithoPT

*Maintained by Kishan Tiwari (kishantiwari@iitkgp.ac.in)*

Corrections and new equations are welcome. For a wrong result, open an issue with a *Share* link and the value you expected, with its source.

## Adding an equation

1. Work from the original publication, not from another program.
2. Add it to `lithopt-core.js` with `add(id, system, kind, name, doi, error, range, function, reference)`. Include the stated error and calibration range, and a `limit` if the paper states one for the composition.
3. Add a check to `test/evidence.test.js`. Best is a value calculated or tabulated by the authors; otherwise use an independent calculation or published experiments. Then run `node test/evidence.test.js --write` to update `docs/evidence.json`.
4. Run the tests:

   ```
   npm ci
   npm test
   npx playwright install chromium
   npx playwright test --project=chromium
   ```

5. In the pull request, name the table or page of the paper that the check comes from.

Do not add analyses or code that you may not redistribute. Contributions are published under the MIT License.
