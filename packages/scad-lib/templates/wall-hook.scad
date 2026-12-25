// Partailor template: wall hook for jackets, bags, towels or tools.
// Prints lying on its side, so the layers follow the hook's curve and carry the load.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=40% pattern=gyroid support=off brim=auto
// @filename reach:mm width:mm

/* [Hook] */
// @measure Measure how thick the thing to hang is where it rests on the hook.
// Free space between wall plate and tip, for what hangs on it (mm)
reach = 25; // [8:1:80]
// Height of the upturned tip (mm)
tip = 15; // [0:1:50]
// Hook width (mm; grows if the screw needs more room)
width = 15; // [8:1:50]
// Material thickness (mm)
thickness = 5; // [3:0.5:12]

/* [Mounting] */
// Height of the wall plate (mm; grows if the screws need more room)
plate_h = 50; // [25:1:150]
// Number of screws
screws = 2; // [1:1:4]
// Screw for the wall
screw = "wood4"; // [wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood5:Wood screw 5 mm]

/* [Hidden] */
t = thickness;
hd = 2 * screw_hole_d(screw) + 1;           // room for a countersunk head
w = max(width, hd);
// screws sit above the tip (so a screwdriver reaches them), 12 mm apart at least
n_screws = max(1, round(screws));
y_low = t + tip + 8;
plate = max(plate_h, y_low + 7 + (n_screws - 1) * 12);
y_top = plate - 7;
screw_ys = [for (i = [0 : n_screws - 1]) n_screws == 1 ? y_top : y_low + i * (y_top - y_low) / (n_screws - 1)];

// side view: x = away from the wall, y = up
module profile() {
  square([t, plate]);
  square([t + reach + t, t]);
  translate([t + reach, 0]) square([t, t + tip]);
}

difference() {
  linear_extrude(w) offset(r = -t * 0.8) offset(delta = t * 0.8) profile();
  for (y = screw_ys)
    translate([0, y, w / 2]) rotate([0, 90, 0]) screw_hole(screw, t, head = "countersunk");
}

// @i18n en
//   reach => Hook depth
//   tip => Tip height
//   width => Width
//   thickness => Thickness
//   plate_h => Plate height
//   screws => Screws
//   screw => Screw

// @i18n de
//   Hook => Haken
//   Mounting => Befestigung
//   reach => Hakentiefe
//   tip => Spitzenhöhe
//   width => Breite
//   thickness => Materialstärke
//   plate_h => Plattenhöhe
//   screws => Schrauben
//   screw => Schraube
//   Free space between wall plate and tip, for what hangs on it (mm) => Freiraum zwischen Wandplatte und Spitze für das, was daran hängt (mm)
//   Height of the upturned tip (mm) => Höhe der hochgebogenen Spitze (mm)
//   Hook width (mm; grows if the screw needs more room) => Breite des Hakens (mm; wächst, wenn die Schraube mehr Platz braucht)
//   Material thickness (mm) => Materialstärke (mm)
//   Height of the wall plate (mm; grows if the screws need more room) => Höhe der Wandplatte (mm; wächst, wenn die Schrauben mehr Platz brauchen)
//   Number of screws => Anzahl Schrauben
//   Screw for the wall => Schraube für die Wand
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure how thick the thing to hang is where it rests on the hook. => Miss, wie dick das Aufzuhängende dort ist, wo es auf dem Haken liegt.
