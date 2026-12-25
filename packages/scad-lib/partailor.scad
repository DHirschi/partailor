// SPDX-License-Identifier: MIT
// partailor.scad: fits instead of magic numbers.
// Part of the Partailor OpenSCAD library (MIT licence, see LICENSE). https://github.com/dhirschi/partailor
//
// Describe how parts should fit ("slide", "press", …). The clearance comes from
// the active printer/material profile (partailor_profile.scad), which the
// Partailor app writes from your calibration. In desktop OpenSCAD the default
// profile next to this file is used.
//
//   include <partailor.scad>
//
//   difference() {
//     cube([20, 20, 10]);
//     fit_hole(d = 8, h = 10, fit = "slide");             // around a real 8 mm rod
//     translate([0, 0, 0]) screw_hole("M3", h = 10, type = "insert");
//   }
//   fit_peg(d = 8, h = 12, fit = "press");                // printed peg for a printed hole
//
// fit:  "loose" (falls in/out), "slide" (moves freely, little play), "press" (holds without glue)
// mate: "external" = a bought/real object (rod, magnet, bearing, PCB)
//       "printed"  = another printed part; the clearance is split between both parts
//
// All cutters run from z = 0 to z = h (or are centred with center = true) and
// extend slightly beyond both ends so difference() leaves no skins.

// ---- Active profile ---------------------------------------------------------------
// Defines p2f_profile_name, p2f_calibrated, p2f_printed_{loose,slide,press},
// p2f_external_{loose,slide,press}, p2f_thread_{loose,slide,press}, p2f_hole_comp, p2f_hole_deltas and p2f_material. The app replaces this file.
include <partailor_profile.scad>

// ---- Fit code ------------------------------------------------------------------
// A fit code from the Partailor app ("PF1-…", Profile → fit code) overrides the profile, so a model uses your
// calibrated clearances wherever it is opened: give the model a Customizer text field `fit_code = "";` (empty =
// profile), or set p2f_code (openscad -D 'p2f_code="PF1-…"'). An invalid code (typo) falls back to the profile;
// p2f_code_status() says which values are used. p2f_fit_offset (mm, if set) shifts all clearances.
P2F_B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
P2F_MATERIALS = ["PLA", "PETG", "ABS/ASA", "TPU"];

function p2f_b32(c) =
  let(o = ord(c), u = o >= 97 && o <= 122 ? chr(o - 32) : c,
      v = u == "I" || u == "L" ? "1" : u == "O" ? "0" : u,
      i = search(v, P2F_B32))
  len(i) == 1 ? i[0] : undef;

// [material, [printed l/s/p, external l/s/p, thread l/s/p, hole compensation], calibrated], or undef if invalid.
function p2f_decode(code) =
  let(cs = [for (c = code) if (c != "-" && c != " ") c],
      d = [for (c = cs) p2f_b32(c)])
  len(d) != 27 || len([for (x = d) if (is_undef(x)) 1]) > 0 || d[0] != 22 || d[1] != 15 || d[2] != 1 ? undef
  : let(data = [for (i = [3:24]) d[i]],
        sum = [for (i = [0:21]) data[i] * (i + 1)] * [for (i = [0:21]) 1])
    sum % 1009 != d[25] * 32 + d[26] || data[0] > 3 ? undef
    : [P2F_MATERIALS[data[0]], [for (k = [0:9]) (data[1 + 2 * k] * 32 + data[2 + 2 * k] - 100) / 100], data[21] == 1];

function p2f_code_text() =
  !is_undef(fit_code) && is_string(fit_code) && fit_code != "" ? fit_code
  : !is_undef(p2f_code) && is_string(p2f_code) ? p2f_code : "";
function p2f_from_code() = let(c = p2f_code_text()) c == "" ? undef : p2f_decode(c);

