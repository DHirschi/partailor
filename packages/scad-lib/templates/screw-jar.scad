// Partailor template: jar with a screw-on lid.
// A rounded single-start thread (a circle that winds up the neck, as on preserving jars): it prints without
// supports, and the lid's thread is the neck's thread grown by the clearance of the chosen fit.
// Jar and lid print next to each other, the lid upside down.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename inner_d:mm inner_h:mm

/* [Jar] */
// Inside diameter (mm)
inner_d = 50; // [15:1:120]
// Inside height (mm)
inner_h = 50; // [10:1:150]
// Wall thickness (mm)
wall = 2.4; // [1.6:0.2:5]
// Floor thickness (mm)
floor_t = 1.6; // [0.8:0.2:4]

/* [Thread] */
// Height of one turn (mm)
pitch = 4; // [2.5:0.5:8]
// Thread depth (mm)
depth = 1.2; // [0.6:0.1:2]
// Thread length on the neck (mm)
thread_h = 8; // [4:1:20]
// How the lid turns on the thread
thread_fit = "slide"; // [slide:Slides, loose:Loose]

/* [Lid] */
// Thickness of the lid top (mm)
lid_t = 2; // [1.2:0.2:5]
// Wall around the thread (mm)
lid_wall = 2; // [1.2:0.2:5]
// Grip ribs around the lid (0 = smooth)
ribs = 24; // [0:2:60]

/* [Hidden] */
// Thread flanks stay printable without supports (at most about 50° from vertical).
e = min(depth, 0.38 * pitch) / 2;          // the thread circle sits this far off the axis
c = p2f_thread_gap(thread_fit) / 2;        // clearance all around the thread (from the thread test)
body_r = inner_d / 2 + wall;
rm = body_r - e;                           // thread circle: reaches body_r on one side
core_r = rm - e;
neck_r = min(inner_d / 2, core_r - 1.2);   // keeps at least 1.2 mm of wall in the neck
th = min(thread_h, 0.6 * inner_h);
body_h = floor_t + inner_h;
neck_z = body_h - th;
lid_depth = th + 0.5;                      // the jar's rim stays clear of the lid top
lid_h = lid_depth + lid_t;
lid_r = rm + e + c + lid_wall;
$fn = p2f_fn(2 * lid_r);

// The thread from z0 to z0 + h. Its turn depends on the height only, so the neck and the lid's thread
// match wherever they are cut off.
module helix(r, z0, h) {
  n = min($fn, 96); // corners of the circle, and layers per turn
  translate([0, 0, z0]) intersection() {
    // Each layer turns by exactly one corner, so corners end up above corners: a smooth surface, no slivers.
    linear_extrude(height = ceil(h / pitch * n) * pitch / n, twist = -360 / n * ceil(h / pitch * n), slices = ceil(h / pitch * n), convexity = 4)
      rotate(360 * z0 / pitch) translate([e, 0]) circle(r = r, $fn = n);
    cylinder(r = 2 * r, h = h, $fn = 12);
  }
}

module jar() {
  difference() {
    union() {
      cylinder(r = body_r, h = neck_z);
      helix(rm, neck_z, th);
    }
    translate([0, 0, floor_t]) cylinder(r = inner_d / 2, h = neck_z - floor_t - (inner_d / 2 - neck_r));
    // 45° from the jar's inside to the narrower neck, no overhang
    translate([0, 0, neck_z - (inner_d / 2 - neck_r) - 0.01])
      cylinder(r1 = inner_d / 2, r2 = neck_r, h = inner_d / 2 - neck_r + 0.02);
    translate([0, 0, floor_t]) cylinder(r = neck_r, h = body_h);
  }
}

// The lid as it sits on the jar (opening down, bottom at z = neck_z).
module lid() {
  translate([0, 0, neck_z]) difference() {
    union() {
      cylinder(r = lid_r, h = lid_h);
      if (ribs > 0)
        for (i = [0 : ribs - 1]) rotate(i * 360 / ribs) translate([lid_r, 0, 0]) cylinder(r = 0.8, h = lid_h, $fn = 12);
    }
    translate([0, 0, -neck_z]) helix(rm + c, neck_z - 0.01, lid_depth + 0.01);
  }
}

jar();
translate([2 * body_r + lid_r + 12, 0, neck_z + lid_h]) rotate([180, 0, 0]) lid();

// @i18n en
//   inner_d => Inside diameter
//   inner_h => Inside height
//   wall => Wall thickness
//   floor_t => Floor thickness
//   pitch => Pitch
//   depth => Thread depth
//   thread_h => Thread length
//   thread_fit => Fit
//   lid_t => Lid thickness
//   lid_wall => Lid wall
//   ribs => Grip ribs

// @i18n de
//   Jar => Dose
//   Thread => Gewinde
//   Lid => Deckel
//   inner_d => Innendurchmesser
//   inner_h => Innenhöhe
//   wall => Wandstärke
//   floor_t => Bodenstärke
//   pitch => Steigung
//   depth => Gewindetiefe
//   thread_h => Gewindelänge
//   thread_fit => Passung
//   lid_t => Deckelstärke
//   lid_wall => Deckelwand
//   ribs => Griffrippen
//   Inside diameter (mm) => Innendurchmesser (mm)
//   Inside height (mm) => Innenhöhe (mm)
//   Wall thickness (mm) => Wandstärke (mm)
//   Floor thickness (mm) => Bodenstärke (mm)
//   Height of one turn (mm) => Höhe einer Umdrehung (mm)
//   Thread depth (mm) => Gewindetiefe (mm)
//   Thread length on the neck (mm) => Gewindelänge am Hals (mm)
//   How the lid turns on the thread => Wie leicht sich der Deckel dreht
//   Thickness of the lid top (mm) => Stärke der Deckelplatte (mm)
//   Wall around the thread (mm) => Wand um das Gewinde (mm)
//   Grip ribs around the lid (0 = smooth) => Griffrippen am Deckel (0 = glatt)
//   Slides => Gleitend
//   Loose => Locker
