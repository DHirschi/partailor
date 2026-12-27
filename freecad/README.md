# Partailor for FreeCAD

Holes, pegs and pockets that fit the first time. The dimensions of your FreeCAD part follow the clearances you calibrated
with [Partailor](https://github.com/dhirschi/partailor) for your own 3D printer and material, instead of guessed numbers.

![A part with three fitted holes and the list of clearances](images/window.png)

- **Fit code:** paste the code from Partailor (`PF1-…`). Paste another one, for another printer or material, and every fit in
  the document follows it.
- **Fit:** choose what a dimension should fit: the nominal size, hole or peg, bought or also printed, loose, sliding or press.
- **Screw hole:** M2 to M8 and wood screws, for a screw passing through, a heat-set insert or a screw that cuts its thread.
- **Bearing, magnet or battery:** by name, such as 608 or CR2032.

Your files stay normal FreeCAD files: the clearances are a variable set, and each dimension has a formula such as
`8 mm + Partailor.ExternalSlide`. They open and recompute without this add-on too. The add-on works offline and sends nothing.

![Choosing a fit](images/fit.png)

**Beta:** checked in FreeCAD 1.1.3 and a development version, but the results are not print-tested yet. Print a small test
piece before a big part, and [tell us](https://github.com/dhirschi/partailor/issues) what does not work.

## How to use it

1. In Partailor, copy your fit code from the profile. No printer calibrated yet? Try it in
   [Partailor Online](https://partailor.partailor-app.workers.dev).
2. In FreeCAD (1.0 or newer), switch to the workbench **Partailor**.
3. Select a sketch, pocket, hole, cylinder or box, and choose *Fit*, *Screw hole* or *Bearing, magnet or battery*. In a sketch
   you are editing, select the circle or its dimension first.
4. Choose the dimension and the fit, then *Apply*. *Fit* on the same dimension later shows your choice again.

To take a fit off a dimension, clear its formula in FreeCAD as usual. A formula typed by hand works as well.

## Good to know

- Between two printed parts each side takes half of the clearance: give the hole and the peg the same nominal size and fit.
- The fit code holds one hole compensation for all screws. Sizes you calibrated one by one in Partailor are not part of it.
- *Screw hole* and *Fit* turn off a hole's thread standard, because it would set the diameter itself.

## Installation

Not in FreeCAD's add-on list yet. Copy this folder as `Partailor` into the `Mod` folder of your FreeCAD user data (in the
Python console: `FreeCAD.getUserAppDataDir()`), then restart FreeCAD.

## Development

The code lives in [`freecad/` of the Partailor repository](https://github.com/dhirschi/partailor/tree/main/freecad).
`packages/scad-lib/test/freecad.test.ts` compares the numbers with `partailor.scad`; `tests/check_document.py` checks the
add-on in a real FreeCAD: `freecadcmd freecad/tests/check_document.py`. After changing a text, update the translation:
`lupdate6` and `lrelease6` in `freecad/partailor/resources/translations`.

License: [MIT](LICENSE)
