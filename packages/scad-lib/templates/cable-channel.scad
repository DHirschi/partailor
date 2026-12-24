// Partailor template: cable channel with a snap-on lid.
// The channel walls carry a small ridge outside; the lid's sides hook under it. Both have 45° faces, so they
// print without supports and the lid comes off again with a firm pull. Channel and lid print next to each
// other, the lid upside down.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename inner_w:mm inner_h:mm

/* [Channel] */
// Length (mm)
length = 200; // [30:5:250]
// @measure Bundle the cables loosely and measure the width of the bundle, then add a few millimetres of room.
// Inside width (mm)
inner_w = 20; // [5:1:80]
// Inside height (mm)
inner_h = 15; // [5:1:60]
// Wall thickness (mm)
wall = 1.6; // [1.2:0.2:4]

/* [Lid] */
// How much room the lid's sides have around the channel
lid_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
// How far the catches overlap: more holds tighter (mm)
snap = 0.6; // [0.3:0.1:1.2]

/* [Mounting] */
// How the channel is fixed
mount = "screws"; // [screws:Screws through the floor, tape:Double-sided tape]
// @show mount == "screws"
// Screw size
screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, M3, M4]
// @show mount == "screws"
// Distance between screws (mm)
spacing = 100; // [40:10:250]

/* [Hidden] */
g = p2f_side(lid_fit, "printed");   // clearance between the lid's sides and the channel
b = max(snap, g + 0.3);                            // the ridge sticks out this far; the lid's catch reaches in as far
lw = 1.6;                            // wall of the lid's sides
lid_t = 1.6;
floor_t = mount == "screws" ? max(wall, 2.4) : wall;
W = inner_w + 2 * wall;              // outside width of the channel
H = floor_t + inner_h;               // height of the channel
zr = H - 1 - b;                      // middle of the ridge on the walls
zk = zr - b + g - 0.2;               // tip of the lid's catch, just below the ridge when closed
zb = zk - b;                         // lower end of the lid's sides
s_in = W / 2 + b + g;                // inner face of the lid's sides (from the middle)

// Cross-sections across the channel (u across, v up), centred on u = 0.
module channel_profile() {
  difference() {
    union() {
      translate([-W / 2, 0]) square([W, H]);
      for (m = [0, 1]) mirror([m, 0])
        polygon([[W / 2 - 0.01, zr - b], [W / 2 + b, zr], [W / 2 - 0.01, zr + b]]);
    }
    translate([-inner_w / 2, floor_t]) square([inner_w, H]);
  }
}

// The lid as it sits on the channel.
module lid_profile() {
  translate([-s_in - lw, H]) square([2 * (s_in + lw), lid_t]);
  for (m = [0, 1]) mirror([m, 0]) {
    translate([s_in, zb]) square([lw, H - zb + 0.01]);
    polygon([[s_in + 0.01, zk - b], [s_in - b, zk], [s_in + 0.01, zk + b]]);
  }
}

// Profiles run along x.
module along() {
  rotate([90, 0, 90]) linear_extrude(height = length) children();
}

module channel() {
  difference() {
    along() channel_profile();
    // countersunk heads need room on the floor
    if (mount == "screws" && inner_w >= 10) {
      n = max(2, round(length / spacing));
      for (i = [0 : n - 1]) translate([(i + 0.5) * length / n, 0, 0]) screw_hole(screw, floor_t, head = "countersunk");
    }
  }
}

module lid() {
  along() lid_profile();
}

channel();
// the lid upside down next to the channel
translate([0, W / 2 + b + s_in + lw + 8, H + lid_t]) rotate([180, 0, 0]) lid();

// @i18n en
//   length => Length
//   inner_w => Inside width
//   inner_h => Inside height
//   wall => Wall thickness
//   lid_fit => Fit
//   snap => Catch depth
//   mount => Mounting
//   screw => Screw
//   spacing => Screw spacing

// @i18n de
//   Channel => Kanal
//   Lid => Deckel
//   Mounting => Befestigung
//   length => Länge
//   inner_w => Innenbreite
//   inner_h => Innenhöhe
//   wall => Wandstärke
//   lid_fit => Passung
//   snap => Rasttiefe
//   mount => Befestigung
//   screw => Schraube
//   spacing => Schraubenabstand
//   Length (mm) => Länge (mm)
//   Inside width (mm) => Innenbreite (mm)
//   Inside height (mm) => Innenhöhe (mm)
//   Wall thickness (mm) => Wandstärke (mm)
//   How much room the lid's sides have around the channel => Wie viel Luft die Deckelseiten um den Kanal haben
//   How far the catches overlap: more holds tighter (mm) => Wie weit die Rastnasen übergreifen: mehr hält fester (mm)
//   How the channel is fixed => Wie der Kanal befestigt wird
//   Screw size => Schraubengröße
//   Distance between screws (mm) => Abstand der Schrauben (mm)
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Screws through the floor => Schrauben durch den Boden
//   Double-sided tape => Doppelseitiges Klebeband
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Bundle the cables loosely and measure the width of the bundle, then add a few millimetres of room. => Leg die Kabel locker zusammen, miss die Breite des Bündels und gib ein paar Millimeter Luft dazu.
