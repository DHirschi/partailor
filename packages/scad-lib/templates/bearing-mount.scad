// Partailor template: housing for a ball bearing, as a flange or as a pillow block.
// The bearing is pressed into its pocket with the clearance of the chosen fit and rests on a shoulder that only
// touches its outer ring. Both styles print with the bearing axis upright, without supports; the pillow block's
// mounting face (the wall side) is at +y.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=40% pattern=gyroid support=off brim=auto
// @filename bearing fit

/* [Bearing] */
// Bearing type (bore × outside × width, mm)
bearing = "608"; // [623:623 (3×10×4), 625:625 (5×16×5), 688:688 (8×16×5), 608:608 (8×22×7), 6000:6000 (10×26×8), 6001:6001 (12×28×8), 6002:6002 (15×32×9), 6200:6200 (10×30×9), 6201:6201 (12×32×10), 6204:6204 (20×47×14), custom:Custom]
// How the bearing sits in its pocket
fit = "press"; // [press:Press fit, slide:Slides (to glue in)]
// @show bearing == "custom"
// @measure Measure the bore of the inner ring with the caliper's inside jaws, or the shaft that goes through it.
// Custom bearing: bore (mm)
custom_id = 8; // [2:0.5:40]
// @show bearing == "custom"
// @measure Measure across the outer ring with the caliper jaws. The size is often printed on the seal (e.g. 608 = 8×22×7).
// Custom bearing: outside diameter (mm)
custom_od = 22; // [6:0.5:80]
// @show bearing == "custom"
// @measure Measure the width of the bearing along its axis, lying flat between the jaws.
// Custom bearing: width (mm)
custom_w = 7; // [2:0.5:25]

/* [Housing] */
// Flange to screw onto a surface, or pillow block with the axis parallel to the surface
style = "flange"; // [flange:Flange, pillow:Pillow block]
// Wall around the bearing (mm)
wall = 2.4; // [1.6:0.2:6]

/* [Mounting] */
// Screw size
screw = "M3"; // [M3, M4, M5, wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm]
// @show style == "flange"
// Number of screws in the flange
screws = 3; // [2:1:6]
// Thickness of the flange or of the pillow block's base (mm)
base_t = 4; // [2:0.5:10]
// @show style == "pillow"
// Pillow block: height of the axis above the surface (mm, at least what the bearing needs)
axis_h = 15; // [5:0.5:60]

/* [Hidden] */
BEARINGS = [["623", 3, 10, 4], ["625", 5, 16, 5], ["688", 8, 16, 5], ["608", 8, 22, 7], ["6000", 10, 26, 8],
            ["6001", 12, 28, 8], ["6002", 15, 32, 9], ["6200", 10, 30, 9], ["6201", 12, 32, 10], ["6204", 20, 47, 14]];
b = bearing == "custom" ? ["custom", min(custom_id, custom_od - 3), custom_od, custom_w] : BEARINGS[search([bearing], BEARINGS)[0]];
id = b[1];
od = b[2];
w = b[3];
pd = fit_hole_d(od, fit);           // pocket for the outer ring
shoulder_d = (id + od) / 2;         // clears the inner ring, holds the outer ring
shoulder_t = 1.2;
R = pd / 2 + wall;
body_h = shoulder_t + w;
hd = 2 * screw_hole_d(screw) + 1;   // room for a countersunk head
$fn = p2f_fn(2 * R);

module pocket(top) {
  translate([0, 0, top - w]) fit_hole(od, w + 1, fit);
  p2f_cyl(shoulder_d, top + 1);
}

module flange() {
  rs = R + hd / 2 + 0.5;            // circle of the screws
  difference() {
    union() {
      cylinder(r = R, h = body_h);
      cylinder(r = rs + hd / 2 + 1.5, h = base_t);
    }
    pocket(body_h);
    for (i = [0 : screws - 1]) rotate(360 * i / screws + 90) translate([rs, 0, 0]) screw_hole(screw, base_t, head = "countersunk");
  }
}

