// Partailor template: knob for a potentiometer, rotary encoder or any round or D-shaped shaft.
// The bore fits the real shaft with the clearance of the chosen fit; a round shaft gets a set screw that cuts its
// own thread. The knob prints upside down, top face on the plate, so the bore needs no support.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=30% pattern=gyroid support=off brim=off
// @filename shaft_d:mm fit

/* [Shaft] */
// Shape of the shaft
shaft = "d"; // [d:D-shaft (with a flat), round:Round (set screw)]
// @measure Measure the shaft across its round part with the caliper.
// Shaft diameter (mm)
shaft_d = 6; // [3:0.5:12]
// @show shaft == "d"
// @measure Measure from the flat to the opposite round side of the shaft.
// D-shaft: from the flat to the opposite side (mm)
flat = 4.5; // [2:0.1:11]
// Depth of the bore (mm)
depth = 10; // [4:0.5:25]
// How the knob sits on the shaft
fit = "press"; // [press:Press fit, slide:Slides]
// @show shaft == "round"
// Set screw for a round shaft
set_screw = "M3"; // [M2, M2.5, M3, M4]

/* [Knob] */
// Knob diameter (mm; grows if the shaft needs more room)
knob_d = 20; // [10:1:60]
// Knob height (mm)
knob_h = 16; // [6:1:40]
// Grooves around the knob for grip (0 = smooth)
flutes = 12; // [0:1:40]
// Mark on the top that shows the position
pointer = true;

/* [Hidden] */
R = max(knob_d, fit_hole_d(shaft_d, fit) + 5) / 2;   // keeps a wall around the bore
dh = fit_hole_d(shaft_d, fit);
bore = min(depth, knob_h - 1.2);                 // keeps a closed top
g = p2f_gap(fit, "external");
fx = flat - shaft_d / 2 + g / 2;                 // the flat, measured from the axis (the flat faces +x)
n = p2f_fn(dh);
ch = min(1, knob_h / 8);                         // chamfer at both edges
fr = max(0.8, min(2, PI * knob_d / max(flutes, 1) / 5)); // flute radius
$fn = p2f_fn(knob_d);

difference() {
  // body, top face at z = 0
  rotate_extrude() polygon([[0, 0], [R - ch, 0], [R, ch], [R, knob_h - ch], [R - ch, knob_h], [0, knob_h]]);
  if (flutes > 0)
    for (i = [0 : flutes - 1]) rotate(360 * (i + 0.5) / flutes) translate([R + fr * 0.35, 0, -1]) cylinder(r = fr, h = knob_h + 2, $fn = 24);
  // bore, open at the bottom of the knob (the top while printing)
  translate([0, 0, knob_h - bore]) linear_extrude(height = bore + 1)
    intersection() {
      circle(d = p2f_circumscribed(dh, n), $fn = n);
      if (shaft == "d") translate([-dh, -dh]) square([dh + min(fx, dh / 2), 2 * dh]);
    }
  if (shaft == "round")
    translate([-shaft_d / 4, 0, knob_h - bore / 2]) rotate([0, -90, 0]) screw_hole(set_screw, R + 1, "tap");
  if (pointer)
    translate([max(dh / 2, R * 0.3), -0.6, -1]) cube([R, 1.2, 1.6]);
}

// @i18n en
//   shaft => Shaft shape
//   shaft_d => Shaft diameter
//   flat => Flat
//   depth => Bore depth
//   fit => Fit
//   set_screw => Set screw
//   knob_d => Knob diameter
//   knob_h => Knob height
//   flutes => Flutes
//   pointer => Pointer

// @i18n de
//   Shaft => Achse
//   Knob => Knopf
//   shaft => Achsform
//   shaft_d => Achsdurchmesser
//   flat => Abflachung
//   depth => Bohrtiefe
//   fit => Passung
//   set_screw => Madenschraube
//   knob_d => Knopfdurchmesser
//   knob_h => Knopfhöhe
//   flutes => Rillen
//   pointer => Markierung
//   Shape of the shaft => Form der Achse
//   Shaft diameter (mm) => Durchmesser der Achse (mm)
//   D-shaft: from the flat to the opposite side (mm) => D-Achse: von der Abflachung zur Gegenseite (mm)
//   Depth of the bore (mm) => Tiefe der Bohrung (mm)
//   How the knob sits on the shaft => Wie der Knopf auf der Achse sitzt
//   Set screw for a round shaft => Madenschraube für eine runde Achse
//   Knob diameter (mm; grows if the shaft needs more room) => Durchmesser des Knopfs (mm; wächst, wenn die Achse mehr Platz braucht)
//   Knob height (mm) => Höhe des Knopfs (mm)
//   Grooves around the knob for grip (0 = smooth) => Griffrillen rundherum (0 = glatt)
//   Mark on the top that shows the position => Markierung oben, die die Stellung zeigt
//   D-shaft (with a flat) => D-Achse (abgeflacht)
//   Round (set screw) => Rund (mit Madenschraube)
//   Press fit => Fest (Presssitz)
//   Slides => Gleitend
//   Measure the shaft across its round part with the caliper. => Miss die Achse über den runden Teil mit dem Messschieber.
//   Measure from the flat to the opposite round side of the shaft. => Miss von der abgeflachten Seite zur gegenüberliegenden runden Seite der Achse.
