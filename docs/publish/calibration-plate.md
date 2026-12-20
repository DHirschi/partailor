# Publishing the calibration plate (Printables, MakerWorld)

Texts and settings for uploading the calibration plates from the `partailor-openscad` package (GitHub release
`scad-lib-*`, made by running the `scad-lib` workflow by hand; or `npm run release -w packages/scad-lib`). The upload itself is done by hand under your own account.

**Files:** `stl/partailor-calibration-printed-8mm.stl`, `stl/partailor-calibration-external-8mm.stl`, plus the
`.zip` itself (library and README) as an extra file.
**Licence on the platform:** the plates come from MIT-licensed code; on Printables and MakerWorld choose
*CC BY 4.0* (closest common option) and link the repository.
**Tags:** tolerance, calibration, clearance, press fit, test, openscad, parametric
**Print settings:** 0.2 mm layers, 3 walls, 15 % infill, no supports; print it in the material and settings you use
for functional parts.

## English

**Title:** Tolerance test for parts that fit: press, slide and loose (OpenSCAD library)

Most tolerance tests end with "hole 5 felt about right". This one ends with **numbers your models use**: it measures
how much clearance *your* printer needs for three kinds of fit, and the free OpenSCAD library `partailor.scad` turns
them into holes, pegs and pockets that fit the first time. Stop guessing `+0.2 mm`.

- **printed plate:** 12 holes from 0 to 0.7 mm clearance and an 8 mm peg on the same plate: printed into printed.
- **external plate:** 12 holes from −0.1 to 0.6 mm for a real object, e.g. an 8 mm drill bit shank: around real
  parts, and how undersize your printer makes holes.

Push the peg or object into every hole and note: doesn't go in / press (holds) / slide (moves freely) / loose. The
README in the zip shows how to turn that into your profile, or use the free Partailor app, which does it for you and
keeps one profile per printer and material.

Then, in your own models:

```openscad
include <partailor.scad>
difference() {
  cube([20, 20, 10]);
  translate([10, 10, 0]) fit_hole(d = 8, h = 10, fit = "slide");  // real 8 mm rod, moves freely
}
```

Library (MIT) and app: https://github.com/dhirschi/partailor (download: Releases)
**Tolerance atlas:** please share your measured values there (one prefilled form, public under CC0). Once three
prints of a printer and material are in, everyone with that printer starts from their median instead of forum values.

## Deutsch

**Titel:** Toleranztest für Teile, die passen: Pressen, Gleiten, Lose (OpenSCAD-Bibliothek)

Die meisten Toleranztests enden mit „Loch 5 fühlt sich ungefähr richtig an“. Dieser endet mit **Zahlen, die deine
Modelle verwenden**: Er misst, wie viel Spiel *dein* Drucker für drei Passungen braucht, und die freie
OpenSCAD-Bibliothek `partailor.scad` macht daraus Löcher, Zapfen und Taschen, die beim ersten Druck passen. Schluss
mit geratenen `+0,2 mm`.

- **printed-Platte:** 12 Löcher von 0 bis 0,7 mm Spiel und ein 8-mm-Zapfen auf derselben Platte: gedruckt in gedruckt.
- **external-Platte:** 12 Löcher von −0,1 bis 0,6 mm für ein echtes Teil, z. B. einen 8-mm-Bohrerschaft: um echte
  Teile, und wie viel kleiner dein Drucker Löcher macht.

Steck den Zapfen oder das Teil in jedes Loch und notiere: geht nicht rein / Pressen (hält) / Gleiten (bewegt sich
frei) / Lose. Wie daraus dein Profil wird, steht in der README im Zip, oder du nutzt die kostenlose App Partailor,
die das für dich rechnet und ein Profil je Drucker und Material führt.

Danach in deinen eigenen Modellen:

```openscad
include <partailor.scad>
difference() {
  cube([20, 20, 10]);
  translate([10, 10, 0]) fit_hole(d = 8, h = 10, fit = "slide");  // echte 8-mm-Stange, bewegt sich frei
}
```

Bibliothek (MIT) und App: https://github.com/dhirschi/partailor (Download: Releases)
**Toleranz-Atlas:** Teil deine gemessenen Werte gern dort (ein vorausgefülltes Formular, öffentlich unter CC0). Ab
drei Drucken je Drucker und Material starten alle mit diesem Drucker beim Median statt bei Forenwerten.