// The clearances in use: printed loose/slide/press, external loose/slide/press, thread loose/slide/press, hole
// compensation; from the fit code if there is a valid one, else from the profile.
function p2f_values() =
  let(c = p2f_from_code(),
      t = is_undef(p2f_thread_slide),
      base = !is_undef(c) ? c[1]
        : [p2f_printed_loose, p2f_printed_slide, p2f_printed_press,
           p2f_external_loose, p2f_external_slide, p2f_external_press,
           t ? p2f_printed_loose : p2f_thread_loose, t ? p2f_printed_slide : p2f_thread_slide,
           t ? p2f_printed_press : p2f_thread_press, p2f_hole_comp],
      o = is_undef(p2f_fit_offset) ? 0 : p2f_fit_offset)
  [for (i = [0:9]) i < 9 ? base[i] + o : base[i]];

// Material of the print: from the fit code, else the profile.
function p2f_print_material() =
  let(c = p2f_from_code()) !is_undef(c) ? c[0] : is_undef(p2f_material) ? "PLA" : p2f_material;

// Says on the console whether a fit code is used.
module p2f_code_status() {
  c = p2f_code_text();
  if (c != "")
    echo(is_undef(p2f_decode(c))
      ? str("partailor: the fit code \"", c, "\" is not valid (check it for typos); using the starting values")
      : str("partailor: using fit code ", c));
}

// ---- Clearances -----------------------------------------------------------------
P2F_EPS = 0.01;

// The app renders with -D p2f_trace=true to learn which fits a part uses (for its test pieces).
p2f_trace = false;
function p2f_trace_fit(kind, size, fit, mate) =
  p2f_trace ? echo(str("P2F_FIT|", kind, "|", size, "|", fit, "|", mate)) 0 : 0;

// Total clearance (mm) for a fit, for the library's own use: not reported as a fit of the part.
function p2f_clearance(fit, mate) =
  assert(fit == "loose" || fit == "slide" || fit == "press",
         str("partailor: unknown fit \"", fit, "\" (use loose, slide or press)"))
  assert(mate == "external" || mate == "printed",
         str("partailor: unknown mate \"", mate, "\" (use external or printed)"))
  p2f_values()[(mate == "printed" ? 0 : 3) + (fit == "loose" ? 0 : fit == "slide" ? 1 : 2)];

// Total clearance (mm) for a fit.
function p2f_gap(fit = "slide", mate = "external") =
  let(g = p2f_clearance(fit, mate), _ = p2f_trace_fit("gap", [], fit, mate)) g;

// Clearance per side, e.g. between a lid edge and its groove wall.
function p2f_side(fit = "slide", mate = "printed") = p2f_gap(fit, mate) / 2;

// Total clearance between a printed thread and its printed counterpart (nut on bolt, lid on jar), on the
// diameter. Comes from the thread test; profiles without one use the printed fits.
function p2f_thread_gap(fit = "slide") =
  assert(fit == "loose" || fit == "slide" || fit == "press",
         str("partailor: unknown fit \"", fit, "\" (use loose, slide or press)"))
  let(_ = p2f_trace_fit("gap", [], fit, "thread"))
  p2f_values()[6 + (fit == "loose" ? 0 : fit == "slide" ? 1 : 2)];

// Modelled diameter of a hole that receives an object of nominal diameter d.
// For printed mates the hole takes half the clearance and fit_peg the other half.
function fit_hole_d(d, fit = "slide", mate = "external") =
  let(_ = p2f_trace_fit("round", d, fit, mate))
  d + (mate == "printed" ? p2f_clearance(fit, "printed") / 2 : p2f_clearance(fit, "external"));

// Modelled diameter of a printed peg that goes into a fit_hole(..., mate = "printed").
// With mate = "external" it is a peg for a real hole of diameter d (e.g. a drilled hole) and gets the whole clearance.
function fit_peg_d(d, fit = "slide", mate = "printed") =
  mate == "external"
    ? let(_ = p2f_trace_fit("peg", d, fit, "external")) d - p2f_clearance(fit, "external")
    : let(_ = p2f_trace_fit("round", d, fit, "printed")) d - p2f_clearance(fit, "printed") / 2;

// Segment count: about 0.4 mm per segment, at least 24.
function p2f_fn(d) = max(24, min(180, ceil(PI * d / 0.4)));

// Polygons are inscribed in the circle; enlarge so the flats keep the full diameter.
function p2f_circumscribed(d, n) = d / cos(180 / n);

