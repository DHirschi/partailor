// Partailor template: box with a push-on lid, round or rectangular.
// The lid has a rim that plugs into the box with the clearance of the chosen fit, and a small overhang
// to grip it. Box and lid print next to each other, the lid upside down.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename inner_w:mm inner_h:mm

/* [Box] */
// Shape of the box
shape = "rect"; // [rect:Rectangular, round:Round]
// Inside width, or diameter if round (mm)
inner_w = 60; // [15:1:200]
// @show shape == "rect"
// Inside depth, rectangular only (mm)
inner_d = 40; // [15:1:200]
// Inside height (mm)
inner_h = 30; // [8:1:150]
// @show shape == "rect"
// Corner radius inside, rectangular only (mm)
corner = 4; // [0:0.5:20]
// Wall thickness (mm)
wall = 2; // [1.2:0.2:5]
// Floor thickness (mm)
floor_t = 1.6; // [0.8:0.2:4]

/* [Lid] */
// How the lid sits on the box
lid_fit = "press"; // [loose:Loose, slide:Slides, press:Press fit]
// Thickness of the lid top (mm)
lid_t = 2; // [1.2:0.2:5]
// How deep the lid's rim reaches into the box (mm)
plug = 5; // [2:0.5:15]
// Overhang around the box, to grip the lid (mm)
lip = 1; // [0:0.5:4]

/* [Hidden] */
round_box = shape == "round";
d = round_box ? inner_w : inner_d;
r = round_box ? inner_w / 2 : min(corner, inner_w / 2 - 0.01, inner_d / 2 - 0.01);
gap = p2f_side(lid_fit, "printed");   // all around between the box and the lid's rim
rim = 1.6;                            // wall of the lid's rim
plug_h = min(plug, inner_h - 1);
box_h = floor_t + inner_h;
$fn = p2f_fn(inner_w + 2 * wall + 2 * lip);

// The inside outline of the box, centred; grown or shrunk by `o`.
module outline(o = 0) {
  if (round_box) circle(r = inner_w / 2 + o);
  else if (r + o > 0.01) offset(r = r + o) square([inner_w - 2 * r, d - 2 * r], center = true);
  else offset(delta = o) square([inner_w, d], center = true);
}

module box() {
  difference() {
    linear_extrude(height = box_h) outline(wall);
    translate([0, 0, floor_t]) linear_extrude(height = box_h) outline();
  }
}

// The lid as it sits on the box: top resting on the rim, the lid's rim reaching down into the box.
module lid() {
  translate([0, 0, box_h]) linear_extrude(height = lid_t) outline(wall + lip);
  translate([0, 0, box_h - plug_h]) linear_extrude(height = plug_h + 0.01)
    difference() {
      outline(-gap);
      outline(-gap - rim);
    }
}

box();
// the lid upside down next to the box, 10 mm apart
translate([inner_w + 2 * wall + lip + 10, 0, box_h + lid_t]) rotate([180, 0, 0]) lid();

// @i18n en
//   shape => Shape
//   inner_w => Inside width
//   inner_d => Inside depth
//   inner_h => Inside height
//   corner => Corner radius
//   wall => Wall thickness
//   floor_t => Floor thickness
//   lid_fit => Fit
//   lid_t => Lid thickness
//   plug => Plug depth
//   lip => Grip rim

// @i18n de
//   Box => Dose
//   Lid => Deckel
//   shape => Form
//   inner_w => Innenbreite
//   inner_d => Innentiefe
//   inner_h => Innenhöhe
//   corner => Eckenradius
//   wall => Wandstärke
//   floor_t => Bodenstärke
//   lid_fit => Passung
//   lid_t => Deckelstärke
//   plug => Stecktiefe
//   lip => Griffrand
//   Shape of the box => Form der Dose
//   Inside width, or diameter if round (mm) => Innenbreite, rund: Durchmesser (mm)
//   Inside depth, rectangular only (mm) => Innentiefe, nur eckig (mm)
//   Inside height (mm) => Innenhöhe (mm)
//   Corner radius inside, rectangular only (mm) => Eckenradius innen, nur eckig (mm)
//   Wall thickness (mm) => Wandstärke (mm)
//   Floor thickness (mm) => Bodenstärke (mm)
//   How the lid sits on the box => Wie der Deckel auf der Dose sitzt
//   Thickness of the lid top (mm) => Stärke der Deckelplatte (mm)
//   How deep the lid's rim reaches into the box (mm) => Wie tief der Deckelrand in die Dose greift (mm)
//   Overhang around the box, to grip the lid (mm) => Überstand zum Greifen des Deckels (mm)
//   Rectangular => Eckig
//   Round => Rund
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
