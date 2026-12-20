# Fit-ready models: a guide for designers

Parametric models on MakerWorld often get the same comments: "the lid is too tight on my printer", "the peg wobbles".
Printers, filaments and slicer profiles differ by a few tenths of a millimetre, and a clearance that is right on
yours is wrong on someone else's. Partailor's fit library lets your model ask the buyer's printer instead.

## How it works

1. Design with [`partailor.scad`](../../packages/scad-lib/README.md): describe fits instead of numbers, e.g.
   `fit_hole(d = 8, h = 10, fit = "slide")` around a real 8 mm rod, or `fit_peg(..., fit = "press")` for a printed
   peg. The library is MIT-licensed, so it can go inside your model under any licence.
2. Open the model in Partailor (Code → Import), then **Code → MakerWorld**. You get one self-contained `.scad`:
   MakerWorld's customizer cannot load include files, so the library is built in.
3. Upload it on MakerWorld under *Raw model files*; the model gets the *Customize* button.

Buyers then find a **Fit** group in the customizer:

- `fit_code`: people who calibrated their printer with Partailor paste their fit code (`PF1-…`) and every fit in
  your model uses their measured clearances.
- `print_material`: without a code, generic starting clearances for PLA, PETG, ABS/ASA or TPU.
- `fit_adjust`: tighter, normal or looser (±0.1 mm on every fit), for everyone without a code, and as a fine-tune
  for those with one.

Your own parameters stay as they are, above the Fit group. A model that declares `fit_code = "";` itself keeps it.

## What to check before publishing

- Print it once yourself and use your own photos.
- Open *Customize* on MakerWorld once and render it: MakerWorld does not document its OpenSCAD version.
- Give every number a range (`// [min:step:max]`) and avoid negative numbers in parameters; the customizer
  reportedly mishandles them.

## The badge

Put this at the top of the description, so people know what the Fit group is for:

> **✓ Fit-ready**: calibrated your printer with [Partailor](https://github.com/dhirschi/partailor)? Paste your fit
> code under *Customize → Fit* and every fit is made for your printer. No code? Pick your material, and choose
> tighter or looser if something wobbles or jams.

German:

> **✓ Fit-ready**: Drucker mit [Partailor](https://github.com/dhirschi/partailor) kalibriert? Füg deinen
> Passungs-Code unter *Customize → Fit* ein, und jede Passung ist für deinen Drucker gemacht. Kein Code? Wähl dein
> Material und stell auf tighter oder looser, wenn etwas wackelt oder klemmt.

Tags: `fit-ready, partailor, openscad, parametric, customizable, tolerance`.