// ---- Round fits -------------------------------------------------------------------
module p2f_cyl(d, h, center = false, extend = true) {
  n = p2f_fn(d);
  e = extend ? P2F_EPS : 0;
  translate([0, 0, center ? -h / 2 - e : -e])
    cylinder(d = p2f_circumscribed(d, n), h = h + 2 * e, $fn = n);
}

// Hole cutter for an object of nominal diameter d.
module fit_hole(d, h, fit = "slide", mate = "external", center = false) {
  p2f_cyl(fit_hole_d(d, fit, mate), h, center);
}

// Printed peg of nominal diameter d, to mate with fit_hole(d, ..., mate = "printed").
module fit_peg(d, h, fit = "slide", center = false) {
  n = p2f_fn(d);
  translate([0, 0, center ? -h / 2 : 0]) cylinder(d = fit_peg_d(d, fit), h = h, $fn = n);
}

// Inner size [x, y] of a rectangular opening for an object of size [x, y] (for your own geometry).
function fit_pocket_size(size, fit = "slide", mate = "external") =
  let(_ = p2f_trace_fit("pocket", [size[0], size[1]], fit, mate),
      g = mate == "printed" ? p2f_clearance(fit, "printed") / 2 : p2f_clearance(fit, "external"))
  [size[0] + g, size[1] + g];

// Rectangular pocket cutter for an object of size [x, y, z]; x and y get the clearance.
module fit_pocket(size, fit = "slide", mate = "external", center = false) {
  xy = fit_pocket_size(size, fit, mate);
  g = xy[0] - size[0];
  s = [xy[0], xy[1], size[2] + 2 * P2F_EPS];
  translate(center ? [-s[0] / 2, -s[1] / 2, -s[2] / 2] : [-g / 2, -g / 2, -P2F_EPS]) cube(s);
}

// ---- Screws, inserts, nuts ------------------------------------------------------------
// [name, through, insert, tap, head_d (socket), head_h, nut_af, nut_h] in mm.
// insert = typical hole for heat-set inserts (Ruthex/CNC-Kitchen style),
// tap = hole a machine screw cuts its own thread into.
P2F_METRIC = [
  ["M2",   2.4,  3.2, 1.7,  3.8, 2.0,  4.0, 1.6],
  ["M2.5", 2.9,  3.6, 2.1,  4.5, 2.5,  5.0, 2.0],
  ["M3",   3.4,  4.0, 2.6,  5.5, 3.0,  5.5, 2.4],
  ["M4",   4.5,  5.6, 3.4,  7.0, 4.0,  7.0, 3.2],
  ["M5",   5.5,  6.4, 4.3,  8.5, 5.0,  8.0, 4.7],
  ["M6",   6.6,  8.0, 5.1, 10.0, 6.0, 10.0, 5.2],
  ["M8",   9.0, 10.0, 6.8, 13.0, 8.0, 13.0, 6.8],
];
// Wood/chipboard screws: [name, nominal d]. Countersunk head ≈ 2 × d.
P2F_WOOD = [["wood3", 3], ["wood3.5", 3.5], ["wood4", 4], ["wood4.5", 4.5], ["wood5", 5], ["wood6", 6]];

function p2f_metric(size) = let(i = search([size], P2F_METRIC)[0]) i == [] ? undef : P2F_METRIC[i];
function p2f_wood(size) = let(i = search([size], P2F_WOOD)[0]) i == [] ? undef : P2F_WOOD[i][1];

// mm added to the table diameter of a screw hole: the calibrated value from the insert and screw tests
// (p2f_hole_deltas: [type, size, mm]), else the average of the calibrated sizes of that type, else the hole
// compensation. Profiles from before these tests have no p2f_hole_deltas.
function p2f_hole_delta(type, size) =
  let(all = is_undef(p2f_hole_deltas) || !is_undef(p2f_from_code()) ? [] : p2f_hole_deltas,
      same = [for (e = all) if (e[0] == type) e],
      own = [for (e = same) if (e[1] == size) e[2]])
  len(own) > 0 ? own[0]
    : len(same) > 0 ? [for (e = same) 1] * [for (e = same) e[2]] / len(same)
    : p2f_values()[9];

