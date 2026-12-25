// Partailor template: clip for one or more cables, screwed or glued on.
// The cables click in from the front. Prints standing on its side.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename cable_d:mm cable_fit

/* [Cables] */
// @measure Measure the cable with the caliper without squeezing it. For flat cables, use the narrow side.
// Measured cable diameter (mm)
cable_d = 6; // [2:0.1:20]
// Number of cables side by side
count = 2; // [1:1:8]
// How the cable sits in the clip
cable_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// Front opening as a share of the diameter (%)
opening = 70; // [40:5:90]

/* [Clip] */
// Clip width along the cables (mm; grows if the screw needs more room)
width = 10; // [5:1:40]
// Wall around each cable (mm)
wall = 1.8; // [1.2:0.2:4]
// Base thickness (mm)
base = 2.4; // [1.6:0.2:6]
// Mounting
mount = "screw"; // [screw:Screw at both ends, adhesive:Adhesive pad (flat base)]
// @show mount == "screw"
// Screw size
screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, M3:M3, M4:M4]

/* [Hidden] */
hole_d = fit_hole_d(cable_d, cable_fit);
r_out = hole_d / 2 + wall;
pitch = 2 * r_out - wall;          // neighbouring rings share a wall
hd = 2 * screw_hole_d(screw) + 1;           // room for a countersunk head
w = mount == "screw" ? max(width, hd) : width;
row_w = (count - 1) * pitch + 2 * r_out;
tab = mount == "screw" ? screw_hole_d(screw) + 2 * 2.4 + 2 : 2;
base_w = row_w + 2 * tab;
cy = base + hole_d / 2;
x0 = -row_w / 2 + r_out;

// wall side at the back (+Y), so the front of the part faces the viewer
mirror([0, 1, 0]) difference() {
  union() {
    translate([-base_w / 2, 0, 0]) cube([base_w, base, w]);
    for (i = [0 : count - 1]) translate([x0 + i * pitch, cy, 0]) cylinder(r = r_out, h = w, $fn = p2f_fn(2 * r_out));
  }
  for (i = [0 : count - 1]) {
    translate([x0 + i * pitch, cy, 0]) fit_hole(cable_d, w, cable_fit);
    translate([x0 + i * pitch - hole_d * opening / 200, cy + hole_d * 0.2, -1]) cube([hole_d * opening / 100, r_out + 1, w + 2]);
  }
  if (mount == "screw")
    for (s = [-1, 1])
      translate([s * (base_w / 2 - tab / 2), 0, w / 2]) rotate([-90, 0, 0])
        screw_hole(screw, base, head = "countersunk");
}

// @i18n en
//   cable_d => Cable diameter
//   count => Number of cables
//   cable_fit => Fit
//   opening => Opening
//   width => Width
//   wall => Wall thickness
//   base => Base thickness
//   mount => Mounting
//   screw => Screw

// @i18n de
//   Cables => Kabel
//   Clip => Clip
//   cable_d => Kabeldurchmesser
//   count => Anzahl
//   cable_fit => Passung
//   opening => Öffnung
//   width => Breite
//   wall => Wandstärke
//   base => Bodenstärke
//   mount => Befestigung
//   screw => Schraube
//   Measured cable diameter (mm) => Gemessener Durchmesser des Kabels (mm)
//   Number of cables side by side => Anzahl Kabel nebeneinander
//   How the cable sits in the clip => Wie das Kabel im Clip sitzt
//   Front opening as a share of the diameter (%) => Öffnung vorne als Anteil des Durchmessers (%)
//   Clip width along the cables (mm; grows if the screw needs more room) => Breite des Clips entlang der Kabel (mm; wächst, wenn die Schraube mehr Platz braucht)
//   Wall around each cable (mm) => Wand um jedes Kabel (mm)
//   Base thickness (mm) => Stärke des Bodens (mm)
//   Mounting => Befestigung
//   Screw at both ends => Schraube an beiden Enden
//   Adhesive pad (flat base) => Klebepad (flacher Boden)
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Screw size => Schraubengröße
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure the cable with the caliper without squeezing it. For flat cables, use the narrow side. => Miss das Kabel mit dem Messschieber, ohne es zusammenzudrücken. Bei Flachkabeln die schmale Seite.
