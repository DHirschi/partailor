// Partailor template: holder for round cells (AAA to D, 18650, 21700, CR123A) in rows.
// Each pocket fits a real cell with the clearance of the chosen fit; the cells stand upright and stick out
// far enough to grab them.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=15% pattern=gyroid support=off brim=auto
// @filename cell cell_fit

/* [Cells] */
// Cell type
cell = "AA"; // [AAA, AA, C, D, 18650, 21700, CR123A]
// Cells per row
cols = 4; // [1:1:12]
// Rows
rows = 2; // [1:1:8]
// How the cells sit in their pockets
cell_fit = "slide"; // [loose:Loose, slide:Slides]

/* [Holder] */
// How much of each cell sits in its pocket (%)
depth_pct = 50; // [25:5:80]
// Wall between the pockets (mm)
wall = 1.6; // [1:0.2:4]
// Floor thickness (mm)
floor_t = 1.6; // [0.8:0.2:4]
// Corner radius (mm)
corner = 3; // [0:0.5:8]

/* [Hidden] */
// [diameter, length] of each cell type (mm), with a little allowance for tolerances of the cells themselves
CELLS = [["AAA", 10.5, 44.5], ["AA", 14.5, 50.5], ["C", 26.2, 50], ["D", 34.2, 61.5], ["18650", 18.6, 65.2], ["21700", 21.7, 70.2], ["CR123A", 17, 34.5]];
c = CELLS[search([cell], CELLS)[0]];
pocket_d = fit_hole_d(c[1], cell_fit);
pitch = pocket_d + wall;
pocket_h = c[2] * depth_pct / 100;
size = [cols * pitch + wall, rows * pitch + wall, floor_t + pocket_h];
r = min(corner, size[0] / 2 - 0.01, size[1] / 2 - 0.01);
$fn = p2f_fn(pocket_d);

difference() {
  linear_extrude(height = size[2])
    if (r > 0) offset(r = r) translate([r, r]) square([size[0] - 2 * r, size[1] - 2 * r]);
    else square([size[0], size[1]]);
  for (i = [0 : cols - 1], j = [0 : rows - 1])
    translate([wall + pocket_d / 2 + i * pitch, wall + pocket_d / 2 + j * pitch, floor_t]) fit_hole(c[1], pocket_h + 1, cell_fit);
}

// @i18n en
//   cell => Cell type
//   cols => Per row
//   rows => Rows
//   cell_fit => Fit
//   depth_pct => Insertion depth
//   wall => Wall thickness
//   floor_t => Floor thickness
//   corner => Corner radius

// @i18n de
//   Cells => Zellen
//   Holder => Halter
//   cell => Zellentyp
//   cols => Pro Reihe
//   rows => Reihen
//   cell_fit => Passung
//   depth_pct => Stecktiefe
//   wall => Wandstärke
//   floor_t => Bodenstärke
//   corner => Eckenradius
//   Cell type => Zellentyp
//   Cells per row => Zellen pro Reihe
//   Rows => Reihen
//   How the cells sit in their pockets => Wie die Zellen in ihren Fächern sitzen
//   How much of each cell sits in its pocket (%) => Wie viel jeder Zelle im Fach steckt (%)
//   Wall between the pockets (mm) => Wand zwischen den Fächern (mm)
//   Floor thickness (mm) => Bodenstärke (mm)
//   Corner radius (mm) => Eckenradius (mm)
//   Loose => Locker
//   Slides => Gleitend
//   AAA => AAA
//   AA => AA
//   C => C (Baby)
//   D => D (Mono)
//   18650 => 18650
//   21700 => 21700
//   CR123A => CR123A
