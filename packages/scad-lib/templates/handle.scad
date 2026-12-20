// Partailor template: furniture handle, as a bar handle or a knob, screwed on from behind.
// The bar handle prints on its side, so the layers run along the pull; its back (the door side) is at +y.
// The knob prints standing on its base. The screw holes are made for the screw to cut its own thread, or for
// a heat-set insert.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=40% pattern=gyroid support=off brim=auto
// @filename style screw

/* [Handle] */
// Kind of handle
style = "bar"; // [bar:Bar handle, knob:Knob]

/* [Bar handle] */
// @show style == "bar"
// @measure Measure from the centre of one screw hole to the centre of the other. Common sizes are multiples of 32 mm.
// Distance between the two screws (mm)
spacing = 96; // [32:32:192]
// @show style == "bar"
// How far the bar reaches past the screws (mm)
overhang = 10; // [0:1:20]
// @show style == "bar"
// Room for the fingers behind the bar (mm)
reach = 25; // [15:1:40]
// @show style == "bar"
// Thickness of the bar (mm)
bar_t = 8; // [5:1:15]
// @show style == "bar"
// Width of the bar (mm)
bar_w = 12; // [8:1:25]

/* [Knob] */
// @show style == "knob"
// Knob diameter (mm)
knob_d = 30; // [15:1:60]
// @show style == "knob"
// Knob height (mm)
knob_h = 25; // [12:1:50]
// @show style == "knob"
// Grooves around the knob for grip (0 = smooth)
flutes = 8; // [0:1:16]

/* [Screw] */
// Screw size
screw = "M4"; // [M3, M4, M5]
// What the screw goes into
hole = "tap"; // [tap:Plastic (the screw cuts its thread), insert:Heat-set insert]
// Depth of the screw hole (mm)
hole_depth = 10; // [5:1:20]

/* [Hidden] */
post = max(10, screw_hole_d(screw, "insert") + 5);  // the legs carry the screw holes
depth_bar = min(hole_depth, reach + bar_t - 2);
depth_knob = min(hole_depth, knob_h - 3);

// Side view of the bar handle: bar in front (y = 0 … bar_t), legs back to the door (y = bar_t + reach).
module bar_profile() {
  len = spacing + post + 2 * overhang;
  // round the outer corners by 2 mm, fill the inner corners by 3 mm
  offset(r = 2) offset(delta = -2) offset(r = -3) offset(delta = 3) {
    translate([-len / 2, 0]) square([len, bar_t]);
    for (s = [-1, 1]) translate([s * spacing / 2 - post / 2, 0]) square([post, bar_t + reach]);
  }
}

module bar_handle() {
  difference() {
    linear_extrude(height = bar_w) bar_profile();
    // into the leg ends from the door side
    for (s = [-1, 1])
      translate([s * spacing / 2, bar_t + reach, bar_w / 2]) rotate([90, 0, 0]) screw_hole(screw, depth_bar, hole);
  }
}

module knob() {
  rb = post / 2;                                   // stem at the door
  stem = 3;
  ch = 1.5;                                        // chamfer at the top edge
  rk = min(knob_d / 2, rb + knob_h - stem - ch - 1);
  $fn = p2f_fn(knob_d);
  difference() {
    rotate_extrude() polygon([[0, 0], [rb, 0], [rb, stem], [rk, stem + rk - rb], [rk, knob_h - ch], [rk - ch, knob_h], [0, knob_h]]);
    screw_hole(screw, depth_knob, hole);
    if (flutes > 0)
      for (i = [0 : flutes - 1])
        rotate(i * 360 / flutes) translate([rk + 0.6, 0, stem + rk - rb + 1]) cylinder(r = 1.6, h = knob_h, $fn = 16);
  }
}

if (style == "bar") bar_handle();
else knob();

// @i18n en
//   style => Style
//   spacing => Hole spacing
//   overhang => Overhang
//   reach => Grip height
//   bar_t => Bar thickness
//   bar_w => Bar width
//   knob_d => Knob diameter
//   knob_h => Knob height
//   flutes => Grip flutes
//   screw => Screw
//   hole => Screw hole
//   hole_depth => Hole depth

// @i18n de
//   Handle => Griff
//   Bar handle => Bügelgriff
//   Knob => Knauf
//   Screw => Schraube
//   style => Art
//   spacing => Lochabstand
//   overhang => Überstand
//   reach => Griffhöhe
//   bar_t => Bügelstärke
//   bar_w => Bügelbreite
//   knob_d => Knaufdurchmesser
//   knob_h => Knaufhöhe
//   flutes => Griffrillen
//   screw => Schraube
//   hole => Schraubloch
//   hole_depth => Lochtiefe
//   Kind of handle => Art des Griffs
//   Distance between the two screws (mm) => Abstand der beiden Schrauben (mm)
//   How far the bar reaches past the screws (mm) => Wie weit der Bügel über die Schrauben hinausragt (mm)
//   Room for the fingers behind the bar (mm) => Platz für die Finger hinter dem Bügel (mm)
//   Thickness of the bar (mm) => Stärke des Bügels (mm)
//   Width of the bar (mm) => Breite des Bügels (mm)
//   Knob diameter (mm) => Durchmesser des Knaufs (mm)
//   Knob height (mm) => Höhe des Knaufs (mm)
//   Grooves around the knob for grip (0 = smooth) => Rillen am Knauf für besseren Halt (0 = glatt)
//   Screw size => Schraubengröße
//   What the screw goes into => Worin die Schraube hält
//   Depth of the screw hole (mm) => Tiefe des Schraublochs (mm)
//   Plastic (the screw cuts its thread) => Kunststoff (Schraube schneidet ihr Gewinde)
//   Heat-set insert => Einschmelzmutter
//   Measure from the centre of one screw hole to the centre of the other. Common sizes are multiples of 32 mm. => Miss von der Mitte des einen Schraubenlochs zur Mitte des anderen. Übliche Maße sind Vielfache von 32 mm.
