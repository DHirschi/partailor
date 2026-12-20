/**
 * Test pieces ("Probestück") for the fits a part uses: the library reports each fit while the app renders
 * with `-D p2f_trace=true`; a small ring or frame with exactly that fit can be printed before the whole part.
 */

export type FitName = "loose" | "slide" | "press";

export interface FitUse {
  kind: "round" | "pocket" | "peg";
  /** Diameter (round, peg) or [x, y] (pocket) of the nominal object, mm. */
  size: number[];
  fit: FitName;
  mate: "external" | "printed";
}

export const TRACE_DEFINES = ["-D", "p2f_trace=true"];

const FIT_ECHO = /^"?P2F_FIT\|(round|pocket|peg)\|([^|]+)\|(loose|slide|press)\|(external|printed)"?$/;

/** The distinct fits from a render's echoes, in order of appearance. */
export function parseFitEchoes(echoes: string[]): FitUse[] {
  const out = new Map<string, FitUse>();
  for (const e of echoes) {
    const m = FIT_ECHO.exec(e.trim());
    if (!m) continue;
    const size = m[2]!.replace(/[[\]\s]/g, "").split(",").map(Number);
    if (size.length === 0 || !size.every((n) => Number.isFinite(n) && n > 0)) continue;
    const use: FitUse = { kind: m[1] as FitUse["kind"], size: size.map(round), fit: m[3] as FitName, mate: m[4] as FitUse["mate"] };
    const key = fitKey(use);
    if (!out.has(key)) out.set(key, use);
  }
  return [...out.values()];
}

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
 * between two printed parts a matching peg is printed next to the ring.
 */
export function probeCode(u: FitUse, print = "// @print layer=0.2 walls=3 infill=20% pattern=grid support=off brim=auto"): string {
  const [a = 0, b = 0] = u.size;
  const fit = `"${u.fit}"`;
  const mate = `"${u.mate}"`;
  const lines = ["// Partailor test piece for one fit of a part.", "include <partailor.scad>", print, ""];
  if (u.kind === "round") {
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
  return `${u.size.join("x")}mm_${fitLabel}`;
}
