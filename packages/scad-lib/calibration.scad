// SPDX-License-Identifier: MIT
// Partailor calibration piece. Part of the Partailor OpenSCAD library (MIT licence, see LICENSE).
//
// A plate with numbered holes. Hole i has diameter nominal + clearances[i-1].
//   kind = "printed":  a printed peg (exactly `nominal`) is tried in every hole
//   kind = "external": a real object of diameter `nominal` (drill bit shank,
//                      steel pin) is tried in every hole
//   kind = "thread":   a printed bolt of outside diameter `nominal` and numbered nuts; nut i
//                      has the thread of the bolt grown by clearances[i-1] (on the diameter)
//   kind = "holes":    one row per screw size (hole_rows: table diameters); hole j of a row is
//                      clearances[j-1] larger. Rows are numbered on the left, holes along the top.
//                      For heat-set inserts and screws (see screw_hole in partailor.scad).
// The Partailor app sets these values with -D; on its own the plate uses the steps below.
// This file has no profile dependency, because it measures raw printer behaviour.
// How to turn the result into a profile: see README.md.

/* [Calibration] */
// What goes into the holes: a printed peg (on the plate) or a real object such as a drill bit shank
kind = "printed"; // [printed, external, thread, holes]
// Nominal diameter of the peg or reference object (mm; for a real object, measure it with calipers)
nominal = 8; // [3:0.01:20]
columns = 6; // [2:1:12]
plate_thickness = 5; // [3:0.5:10]
peg_length = 14; // [8:1:30]

// Hole test: table diameter of each row (mm), e.g. 4.0 for M3 heat-set inserts
hole_rows = [4.0, 2.6];
// A strip with the Partailor mark along the front edge of the plate
brand = true;

/* [Hidden] */
// Extra diameter of each hole, in order (mm). Holes print undersize, so the external test starts below nominal.
clearances = kind == "external"
  ? [-0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6]
  : kind == "holes"
    ? [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5]
  : kind == "thread"
    ? [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8]
    : [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7];
eps = 0.01;
chamfer = 0.4;        // removes elephant's foot at the bed and eases entry at the top
digit_h = 5;
digit_w = 3;
stroke = 0.8;
engrave = 0.6;
cell_w = max(nominal + 7, 2 * digit_w + 9);
cell_h = nominal + 6 + digit_h + 2;
rows = ceil(len(clearances) / columns);
margin = 4;
plate = [columns * cell_w + 2 * margin - 6, rows * cell_h + 2 * margin - 4, plate_thickness];

function fn(d) = max(48, ceil(PI * d / 0.3));
function circ(d, n) = d / cos(180 / n); // polygon flats keep the full diameter

// Hole of diameter d with 45° chamfers at both ends.
module test_hole(d, h) {
  n = fn(d);
  translate([0, 0, -eps]) cylinder(d = circ(d, n), h = h + 2 * eps, $fn = n);
  translate([0, 0, -eps]) cylinder(d1 = circ(d + 2 * chamfer, n), d2 = circ(d, n), h = chamfer + eps, $fn = n);
  translate([0, 0, h - chamfer]) cylinder(d1 = circ(d, n), d2 = circ(d + 2 * chamfer, n), h = chamfer + eps, $fn = n);
}

// ---- 7-segment digits (no fonts needed) --------------------------------------
SEGMENTS = [ // a b c d e f g
  [1,1,1,1,1,1,0], [0,1,1,0,0,0,0], [1,1,0,1,1,0,1], [1,1,1,1,0,0,1], [0,1,1,0,0,1,1],
  [1,0,1,1,0,1,1], [1,0,1,1,1,1,1], [1,1,1,0,0,0,0], [1,1,1,1,1,1,1], [1,1,1,1,0,1,1],
];

module segment(i) {
  w = digit_w; h = digit_h; s = stroke; m = h / 2;
  pos = [
    [0, h - s, w, s], [w - s, m, s, m], [w - s, 0, s, m], [0, 0, w, s],
    [0, 0, s, m], [0, m, s, m], [0, m - s / 2, w, s],
  ][i];
  translate([pos[0], pos[1]]) square([pos[2], pos[3]]);
}

module digit(n) {
  for (i = [0:6]) if (SEGMENTS[n][i] == 1) segment(i);
}

module number(n) {
  digits = n >= 10 ? [floor(n / 10), n % 10] : [n];
  total = len(digits) * digit_w + (len(digits) - 1) * 1.2;
  translate([-total / 2, 0])
    for (k = [0:len(digits) - 1]) translate([k * (digit_w + 1.2), 0]) digit(digits[k]);
}

