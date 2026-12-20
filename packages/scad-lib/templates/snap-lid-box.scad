// Partailor template: box with a snap-on lid.
// Springy hooks under the lid snap into windows in two opposite walls. Their length comes from the profile's
// material: PLA needs longer hooks than PETG. To open, pull the lid (removable catches) or press the catches in
// through the windows. Box and lid print next to each other, the lid upside down.
include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
// @filename inner_w:mm inner_d:mm inner_h:mm

/* [Box] */
// Inside width (mm); the hooks sit on these two sides
inner_w = 60; // [25:1:200]
// Inside depth (mm)
inner_d = 40; // [20:1:200]
// Inside height (mm)
inner_h = 30; // [18:1:150]
// Corner radius inside (mm)
corner = 3; // [0:0.5:8]
// Wall thickness (mm)
wall = 2.4; // [1.6:0.2:5]
// Floor thickness (mm)
floor_t = 1.6; // [0.8:0.2:4]

/* [Snap hooks] */
// Hooks per side
hooks = 1; // [1:1:2]
// Width of each hook (mm)
hook_w = 8; // [4:1:20]
// Thickness of the springy beam (mm); thinner bends more easily
hook_t = 1.6; // [1.2:0.2:2.4]
// How far the catch reaches into the wall (mm)
overhang = 0.8; // [0.4:0.1:1.4]
// Sloped catches: the lid pulls off by hand (otherwise press the catches in through the windows to open)
removable = true;

/* [Lid] */
// Thickness of the lid (mm)
lid_t = 2; // [1.2:0.2:5]

/* [Hidden] */
r = min(corner, inner_w / 2 - 0.01, inner_d / 2 - 0.01);
box_h = floor_t + inner_h;
side = p2f_side("slide", "printed");          // between a hook and the wall
hook_l = snap_hook_length(hook_t, overhang);
hook_top = hook_l + snap_catch_h(overhang);
assert(overhang <= wall - 0.8 + 0.001, "partailor: the catch needs a wall at least 0.8 mm thicker than its overhang");
assert(hook_top + 1 <= inner_h, str("partailor: the box is too low for the snap hooks; make it at least ",
                                    ceil(hook_top + 1), " mm high inside"));
assert(hooks * (hook_w + 4) <= inner_d - 2 * r, "partailor: too many or too wide hooks for this depth");
$fn = p2f_fn(inner_w + 2 * wall);

module outline(o = 0) {
  if (r + o > 0.01) offset(r = r + o) square([inner_w - 2 * r, inner_d - 2 * r], center = true);
  else offset(delta = o) square([inner_w, inner_d], center = true);
}

// y positions of the hooks along a side
function hook_ys() = [for (i = [0:hooks - 1]) (i - (hooks - 1) / 2) * (inner_d - 2 * r) / hooks];

// Places children once per hook, in the hook's own coordinates: base on the lid's underside, beam down, catch
// towards the wall (+x on the right side, mirrored on the left).
module at_hooks() {
  for (m = [0, 1]) mirror([m, 0, 0]) for (y = hook_ys())
    translate([inner_w / 2 - side - hook_t, y, box_h]) mirror([0, 0, 1]) children();
}

module box() {
  difference() {
    linear_extrude(height = box_h) outline(wall);
    translate([0, 0, floor_t]) linear_extrude(height = box_h) outline();
    at_hooks() translate([hook_t + side, 0, hook_l]) snap_window(hook_w, hook_t, overhang, wall, "slide", removable);
  }
}

// The lid as it sits on the box, hooks reaching down inside the walls.
module lid() {
  translate([0, 0, box_h]) linear_extrude(height = lid_t) outline(wall);
  at_hooks() snap_hook(hook_w, hook_t, overhang, removable = removable);
}

box();
// the lid upside down next to the box, 10 mm apart
translate([0, inner_d + 2 * wall + 10, box_h + lid_t]) rotate([180, 0, 0]) lid();

// @i18n en
//   inner_w => Inside width
//   inner_d => Inside depth
//   inner_h => Inside height
//   corner => Corner radius
//   wall => Wall
//   floor_t => Floor
//   hooks => Hooks per side
//   hook_w => Hook width
//   hook_t => Hook thickness
//   overhang => Catch depth
//   removable => Pull-off catches
//   lid_t => Lid thickness

// @i18n de
//   Box => Dose
//   Snap hooks => Schnapphaken
//   Lid => Deckel
//   inner_w => Innenbreite
//   inner_d => Innentiefe
//   inner_h => Innenhöhe
//   corner => Eckenradius
//   wall => Wandstärke
//   floor_t => Bodenstärke
//   hooks => Haken je Seite
//   hook_w => Hakenbreite
//   hook_t => Hakenstärke
//   overhang => Rastmaß
//   removable => Abziehbar
//   lid_t => Deckelstärke
//   Inside width (mm); the hooks sit on these two sides => Innenbreite (mm); an diesen beiden Seiten sitzen die Haken
//   Inside depth (mm) => Innentiefe (mm)
//   Inside height (mm) => Innenhöhe (mm)
//   Corner radius inside (mm) => Eckenradius innen (mm)
//   Wall thickness (mm) => Wandstärke (mm)
//   Floor thickness (mm) => Bodenstärke (mm)
//   Hooks per side => Haken je Seite
//   Width of each hook (mm) => Breite jedes Hakens (mm)
//   Thickness of the springy beam (mm); thinner bends more easily => Stärke der Federzunge (mm); dünner biegt sich leichter
//   How far the catch reaches into the wall (mm) => Wie weit die Rastnase in die Wand greift (mm)
//   Sloped catches: the lid pulls off by hand (otherwise press the catches in through the windows to open) => Schräge Rastnasen: Der Deckel lässt sich von Hand abziehen (sonst zum Öffnen die Rastnasen durch die Fenster eindrücken)
//   Thickness of the lid (mm) => Deckelstärke (mm)