// Modelled diameter of a screw hole, including hole compensation or the calibrated value.
//   type: "through" (screw passes freely), "insert" (heat-set insert), "tap" (screw cuts thread)
function screw_hole_d(size, type = "through") =
  let(m = p2f_metric(size), w = p2f_wood(size))
  assert(m != undef || w != undef, str("partailor: unknown screw size \"", size, "\""))
  assert(type == "through" || type == "insert" || type == "tap",
         str("partailor: unknown screw hole type \"", type, "\" (use through, insert or tap)"))
  assert(!(w != undef && type == "insert"), "partailor: wood screws have no inserts")
  p2f_hole_delta(type, size) + (m != undef
    ? (type == "through" ? m[1] : type == "insert" ? m[2] : m[3])
    : (type == "through" ? w + 0.5 : w * 0.75));

// Screw hole cutter from z = 0 to z = h. head: "none", "socket" (counterbore), "countersunk".
// The head recess sits at the top (z = h).
module screw_hole(size, h, type = "through", head = "none", head_depth = undef, center = false) {
  m = p2f_metric(size);
  w = p2f_wood(size);
  d = screw_hole_d(size, type);
  nominal = m != undef ? m[1] - 0.4 : w;
  head_d = (head == "countersunk" ? 2 * nominal : (m != undef ? m[4] : 2 * nominal)) + p2f_clearance("loose", "external");
  head_h = head_depth != undef ? head_depth : (m != undef ? m[5] + 0.2 : 0);
  assert(head == "none" || head == "socket" || head == "countersunk",
         str("partailor: unknown head \"", head, "\" (use none, socket or countersunk)"));
  translate([0, 0, center ? -h / 2 : 0]) {
    p2f_cyl(d, h);
    if (head == "socket")
      translate([0, 0, h - head_h]) p2f_cyl(head_d, head_h);
    if (head == "countersunk") {
      sink = (head_d - d) / 2; // 90° countersink
      n = p2f_fn(head_d);
      translate([0, 0, h - sink])
        cylinder(d1 = p2f_circumscribed(d, n), d2 = p2f_circumscribed(head_d, n), h = sink + P2F_EPS, $fn = n);
      translate([0, 0, h]) p2f_cyl(head_d, 1, extend = false);
    }
  }
}

// Hexagonal nut trap from z = 0 to z = h (default: nut height + 0.3 mm).
module nut_trap(size, h = undef, fit = "slide", center = false) {
  m = p2f_metric(size);
  assert(m != undef, str("partailor: unknown metric size \"", size, "\""));
  af = m[6] + p2f_clearance(fit, "external");
  hh = h != undef ? h : m[7] + 0.3;
  translate([0, 0, center ? -hh / 2 - P2F_EPS : -P2F_EPS])
    cylinder(d = af / cos(30), h = hh + 2 * P2F_EPS, $fn = 6);
}

