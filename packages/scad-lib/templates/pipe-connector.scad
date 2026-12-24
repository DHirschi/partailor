// Partailor template: connector for pipes or rods of a measured diameter: straight, elbow, tee or cross.
// All arms lie flat; the underside is flattened a little so the part sticks to the bed.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=30% pattern=gyroid support=off brim=auto
// @filename pipe_d:mm shape

/* [Pipe] */
// @measure Measure the pipe's outside diameter with the caliper at two angles and take the larger value.
// Measured outside diameter of the pipe or rod (mm)
pipe_d = 20; // [4:0.1:50]
// How the pipe sits in the connector
pipe_fit = "press"; // [loose:Loose, slide:Slides, press:Press fit]

/* [Connector] */
// Shape of the connector
shape = "tee"; // [straight:Straight, elbow:Elbow 90°, tee:Tee, cross:Cross]
// How deep each pipe goes in (mm)
socket = 20; // [8:1:60]
// Wall thickness around the pipe (mm)
wall = 3; // [1.6:0.2:8]
// Open passage between the arms, for cables or water
passage = true;

/* [Hidden] */
hole_d = fit_hole_d(pipe_d, pipe_fit);
r_out = hole_d / 2 + wall;
flat = wall / 2;                         // cut from the underside, never into the bore
cz = r_out - flat;                       // height of the arm axes
$fn = p2f_fn(2 * r_out);
// arm directions (degrees around z) per shape
dirs = shape == "straight" ? [0, 180] : shape == "elbow" ? [0, 90] : shape == "tee" ? [0, 90, 180] : [0, 90, 180, 270];
// where each socket starts, measured from the centre: a straight connector keeps a stop ring in the middle,
// the others leave the hub solid so the pipe ends don't meet
start = shape == "straight" ? 1.5 : r_out;
arm = start + socket;

module connector() {
  intersection() {
    difference() {
      union() {
        translate([0, 0, cz]) sphere(r = r_out);
        for (a = dirs) rotate([0, 0, a]) translate([0, 0, cz]) rotate([0, 90, 0]) cylinder(r = r_out, h = arm);
      }
      for (a = dirs) rotate([0, 0, a]) translate([start, 0, cz]) rotate([0, 90, 0]) fit_hole(pipe_d, socket + 1, pipe_fit);
      if (passage)
        for (a = dirs) rotate([0, 0, a]) translate([-0.01, 0, cz]) rotate([0, 90, 0]) cylinder(d = hole_d * 0.6, h = start + 1);
    }
    // flat underside on the bed
    translate([-arm - 1, -arm - 1, 0]) cube([2 * arm + 2, 2 * arm + 2, 2 * r_out]);
  }
}

connector();

// @i18n en
//   pipe_d => Pipe diameter
//   pipe_fit => Fit
//   shape => Shape
//   socket => Socket depth
//   wall => Wall thickness
//   passage => Passage

// @i18n de
//   Pipe => Rohr
//   Connector => Verbinder
//   pipe_d => Rohrdurchmesser
//   pipe_fit => Passung
//   shape => Form
//   socket => Stecktiefe
//   wall => Wandstärke
//   passage => Durchgang
//   Measured outside diameter of the pipe or rod (mm) => Gemessener Außendurchmesser von Rohr oder Stange (mm)
//   How the pipe sits in the connector => Wie das Rohr im Verbinder sitzt
//   Shape of the connector => Form des Verbinders
//   How deep each pipe goes in (mm) => Wie tief jedes Rohr hineingeht (mm)
//   Wall thickness around the pipe (mm) => Wandstärke um das Rohr (mm)
//   Open passage between the arms, for cables or water => Offener Durchgang zwischen den Armen, für Kabel oder Wasser
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Straight => Gerade
//   Elbow 90° => Winkel 90°
//   Tee => T-Stück
//   Cross => Kreuz
//   Measure the pipe's outside diameter with the caliper at two angles and take the larger value. => Miss den Außendurchmesser des Rohrs mit dem Messschieber in zwei Richtungen und nimm den größeren Wert.
