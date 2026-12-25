/**
 * Test pieces ("Probestück") for the fits a part uses: the library reports each fit while the app renders
 * with `-D p2f_trace=true`; a small ring or frame with exactly that fit can be printed before the whole part.
 */
import type { Mate } from "./feedback.js";

export type FitName = "loose" | "slide" | "press";

/** How many sizes each kind of fit has. gap: only the clearance, in the part's own geometry (a lid's edge, a thread). */
export const FIT_SIZES = { round: 1, pocket: 2, peg: 1, gap: 0 } as const;

export interface FitUse {
  kind: keyof typeof FIT_SIZES;
  /** Diameter (round, peg) or [x, y] (pocket) of the nominal object, mm; empty for a gap. */
  size: number[];
  fit: FitName;
  mate: Mate;
}

export const TRACE_DEFINES = ["-D", "p2f_trace=true"];

const FIT_ECHO = /^"?P2F_FIT\|(round|pocket|peg|gap)\|([^|]+)\|(loose|slide|press)\|(external|printed|thread)"?$/;

/** The distinct fits from a render's echoes, in order of appearance. */
export function parseFitEchoes(echoes: string[]): FitUse[] {
  const out = new Map<string, FitUse>();
  for (const e of echoes) {
    const m = FIT_ECHO.exec(e.trim());
    if (!m) continue;
    const gap = m[1] === "gap";
    const size = gap ? [] : m[2]!.replace(/[[\]\s]/g, "").split(",").map(Number);
    if ((!gap && size.length === 0) || !size.every((n) => Number.isFinite(n) && n > 0)) continue;
    const use: FitUse = { kind: m[1] as FitUse["kind"], size: size.map(round), fit: m[3] as FitName, mate: m[4] as FitUse["mate"] };
    const key = fitKey(use);
    if (!out.has(key)) out.set(key, use);
  }
  const uses = [...out.values()];
  // Often the part's own geometry next to a hole with the same fit: one line for that clearance is enough.
  return uses.filter((u) => u.kind !== "gap" || !uses.some((o) => o.kind !== "gap" && o.fit === u.fit && o.mate === u.mate));
}

/** Whether a small test piece tells something: not for a gap to a real object of unknown shape, e.g. a drawer. */
export const hasProbe = (u: FitUse): boolean => u.kind !== "gap" || u.mate !== "external";

/** Echo lines that only exist for the trace, hidden from the log. */
export function isFitEcho(echo: string): boolean {
  return FIT_ECHO.test(echo.trim());
}

export function fitKey(u: FitUse): string {
  return `${u.kind}|${u.size.join("x")}|${u.fit}|${u.mate}`;
}

function round(n: number): number {
  return Number(n.toFixed(3));
}

const WALL = 2.4;
const H = 6;

/**
 * OpenSCAD code for the test piece: a ring (round), frame (pocket) or pin on a plate (peg) with the fit cut through it. For a fit
 * between two printed parts a matching peg is printed next to the ring. A gap between printed parts gets a frame with
 * a block, one in a thread a bolt with a nut (the rounded thread of the calibration and the screw-top jar).
 */
export function probeCode(u: FitUse, print = "// @print layer=0.2 walls=3 infill=20% pattern=grid support=off brim=auto"): string {
  const [a = 0, b = 0] = u.size;
  const fit = `"${u.fit}"`;
  const mate = `"${u.mate}"`;
  const lines = ["// Partailor test piece for one fit of a part.", "include <partailor.scad>", print, ""];
  if (u.kind === "gap" && u.mate === "thread") {
    lines.push(
      `d = 16;`,
      `pitch = 3;`,
      `e = 0.57;`,
      `c = p2f_thread_gap(${fit}) / 2;`,
      `module thread(r, h) linear_extrude(height = h, twist = -360 * h / pitch, slices = ceil(h / pitch * 36), convexity = 4)`,
      `  translate([e, 0]) circle(r = r, $fn = 72);`,
      `cylinder(d = d + 8, h = 3, $fn = 6);`,
      `intersection() {`,
      `  translate([0, 0, 2.99]) thread(d / 2 - e, 9.01);`,
      `  cylinder(r1 = d / 2 + 10.5, r2 = d / 2 - 1.5, h = 12, $fn = 72);`,
      `}`,
      `translate([d + 16, 0, 0]) difference() {`,
      `  cylinder(d = (d + 8) / cos(30), h = ${H + 2}, $fn = 6);`,
      `  translate([0, 0, -0.01]) thread(d / 2 - e + c, ${H + 2.02});`,
      `  for (z = [0, ${H + 2}]) translate([0, 0, z]) cylinder(r1 = d / 2 + c + 0.8, r2 = d / 2 + c - 1.6, h = 2.4, center = true, $fn = 72);`,
      `}`,
    );
  } else if (u.kind === "gap") {
    lines.push(
      `s = [20, 12];`,
      `g = p2f_side(${fit}, ${mate});   // on each side of the block`,
      `difference() {`,
      `  translate([-g - ${WALL}, -g - ${WALL}, 0]) cube([s[0] + 2 * (g + ${WALL}), s[1] + 2 * (g + ${WALL}), ${H}]);`,
      `  translate([-g, -g, -0.01]) cube([s[0] + 2 * g, s[1] + 2 * g, ${H + 0.02}]);`,
      `}`,
      `translate([s[0] + 10, 0, 0]) cube([s[0], s[1], ${H + 6}]);`,
    );
  } else if (u.kind === "round") {
    lines.push(
      `d = ${a};`,
      `hd = fit_hole_d(d, ${fit}, ${mate});`,
      `od = hd + 2 * ${WALL};`,
      `difference() {`,
      `  cylinder(d = od, h = ${H}, $fn = p2f_fn(od));`,
      `  fit_hole(d, ${H}, ${fit}, ${mate});`,
      `}`,
    );
    if (u.mate === "printed") lines.push(`translate([od / 2 + 5 + d / 2, 0, 0]) fit_peg(d, ${H + 6}, ${fit});`);
  } else if (u.kind === "peg") {
    // A short pin for the real hole, standing on a small plate that is easy to hold.
    lines.push(
      `d = ${a};`,
      `pd = fit_peg_d(d, ${fit}, ${mate});`,
      `p = max(10, d + 6);`,
      `translate([-p / 2, -p / 2, 0]) cube([p, p, 1.6]);`,
      `cylinder(d = pd, h = 1.6 + ${H + 2}, $fn = p2f_fn(pd));`,
    );
  } else {
    lines.push(
      `s = [${a}, ${b}];`,
      `g = ${u.mate === "printed" ? `p2f_gap(${fit}, "printed") / 2` : `p2f_gap(${fit}, "external")`};`,
      `difference() {`,
      `  translate([-(s[0] + g) / 2 - ${WALL}, -(s[1] + g) / 2 - ${WALL}, 0]) cube([s[0] + g + 2 * ${WALL}, s[1] + g + 2 * ${WALL}, ${H}]);`,
      `  translate([0, 0, ${H / 2}]) fit_pocket([s[0], s[1], ${H}], ${fit}, ${mate}, center = true);`,
      `}`,
    );
  }
  return lines.join("\n") + "\n";
}

/** Short ASCII tag for file names, e.g. `24.2mm_slide` or `60x22mm_press`. */
export function probeTag(u: FitUse, fitLabel: string = u.fit): string {
  return u.size.length ? `${u.size.join("x")}mm_${fitLabel}` : fitLabel;
}
