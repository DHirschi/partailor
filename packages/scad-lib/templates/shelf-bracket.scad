// Partailor template: shelf bracket with a diagonal brace.
// Screws go into the wall below the brace and from below into the shelf board.
// Prints lying on its side, so the layers follow the bracket's shape and carry the load.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=40% pattern=gyroid support=off brim=auto
// @filename arm:mm height:mm

/* [Bracket] */
// @measure Measure the depth of the shelf; the arm should reach about two thirds of it or more.
// Length of the arm under the shelf (mm)
arm = 100; // [40:1:200]
// Height along the wall (mm; a low bracket has room for one wall screw only)
height = 80; // [40:1:200]
// Bracket width (mm)
width = 20; // [10:1:50]
// Material thickness (mm)
thickness = 6; // [4:0.5:12]

/* [Mounting] */
// Screw for the wall
screw = "wood4"; // [wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood5:Wood screw 5 mm]
// Screw into the shelf board
shelf_screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm]

/* [Hidden] */
t = thickness;
// the brace meets the wall above the screws and the arm before the shelf screw
brace_y = height * 0.45;
brace_x = arm * 0.7;
wall_y = [height * 0.12 + 3, height * 0.3];
hd = 2 * screw_hole_d(screw) + 1;
// low brackets have room for one screw only
wall_ys = wall_y[1] - wall_y[0] >= hd ? wall_y : [(wall_y[0] + wall_y[1]) / 2];
shelf_x = (brace_x + t / 2 + arm) / 2;

// side view: x = away from the wall, y = up
module profile() {
  square([t, height]);
  translate([0, height - t]) square([arm, t]);
  hull() {
    translate([t / 2, brace_y]) circle(d = t, $fn = 32);
    translate([brace_x, height - t / 2]) circle(d = t, $fn = 32);
  }
}

difference() {
  linear_extrude(width) offset(r = -t) offset(delta = t) profile();
  for (y = wall_ys)
    translate([0, y, width / 2]) rotate([0, 90, 0]) screw_hole(screw, t, head = "countersunk");
  translate([shelf_x, height, width / 2]) rotate([90, 0, 0]) screw_hole(shelf_screw, t, head = "countersunk");
}

// @i18n en
//   arm => Arm length
//   height => Height
//   width => Width
//   thickness => Thickness
//   screw => Wall screw
//   shelf_screw => Shelf screw

// @i18n de
//   Bracket => Winkel
//   Mounting => Befestigung
//   arm => Armlänge
//   height => Höhe
//   width => Breite
//   thickness => Materialstärke
//   screw => Wandschraube
//   shelf_screw => Brettschraube
//   Length of the arm under the shelf (mm) => Länge des Arms unter dem Brett (mm)
//   Height along the wall (mm; a low bracket has room for one wall screw only) => Höhe an der Wand (mm; ein niedriger Winkel hat nur Platz für eine Wandschraube)
//   Bracket width (mm) => Breite des Winkels (mm)
//   Material thickness (mm) => Materialstärke (mm)
//   Screw into the shelf board => Schraube ins Regalbrett
//   Screw for the wall => Schraube für die Wand
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure the depth of the shelf; the arm should reach about two thirds of it or more. => Miss die Tiefe des Regalbretts; der Arm sollte mindestens etwa zwei Drittel davon erreichen.
