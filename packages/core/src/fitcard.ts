/**
 * The fit card: a fit profile as plain text to paste into any AI assistant or CAD chat (Claude, ChatGPT, Open Maker, …),
 * so parts designed there get the user's clearances. The fit code (fitcode.ts) is for partailor.scad only; other tools
 * cannot read it. Always in English, as the reader is an AI; it answers in the user's language.
 */
import { layersFor, minWall } from "./print.js";
import { calibrationState, FITS, HOLE_TYPES, materialName, nozzleOf, screwHoleDiameter, threadFits, type FitProfile, type FitTable, type HoleType } from "./profile.js";

const mm = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
const HOLES: Record<HoleType, string> = { insert: "heat-set insert", tap: "screw cuts its own thread", through: "screw passes freely" };

/** Where a row's values come from. */
function origin(p: FitProfile, table: "printed" | "external" | "thread"): string {
  if (p.history?.some((h) => h.source === "feedback" && h.changes.some((c) => c.what.startsWith(`${table}.`)))) return "adjusted from rated prints";
  if (p.calibratedAt[table]) return "measured";
  if (table === "thread" && !p.thread) return "not measured, taken from printed parts";
  return "starting value, not measured";
}

export function fitCard(p: FitProfile): string {
  const nozzle = nozzleOf(p);
  const material = materialName(p) + (p.ownMaterial === undefined ? "" : ` (behaves like ${p.material})`);
  const row = (name: string, t: FitTable, table: "printed" | "external" | "thread") => `- ${name}: ${FITS.map((f) => `${f} ${mm(t[f])}`).join(", ")} (${origin(p, table)})`;
  const screws = HOLE_TYPES.flatMap((type) => Object.keys(p.holes?.[type] ?? {}).map((size) => `- ${size.replace(/^wood/, "wood screw ")}, ${HOLES[type]}: model ${mm(screwHoleDiameter(p, type, size)!)} mm`));
  return [
    "# Fit card of my 3D printer",
    "Use these values for every part you design for me, instead of typical clearances. Answer in the language I write in.",
    "",
    `Printer: ${p.printer}, ${nozzle} mm nozzle, ${material}`,
    `Layer heights: ${layersFor(nozzle).join(", ")} mm; walls at least ${minWall(nozzle)} mm`,
    "",
    "## Clearances (mm)",
    "Always the TOTAL difference between the two modelled sizes: on the diameter, or across the full width. Not per side, not on the radius. Negative means interference.",
    row("Printed part in printed part", p.printed, "printed"),
    row("Printed part with a real object (rod, bearing, magnet)", p.external, "external"),
    row("Printed thread in printed thread", threadFits(p), "thread"),
    "loose = drops in, slide = moves by hand without wobble, press = holds by friction.",
    ...(screws.length ? ["", "## Tested screw holes (diameter)", ...screws] : []),
    "",
    "## Rules",
    `1. Hole for a real object: measured size + clearance. Example: 8 mm rod that slides = ${mm(8 + p.external.slide)} mm hole.`,
    `2. Pin for a real hole: hole size - clearance. Example: 8 mm hole, pin that slides = ${mm(8 - p.external.slide)} mm.`,
    `3. Two printed parts: the clearance counts once between them. Example: 8.00 mm pin that slides = ${mm(8 + p.printed.slide)} mm hole.`,
    "4. Lids, pockets and grooves: half of the clearance on each side.",
    `5. The clearances already include that holes print smaller here. Add nothing on top, and leave the slicer's hole compensation at 0. Only holes without a fit from this card get ${mm(p.holeComp)} mm more on the diameter; the inside of a box or container is not such a hole and stays as asked.`,
    "6. Keep every clearance as a named parameter, and tell me which fit you used where.",
    `7. ${calibrationState(p) === "full" ? "Before a large part, offer a small test piece with the same fit." : "Not all of these values are measured on my printer yet: offer a small test piece with the same fit first."}`,
    "",
  ].join("\n");
}