// ---- Bought parts by name ---------------------------------------------------------------
// Ball bearings, disc magnets and battery cells: pockets by name instead of measured numbers.
//
//   stock_hole("608");                    // pocket for the bearing, as deep as it is wide, press fit
//   stock_hole("magnet10x3", h = 3.2);    // disc magnet 10 × 3 mm, a little deeper
//   stock_hole("AA", h = 25);             // slides in; fit = "loose" / "slide" / "press" to choose
//
// stock_d, stock_h and stock_bore give the real part's outside diameter, height (a bearing's width) and bore, e.g.
// for the shaft's hole through a bearing's shoulder: diameter (stock_bore("608") + stock_d("608")) / 2.
// [name, kind, outside diameter, height, bore] in mm; cells with a little allowance for their own tolerances.
P2F_STOCK = [
  ["623", "bearing", 10, 4, 3],
  ["624", "bearing", 13, 5, 4],
  ["625", "bearing", 16, 5, 5],
  ["626", "bearing", 19, 6, 6],
  ["688", "bearing", 16, 5, 8],
  ["608", "bearing", 22, 7, 8],
  ["693", "bearing", 8, 4, 3],
  ["695", "bearing", 13, 4, 5],
  ["MR105", "bearing", 10, 4, 5],
  ["6800", "bearing", 19, 5, 10],
  ["6801", "bearing", 21, 5, 12],
  ["6802", "bearing", 24, 5, 15],
  ["6900", "bearing", 22, 6, 10],
  ["6000", "bearing", 26, 8, 10],
  ["6001", "bearing", 28, 8, 12],
  ["6002", "bearing", 32, 9, 15],
  ["6003", "bearing", 35, 10, 17],
  ["6004", "bearing", 42, 12, 20],
  ["6200", "bearing", 30, 9, 10],
  ["6201", "bearing", 32, 10, 12],
  ["6202", "bearing", 35, 11, 15],
  ["6203", "bearing", 40, 12, 17],
  ["6204", "bearing", 47, 14, 20],
  ["magnet5x2", "magnet", 5, 2, 0],
  ["magnet5x3", "magnet", 5, 3, 0],
  ["magnet6x2", "magnet", 6, 2, 0],
  ["magnet6x3", "magnet", 6, 3, 0],
  ["magnet8x2", "magnet", 8, 2, 0],
  ["magnet8x3", "magnet", 8, 3, 0],
  ["magnet8x5", "magnet", 8, 5, 0],
  ["magnet10x2", "magnet", 10, 2, 0],
  ["magnet10x3", "magnet", 10, 3, 0],
  ["magnet10x5", "magnet", 10, 5, 0],
  ["magnet12x2", "magnet", 12, 2, 0],
  ["magnet12x3", "magnet", 12, 3, 0],
  ["magnet15x3", "magnet", 15, 3, 0],
  ["magnet15x5", "magnet", 15, 5, 0],
  ["magnet20x2", "magnet", 20, 2, 0],
  ["magnet20x3", "magnet", 20, 3, 0],
  ["magnet20x5", "magnet", 20, 5, 0],
  ["magnet25x5", "magnet", 25, 5, 0],
  ["magnet30x5", "magnet", 30, 5, 0],
  ["AAA", "cell", 10.5, 44.5, 0],
  ["AA", "cell", 14.5, 50.5, 0],
  ["C", "cell", 26.2, 50, 0],
  ["D", "cell", 34.2, 61.5, 0],
  ["18650", "cell", 18.6, 65.2, 0],
  ["21700", "cell", 21.7, 70.2, 0],
  ["26650", "cell", 26.5, 65.4, 0],
  ["CR123A", "cell", 17, 34.5, 0],
  ["CR2016", "cell", 20, 1.6, 0],
  ["CR2025", "cell", 20, 2.5, 0],
  ["CR2032", "cell", 20, 3.2, 0],
  ["CR2450", "cell", 24.5, 5, 0],
  ["LR44", "cell", 11.6, 5.4, 0],
];

function p2f_stock(name) =
  let(i = search([str(name)], P2F_STOCK)[0])
  assert(i != [], str("partailor: unknown stock part \"", name, "\" (bearings like 608, magnets like magnet10x3, cells like AA or CR2032)"))
  P2F_STOCK[i];
function stock_d(name) = p2f_stock(name)[2];
function stock_h(name) = p2f_stock(name)[3];
function stock_bore(name) = p2f_stock(name)[4];

// Pocket cutter from z = 0 to z = h (default: the part's height). Bearings and magnets are pressed in, cells slide.
module stock_hole(name, h = undef, fit = undef, center = false) {
  p = p2f_stock(name);
  fit_hole(p[2], is_undef(h) ? p[3] : h, is_undef(fit) ? (p[1] == "cell" ? "slide" : "press") : fit, center = center);
}

// ---- Snap fits ------------------------------------------------------------------------
// A snap hook is a springy beam with a catch at its end. It bends while it is pushed in and springs back
// behind a ledge (the top edge of a snap_window). How far a printed beam may bend depends on the material:
// PLA is stiff and brittle, PETG and ABS/ASA bend further, TPU a lot.
//
//   snap_hook(w = 8);                     // beam up along +z from z = 0, catch towards +x
//   snap_window(w = 8, depth = 2.4);      // matching opening in a wall, x from 0 to depth
//
// The hook's catch face (where it holds) is at z = snap_hook_length() and faces down onto a ledge. snap_window
// cuts the opening above that ledge: its bottom edge, the ledge, is at z = 0. Put the window at the catch face's
// height, with its x = 0 where the wall starts: in the hook's coordinates translate([t + gap, 0, length]).
// Print hooks lying flat where you can: a beam bends best along its layers.