// ---- Parts --------------------------------------------------------------------------
function cell_center(i) = [
  margin - 3 + (i % columns + 0.5) * cell_w,
  margin - 2 + (rows - 1 - floor(i / columns)) * cell_h + (nominal + 6) / 2,
];

module plate() {
  difference() {
    cube(plate);
    for (i = [0:len(clearances) - 1]) {
      c = cell_center(i);
      translate([c[0], c[1], 0]) test_hole(nominal + clearances[i], plate_thickness);
      translate([c[0], c[1] + nominal / 2 + 2, plate_thickness - engrave])
        linear_extrude(engrave + eps) number(i + 1);
    }
    // Orientation mark: the corner next to hole 1 is chamfered.
    translate([0, 0, -eps]) linear_extrude(plate_thickness + 2 * eps)
      polygon([[-eps, plate[1] - 5], [5, plate[1] + eps], [-eps, plate[1] + eps]]);
  }
}

// Peg of exactly `nominal`, chamfered at both ends; insert the top end first.
module peg() {
  n = fn(nominal);
  d = circ(nominal, n);
  dc = circ(nominal - 2 * chamfer, n);
  cylinder(d1 = dc, d2 = d, h = chamfer, $fn = n);
  translate([0, 0, chamfer]) cylinder(d = d, h = peg_length - 2 * chamfer, $fn = n);
  translate([0, 0, peg_length - chamfer]) cylinder(d1 = d, d2 = dc, h = chamfer, $fn = n);
}

// ---- Thread test ----------------------------------------------------------------------
// The same rounded thread as the screw-top jar template: a circle winding up, printable without supports.
pitch = 3;
t_e = min(1.2, 0.38 * pitch) / 2;      // the thread circle sits this far off the axis
t_rm = nominal / 2 - t_e;              // thread circle of the bolt: reaches nominal / 2 on one side
nut_h = 8;
nut_af = nominal + 8;                  // nut across flats
flange_h = 3;
bolt_len = nut_h + 6;

module helix(r, z0, h) {
  translate([0, 0, z0])
    linear_extrude(height = h, twist = -360 * h / pitch, slices = max(8, ceil(h / pitch * 36)), convexity = 4)
      rotate(360 * z0 / pitch) translate([t_e, 0]) circle(r = r, $fn = 72);
}

module bolt() {
  cylinder(d = nominal + 8, h = flange_h, $fn = 6);
  intersection() {
    helix(t_rm, flange_h - eps, bolt_len + eps);
    // 45° lead-in at the tip
    cylinder(r1 = nominal / 2 + flange_h + bolt_len - 1.5, r2 = nominal / 2 - 1.5, h = flange_h + bolt_len, $fn = 72);
    cylinder(r = nominal, h = flange_h + bolt_len);
  }
}

module nut(i) {
  c = clearances[i] / 2;               // all around
  apothem = nut_af / 2;
  difference() {
    cylinder(r = apothem / cos(30), h = nut_h, $fn = 6);
    helix(t_rm + c, -eps, nut_h + 2 * eps);
    // lead-in on both sides
    for (z = [0, nut_h]) translate([0, 0, z])
      cylinder(r1 = nominal / 2 + c + 0.8, r2 = nominal / 2 + c - 1.6, h = 2.4, center = true, $fn = 72);
    // number on one flat
    rotate(30) translate([apothem - engrave, 0, (nut_h - digit_h) / 2]) rotate([90, 0, 90]) linear_extrude(engrave + eps) number(i + 1);
  }
}

module thread_test() {
  step = nut_af / cos(30) + 4;
  bolt();
  for (i = [0:len(clearances) - 1])
    translate([step * (1 + floor(i / 2)), (i % 2 - 0.5) * (nut_af + 4), 0]) nut(i);
}

// ---- Screw hole test ------------------------------------------------------------------------
h_max = max(hole_rows) + clearances[len(clearances) - 1];
h_cell = max(h_max + 5, digit_w + 5);             // hole pitch along a row
h_row = h_max + digit_h + 7;                       // row pitch
h_left = 2 * digit_w + 8;                          // room for the row number
h_plate = [h_left + len(clearances) * h_cell + 2, len(hole_rows) * h_row + 3, plate_thickness];

