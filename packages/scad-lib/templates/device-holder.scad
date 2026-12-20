// Partailor template: wall holder for a small box-shaped device (sensor, thermostat, remote, power bank).
// The device slides in from the top; a front frame holds it, the display window stays free.
// Prints lying on its back plate.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename dev_w:mm dev_d:mm

/* [Device] */
// @measure Measure the device at its widest point, including a case if it stays on.
// Measured device width (mm)
dev_w = 60; // [10:0.1:200]
// @measure Measure the height from the bottom edge to the top edge of the device.
// Measured device height (mm)
dev_h = 55; // [10:0.1:200]
// @measure Measure the thickness at the thickest point, buttons and camera bump included.
// Measured device thickness (mm)
dev_d = 22; // [5:0.1:80]
// How the device sits in the holder
dev_fit = "slide"; // [loose:Loose, slide:Slides, press:Snug]

/* [Holder] */
// How much of the device height the holder covers (%)
cover = 70; // [30:5:100]
// Side and bottom wall thickness (mm)
wall = 2.4; // [1.6:0.2:5]
// Back plate thickness (mm)
back = 3; // [2:0.2:8]
// Width of the front frame that holds the device (mm)
lip = 3; // [0:0.5:10]
// Thickness of the front frame (mm)
lip_t = 1.6; // [1.2:0.2:4]
// Cable slot in the bottom (mm wide; 0 = none)
cable_slot = 6; // [0:0.5:20]
// @show cable_slot > 0
// Cable slot open to the front, so a plugged-in cable slips in
cable_open = true;

/* [Mounting] */
// Screws through the back plate
screws = true;
// @show screws
// Screw size
screw = "wood3.5"; // [wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, M3:M3, M4:M4]

/* [Hidden] */
pocket = fit_pocket_size([dev_w, dev_d], dev_fit);   // the device's width and thickness get the clearance
in_w = pocket[0];
in_d = pocket[1];
hold_h = dev_h * cover / 100;
out_w = in_w + 2 * wall;
out_h = hold_h + wall;
out_d = back + in_d + lip_t;

difference() {
  cube([out_w, out_h, out_d]);
  // the device, open to the top
  translate([wall, wall, back]) cube([in_w, hold_h + 1, in_d]);
  // front window inside the frame
  translate([wall + lip, wall + lip, back + in_d - 1]) cube([in_w - 2 * lip, out_h, lip_t + 2]);
  // cable slot through the bottom; open, it also cuts the front frame so the cable slips in
  if (cable_slot > 0)
    translate([out_w / 2 - cable_slot / 2, -1, back])
      cube([cable_slot, wall + 1 + (cable_open ? lip + 1 : 1), out_d]);
  // countersunk screws, heads inside the pocket
  if (screws)
    for (y = [out_h * 0.35, out_h * 0.75])
      translate([out_w / 2, y, 0]) screw_hole(screw, back, head = "countersunk");
}

// @i18n en
//   dev_w => Device width
//   dev_h => Device height
//   dev_d => Device depth
//   dev_fit => Fit
//   cover => Cover
//   wall => Wall thickness
//   back => Back wall
//   lip => Frame width
//   lip_t => Frame thickness
//   cable_slot => Cable slot
//   screw => Screw
//   cable_open => Slot open at the front
//   screws => Screw holes

// @i18n de
//   Device => Gerät
//   Holder => Halter
//   Mounting => Befestigung
//   dev_w => Gerätebreite
//   dev_h => Gerätehöhe
//   dev_d => Gerätetiefe
//   dev_fit => Passung
//   cover => Abdeckung
//   wall => Wandstärke
//   back => Rückwand
//   lip => Rahmenbreite
//   lip_t => Rahmenstärke
//   cable_slot => Kabeldurchlass
//   cable_open => Durchlass vorne offen
//   screws => Schraublöcher
//   screw => Schraube
//   Measured device width (mm) => Gemessene Breite des Geräts (mm)
//   Measured device height (mm) => Gemessene Höhe des Geräts (mm)
//   Measured device thickness (mm) => Gemessene Dicke des Geräts (mm)
//   How the device sits in the holder => Wie das Gerät im Halter sitzt
//   How much of the device height the holder covers (%) => Wie viel der Gerätehöhe der Halter umschließt (%)
//   Side and bottom wall thickness (mm) => Stärke von Seiten- und Bodenwand (mm)
//   Back plate thickness (mm) => Stärke der Rückwand (mm)
//   Width of the front frame that holds the device (mm) => Breite des vorderen Rahmens, der das Gerät hält (mm)
//   Thickness of the front frame (mm) => Stärke des vorderen Rahmens (mm)
//   Cable slot in the bottom (mm wide; 0 = none) => Kabelschlitz im Boden (Breite in mm; 0 = keiner)
//   Cable slot open to the front, so a plugged-in cable slips in => Schlitz vorne offen, damit ein eingestecktes Kabel hineinrutscht
//   Screws through the back plate => Schrauben durch die Rückwand
//   Snug => Fest
//   Loose => Locker
//   Slides => Gleitend
//   Press fit => Fest (Presssitz)
//   Screw size => Schraubengröße
//   Wood screw 3 mm => Holzschraube 3 mm
//   Wood screw 3.5 mm => Holzschraube 3,5 mm
//   Wood screw 4 mm => Holzschraube 4 mm
//   Wood screw 5 mm => Holzschraube 5 mm
//   Measure the device at its widest point, including a case if it stays on. => Miss das Gerät an der breitesten Stelle, mit Hülle, falls sie drauf bleibt.
//   Measure the height from the bottom edge to the top edge of the device. => Miss die Höhe von der Unter- bis zur Oberkante des Geräts.
//   Measure the thickness at the thickest point, buttons and camera bump included. => Miss die Dicke an der dicksten Stelle, mit Tasten und Kamerabuckel.