module pillow() {
  a = max(axis_h, R + base_t);      // the back (mounting) face, measured from the axis
  len = max(body_h, hd + 4);
  xs = R + hd / 2 + 1;              // screws left and right of the housing
  difference() {
    linear_extrude(height = len) {
      hull() {
        circle(r = R);
        translate([-R, 0]) square([2 * R, a]);
      }
      translate([-xs - hd / 2 - 1.5, a - base_t]) square([2 * (xs + hd / 2 + 1.5), base_t]);
    }
    pocket(len);
    for (s = [-1, 1]) translate([s * xs, a, len / 2]) rotate([90, 0, 0]) screw_hole(screw, base_t, head = "countersunk");
  }
}

if (style == "flange") flange();
else pillow();

// @i18n en
//   bearing => Bearing
//   fit => Fit
//   custom_id => Own bearing: bore
//   custom_od => Own bearing: outside
//   custom_w => Own bearing: width
//   style => Style
//   wall => Wall thickness
//   screw => Screw
//   screws => Screws
//   base_t => Flange / foot thickness
//   axis_h => Axis height

// @i18n de
//   Bearing => Kugellager
//   Housing => Gehäuse
//   Mounting => Befestigung
//   bearing => Lager
//   fit => Passung
//   custom_id => Eigenes Lager: Bohrung
//   custom_od => Eigenes Lager: Außen
//   custom_w => Eigenes Lager: Breite
//   style => Bauform
//   wall => Wandstärke
//   screw => Schraube
//   screws => Schrauben
//   base_t => Flansch-/Fußstärke
//   axis_h => Achshöhe
//   Bearing type (bore × outside × width, mm) => Lagertyp (Bohrung × Außen × Breite, mm)
//   How the bearing sits in its pocket => Wie das Lager im Gehäuse sitzt
//   Custom bearing: bore (mm) => Eigenes Lager: Bohrung (mm)
//   Custom bearing: outside diameter (mm) => Eigenes Lager: Außendurchmesser (mm)
//   Custom bearing: width (mm) => Eigenes Lager: Breite (mm)
//   Flange to screw onto a surface, or pillow block with the axis parallel to the surface => Flansch zum Anschrauben auf eine Fläche oder Stehlager mit der Achse parallel zur Fläche
//   Wall around the bearing (mm) => Wand um das Lager (mm)
//   Screw size => Schraubengröße
//   Number of screws in the flange => Anzahl Schrauben im Flansch
//   Thickness of the flange or of the pillow block's base (mm) => Stärke des Flansches oder des Stehlager-Fußes (mm)
//   Pillow block: height of the axis above the surface (mm, at least what the bearing needs) => Stehlager: Höhe der Achse über der Fläche (mm, mindestens so viel, wie das Lager braucht)
//   Press fit => Fest (Presssitz)
//   Slides (to glue in) => Gleitend (zum Einkleben)
//   Custom => Eigene Maße
//   Flange => Flansch
//   Pillow block => Stehlager
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   623 (3×10×4) => 623 (3×10×4)
//   625 (5×16×5) => 625 (5×16×5)
//   688 (8×16×5) => 688 (8×16×5)
//   608 (8×22×7) => 608 (8×22×7)
//   6000 (10×26×8) => 6000 (10×26×8)
//   6001 (12×28×8) => 6001 (12×28×8)
//   6002 (15×32×9) => 6002 (15×32×9)
//   6200 (10×30×9) => 6200 (10×30×9)
//   6201 (12×32×10) => 6201 (12×32×10)
//   6204 (20×47×14) => 6204 (20×47×14)
//   Measure the bore of the inner ring with the caliper's inside jaws, or the shaft that goes through it. => Miss die Bohrung des Innenrings mit den Innenschenkeln des Messschiebers, oder die Welle, die hindurchgeht.
//   Measure across the outer ring with the caliper jaws. The size is often printed on the seal (e.g. 608 = 8×22×7). => Miss außen über den Außenring mit dem Messschieber. Die Größe steht oft auf der Dichtung (z. B. 608 = 8×22×7).
//   Measure the width of the bearing along its axis, lying flat between the jaws. => Miss die Breite des Lagers entlang der Achse, flach zwischen den Schenkeln.