// Centre and diameter of hole j (0-based) in row r (0-based; row 1 at the back).
function hole_center(r, j) = [h_left + (j + 0.5) * h_cell, h_plate[1] - 1.5 - (r + 1) * h_row + (h_max + 5) / 2];
function hole_d(r, j) = hole_rows[r] + clearances[j];

module hole_plate() {
  n_rows = len(hole_rows);
  difference() {
    cube(h_plate);
    for (r = [0:n_rows - 1]) {
      cy = hole_center(r, 0)[1];
      translate([3 + digit_w, cy - digit_h / 2, plate_thickness - engrave]) linear_extrude(engrave + P_EPS) number(r + 1);
      for (j = [0:len(clearances) - 1]) {
        c = hole_center(r, j);
        translate([c[0], c[1], 0]) test_hole(hole_d(r, j), plate_thickness);
        if (r == 0) translate([c[0], c[1] + hole_rows[r] / 2 + 1.5, plate_thickness - engrave]) linear_extrude(engrave + P_EPS) number(j + 1);
      }
    }
    // Orientation mark: the corner next to row 1, hole 1 is chamfered.
    translate([0, 0, -P_EPS]) linear_extrude(plate_thickness + 2 * P_EPS)
      polygon([[-P_EPS, h_plate[1] - 5], [5, h_plate[1] + P_EPS], [-P_EPS, h_plate[1] + P_EPS]]);
  }
}
P_EPS = 0.01;

// ---- Mark ------------------------------------------------------------------------------------
// The app icon (a "P" whose bowl holds a peg with clearance around it) and the name in strokes, no fonts needed.
B_STRIP = 11;          // depth of the strip in front of the plate
B_TEXT_H = 5;          // letter height
B_STROKE = 0.9;

module logo_mark(h) {
  k = h / 26;          // the icon's P is 26 units tall
  scale(k) translate([-5, -3]) difference() {
    union() {
      translate([5, 3]) square([7, 26]);
      translate([17.5, 19.5]) circle(r = 9.5, $fn = 64);
      translate([5, 10]) square([12.5, 19]);
    }
    translate([17.5, 19.5]) difference() { circle(r = 6.2, $fn = 64); circle(r = 4, $fn = 48); }
  }
}

// Letters on a 4 × 6 grid as polylines.
B_LETTERS = [
  ["P", [[[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3]]]],
  ["A", [[[0,0],[2,6],[4,0]], [[0.7,2],[3.3,2]]]],
  ["R", [[[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3]], [[2,3],[4,0]]]],
  ["T", [[[0,6],[4,6]], [[2,6],[2,0]]]],
  ["I", [[[2,0],[2,6]]]],
  ["L", [[[0,6],[0,0],[4,0]]]],
  ["O", [[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]]]],
];
function b_letter(c) = [for (l = B_LETTERS) if (l[0] == c) l[1]][0];

module stroke_line(a, b, w) { hull() { translate(a) circle(d = w, $fn = 12); translate(b) circle(d = w, $fn = 12); } }

module word(txt, h, w) {
  k = h / 6;
  for (i = [0:len(txt) - 1]) translate([i * 5.6 * k, 0])
    for (pl = b_letter(txt[i])) for (j = [0:len(pl) - 2]) stroke_line(pl[j] * k, pl[j + 1] * k, w);
}

B_WORD = "PARTAILOR";
function word_w(h) = (len(B_WORD) * 5.6 - 1.6) * h / 6;

// The strip, `w` wide, attached in front of the plate (y < 0).
module brand_strip(w, t) {
  logo_h = B_STRIP - 3;
  full = logo_h * 18 / 26 + 3 + word_w(B_TEXT_H);
  s = min(1, (w - 8) / full);               // narrow plates shrink the mark
  translate([0, -B_STRIP, 0]) difference() {
    cube([w, B_STRIP + P_EPS, t]);
    translate([(w - full * s) / 2, 1.5, t - engrave]) linear_extrude(engrave + P_EPS) scale(s) {
      translate([0, (B_STRIP - 3 - logo_h) / 2]) logo_mark(logo_h);
      translate([logo_h * 18 / 26 + 3, (logo_h - B_TEXT_H) / 2]) word(B_WORD, B_TEXT_H, B_STROKE / s);
    }
  }
}

if (kind == "thread") thread_test();
else if (kind == "holes") { hole_plate(); if (brand) brand_strip(h_plate[0], plate_thickness); }
else { plate(); if (brand) brand_strip(plate[0], plate_thickness); }
if (kind == "printed")
  translate([plate[0] + nominal / 2 + 6, plate[1] / 2, 0]) peg();
