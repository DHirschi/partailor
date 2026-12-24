// Partailor template: two-leaf hinge with a real pin (screw, nail, rod or 1.75 mm filament).
// Both leaves print flat next to each other; slide them together and push the pin through the knuckles.
// The knuckles of one leaf fill the gaps of the other, with a printed clearance between them.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=40% pattern=gyroid support=off brim=auto
// @filename pin_d:mm pin_fit

/* [Pin] */
// @measure Measure the pin (screw shank, nail, rod or filament) with the caliper; for a screw, measure the smooth shank.
// Measured pin diameter (mm)
pin_d = 3; // [1.5:0.05:8]
// How the pin turns in the knuckles
pin_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]

/* [Leaves] */
// Hinge length along the pin (mm)
length = 50; // [20:1:150]
// Width of each leaf (mm)
leaf_w = 20; // [10:1:60]
// Leaf thickness (mm)
leaf_t = 3; // [2:0.2:8]
// Number of knuckles (odd numbers look tidy)
knuckles = 5; // [3:1:9]
// Screw holes per leaf
screws = 2; // [0:1:4]
// @show screws > 0
// Screw for mounting
screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, M3:M3, M4:M4]

/* [Hidden] */
pin_hole = fit_hole_d(pin_d, pin_fit);
knuckle_d = max(pin_hole + 2 * 2, 2 * leaf_t);       // at least 2 mm wall around the pin
n_screws = min(screws, floor(length / (2 * screw_hole_d(screw) + 1)));   // as many as fit side by side
gap = p2f_gap("loose", "printed");                    // between neighbouring knuckles
seg = (length - (knuckles - 1) * gap) / knuckles;     // length of one knuckle
kz = knuckle_d / 2;                                   // pin axis height (knuckles rest on the bed)
$fn = p2f_fn(knuckle_d);

// One leaf: plate along +y from the pin axis, knuckles where (i % 2 == parity).
module leaf(parity) {
  difference() {
    union() {
      translate([0, kz * 0.6, 0]) cube([length, leaf_w + knuckle_d / 2 - kz * 0.6, leaf_t]);
      for (i = [0:knuckles - 1]) if (i % 2 == parity) {
        x0 = i * (seg + gap);
        translate([x0, 0, kz]) rotate([0, 90, 0]) cylinder(d = knuckle_d, h = seg);
        // web from the knuckle to the plate, so it prints without overhang
        translate([x0, 0, 0]) cube([seg, kz, kz]);
      }
    }
    // room for the other leaf's knuckles to turn
    for (i = [0:knuckles - 1]) if (i % 2 != parity)
      translate([i * (seg + gap) - gap, 0, 0]) translate([0, 0, kz]) rotate([0, 90, 0])
        cylinder(d = knuckle_d + 2 * gap, h = seg + 2 * gap);
    // pin bore through the whole length
    translate([-1, 0, kz]) rotate([0, 90, 0]) fit_hole(pin_d, length + 2, pin_fit);
    // countersunk screw holes, heads on top
    if (n_screws > 0)
      for (k = [0:n_screws - 1])
        translate([length * (k + 0.5) / n_screws, knuckle_d / 2 + leaf_w / 2, 0])
          screw_hole(screw, leaf_t, head = "countersunk");
  }
}

leaf(0);
// the second leaf lies mirrored beside the first, knuckles facing it
translate([0, -(knuckle_d + 10), 0]) mirror([0, 1, 0]) leaf(1);

// @i18n en
//   pin_d => Pin diameter
//   pin_fit => Fit of the pin
//   length => Length
//   leaf_w => Leaf width
//   leaf_t => Leaf thickness
//   knuckles => Knuckles
//   screws => Screw holes per leaf
//   screw => Screw

// @i18n de
//   Pin => Stift
//   Leaves => Flügel
//   pin_d => Stiftdurchmesser
//   pin_fit => Passung des Stifts
//   length => Länge
//   leaf_w => Flügelbreite
//   leaf_t => Flügelstärke
//   knuckles => Anzahl Röllchen
//   screws => Schraubenlöcher pro Flügel
//   screw => Schraube
//   Measured pin diameter (mm) => Gemessener Durchmesser des Stifts (mm)
//   How the pin turns in the knuckles => Wie sich der Stift in den Röllchen dreht
//   Hinge length along the pin (mm) => Länge des Scharniers entlang des Stifts (mm)
//   Width of each leaf (mm) => Breite eines Flügels (mm)
//   Leaf thickness (mm) => Stärke eines Flügels (mm)
//   Number of knuckles (odd numbers look tidy) => Anzahl der Röllchen (ungerade sieht ordentlich aus)
//   Screw holes per leaf => Schraubenlöcher pro Flügel
//   Screw for mounting => Schraube zur Befestigung
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Measure the pin (screw shank, nail, rod or filament) with the caliper; for a screw, measure the smooth shank. => Miss den Stift (Schraubenschaft, Nagel, Stab oder Filament) mit dem Messschieber; bei einer Schraube den glatten Schaft.
