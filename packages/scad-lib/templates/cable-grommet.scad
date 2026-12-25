// Partailor template: cable grommet for a hole drilled through a desk or board.
// The sleeve sits in the measured hole with its collar on top; the cap plugs into the sleeve
// and leaves a slot for the cables. Both print flat side down, next to each other.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename hole_d:mm hole_fit

/* [Hole] */
// @measure Measure the drilled hole with the caliper's inside jaws at two angles and take the smaller value.
// Measured diameter of the drilled hole (mm)
hole_d = 60; // [15:0.5:120]
// How the sleeve sits in the hole
hole_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// @measure Measure the thickness of the desk top at the hole, e.g. with the caliper's depth rod from the edge.
// Board thickness (mm)
board = 25; // [5:1:60]

/* [Sleeve] */
// Collar width around the hole (mm)
collar = 6; // [2:0.5:20]
// Collar thickness (mm)
collar_h = 2.4; // [1.2:0.2:6]
// Sleeve wall thickness (mm)
wall = 2; // [1.2:0.2:5]

/* [Cap] */
// Width of the cable slot (mm; no wider than the cap can take)
slot_w = 14; // [4:1:40]
// How the cap sits in the sleeve
cap_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// Depth the cap plugs into the sleeve (mm)
plug = 6; // [3:0.5:15]

/* [Hidden] */
$fn = p2f_fn(hole_d + 2 * collar);
sleeve_od = fit_peg_d(hole_d, hole_fit, "external");   // the sleeve goes into a real hole
sleeve_id = sleeve_od - 2 * wall;
inner_d = fit_hole_d(sleeve_id, cap_fit, "printed"); // the sleeve takes half the clearance
plug_d = fit_peg_d(sleeve_id, cap_fit);              // the cap's plug the other half
plug_wall = 1.6;
sw = min(slot_w, max(3, plug_d - 2 * plug_wall - 2));   // the plug keeps enough of its ring to hold
top_d = sleeve_od + 2 * collar;
cap_h = collar_h;

module sleeve() {
  difference() {
    union() {
      cylinder(d = top_d, h = collar_h);
      cylinder(d = sleeve_od, h = collar_h + board);
    }
    p2f_cyl(inner_d, collar_h + board);
    // small chamfer at the collar's inner edge so the cap finds its way in
    translate([0, 0, -0.01]) cylinder(d1 = inner_d + 1, d2 = inner_d, h = 0.5);
  }
}

// The cap prints upside down: its top lies on the bed and the plug points up.
module cap() {
  difference() {
    union() {
      cylinder(d = top_d, h = cap_h);
      cylinder(d = plug_d, h = cap_h + plug);
    }
    translate([0, 0, cap_h]) p2f_cyl(plug_d - 2 * plug_wall, plug);
    // cable slot from the edge to just past the centre
    translate([-sw / 2, -sw / 2, -1]) cube([sw, top_d, cap_h + plug + 2]);
  }
}

sleeve();
translate([top_d + 10, 0, 0]) cap();

// @i18n en
//   hole_d => Hole diameter
//   hole_fit => Fit in the hole
//   board => Board thickness
//   collar => Collar width
//   collar_h => Collar thickness
//   wall => Wall thickness
//   slot_w => Slot width
//   cap_fit => Fit of the cap
//   plug => Plug depth

// @i18n de
//   Hole => Bohrung
//   Sleeve => Hülse
//   Cap => Deckel
//   hole_d => Bohrungsdurchmesser
//   hole_fit => Passung im Loch
//   board => Plattenstärke
//   collar => Kragenbreite
//   collar_h => Kragenstärke
//   wall => Wandstärke
//   slot_w => Schlitzbreite
//   cap_fit => Passung des Deckels
//   plug => Stecktiefe
//   Measured diameter of the drilled hole (mm) => Gemessener Durchmesser der Bohrung (mm)
//   How the sleeve sits in the hole => Wie die Hülse im Loch sitzt
//   Board thickness (mm) => Stärke der Platte (mm)
//   Collar width around the hole (mm) => Breite des Kragens um das Loch (mm)
//   Collar thickness (mm) => Stärke des Kragens (mm)
//   Sleeve wall thickness (mm) => Wandstärke der Hülse (mm)
//   Width of the cable slot (mm; no wider than the cap can take) => Breite des Kabelschlitzes (mm; höchstens so breit, wie der Deckel es zulässt)
//   How the cap sits in the sleeve => Wie der Deckel in der Hülse sitzt
//   Depth the cap plugs into the sleeve (mm) => Wie tief der Deckel in die Hülse greift (mm)
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Measure the drilled hole with the caliper's inside jaws at two angles and take the smaller value. => Miss das gebohrte Loch mit den Innenschenkeln in zwei Richtungen und nimm den kleineren Wert.
//   Measure the thickness of the desk top at the hole, e.g. with the caliper's depth rod from the edge. => Miss die Dicke der Tischplatte am Loch, z. B. mit der Tiefenstange des Messschiebers von der Kante aus.
