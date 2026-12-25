// Partailor template: spacer sleeve for a screw, e.g. to mount a board at a distance.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=100% pattern=grid support=off brim=auto
// @filename screw length:mm

/* [Spacer] */
// @measure Measure the gap between the two parts that the spacer should keep apart.
// Length (mm)
length = 10; // [1:0.5:100]
// Screw that goes through
screw = "M3"; // [M2:M2, M2.5:M2.5, M3:M3, M4:M4, M5:M5, M6:M6]
// Hole: screw passes freely, or a heat-set insert goes in
hole = "through"; // [through:Screw passes through, insert:Heat-set insert, tap:Screw cuts its thread]
// Outer diameter (mm; grows if the hole needs more wall)
outer_d = 7; // [3:0.5:30]
// Outer shape
shape = "round"; // [round:Round, hex:Hexagon (easy to hold with a spanner)]
// How many spacers side by side
count = 1; // [1:1:12]

/* [Hidden] */
od = max(outer_d, screw_hole_d(screw, hole) + 2.4);   // at least 1.2 mm of wall around the hole
pitch = od + 4;
for (i = [0 : count - 1]) translate([i * pitch, 0, 0])
  difference() {
    if (shape == "hex") cylinder(d = od / cos(30), h = length, $fn = 6);
    else cylinder(d = od, h = length, $fn = p2f_fn(od));
    screw_hole(screw, length, type = hole);
  }

// @i18n en
//   length => Length
//   screw => Screw
//   hole => Hole
//   outer_d => Outside diameter
//   shape => Shape
//   count => Number

// @i18n de
//   Spacer => Abstandshalter
//   length => Länge
//   screw => Schraube
//   hole => Bohrung
//   outer_d => Außendurchmesser
//   shape => Form
//   count => Anzahl
//   Length (mm) => Länge (mm)
//   Screw that goes through => Schraube, die hindurchgeht
//   Hole: screw passes freely, or a heat-set insert goes in => Bohrung: Schraube läuft frei durch, oder eine Einschmelzmutter kommt hinein
//   Screw passes through => Schraube läuft durch
//   Heat-set insert => Einschmelzmutter
//   Screw cuts its thread => Schraube schneidet ihr Gewinde
//   Outer diameter (mm; grows if the hole needs more wall) => Außendurchmesser (mm; wächst, wenn das Loch mehr Wand braucht)
//   Outer shape => Außenform
//   Round => Rund
//   Hexagon (easy to hold with a spanner) => Sechskant (mit Schlüssel greifbar)
//   How many spacers side by side => Wie viele Abstandshalter nebeneinander
//   Measure the gap between the two parts that the spacer should keep apart. => Miss den Abstand zwischen den beiden Teilen, die der Abstandshalter auseinanderhalten soll.
