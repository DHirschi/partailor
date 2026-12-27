/**
 * The fit check of an adapted STL: what may go into the holes a model has, and whether it fits on the user's printer.
 * A mesh only knows a hole's width, so what goes in is a suggestion that the user confirms or changes; nothing is
 * changed without that.
 */
import { holeDelta, screwHoleDiameter, SCREW_HOLES, type Fit, type FitProfile } from "./profile.js";
import type { RoundHole } from "./stlhole.js";
import { holeInUse, stlHole, type StlFeature } from "./stlpart.js";
import { STOCK, type StockPart } from "./stock.js";

/** What goes into a hole. `hole`: any round object, by its diameter. */
export type HoleItem =
  | { kind: "hole"; d: number }
  | { kind: "magnet" | "bearing"; size: string }
  | { kind: "screw"; size: string; type: "through" | "insert" };

/** Holes that are alike, checked and changed together. */
export interface HoleGroup {
  /** Stays the same while other holes are changed. */
  id: string;
  holes: RoundHole[];
  /** Diameter as modelled (mm). */
  diameter: number;
  /** What really gets through: less than the diameter in a coarse mesh (mm). */
  clear: number;
  depth: number;
  through: boolean;
}

export interface HoleCheck {
  /** `blind`: a screw is meant to pass through, but the hole ends inside. */
  verdict: "fits" | "tight" | "loose" | "shallow" | "blind";
  /** Free width the hole has, and should have on this printer (mm). */
  has: number;
  needs: number;
  /** False when no cut helps: it would have to get narrower but is open at one side, or there is too little material. */
  fixable: boolean;
  /** Depth that what goes in needs (mm), where it matters. */
  minDepth?: number;
}

/** The model's holes that no feature changes yet, alike ones together, the widest group last. */
export function holeGroups(holes: readonly RoundHole[], features: readonly StlFeature[]): HoleGroup[] {
  const groups: HoleGroup[] = [];
  for (const h of holes) {
    if (holeInUse(h, features)) continue;
    // One that can only get wider would keep the others from being narrowed.
    const { fill } = stlHole(h);
    const g = groups.find((x) => stlHole(x.holes[0]!).fill === fill && Math.abs(x.diameter - h.diameter) <= 0.05 && x.through === h.through && Math.abs(x.depth - h.depth) <= 0.2);
    if (g) {
      g.holes.push(h);
      g.clear = Math.min(g.clear, h.clear);
    } else {
      groups.push({ id: `${h.diameter.toFixed(2)}-${h.depth.toFixed(1)}-${h.through}-${fill}`, holes: [h], diameter: h.diameter, clear: h.clear, depth: h.depth, through: h.through });
    }
  }
  return groups.sort((a, b) => a.diameter - b.diameter || a.depth - b.depth);
}

/** How much wider than the object a hole may be modelled to still be meant for it (mm). */
const near = (hole: number, d: number, more = 0.6) => hole >= d - 0.15 && hole <= d + more;
/** Bearings used most in prints: first when several have the same size. */
const COMMON = ["608", "625", "623", "688"];
const nominal = (size: string) => Number(/[\d.]+$/.exec(size)![0]);

/** What may go in, the likeliest first; empty when the width says nothing (tiny holes, wide openings). */
export function suggestItems(g: Pick<HoleGroup, "diameter" | "depth" | "through">): HoleItem[] {
  const out: HoleItem[] = [];
  const d = g.diameter;
  const stock = (kind: StockPart["kind"], fits: (p: StockPart) => boolean) =>
    STOCK.filter((p) => p.kind === kind && near(d, p.d) && fits(p)).sort((a, b) => Math.abs(d - a.d) - Math.abs(d - b.d) || Math.abs(g.depth - a.h) - Math.abs(g.depth - b.h) || Number(COMMON.includes(b.name)) - Number(COMMON.includes(a.name)));
  for (const p of stock("bearing", (p) => g.depth >= p.h - 0.6 && g.depth <= p.h + (g.through ? 0.6 : 2))) out.push({ kind: "bearing", size: p.name });
  if (!g.through) for (const p of stock("magnet", (p) => g.depth >= p.h - 0.2 && g.depth <= p.h + 0.8)) out.push({ kind: "magnet", size: p.name });
  if (g.through)
    // From the usual close hole (3.2 for M3) on: narrower ones are for a rod.
    for (const [size] of Object.entries(SCREW_HOLES)
      .flatMap(([size, h]) => (size.startsWith("M") && h.through !== undefined && d >= nominal(size) * 1.045 && d <= h.through + 0.35 ? [[size, Math.abs(d - h.through)] as const] : []))
      .sort((a, b) => a[1] - b[1]))
      out.push({ kind: "screw", size, type: "through" });
  if (d >= 2 && d <= 35) {
    const whole = Math.floor(d + 0.15);
    out.push({ kind: "hole", d: d - whole <= 0.45 ? whole : Math.floor((d + 0.15) * 2) / 2 });
  }
  return out;
}

