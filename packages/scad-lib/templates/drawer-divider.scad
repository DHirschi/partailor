// Partailor template: drawer divider that fits the measured inside width of a drawer.
// Slots let two dividers cross: print one with slots from the top and one from the bottom.
// Prints lying flat; the strip stands upright in the drawer.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=15% pattern=grid support=off brim=auto
// @filename drawer_w:mm height:mm

/* [Drawer] */
// @measure Measure the inside of the drawer from wall to wall at the height the divider will sit, at the front and the back; take the smaller value.
// Measured inside width of the drawer, wall to wall (mm)
drawer_w = 200; // [40:1:250]
// How the divider sits between the walls
drawer_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]

/* [Divider] */
// Divider height (mm)
height = 50; // [15:1:150]
// Divider thickness (mm)
thickness = 2.4; // [1.6:0.2:5]
// Slots for crossing dividers
slots = 1; // [0:1:6]
// @show slots > 0
// Where the slots open
slot_side = "top"; // [top:From the top, bottom:From the bottom]
// Finger notch at the top edge, for lifting the divider out
notch = true;

/* [Hidden] */
length = drawer_w - p2f_gap(drawer_fit, "external");
slot_w = thickness + p2f_gap("slide", "printed");   // the crossing divider is printed too
slot_depth = height / 2 + 0.2;                      // a little extra, so crossing tops sit flush
notch_w = min(30, length / 4, length / (slots + 1) - slot_w - 8);
notch_d = min(12, height / 3);

// The strip lies flat: x = length, y = height (the top edge at +y), z = thickness.
module divider(side = slot_side) {
  difference() {
    cube([length, height, thickness]);
    if (slots > 0)
      for (k = [1:slots])
        translate([length * k / (slots + 1) - slot_w / 2, side == "top" ? height - slot_depth : -1, -1])
          cube([slot_w, slot_depth + 1, thickness + 2]);
    // the finger notch goes between the slots, at a quarter of the length
    if (notch)
      translate([length / (2 * (slots + 1)), height, -1]) scale([notch_w / 2, notch_d, 1]) cylinder(r = 1, h = thickness + 2, $fn = 48);
  }
}

divider();

// @i18n en
//   drawer_w => Drawer width
//   drawer_fit => Fit
//   height => Height
//   thickness => Thickness
//   slots => Slots
//   slot_side => Slots from
//   notch => Finger notch

// @i18n de
//   Drawer => Schublade
//   Divider => Trenner
//   drawer_w => Schubladenbreite
//   drawer_fit => Passung
//   height => Höhe
//   thickness => Stärke
//   slots => Schlitze
//   slot_side => Schlitze von
//   notch => Griffmulde
//   Measured inside width of the drawer, wall to wall (mm) => Gemessene Innenbreite der Schublade, Wand zu Wand (mm)
//   How the divider sits between the walls => Wie der Trenner zwischen den Wänden sitzt
//   Divider height (mm) => Höhe des Trenners (mm)
//   Divider thickness (mm) => Stärke des Trenners (mm)
//   Slots for crossing dividers => Schlitze für kreuzende Trenner
//   Where the slots open => Wo die Schlitze offen sind
//   Finger notch at the top edge, for lifting the divider out => Griffmulde an der Oberkante, zum Herausheben
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   From the top => Von oben
//   From the bottom => Von unten
//   Measure the inside of the drawer from wall to wall at the height the divider will sit, at the front and the back; take the smaller value. => Miss innen von Wand zu Wand auf der Höhe, wo der Trenner sitzt, vorne und hinten; nimm den kleineren Wert.
