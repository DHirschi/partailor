// Partailor template: cap for a chair or table leg, protects the floor and evens out a wobble.
// Slips over a round or rectangular leg. Prints open side up; TPU makes it quiet and grippy.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=30% pattern=gyroid support=off brim=off
// @filename leg_w:mm leg_fit

/* [Leg] */
// Leg shape
shape = "round"; // [round:Round, rect:Square or rectangular]
// @measure Measure the leg at its end, where the cap goes on; for a round leg, the diameter.
// Measured leg diameter, or width for rectangular legs (mm)
leg_w = 25; // [5:0.1:100]
// @show shape == "rect"
// @measure Measure the other side of the leg at its end.
// Measured leg depth, rectangular legs only (mm)
leg_d = 25; // [5:0.1:100]
// How the cap sits on the leg
leg_fit = "press"; // [slide:Slides, press:Press fit]

/* [Cap] */
// How far the cap reaches up the leg (mm)
sleeve = 12; // [3:1:50]
// Side wall thickness (mm)
wall = 2; // [1.2:0.2:5]
// Bottom thickness, add more to even out a short leg (mm)
bottom = 3; // [1.2:0.2:20]
// How many caps side by side
count = 4; // [1:1:8]

/* [Hidden] */
round_leg = shape == "round";
rect = round_leg ? [0, 0] : fit_pocket_size([leg_w, leg_d], leg_fit);   // opening for a square leg
out_w = (round_leg ? fit_hole_d(leg_w, leg_fit) : rect[0]) + 2 * wall;
out_d = round_leg ? out_w : rect[1] + 2 * wall;
h = bottom + sleeve;
pitch = out_w + 10;
cham = min(1, bottom / 2);

module cap() {
  difference() {
    // small chamfer on the bed edge
    if (round_leg)
      hull() {
        cylinder(d = out_w - 2 * cham, h = h, $fn = p2f_fn(out_w));
        translate([0, 0, cham]) cylinder(d = out_w, h = h - cham, $fn = p2f_fn(out_w));
      }
    else
      hull() {
        translate([-out_w / 2 + cham, -out_d / 2 + cham, 0]) cube([out_w - 2 * cham, out_d - 2 * cham, h]);
        translate([-out_w / 2, -out_d / 2, cham]) cube([out_w, out_d, h - cham]);
      }
    if (round_leg) translate([0, 0, bottom]) fit_hole(leg_w, sleeve, leg_fit);
    else translate([0, 0, bottom + sleeve / 2]) fit_pocket([leg_w, leg_d, sleeve], leg_fit, center = true);
  }
}

for (i = [0 : count - 1]) translate([i * pitch, 0, 0]) cap();

// @i18n en
//   shape => Shape
//   leg_w => Diameter / width
//   leg_d => Depth
//   leg_fit => Fit
//   sleeve => Height on the leg
//   wall => Wall thickness
//   bottom => Bottom thickness
//   count => Number

// @i18n de
//   Leg => Bein
//   Cap => Kappe
//   shape => Form
//   leg_w => Durchmesser / Breite
//   leg_d => Tiefe
//   leg_fit => Passung
//   sleeve => Höhe am Bein
//   wall => Wandstärke
//   bottom => Bodenstärke
//   count => Anzahl
//   Leg shape => Form des Beins
//   Round => Rund
//   Square or rectangular => Quadratisch oder rechteckig
//   Measured leg diameter, or width for rectangular legs (mm) => Gemessener Durchmesser des Beins, bei eckigen Beinen die Breite (mm)
//   Measured leg depth, rectangular legs only (mm) => Gemessene Tiefe des Beins, nur bei eckigen Beinen (mm)
//   How the cap sits on the leg => Wie die Kappe auf dem Bein sitzt
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   How far the cap reaches up the leg (mm) => Wie weit die Kappe am Bein hochreicht (mm)
//   Side wall thickness (mm) => Stärke der Seitenwand (mm)
//   Bottom thickness, add more to even out a short leg (mm) => Stärke des Bodens, mehr gleicht ein kürzeres Bein aus (mm)
//   How many caps side by side => Wie viele Kappen nebeneinander
//   Measure the leg at its end, where the cap goes on; for a round leg, the diameter. => Miss das Bein am Ende, wo die Kappe draufkommt; bei runden Beinen den Durchmesser.
//   Measure the other side of the leg at its end. => Miss die andere Seite des Beins am Ende.