export const defaultFit = (item: HoleItem): Fit => (item.kind === "hole" ? "slide" : "press");

/** Below the wanted width by this much still counts as fitting; more, and it sticks (mm). */
const SLACK = 0.06;

/** The shortest heat-set inserts sold: about as long as the thread is wide, but no shorter than 3 mm. */
const insertDepth = (size: string) => Math.max(3, nominal(size));

/** Does it fit, printed with this profile? */
export function checkHole(g: HoleGroup, item: HoleItem, fit: Fit, p: FitProfile): HoleCheck {
  const has = g.clear;
  let needs: number;
  let lo: number;
  let hi: number;
  let minDepth = 0;
  if (item.kind === "screw") {
    needs = screwHoleDiameter(p, item.type, item.size)!;
    // A screw only has to pass: from just over its thread to a bit more than usual. An insert needs its exact hole.
    lo = item.type === "through" ? Math.min(needs - SLACK, nominal(item.size) + 0.1 + holeDelta(p, item.type, item.size)) : needs - 0.1;
    if (item.type === "insert") minDepth = insertDepth(item.size);
    hi = item.type === "through" ? needs + 0.4 : needs + 0.1;
  } else {
    const part = item.kind === "hole" ? undefined : STOCK.find((x) => x.name === item.size)!;
    const d = item.kind === "hole" ? item.d : part!.d;
    const { loose, slide, press } = p.external;
    needs = d + p.external[fit];
    lo = needs - SLACK;
    // Wider than halfway to the next fit, it is that one.
    hi = d + (fit === "press" ? Math.min(press + SLACK, (press + slide) / 2) : fit === "slide" ? (slide + loose) / 2 : loose + 0.3);
    minDepth = part?.h ?? 0;
  }
  // Rounded as shown, so the verdict never contradicts the numbers beside it.
  const r = (v: number) => Math.round(v * 100) / 100;
  // Through a plate, a bearing may stand out a little (as in suggestItems).
  const flat = g.depth < minDepth - (g.through ? 0.6 : 0.1);
  // Only the pocket of a magnet or bearing gets deeper with "Make it fit"; elsewhere the width does not matter then.
  const deepens = !g.through && item.kind !== "screw";
  const verdict =
    item.kind === "screw" && item.type === "through" && !g.through ? "blind"
    : flat && !deepens ? "shallow"
    : r(has) < r(lo) ? "tight"
    : r(has) > r(hi) ? "loose"
    : flat ? "shallow"
    : "fits";
  const fixable = verdict === "loose" ? stlHole(g.holes[0]!).fill : verdict === "shallow" ? deepens : verdict !== "blind";
  return { verdict, has: r(has), needs: r(needs), fixable, ...(minDepth ? { minDepth } : {}) };
}

/** The feature that makes the group's holes fit what goes in. */
export function fitHoles(g: HoleGroup, item: HoleItem, fit: Fit): Omit<StlFeature, "n" | "sizes"> {
  const first = stlHole(g.holes[0]!);
  // From the same side where they can be: magnets then all sit on one face.
  const holes = g.holes.map((h) => stlHole(h, h.through && h.axis.reduce((s, v, k) => s + v * first.dir[k]!, 0) < -0.5 ? 1 : 0));
  // The sliders have steps of 0.1 mm from 1 mm on: what lies between is kept exactly, as it was checked.
  const exact = item.kind === "hole" && (item.d < 1 || Math.abs(item.d * 10 - Math.round(item.d * 10)) > 1e-6);
  const start = item.kind === "hole" ? { d: item.d, fit, ...(exact ? { exact } : {}) } : item.kind === "screw" ? { size: item.size, type: item.type } : { size: item.size, fit };
  return { kind: item.kind, pos: first.pos, dir: first.dir, holes, start };
}
