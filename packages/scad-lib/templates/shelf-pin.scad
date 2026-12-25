// Partailor template: shelf support with a pin for the drilled holes in cabinet sides (3, 5, 6 or 8 mm).
// The pin is sized for the real hole with the clearance of the chosen fit. The support prints lying on its side,
// so the layers run along the pin and the ledge: the shelf's weight bends them along the layers, not across.
// The pin sits flush with the side on the plate and has a small flat there, which faces sideways in the hole
// and carries no load. The pin points to +x so the preview shows it; the top of the ledge is at -y.
include <partailor.scad>
// @print layer=0.2 walls=4 infill=60% pattern=gyroid support=off brim=auto
// @filename hole_d:mm fit

/* [Pin] */
// @measure Measure a drilled hole in the cabinet side with the caliper's inside jaws. Common sizes are 3, 5 and 8 mm.
// Diameter of the hole in the cabinet (mm)
hole_d = 5; // [3:0.5:10]
// Pin length (mm)
pin_len = 8; // [4:0.5:16]
// How the pin sits in the hole
fit = "slide"; // [press:Press fit, slide:Slides]

/* [Support] */
// Width of the support (mm; grows with a thick pin)
width = 12; // [6:1:40]
// How far the shelf rests on the support (mm)
depth = 14; // [6:1:40]
// Thickness of the ledge the shelf rests on (mm)
ledge = 4; // [2:0.5:10]
// Thickness of the plate against the wall (mm)
plate = 3; // [2:0.5:8]

/* [Hidden] */
pin_d = fit_peg_d(hole_d, fit, "external");   // the pin goes into the real drilled hole
r = pin_d / 2;
w = max(width, pin_d + 3);
// Height in the cabinet (x): the slope under the ledge runs at 45°.
H = max(ledge + depth - plate, pin_d + 3);
lt = H - (depth - plate);                // ledge thickness, at least as asked
pin_x = H - r - 1.5;                     // pin centre: just under the shelf
pin_z = 0.7 * r;                         // the flat on the plate keeps the pin's underside at 45° or steeper
tip = min(0.6, pin_d / 6);
$fn = p2f_fn(pin_d);

// Profile in (x, y): y = 0 is the front, y = depth is the wall; x = H is the top of the ledge.
// Turned so the pin points to +x.
rotate(-90) {
  linear_extrude(height = w) polygon([[H, 0], [H, depth], [0, depth], [0, depth - plate], [H - lt, 0]]);
  intersection() {
    translate([pin_x, depth - 0.01, pin_z]) rotate([-90, 0, 0]) {
      cylinder(r = r, h = pin_len - tip + 0.01);
      translate([0, 0, pin_len - tip]) cylinder(r1 = r, r2 = r - tip, h = tip);
    }
    translate([pin_x - pin_d, depth - 1, 0]) cube([2 * pin_d, pin_len + 2, pin_d + 1]);
  }
}

// @i18n en
//   hole_d => Hole diameter
//   pin_len => Pin length
//   fit => Fit
//   width => Width
//   depth => Support depth
//   ledge => Ledge thickness
//   plate => Wall plate

// @i18n de
//   Pin => Stift
//   Support => Träger
//   hole_d => Lochdurchmesser
//   pin_len => Stiftlänge
//   fit => Passung
//   width => Breite
//   depth => Auflagetiefe
//   ledge => Auflagestärke
//   plate => Wandplatte
//   Diameter of the hole in the cabinet (mm) => Durchmesser der Bohrung im Schrank (mm)
//   Pin length (mm) => Länge des Stifts (mm)
//   How the pin sits in the hole => Wie der Stift in der Bohrung sitzt
//   Width of the support (mm; grows with a thick pin) => Breite des Trägers (mm; wächst bei einem dicken Stift mit)
//   How far the shelf rests on the support (mm) => Wie tief der Regalboden aufliegt (mm)
//   Thickness of the ledge the shelf rests on (mm) => Stärke der Auflage für den Boden (mm)
//   Thickness of the plate against the wall (mm) => Stärke der Platte an der Schrankwand (mm)
//   Press fit => Fest (Presssitz)
//   Slides => Gleitend
//   Measure a drilled hole in the cabinet side with the caliper's inside jaws. Common sizes are 3, 5 and 8 mm. => Miss ein Bohrloch in der Schrankwand mit den Innenschenkeln. Übliche Größen sind 3, 5 und 8 mm.
