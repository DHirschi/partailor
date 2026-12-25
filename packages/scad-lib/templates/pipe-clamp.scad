// Partailor template: pipe clamp for wall mounting.
// The pipe clicks in from the front; two screws through the feet hold it on the wall.
// Prints standing on its side, so the ring is built from full circles and stays strong.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=30% pattern=gyroid support=off brim=auto
// @filename pipe_d:mm pipe_fit

/* [Pipe] */
// @measure Measure the pipe's outside diameter with the caliper at two angles and take the larger value.
// Measured pipe or rod diameter (mm)
pipe_d = 20; // [4:0.1:80]
// How the pipe sits in the ring
pipe_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// Opening at the front as a share of the diameter (%; 0 = closed ring, slide the pipe in)
opening = 75; // [0:5:95]

/* [Clamp] */
// Clamp width along the pipe (mm; grows if the screw needs more room)
width = 15; // [6:1:60]
// Ring wall thickness (mm)
wall = 3; // [1.6:0.2:8]
// Foot length beside the ring (mm; grows if the screw needs more room)
foot = 12; // [8:1:30]
// Foot / back plate thickness (mm)
plate = 4; // [2.4:0.2:10]
// Screw for the wall
screw = "wood4"; // [wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood5:Wood screw 5 mm, M4:M4, M5:M5]

/* [Hidden] */
hole_d = fit_hole_d(pipe_d, pipe_fit);
r_out = hole_d / 2 + wall;
cy = plate + hole_d / 2;          // pipe centre; the pipe rests on the back plate
hd = 2 * screw_hole_d(screw) + 1;           // room for a countersunk head
w = max(width, hd);
ft = max(foot, hd);
plate_w = 2 * (r_out + ft);

// wall side at the back (+Y), so the front of the part faces the viewer
mirror([0, 1, 0]) difference() {
  union() {
    translate([-plate_w / 2, 0, 0]) cube([plate_w, plate, w]);
    translate([0, cy, 0]) cylinder(r = r_out, h = w, $fn = p2f_fn(2 * r_out));
  }
  translate([0, cy, 0]) fit_hole(pipe_d, w, pipe_fit);
  // front opening, so the pipe clicks in
  if (opening > 0)
    translate([-hole_d * opening / 200, cy, -1]) cube([hole_d * opening / 100, r_out + 1, w + 2]);
  // screws go through the feet into the wall (y = 0), heads sink in from the front
  for (s = [-1, 1])
    translate([s * (r_out + ft / 2), 0, w / 2]) rotate([-90, 0, 0])
      screw_hole(screw, plate, head = "countersunk");
}

// @i18n en
//   pipe_d => Pipe diameter
//   pipe_fit => Fit
//   opening => Opening
//   width => Width
//   wall => Wall thickness
//   foot => Foot length
//   plate => Foot thickness
//   screw => Screw

// @i18n de
//   Pipe => Rohr
//   Clamp => Schelle
//   pipe_d => Rohrdurchmesser
//   pipe_fit => Passung
//   opening => Öffnung
//   width => Breite
//   wall => Wandstärke
//   foot => Fußlänge
//   plate => Fußstärke
//   screw => Schraube
//   Measured pipe or rod diameter (mm) => Gemessener Durchmesser von Rohr oder Stange (mm)
//   How the pipe sits in the ring => Wie das Rohr im Ring sitzt
//   Opening at the front as a share of the diameter (%; 0 = closed ring, slide the pipe in) => Öffnung vorne als Anteil des Durchmessers (%; 0 = geschlossener Ring, Rohr durchschieben)
//   Clamp width along the pipe (mm; grows if the screw needs more room) => Breite der Schelle entlang des Rohrs (mm; wächst, wenn die Schraube mehr Platz braucht)
//   Ring wall thickness (mm) => Wandstärke des Rings (mm)
//   Foot length beside the ring (mm; grows if the screw needs more room) => Länge der Füße neben dem Ring (mm; wächst, wenn die Schraube mehr Platz braucht)
//   Foot / back plate thickness (mm) => Stärke von Fuß und Rückplatte (mm)
//   Screw for the wall => Schraube für die Wand
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Screw size => Schraubengröße
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure the pipe's outside diameter with the caliper at two angles and take the larger value. => Miss den Außendurchmesser des Rohrs mit dem Messschieber in zwei Richtungen und nimm den größeren Wert.