// Allowed bending strain for printed parts (conservative design values).
function p2f_snap_strain() =
  let(m = p2f_print_material())
  m == "PETG" ? 0.03 : m == "ABS/ASA" ? 0.03 : m == "TPU" ? 0.1 : 0.02;

// Shortest beam (from its base to the catch face) that bends by `overhang` without breaking:
// a straight beam of thickness t bends by 2/3 · strain · L² / t at its end.
function snap_hook_length(t = 1.6, overhang = 0.8) = sqrt(1.5 * overhang * t / p2f_snap_strain());

// Height of the catch above its catch face (the slope that pushes the beam aside).
function snap_catch_h(overhang = 0.8) = 0.4 + overhang * tan(60);

// Snap hook of width w (along y, centred), beam thickness t (along x, from 0 to t), catch `overhang` towards +x.
// length: base to catch face; at least snap_hook_length(t, overhang) for the profile's material.
// removable = true slopes the catch face at 45°, so the hook can be pulled out again with force.
module snap_hook(w, t = 1.6, overhang = 0.8, length = undef, removable = false) {
  min_l = snap_hook_length(t, overhang);
  l = is_undef(length) ? min_l : length;
  assert(l >= min_l - 0.01,
         str("partailor: snap hook too short for ", p2f_print_material(), ": length ", l,
             " < ", min_l, " mm (make it longer or thinner, or the overhang smaller)"));
  top = l + snap_catch_h(overhang);
  under = removable ? overhang : 0;   // 45° catch face
  translate([0, w / 2, 0]) rotate([90, 0, 0]) linear_extrude(height = w)
    polygon([[0, 0], [t, 0], [t, l - under], [t + overhang, l], [t + overhang, l + 0.4], [t, top], [0, top]]);
}

// Opening for a snap hook's catch in a wall from x = 0 to x = depth: the ledge (bottom edge) at z = 0, wide and
// high enough for the catch with the clearance of `fit` (printed on printed). t is unused; it is there so a
// window can take the same arguments as its hook.
module snap_window(w, t = 1.6, overhang = 0.8, depth = 2, fit = "slide", removable = false) {
  g = p2f_clearance(fit, "printed");
  h = snap_catch_h(overhang) + (removable ? overhang : 0) + g;
  translate([-P2F_EPS, -(w + g) / 2, -(removable ? overhang : 0) - g / 2]) cube([depth + 2 * P2F_EPS, w + g, h + g / 2]);
}

// ---- Placement ------------------------------------------------------------------------
// Places children at pos with their +z axis along dir, e.g. a cutter on a surface whose outward normal is dir:
//   p2f_place([10, 0, 5], [1, 0, 0]) translate([0, 0, -6]) fit_hole(8, 7, "slide");
module p2f_place(pos, dir = [0, 0, 1]) {
  n = dir / norm(dir);
  translate(pos)
    if (n[2] > 0.999999) children();
    else if (n[2] < -0.999999) rotate([180, 0, 0]) children();
    else rotate(a = acos(n[2]), v = cross([0, 0, 1], n)) children();
}

// Prints the active profile to the console.
module p2f_info() {
  v = p2f_values();
  echo(str("partailor profile: ", p2f_profile_name, p2f_calibrated ? "" : " [uncalibrated]"));
  p2f_code_status();
  echo(str("  printed  loose/slide/press: ", v[0], " / ", v[1], " / ", v[2]));
  echo(str("  external loose/slide/press: ", v[3], " / ", v[4], " / ", v[5]));
  echo(str("  thread   loose/slide/press: ", v[6], " / ", v[7], " / ", v[8]));
  echo(str("  hole compensation: ", v[9]));
  if (!is_undef(p2f_hole_deltas) && len(p2f_hole_deltas) > 0 && is_undef(p2f_from_code()))
    echo(str("  calibrated screw holes [type, size, mm]: ", p2f_hole_deltas));
}
