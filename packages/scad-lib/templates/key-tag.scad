// Partailor template: the Partailor logo as a tag for a key ring, in three colours without a multi-colour printer.
// The P, the ring and the pin are printed one by one and pressed together with the clearances of the profile.
// A rim at the back of the P keeps the ring and the pin from falling through.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=30% pattern=gyroid support=off brim=off
// @filename part size:mm

/* [Tag] */
// Print each part in its own colour, or all at once
part = "all"; // [all:All parts, body:P with key ring hole, ring:Ring, pin:Pin]
// Height of the P without the key ring hole (mm)
size = 45; // [30:1:80]
// Thickness (mm)
thickness = 5; // [3:0.5:8]
// Diameter of the hole for the key ring (mm)
key_hole = 5; // [3:0.5:8]
// How the ring and the pin sit (push them in with the bevelled edge first)
fit = "press"; // [press:Press fit, slide:Slides (to glue)]

/* [Hidden] */
k = size / 26;                       // the logo's P is 26 units tall
ring_d = 11.2 * k;                   // the hole in the P, and the ring in it
pin_d = 8 * k;
c = [12.5 * k, 16.5 * k];            // middle of that hole
rim = 1;                             // height of the rim at the back
inset = thickness - rim;             // ring and pin end flush with the front
tab_r = key_hole / 2 + 2.5;
bevel = 0.4;                         // leads in, and makes room for a squashed first layer

module rounded(s, r) { translate([r, r]) offset(r = r, $fn = 48) square([s[0] - 2 * r, s[1] - 2 * r]); }

module p_shape() {
  rounded([7 * k, 26 * k], 2 * k);
  translate([0, 7 * k]) rounded([12.5 * k, 19 * k], 2 * k);
  translate([3 * k, 7 * k]) square([9.5 * k, 19 * k]);
  translate(c) circle(r = 9.5 * k, $fn = p2f_fn(19 * k));
}

module tab() {
  hull() {
    translate([tab_r, 26 * k + key_hole / 2 + 0.5]) circle(r = tab_r, $fn = 64);
    translate([0, 22 * k]) square([2 * tab_r, 0.1]);
  }
}

module body() {
  difference() {
    linear_extrude(thickness) { p_shape(); tab(); }
    translate([c[0], c[1], rim]) fit_hole(ring_d, thickness, fit, mate = "printed");
    translate([c[0], c[1], -1]) cylinder(d = pin_d - 2.4, h = thickness, $fn = p2f_fn(pin_d));
    translate([tab_r, 26 * k + key_hole / 2 + 0.5, -1]) cylinder(d = key_hole, h = thickness + 2, $fn = 48);
  }
}

// Printed with the bevelled end down, which goes into the hole first.
module plug(d) {
  dp = fit_peg_d(d, fit);
  n = p2f_fn(d);
  cylinder(d1 = dp - 2 * bevel, d2 = dp, h = bevel, $fn = n);
  translate([0, 0, bevel - P2F_EPS]) cylinder(d = dp, h = inset - bevel + P2F_EPS, $fn = n);
}

module ring() {
  difference() {
    plug(ring_d);
    translate([0, 0, -1]) fit_hole(pin_d, inset + 2, fit, mate = "printed");
  }
}

x2 = 22 * k + 5 + ring_d / 2;        // ring and pin in a column beside the P
if (part == "all" || part == "body") body();
if (part == "all") {
  translate([x2, c[1], 0]) ring();
  translate([x2, c[1] - (ring_d + pin_d) / 2 - 5, 0]) plug(pin_d);
}
if (part == "ring") ring();
if (part == "pin") plug(pin_d);

// @i18n en
//   part => Part
//   size => Height
//   thickness => Thickness
//   key_hole => Key ring hole
//   fit => Fit

// @i18n de
//   Tag => Anhänger
//   part => Teil
//   size => Höhe
//   thickness => Dicke
//   key_hole => Loch für den Schlüsselring
//   fit => Passung
//   Print each part in its own colour, or all at once => Jedes Teil in seiner Farbe drucken, oder alle zusammen
//   All parts => Alle Teile
//   P with key ring hole => P mit Loch für den Schlüsselring
//   Ring => Ring
//   Pin => Stift
//   Height of the P without the key ring hole (mm) => Höhe des P ohne das Loch für den Schlüsselring (mm)
//   Thickness (mm) => Dicke (mm)
//   Diameter of the hole for the key ring (mm) => Durchmesser des Lochs für den Schlüsselring (mm)
//   How the ring and the pin sit (push them in with the bevelled edge first) => Wie Ring und Stift sitzen (mit der abgeschrägten Kante zuerst eindrücken)
//   Press fit => Fest (Presssitz)
//   Slides (to glue) => Gleitend (zum Kleben)
