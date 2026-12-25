// Partailor template: strip with pockets for disc magnets, to screw or stick on (door catch, tool strip,
// cover that snaps on). The pockets take real magnets with the clearance of the chosen fit; the magnets sit
// flush with the top. Prints flat, without supports.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=30% pattern=gyroid support=off brim=auto
// @filename magnet fit

/* [Magnets] */
// Magnet size (diameter × height)
magnet = "magnet10x3"; // [magnet5x2:5 × 2 mm, magnet5x3:5 × 3 mm, magnet6x2:6 × 2 mm, magnet6x3:6 × 3 mm, magnet8x2:8 × 2 mm, magnet8x3:8 × 3 mm, magnet8x5:8 × 5 mm, magnet10x2:10 × 2 mm, magnet10x3:10 × 3 mm, magnet10x5:10 × 5 mm, magnet12x2:12 × 2 mm, magnet12x3:12 × 3 mm, magnet15x3:15 × 3 mm, magnet15x5:15 × 5 mm, magnet20x2:20 × 2 mm, magnet20x3:20 × 3 mm, magnet20x5:20 × 5 mm, magnet25x5:25 × 5 mm, magnet30x5:30 × 5 mm, custom:Custom]
// @show magnet == "custom"
// @measure Measure the magnet's diameter; keep steel calipers away or the magnet snaps on. The size is often on the packaging.
// Custom magnet: diameter (mm)
custom_d = 10; // [3:0.5:30]
// @show magnet == "custom"
// @measure Measure the magnet's height.
// Custom magnet: height (mm)
custom_h = 3; // [1:0.5:10]
// Number of magnets
count = 2; // [1:1:10]
// Gap between two magnets (mm)
gap = 10; // [2:1:60]
// How the magnets sit in their pockets
fit = "press"; // [press:Press fit, slide:Slides (to glue in)]

/* [Strip] */
// Material under the magnets (mm); thin lets more force through
floor_t = 1; // [0.4:0.2:4]
// Wall around the magnets (mm)
wall = 2; // [1.2:0.2:6]

/* [Mounting] */
// How the strip is fixed
mount = "screws"; // [screws:Screws at both ends, tape:Double-sided tape]
// @show mount == "screws"
// Screw size
screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, M3, M4]

/* [Hidden] */
magnet_d = magnet == "custom" ? custom_d : stock_d(magnet);
magnet_h = magnet == "custom" ? custom_h : stock_h(magnet);
pd = fit_hole_d(magnet_d, fit);
pitch = magnet_d + gap;
width = pd + 2 * wall;
hd = 2 * screw_hole_d(screw) + 1;          // room for a countersunk head
t = max(floor_t + magnet_h, mount == "screws" ? 3 : 0);
span = (count - 1) * pitch;                // first to last magnet
xs = span / 2 + pd / 2 + 1 + hd / 2;       // screws beyond the outer magnets
$fn = p2f_fn(max(width, hd + 3));

difference() {
  hull() {
    for (s = [-1, 1]) translate([s * span / 2, 0, 0]) cylinder(d = width, h = t);
    if (mount == "screws") for (s = [-1, 1]) translate([s * xs, 0, 0]) cylinder(d = max(width, hd + 3), h = t);
  }
  for (i = [0 : count - 1]) translate([i * pitch - span / 2, 0, t - magnet_h]) fit_hole(magnet_d, magnet_h + 1, fit);
  if (mount == "screws") for (s = [-1, 1]) translate([s * xs, 0, 0]) screw_hole(screw, t, head = "countersunk");
}

// @i18n en
//   magnet => Magnet
//   custom_d => Own magnet: diameter
//   custom_h => Own magnet: height
//   count => Number
//   gap => Spacing
//   fit => Fit
//   floor_t => Floor
//   wall => Wall thickness
//   mount => Mounting
//   screw => Screw

// @i18n de
//   Magnets => Magnete
//   Strip => Leiste
//   Mounting => Befestigung
//   magnet => Magnet
//   custom_d => Eigener Magnet: Durchmesser
//   custom_h => Eigener Magnet: Höhe
//   count => Anzahl
//   gap => Abstand
//   fit => Passung
//   floor_t => Boden
//   wall => Wandstärke
//   mount => Befestigung
//   screw => Schraube
//   Magnet size (diameter × height) => Magnetgröße (Durchmesser × Höhe)
//   Custom magnet: diameter (mm) => Eigener Magnet: Durchmesser (mm)
//   Custom magnet: height (mm) => Eigener Magnet: Höhe (mm)
//   Custom => Eigene Maße
//   Number of magnets => Anzahl Magnete
//   Gap between two magnets (mm) => Abstand zwischen zwei Magneten (mm)
//   How the magnets sit in their pockets => Wie die Magnete in ihren Fächern sitzen
//   Material under the magnets (mm); thin lets more force through => Material unter den Magneten (mm); dünn lässt mehr Kraft durch
//   Wall around the magnets (mm) => Wand um die Magnete (mm)
//   How the strip is fixed => Wie die Leiste befestigt wird
//   Screw size => Schraubengröße
//   Press fit => Fest (Presssitz)
//   Slides (to glue in) => Gleitend (zum Einkleben)
//   Screws at both ends => Schrauben an beiden Enden
//   Double-sided tape => Doppelseitiges Klebeband
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Measure the magnet's diameter; keep steel calipers away or the magnet snaps on. The size is often on the packaging. => Miss den Durchmesser des Magneten; Vorsicht, er springt an einen Stahl-Messschieber. Das Maß steht oft auf der Packung.
//   Measure the magnet's height. => Miss die Höhe des Magneten.
