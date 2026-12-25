// Partailor template: wall rack for screwdrivers, pliers, brushes or pens.
// The tools hang through a row of holes in the shelf. Prints as mounted: shelf on the bed, back plate upright.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=25% pattern=gyroid support=off brim=auto
// @filename tool_d:mm count

/* [Tools] */
// @measure Measure each tool at its thickest point below the grip; the holes take the largest.
// Measured shaft diameter of the thickest tool (mm)
tool_d = 8; // [2:0.5:40]
// How the shaft sits in its hole
tool_fit = "loose"; // [loose:Loose, slide:Slides]
// Number of holes
count = 6; // [1:1:20]
// Distance between hole centres (mm; grows if the tools need more room)
pitch = 20; // [5:1:80]

/* [Rack] */
// Shelf thickness (mm)
shelf_t = 6; // [3:0.5:15]
// Material in front of and behind each hole (mm)
edge = 6; // [3:0.5:20]
// Height of the back plate (mm)
back_h = 30; // [15:1:80]
// Back plate thickness (mm)
back_t = 4; // [2.4:0.2:8]
// Triangular braces at both ends
braces = true;
// Screw for the wall
screw = "wood4"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood5:Wood screw 5 mm]

/* [Hidden] */
hole_d = fit_hole_d(tool_d, tool_fit);
p = max(pitch, hole_d + 3);          // at least 3 mm between neighbouring holes
rack_len = count * p;
depth = hole_d + 2 * edge;
brace_t = 3;
screw_xs = count >= 3 ? [rack_len / 4, 3 * rack_len / 4] : [rack_len / 2];
screw_z = shelf_t + (back_h - shelf_t) / 2;

// wall side at the back (+Y), so the front of the part faces the viewer
mirror([0, 1, 0]) difference() {
  union() {
    cube([rack_len, back_t + depth, shelf_t]);
    cube([rack_len, back_t, back_h]);
    if (braces)
      for (x = [0, rack_len - brace_t])
        translate([x, 0, 0]) rotate([90, 0, 90]) linear_extrude(brace_t)
          polygon([[back_t, shelf_t], [back_t + depth * 0.7, shelf_t], [back_t, shelf_t + (back_h - shelf_t) * 0.8]]);
  }
  for (i = [0 : count - 1])
    translate([p / 2 + i * p, back_t + depth / 2, 0]) fit_hole(tool_d, shelf_t, tool_fit);
  for (x = screw_xs)
    translate([x, 0, screw_z]) rotate([-90, 0, 0]) screw_hole(screw, back_t, head = "countersunk");
}

// @i18n en
//   tool_d => Shank diameter
//   tool_fit => Fit
//   count => Number of holes
//   pitch => Hole spacing
//   shelf_t => Shelf thickness
//   edge => Rim
//   back_h => Back height
//   back_t => Back thickness
//   screw => Screw
//   braces => Braces

// @i18n de
//   Tools => Werkzeug
//   Rack => Halter
//   tool_d => Schaftdurchmesser
//   tool_fit => Passung
//   count => Anzahl Löcher
//   pitch => Lochabstand
//   shelf_t => Bodenstärke
//   edge => Rand
//   back_h => Rückwandhöhe
//   back_t => Rückwandstärke
//   braces => Stützen
//   screw => Schraube
//   Measured shaft diameter of the thickest tool (mm) => Gemessener Schaftdurchmesser des dicksten Werkzeugs (mm)
//   How the shaft sits in its hole => Wie der Schaft im Loch sitzt
//   Number of holes => Anzahl Löcher
//   Distance between hole centres (mm; grows if the tools need more room) => Abstand von Lochmitte zu Lochmitte (mm; wächst, wenn die Werkzeuge mehr Platz brauchen)
//   Shelf thickness (mm) => Stärke des Bodens (mm)
//   Material in front of and behind each hole (mm) => Material vor und hinter jedem Loch (mm)
//   Height of the back plate (mm) => Höhe der Rückwand (mm)
//   Back plate thickness (mm) => Stärke der Rückwand (mm)
//   Triangular braces at both ends => Dreiecksstützen an beiden Enden
//   Loose => Locker
//   Slides => Gleitend
//   Screw for the wall => Schraube für die Wand
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure each tool at its thickest point below the grip; the holes take the largest. => Miss jedes Werkzeug an der dicksten Stelle unterhalb des Griffs; die Löcher richten sich nach dem größten.
