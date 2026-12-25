// Partailor template: wall holder for a broom, tool handle or rod.
// The rod clicks in from the front; two countersunk screws hold the back plate on the wall.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=30% pattern=gyroid support=off brim=auto
// @filename rod_d:mm rod_fit

/* [Rod] */
// @measure Measure the rod's outside diameter with the caliper at two angles and take the larger value.
// Measured rod diameter (mm)
rod_d = 24.2; // [5:0.1:60]
// How the rod sits in the clamp
rod_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// Front opening as a share of the diameter (%)
opening = 70; // [40:5:90]

/* [Holder] */
// Holder height along the rod (mm; grows if the screw needs more room)
thickness = 18; // [8:1:40]
// Wall around the rod (mm)
wall = 4; // [2:0.2:8]
// Back plate thickness (mm)
plate = 5; // [3:0.5:10]
// Width of the back plate beside the ring (mm, each side; grows if the screw needs more room)
ear = 15; // [10:1:40]
// Screw for the wall
screw = "wood4"; // [wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood5:Wood screw 5 mm]

/* [Hidden] */
hole_d = fit_hole_d(rod_d, rod_fit);
r_out = hole_d / 2 + wall;
cy = plate + hole_d / 2;
hd = 2 * screw_hole_d(screw) + 1;           // room for a countersunk head
th = max(thickness, hd);
ear_w = max(ear, hd);
plate_w = 2 * (r_out + ear_w);

// wall side at the back (+Y), so the front of the part faces the viewer
mirror([0, 1, 0]) difference() {
  union() {
    translate([-plate_w / 2, 0, 0]) cube([plate_w, plate, th]);
    translate([0, cy, 0]) cylinder(r = r_out, h = th, $fn = p2f_fn(2 * r_out));
  }
  translate([0, cy, 0]) fit_hole(rod_d, th, rod_fit);
  translate([-hole_d * opening / 200, cy + hole_d * 0.25, -1]) cube([hole_d * opening / 100, r_out + 1, th + 2]);
  for (s = [-1, 1])
    translate([s * (r_out + ear_w / 2), 0, th / 2]) rotate([-90, 0, 0])
      screw_hole(screw, plate, head = "countersunk");
}

// @i18n en
//   rod_d => Rod diameter
//   rod_fit => Fit
//   opening => Opening
//   thickness => Height
//   wall => Wall thickness
//   plate => Back plate
//   ear => Tab width
//   screw => Screw

// @i18n de
//   Rod => Stange
//   Holder => Halter
//   rod_d => Stangendurchmesser
//   rod_fit => Passung
//   opening => Öffnung
//   thickness => Höhe
//   wall => Wandstärke
//   plate => Rückplatte
//   ear => Laschenbreite
//   screw => Schraube
//   Measured rod diameter (mm) => Gemessener Durchmesser der Stange (mm)
//   How the rod sits in the clamp => Wie die Stange in der Klemme sitzt
//   Front opening as a share of the diameter (%) => Öffnung vorne als Anteil des Durchmessers (%)
//   Holder height along the rod (mm; grows if the screw needs more room) => Höhe des Halters entlang der Stange (mm; wächst, wenn die Schraube mehr Platz braucht)
//   Wall around the rod (mm) => Wand um die Stange (mm)
//   Back plate thickness (mm) => Stärke der Rückplatte (mm)
//   Width of the back plate beside the ring (mm, each side; grows if the screw needs more room) => Breite der Rückplatte neben dem Ring (mm, je Seite; wächst, wenn die Schraube mehr Platz braucht)
//   Screw for the wall => Schraube für die Wand
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Screw size => Schraubengröße
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure the rod's outside diameter with the caliper at two angles and take the larger value. => Miss den Außendurchmesser der Stange mit dem Messschieber in zwei Richtungen und nimm den größeren Wert.
