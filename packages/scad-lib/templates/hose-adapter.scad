// Partailor template: adapter between two hoses, pipes or ports of different size, e.g. a workshop vacuum
// on a power tool. Each end either goes into a hose (measure its inside diameter) or over a pipe (measure its
// outside diameter). The ends narrow a little towards the tip so they push on firmly; a step inside stops a
// pipe. Prints upright, end A down, without supports.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=20% pattern=gyroid support=off brim=auto
// @filename a_d:mm b_d:mm

/* [End A (bottom)] */
// @measure For a hose, measure inside with the caliper's inside jaws; for a pipe or port, measure outside. Pick the matching side below.
// Measured diameter at end A (mm)
a_d = 35; // [5:0.5:120]
// How end A connects
a_mode = "inside"; // [inside:Goes into a hose or port (measure its inside), outside:Goes over a pipe or port (measure its outside)]
// Length of end A (mm)
a_len = 30; // [8:1:80]

/* [End B (top)] */
// @measure For a hose, measure inside with the caliper's inside jaws; for a pipe or port, measure outside. Pick the matching side below.
// Measured diameter at end B (mm)
b_d = 32; // [5:0.5:120]
// How end B connects
b_mode = "outside"; // [inside:Goes into a hose or port (measure its inside), outside:Goes over a pipe or port (measure its outside)]
// Length of end B (mm)
b_len = 30; // [8:1:80]

/* [Adapter] */
// How firmly the ends sit
fit = "press"; // [loose:Loose, slide:Slides, press:Press fit]
// Wall thickness (mm)
wall = 2; // [1.2:0.2:5]
// How much narrower the ends get towards the tip (mm)
taper = 0.6; // [0:0.1:2]

/* [Hidden] */
// [outer radius at base, outer at tip, inner at base, inner at tip] of an end
function end(d, mode) =
  mode == "inside"
    ? let(o = (d - p2f_gap(fit, "external")) / 2)        // printed outside into a real hole
      [o, o - taper / 2, max(1, o - wall), max(1, o - taper / 2 - wall)]
    : let(i = fit_hole_d(d, fit) / 2)                     // printed hole around a real pipe
      [i + wall, i + taper / 2 + wall, i, i + taper / 2];
A = end(a_d, a_mode);
B = end(b_d, b_mode);
// a pipe that goes into an end stops 1 mm short of its own diameter
stop = min(A[2], B[2], a_mode == "outside" ? a_d / 2 - 1 : 1e9, b_mode == "outside" ? b_d / 2 - 1 : 1e9);
// at most 45° everywhere: outside from A to B, inside down to the stop and up again
trans = max(3, abs(A[0] - B[0]), (A[2] - stop) + (B[2] - stop));
z1 = a_len;
z2 = a_len + trans;
top = z2 + b_len;
$fn = p2f_fn(2 * max(A[0], B[0]));

rotate_extrude() polygon([
  [A[3], 0], [A[1], 0], [A[0], z1], [B[0], z2], [B[1], top],
  [B[3], top], [B[2], z2], [stop, z2 - (B[2] - stop)], [stop, z1 + (A[2] - stop)], [A[2], z1],
]);

// @i18n en
//   a_d => Diameter A
//   a_mode => End A
//   a_len => Length A
//   b_d => Diameter B
//   b_mode => End B
//   b_len => Length B
//   fit => Fit
//   wall => Wall thickness
//   taper => Taper

// @i18n de
//   End A (bottom) => Ende A (unten)
//   End B (top) => Ende B (oben)
//   Adapter => Adapter
//   a_d => Durchmesser A
//   a_mode => Anschluss A
//   a_len => Länge A
//   b_d => Durchmesser B
//   b_mode => Anschluss B
//   b_len => Länge B
//   fit => Passung
//   wall => Wandstärke
//   taper => Verjüngung
//   Measured diameter at end A (mm) => Gemessener Durchmesser an Ende A (mm)
//   How end A connects => Wie Ende A anschließt
//   Length of end A (mm) => Länge von Ende A (mm)
//   Measured diameter at end B (mm) => Gemessener Durchmesser an Ende B (mm)
//   How end B connects => Wie Ende B anschließt
//   Length of end B (mm) => Länge von Ende B (mm)
//   How firmly the ends sit => Wie fest die Enden sitzen
//   Wall thickness (mm) => Wandstärke (mm)
//   How much narrower the ends get towards the tip (mm) => Wie viel schmaler die Enden zur Spitze werden (mm)
//   Goes into a hose or port (measure its inside) => Steckt im Schlauch oder Stutzen (innen messen)
//   Goes over a pipe or port (measure its outside) => Geht über Rohr oder Stutzen (außen messen)
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   For a hose, measure inside with the caliper's inside jaws; for a pipe or port, measure outside. Pick the matching side below. => Bei einem Schlauch innen mit den Innenschenkeln messen, bei Rohr oder Stutzen außen. Wähl darunter die passende Seite.
