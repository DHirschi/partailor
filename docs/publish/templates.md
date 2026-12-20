# Publishing templates (MakerWorld, Printables)

Eight templates that show what Partailor does best: parts that have to fit something real. Upload them only after
printing them yourself, with your own photos (the preview images in `apps/web/src/assets/templates` are fine as a
second picture).

**Files:** `npm run makerworld -w packages/scad-lib` writes `packages/scad-lib/dist/makerworld/<template>.scad` and
`.stl` (default values); in the app, *Code → MakerWorld* does the same for any part. The `.scad` is self-contained,
because MakerWorld's customizer cannot load include files: the fit library is built in, and a "Fit" group offers the
fit code (`fit_code`, the buyer's calibrated clearances), the material (generic starting clearances without a
code) and one choice for all fits: tighter, normal or looser (±0.1 mm). Both
are text choices, as the customizer reportedly mishandles negative numbers. A test
(`packages/scad-lib/test/flatten.test.ts`) checks that every template renders alone, the same as the template.

- **MakerWorld:** upload as a *Parametric model* (Parametric Model Maker / "Customize") with the `.scad`; add the STL
  and a print profile as the default. Check the preview there once per model: MakerWorld does not document which
  OpenSCAD version it runs.
- **Printables:** upload the STL (or a 3MF made in the app, which carries the print settings) and the `.scad` as an
  extra file; Printables has no customizer, so link to Partailor for other sizes.

**Licence:** the templates are your own work; choose *CC BY 4.0* on both platforms (the built-in fit library stays
MIT, as the file header says). **Tags:** add `fit-ready, partailor, openscad, parametric, customizable, tolerance`
to each, and put the *Fit-ready* badge from [designers.md](designers.md) at the top of the description.

## Shared text

### English (append to every description)

Made with **Partailor**, a free app for parts that fit the first time: it knows your printer's tolerances from a
quick calibration print and uses them for every hole, peg and lid. Calibrated already? Paste your fit code under
*Customize → Fit* (`fit_code`). Without one, the fits use starting values for the chosen material; if parts wobble
or jam, set `fit_adjust` to tighter or looser. The app: https://github.com/dhirschi/partailor

### Deutsch (an jede Beschreibung anhängen)

Gemacht mit **Partailor**, einer kostenlosen App für Teile, die beim ersten Druck passen: Sie kennt die Toleranzen
deines Druckers aus einem kurzen Kalibrierdruck und nutzt sie für jedes Loch, jeden Zapfen und jeden Deckel. Schon
kalibriert? Füg deinen Passungs-Code unter *Customize → Fit* ein (`fit_code`). Ohne Code nutzen die Passungen
Startwerte für das gewählte Material; wackelt oder klemmt etwas, stell `fit_adjust` auf tighter oder looser. Die App:
https://github.com/dhirschi/partailor

## The eight models

| File | Title (EN) | Titel (DE) | Extra tags |
|---|---|---|---|
| `pipe-clamp` | Customizable pipe clamp: clicks onto any pipe or rod, 4–80 mm | Rohrschelle nach Maß: klickt auf jedes Rohr, 4–80 mm | pipe clamp, wall mount, rod holder |
| `snap-lid-box` | Box with snap-on lid, hooks sized for PLA, PETG or TPU | Dose mit Schnappdeckel, Haken passend zu PLA, PETG oder TPU | box, snap fit, lid, storage |
| `box` (sliding-lid-box) | Box with sliding lid that slides, not sticks | Box mit Schiebedeckel, der gleitet statt klemmt | box, sliding lid, storage |
| `screw-jar` | Screw-top jar, printed without supports | Schraubdose ohne Stützen | jar, screw lid, thread, container |
| `wall-hook` | Strong wall hook for jackets and bags | Stabiler Wandhaken für Jacken und Taschen | hook, wall mount, coat hook |
| `magnet-holder` | Magnet strip with press-fit pockets for disc magnets | Magnetleiste mit Presssitz für Scheibenmagnete | magnet, knife holder, tool holder |
| `cable-clip` | Cable clip for one or more cables, screwed or glued | Kabelclip für ein oder mehrere Kabel | cable management, cable clip |
| `hose-adapter` | Hose adapter between any two sizes | Schlauchadapter zwischen zwei beliebigen Größen | hose, adapter, reducer, garden |

One line of description each, before the shared text:

- **pipe-clamp.** EN: Measure your pipe, enter the diameter and choose how tight it sits; the ring is built for your
  printer's clearance, so it clicks on without cracking. DE: Rohr messen, Durchmesser eintragen und wählen, wie fest
  es sitzt; der Ring wird für das Spiel deines Druckers gebaut und klickt ohne zu reißen.
- **snap-lid-box.** EN: The hooks are as long as your material needs to bend without breaking; removable or
  permanent. DE: Die Haken sind so lang, wie dein Material zum Biegen ohne Brechen braucht; lösbar oder fest.
- **box.** EN: The lid's clearance comes from your printer, so it slides smoothly instead of jamming or rattling.
  DE: Das Spiel des Deckels kommt von deinem Drucker, so gleitet er statt zu klemmen oder zu klappern.
- **screw-jar.** EN: A rounded thread that prints without supports; the thread clearance follows your thread test.
  DE: Ein rundes Gewinde, das ohne Stützen druckt; das Spiel folgt deinem Gewindetest.
- **wall-hook.** EN: Printed on its side so the layers carry the load; screw holes sized for your screws.
  DE: Auf der Seite gedruckt, damit die Schichten die Last tragen; Schraublöcher passend zu deinen Schrauben.
- **magnet-holder.** EN: Disc magnets press in and stay without glue; screwed or taped to the wall. DE:
  Scheibenmagnete werden eingepresst und halten ohne Kleber; geschraubt oder geklebt.
- **cable-clip.** EN: Enter the cable diameter and how many side by side; each cable clicks in and stays. DE:
  Kabeldurchmesser und Anzahl nebeneinander eintragen; jedes Kabel klickt ein und bleibt.
- **hose-adapter.** EN: Two sizes, each end going into a hose or over a pipe, slightly tapered to seal; for garden,
  aquarium or vacuum hoses. DE: Zwei Größen, jedes Ende in einen Schlauch oder über ein Rohr, leicht konisch zum
  Abdichten; für Garten-, Aquarium- oder Staubsaugerschläuche.
