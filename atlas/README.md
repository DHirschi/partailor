# Tolerance atlas

How much clearance does a printer really need? Every calibration print answers that for one printer and material.
The atlas collects these answers so that the next person with the same printer starts closer, instead of with
generic forum values.

## How it is used

Once **3 prints** of the same printer and material (0.4 mm nozzle) are in, Partailor uses their **median** as the
starting values for that printer and material: "Starting values from the tolerance atlas (N prints)". Your own
calibration and your print ratings replace them, as before. The data is also free for anything else: other tools,
statistics, a printer review.

## Only a start

Printers of the same model differ a little, and so do spools, colours and slicer profiles. The atlas therefore only
replaces the generic starting values; Partailor shows the spread of the shared values, says so when they spread
widely, and your own calibration replaces them. If you have calibrated another material on the same printer,
Partailor starts from that instead.

## Sharing your values

1. Calibrate in Partailor (Clearances → Calibrate).
2. Click **Share your values in the tolerance atlas** under the profile. It opens a prefilled GitHub issue form.
3. Check it and submit. You need a GitHub account; the issue is **public under your account**.
4. A maintainer looks at it and adds the label `atlas-ok`. The [atlas workflow](../.github/workflows/atlas.yml)
   checks the values, adds them to `entries.json`, comments and closes the issue. The values reach the app with
   its next release.

Without Partailor: use the [issue form](https://github.com/dhirschi/partailor/issues/new?template=atlas.yml) and the clearance tables in the
[library README](../packages/scad-lib/README.md).

## What is shared

Only what `entries.json` holds: printer name, material, nozzle, the clearances of the calibrated tests
(loose / slide / press, in mm, for printed-into-printed and around real objects), hole compensation and the month
of the calibration. No names, no dates, nothing from your parts. Notes in the issue stay in the issue.

```json
{
  "printer": "Bambu Lab P2S",
  "material": "PLA",
  "nozzle": 0.4,
  "printed": { "loose": 0.5, "slide": 0.3, "press": 0.1 },
  "external": { "loose": 0.45, "slide": 0.25, "press": 0.05 },
  "holeComp": 0.15,
  "month": "2026-12"
}
```

## Licence

The data is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
By submitting an entry you agree to that.

## Maintenance

`scripts/atlas.ts` keeps `entries.json` and the generated `packages/core/src/atlasData.ts` in step:

```sh
npx tsx scripts/atlas.ts gen   # after editing entries.json by hand (e.g. removing a bad entry)
```

A test fails when the two differ.
