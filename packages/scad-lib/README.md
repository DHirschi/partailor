# partailor.scad: fits instead of magic numbers

An OpenSCAD library that describes *how parts fit* (`press`, `slide`, `loose`) instead of hard-coding clearances
such as `d + 0.2`. The actual clearances come from a small profile file that you calibrate once for your printer
and material with a printed test plate. Change printer or filament, swap the profile, and every hole still fits.

MIT licence (see [LICENSE](LICENSE)): use it in your own models, also commercial ones and on Printables or
MakerWorld. It is the library behind the [Partailor](https://github.com/dhirschi/partailor) app, which does the
calibration and design for you, but it works on its own in desktop OpenSCAD.

```openscad
include <partailor.scad>

difference() {
  cube([30, 20, 10]);
  translate([8, 10, 0]) fit_hole(d = 8, h = 10, fit = "slide");          // real 8 mm rod, moves freely
  translate([22, 10, 0]) screw_hole("M3", h = 10, type = "insert");      // heat-set insert
}
```

## Files

| File | What it is |
|---|---|
| `partailor.scad` | the library; `include` it |
| `partailor_profile.scad` | your clearances; the copy here holds uncalibrated starting values (0.4 mm nozzle, PLA) |
| `calibration.scad` | the test plate for calibrating |
| `print2fit.scad` | old name of the library, for parts written before the rename |

Put them next to your model (or in an OpenSCAD library folder) and `include <partailor.scad>`.

## API

| API | Purpose |
|---|---|
| `p2f_gap(fit, mate)` / `p2f_side(fit, mate)` | total / per-side clearance in mm |
| `p2f_thread_gap(fit)` | total clearance between a printed thread and its printed nut or lid, from the thread test (the printed fits until then) |
| `fit_hole(d, h, fit, mate)` | hole cutter for a round object (rod, magnet, bearing, printed peg) |
| `fit_peg(d, h, fit)` | printed peg for a `fit_hole(..., mate = "printed")` |
| `fit_pocket([x, y, z], fit, mate)` | rectangular pocket (PCB, battery, printed block) |
| `screw_hole(size, h, type, head)` | `M2`–`M8`, `wood3`–`wood6`; `through` / `insert` / `tap`; `none` / `socket` / `countersunk` |
| `nut_trap(size, h)` | hexagonal nut pocket |
| `stock_hole(name, h, fit)` | pocket for a bought part by name: ball bearings (`608`, `6204`, …), disc magnets (`magnet10x3`, …), battery cells (`AA`, `18650`, `CR2032`, …); bearings and magnets are pressed in, cells slide |
| `stock_d(name)`, `stock_h(name)`, `stock_bore(name)` | the part's real outside diameter, height (a bearing's width) and bore |
| `snap_hook(w, t, overhang, length, removable)` | cantilever snap hook along +z with its catch towards +x; `length` defaults to `snap_hook_length(t, overhang)` for the profile's material |
| `snap_window(w, t, overhang, depth, fit, removable)` | the matching opening above a ledge at z = 0 |
| `p2f_place(pos, dir)` | moves children to `pos` with their +z axis along `dir` (e.g. a cutter onto a surface) |
| `fit_hole_d`, `fit_peg_d`, `screw_hole_d` | the resulting diameters, for your own geometry |
| `p2f_info()` | echo the active profile |
| `fit_code` / `p2f_code` | a fit code from the Partailor app (`PF1-…`): overrides the profile, see below |
| `p2f_code_status()` | echo whether a fit code is used or was invalid |

Screw holes for inserts, tapping and through holes can be calibrated too: `kind = "holes"` with
`hole_rows = [4.0, 2.6]` (the table diameters) prints a row of seven holes per diameter, from −0.1 to +0.5 mm (use `plate_thickness = 8`). Put
the best hole's offset into `p2f_hole_deltas` in `partailor_profile.scad`, e.g. `[["insert", "M3", 0.1]]`.

`fit`: `loose` (falls in and out) · `slide` (moves freely, little play) · `press` (holds without glue).
`mate`: `external` (a bought or real part) or `printed` (another printed part; the clearance is split between both).

## Calibrate your printer

Two tests, each a plate with 12 numbered holes of growing size. Print them in the material and with the settings
you use for parts (0.2 mm layers, 3 walls are fine). The plates carry the Partailor mark on a strip at the front
(`brand = false` leaves it out).

1. **Printed into printed:** open `calibration.scad`, keep `kind = "printed"` and `nominal = 8`, render and print.
   The plate carries its own 8 mm peg.
2. **Around real objects:** set `kind = "external"` and `nominal` to the diameter of a real object you have, measured
   with calipers (a drill bit shank or steel pin, 3–20 mm).

Push the peg or object into every hole and rate it:

| Rating | Means |
|---|---|
| none | does not go in |
| press | goes in with force and holds |
| slide | moves freely with little play |
| loose | clear play |

The hole numbers map to these clearances (mm, on the diameter):

| Hole | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| printed | 0 | 0.05 | 0.1 | 0.15 | 0.2 | 0.25 | 0.3 | 0.35 | 0.4 | 0.5 | 0.6 | 0.7 |
| external | −0.1 | −0.05 | 0 | 0.05 | 0.1 | 0.15 | 0.2 | 0.25 | 0.3 | 0.4 | 0.5 | 0.6 |

From your ratings, per test:

- **slide** = the clearance of the first hole rated *slide*
- **press** = the clearance in the middle of the holes rated *press* (if none: slide − 0.1)
- **loose** = the clearance of the first hole rated *loose* (if none: slide + 0.2)
- only for the external test, **hole compensation** = the clearance of the first hole the object goes into at all
  (at least 0): how much smaller your printer makes holes than modelled

Write the values into `partailor_profile.scad` (`p2f_printed_*` from the first test, `p2f_external_*` and
`p2f_hole_comp` from the second) and set `p2f_calibrated = true`. Keep loose > slide > press.

Easier: the free [Partailor](https://github.com/dhirschi/partailor) app has a guided calibration that does this
arithmetic for you, keeps one profile per printer and material, and refines it from how your prints fitted. Its
code export (`.zip`) contains this library together with your calibrated profile.

## Fit codes

The Partailor app shows a calibrated profile as a short **fit code** (`PF1-` and 24 characters, with a checksum
against typos). Give your model a Customizer text field and the code overrides `partailor_profile.scad`:

```openscad
include <partailor.scad>
// Your fit code from the Partailor app; empty = the profile
fit_code = ""; // 40
```

Or set it from the command line: `openscad -D 'p2f_code="PF1-…"' part.scad`. An invalid code falls back to the
profile; call `p2f_code_status()` to see which is used. `p2f_fit_offset` (mm), if set, shifts every clearance.

## Share your values

Calibrated clearances help everyone with the same printer and filament. Partailor collects them in an open
tolerance atlas; see `atlas/README.md` in the repository.
