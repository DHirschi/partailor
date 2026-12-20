// Partailor example: box with a sliding lid.
// The lid slides in along X through the open groove in the front wall.
// The gap between lid and groove comes from your printer/material profile.
include <partailor.scad>
// @filename length:mm width:mm

/* [Box] */
// Outer length (slide direction, mm)
length = 80; // [30:1:200]
// Outer width (mm)
width = 50; // [20:1:150]
// Outer height (mm)
height = 30; // [10:1:120]
// Side wall thickness (mm)
wall = 2.4; // [1.6:0.2:5]
// Floor thickness (mm)
floor_thickness = 1.6; // [0.8:0.2:4]

/* [Lid] */
// Lid plate thickness (mm)
lid_thickness = 2; // [1.2:0.2:4]
// How deep the groove cuts into each side wall (mm; at most the wall minus 0.8)
groove_depth = 1.2; // [0.6:0.1:2.5]
// Wall material left above the groove (mm)
top_lip = 1.2; // [0.8:0.2:3]
// Finger notch on the lid
finger_notch = true;

/* [Fit] */
// How the lid moves in its groove
lid_fit = "slide"; // [loose:Loose, slide:Slides, press:Snug (stays put)]

/* [Output] */
part = "both"; // [both:Box and lid, box:Box only, lid:Lid only]

/* [Hidden] */
$fn = 48;
eps = 0.01;
// Gap per side between lid and groove, from the active profile.
clearance = p2f_side(lid_fit, "printed");
// The groove never cuts through the wall: at least two perimeters (0.8 mm) stay behind it,
// or the rim above the groove would come loose and print in mid-air.
min_wall = 0.8;
groove = min(groove_depth, wall - min_wall);
if (groove < groove_depth) echo(str("Groove depth limited to ", groove, " mm, so ", min_wall, " mm of wall stays behind it"));
groove_z = height - top_lip - lid_thickness;
lid_w = width - 2 * wall + 2 * groove - 2 * clearance;
lid_l = length - wall + groove - clearance;
strip_w = width - 2 * wall - 2 * clearance;

module box() {
  difference() {
    cube([length, width, height]);
    // cavity
    translate([wall, wall, floor_thickness]) cube([length - 2 * wall, width - 2 * wall, height]);
    // grooves in both side walls and the back wall, open at the front
    translate([wall - groove, wall - groove, groove_z])
      cube([length, width - 2 * wall + 2 * groove, lid_thickness]);
    // front wall opening so the lid can slide in
    translate([length - wall - eps, wall - groove, groove_z])
      cube([wall + 2 * eps, width - 2 * wall + 2 * groove, height]);
  }
}

// Printed plate-down: no overhangs, and the finger notch faces up.
// The raised strip fills the gap between the box's top lips.
module lid() {
  difference() {
    union() {
      cube([lid_l, lid_w, lid_thickness - clearance]);
      // starts groove in, so it clears the back wall
      translate([groove, (lid_w - strip_w) / 2, lid_thickness - clearance - eps])
        cube([lid_l - groove, strip_w, top_lip + clearance + eps]);
    }
    if (finger_notch)
      translate([lid_l - 12, lid_w / 2, lid_thickness + top_lip])
        scale([1, 2, 1]) sphere(r = top_lip + 0.6);
  }
}

if (part != "lid") box();
if (part != "box")
  translate([0, part == "lid" ? 0 : -lid_w - 10, 0]) lid();

// @i18n en
//   length => Length
//   width => Width
//   height => Height
//   wall => Wall thickness
//   floor_thickness => Floor thickness
//   lid_thickness => Lid thickness
//   groove_depth => Groove depth
//   top_lip => Lip above the groove
//   lid_fit => Fit of the lid
//   part => Part
//   finger_notch => Finger notch

// @i18n de
//   Box => Box
//   Lid => Deckel
//   Fit => Passung
//   Output => Ausgabe
//   length => Länge
//   width => Breite
//   height => Höhe
//   wall => Wandstärke
//   floor_thickness => Bodenstärke
//   lid_thickness => Deckelstärke
//   groove_depth => Nuttiefe
//   top_lip => Steg über der Nut
//   finger_notch => Griffmulde
//   lid_fit => Passung des Deckels
//   part => Teil
//   Outer length (slide direction, mm) => Außenlänge (Schieberichtung, mm)
//   Outer width (mm) => Außenbreite (mm)
//   Outer height (mm) => Außenhöhe (mm)
//   Side wall thickness (mm) => Stärke der Seitenwände (mm)
//   Floor thickness (mm) => Stärke des Bodens (mm)
//   Lid plate thickness (mm) => Stärke der Deckelplatte (mm)
//   How deep the groove cuts into each side wall (mm; at most the wall minus 0.8) => Wie tief die Nut in jede Seitenwand schneidet (mm; höchstens Wand minus 0,8)
//   Wall material left above the groove (mm) => Wandmaterial über der Nut (mm)
//   Finger notch on the lid => Griffmulde im Deckel
//   How the lid moves in its groove => Wie der Deckel in seiner Nut läuft
//   Snug (stays put) => Fest (bleibt stehen)
//   Box and lid => Box und Deckel
//   Box only => Nur Box
//   Lid only => Nur Deckel
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
