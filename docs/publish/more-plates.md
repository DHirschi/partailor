# Publishing the thread, insert and screw plates (Printables, MakerWorld)

Three more uploads from the same `partailor-openscad` package (see [calibration-plate.md](calibration-plate.md) for
the fit plates, the licence and how the package is made). Each plate carries the Partailor mark on a strip at the
front; the chamfered corner marks row 1, hole 1. Upload them after printing them yourself, with your own photos.

**Licence:** CC BY 4.0, link the repository. **Print settings:** 0.2 mm layers, 3 walls, 15 % infill, no supports,
in the material you use for parts.

## Heat-set insert test

**Files:** `stl/partailor-calibration-inserts-M3.stl` (one row, 7.2 mm thick),
`stl/partailor-calibration-inserts-M2-M2.5-M3-M4-M5.stl` (rows from the back: M2, M2.5, M3, M4, M5; 11 mm thick).
**Tags:** heat-set insert, threaded insert, calibration, hole size, tolerance, openscad

### English

**Title:** Heat-set insert hole test: find the hole size your inserts like (M2–M5)

Insert datasheets give one hole size; your printer, material and soldering iron decide whether it works. Each row
has seven holes from 0.1 mm under to 0.5 mm over the usual size. Melt an insert into a middle hole first, then into
its neighbours: the best hole takes the insert straight and flush, it holds and does not turn, and no plastic bulges
out around it or on the back.

The free OpenSCAD library `partailor.scad` takes the result (`p2f_hole_deltas` in `partailor_profile.scad`), and
every `screw_hole("M3", type = "insert")` gets your size. The free Partailor app does the bookkeeping for you.

Library (MIT) and app: https://github.com/dhirschi/partailor

### Deutsch

**Titel:** Lochtest für Einschmelzmuttern: die Lochgröße, die deine Muttern mögen (M2–M5)

Datenblätter nennen eine Lochgröße; ob sie passt, entscheiden Drucker, Material und Lötkolben. Jede Reihe hat sieben
Löcher von 0,1 mm unter bis 0,5 mm über dem üblichen Maß. Schmelz zuerst eine Mutter in ein mittleres Loch, dann in
die Nachbarn: Im besten Loch sitzt sie gerade und bündig, hält und dreht nicht mit, und rundherum oder auf der
Rückseite quillt kein Kunststoff heraus.

Die freie OpenSCAD-Bibliothek `partailor.scad` übernimmt das Ergebnis (`p2f_hole_deltas` in
`partailor_profile.scad`), und jedes `screw_hole("M3", type = "insert")` bekommt dein Maß. Die kostenlose App
Partailor führt darüber für dich Buch.

Bibliothek (MIT) und App: https://github.com/dhirschi/partailor

## Screw hole test

**Files:** `stl/partailor-calibration-screws-M3-M4.stl` (rows from the back: M3 tapped, M3 through, M4 tapped,
M4 through), `stl/partailor-calibration-screws-wood-3.5-4.stl` (wood screw 3.5 mm tapped, 3.5 through, 4 tapped,
4 through). 8 mm thick.
**Tags:** screw hole, self-tapping, clearance hole, calibration, tolerance, openscad

### English

**Title:** Screw hole test: holes that screws cut into, and holes they pass through

Two kinds of hole, seven sizes each. **Tapped:** turn the screw in; the best hole is the smallest that takes it
without splitting the plastic or needing brute force, and it still holds. **Through:** the best hole is the smallest
the screw passes freely. Feed the result into `partailor.scad` (`p2f_hole_deltas`), and every `screw_hole` gets it;
sizes you did not test use the average of their kind.

Library (MIT) and app: https://github.com/dhirschi/partailor

### Deutsch

**Titel:** Lochtest für Schrauben: Löcher, in die sie Gewinde schneiden, und Löcher, durch die sie gehen

Zwei Lochsorten, je sieben Größen. **Gewinde schneiden:** Schraube eindrehen; das beste Loch ist das kleinste, das
sie ohne Reißen und ohne rohe Gewalt aufnimmt und trotzdem hält. **Durchgang:** das beste Loch ist das kleinste, durch
das die Schraube frei geht. Das Ergebnis kommt in `partailor.scad` (`p2f_hole_deltas`), und jedes `screw_hole`
nutzt es; nicht getestete Größen nehmen den Durchschnitt ihrer Sorte.

Bibliothek (MIT) und App: https://github.com/dhirschi/partailor

## Thread test

**File:** `stl/partailor-calibration-thread-16mm.stl` (a 16 mm bolt and eight numbered nuts).
**Tags:** thread, screw-top, tolerance, calibration, openscad

### English

**Title:** Printed thread test: the clearance your screw-top lids need

Eight numbered nuts, each with a little more clearance, for one printed bolt. Screw each nut on and rate it:
doesn't go on / press (turns only with force) / slide (turns easily all the way) / loose (wobbles). `partailor.scad`
turns that into the clearance for every printed thread (`p2f_thread_gap`), such as the lids of screw-top jars.

Library (MIT) and app: https://github.com/dhirschi/partailor

### Deutsch

**Titel:** Test für gedruckte Gewinde: das Spiel, das deine Schraubdeckel brauchen

Acht nummerierte Muttern, jede mit etwas mehr Spiel, für einen gedruckten Bolzen. Schraub jede Mutter auf und
bewerte sie: geht nicht drauf / Pressen (dreht nur mit Kraft) / Gleiten (dreht leicht ganz herunter) / Lose
(wackelt). `partailor.scad` macht daraus das Spiel für jedes gedruckte Gewinde (`p2f_thread_gap`), etwa für die
Deckel von Schraubdosen.

Bibliothek (MIT) und App: https://github.com/dhirschi/partailor
