/**
 * Print settings that travel with a part: one `// @print ...` line in its code. They go into the 3MF as
 * per-object settings, which Bambu Studio applies on top of the printer and filament presets chosen there.
 */

import { DEFAULT_NOZZLE, type Nozzle } from "./profile.js";

/** Layer heights (mm) per nozzle, as the slicers' standard profiles have them. */
const LAYERS: Record<Nozzle, readonly number[]> = {
  0.2: [0.06, 0.08, 0.1, 0.12, 0.14],
  0.4: [0.08, 0.12, 0.16, 0.2, 0.24, 0.28],
  0.6: [0.18, 0.24, 0.3, 0.36, 0.42],
  0.8: [0.24, 0.32, 0.4, 0.48, 0.56],
};
export const layersFor = (nozzle: Nozzle): readonly number[] => LAYERS[nozzle];

/** Width of a printed line (mm), as the slicers use it. */
export const lineWidth = (nozzle: Nozzle = DEFAULT_NOZZLE): number => Math.round((nozzle + 0.02) * 100) / 100;
/** Two lines side by side: walls thinner than this are weak (mm). */
export const minWall = (nozzle: Nozzle = DEFAULT_NOZZLE): number => Math.round(nozzle * 20) / 10;

/** The layer height for a nozzle. Code is written for a 0.4 mm nozzle: a height another one does not have moves in proportion. */
function layerFor(nozzle: Nozzle, n: number): number {
  return nearest(LAYERS[nozzle], LAYERS[nozzle].includes(n) ? n : (n * nozzle) / DEFAULT_NOZZLE);
}

export const PATTERNS = ["grid", "gyroid", "cubic", "honeycomb", "lightning"] as const;
export const SUPPORTS = ["off", "tree", "normal"] as const;
export const BRIMS = ["auto", "off", "outer"] as const;

export type Pattern = (typeof PATTERNS)[number];
export type Support = (typeof SUPPORTS)[number];
export type Brim = (typeof BRIMS)[number];

export interface PrintSettings {
  /** Layer height, mm. */
  layer: number;
  /** Wall loops (perimeters). */
  walls: number;
  /** Sparse infill density, percent. */
  infill: number;
  pattern: Pattern;
  support: Support;
  brim: Brim;
}

/** Sturdy defaults for functional parts on a 0.4 mm nozzle. */
export const DEFAULT_PRINT: PrintSettings = { layer: 0.2, walls: 3, infill: 20, pattern: "gyroid", support: "off", brim: "auto" };

const LINE = /^[ \t]*\/\/[ \t]*@print\b(.*)$/m;

/** Reads the `// @print` line for a nozzle; values that are missing or invalid stay at the defaults. */
export function parsePrintSettings(code: string, nozzle: Nozzle = DEFAULT_NOZZLE): { settings: PrintSettings; found: boolean } {
  const m = LINE.exec(code);
  const settings = { ...DEFAULT_PRINT, layer: layerFor(nozzle, DEFAULT_PRINT.layer) };
  if (!m) return { settings, found: false };
  for (const [, key, raw] of m[1]!.matchAll(/(\w+)\s*=\s*([^\s,;]+)/g)) {
    const value = raw!.replace(/%$/, "").toLowerCase();
    const n = Number(value.replace(",", "."));
    switch (key!.toLowerCase()) {
      case "layer":
        if (Number.isFinite(n)) settings.layer = layerFor(nozzle, n);
        break;
      case "walls":
        if (Number.isFinite(n)) settings.walls = clamp(Math.round(n), 1, 10);
        break;
      case "infill":
        if (Number.isFinite(n)) settings.infill = clamp(Math.round(n), 0, 100);
        break;
      case "pattern":
        if ((PATTERNS as readonly string[]).includes(value)) settings.pattern = value as Pattern;
        break;
      case "support":
        if ((SUPPORTS as readonly string[]).includes(value)) settings.support = value as Support;
        break;
      case "brim":
        if ((BRIMS as readonly string[]).includes(value)) settings.brim = value as Brim;
        break;
    }
  }
  return { settings, found: true };
}

/** The code without its `// @print` line, and that line. */
export function takePrintLine(code: string): { line?: string; rest: string } {
  const m = LINE.exec(code);
  if (!m) return { rest: code };
  return { line: m[0], rest: code.slice(0, m.index) + code.slice(m.index + m[0].length).replace(/^\n/, "") };
}

export function printLine(s: PrintSettings): string {
  return `// @print layer=${s.layer} walls=${s.walls} infill=${s.infill}% pattern=${s.pattern} support=${s.support} brim=${s.brim}`;
}

/** Writes the settings into the code: replaces the `// @print` line, or adds one after the leading includes. */
export function setPrintSettings(code: string, s: PrintSettings): string {
  const line = printLine(s);
  if (LINE.test(code)) return code.replace(LINE, line);
  const lines = code.split("\n");
  let at = 0;
  while (at < lines.length && /^\s*(include|use)\s*</.test(lines[at]!)) at++;
  lines.splice(at, 0, line);
  return lines.join("\n");
}

/**
 * Bambu Studio / OrcaSlicer per-object setting keys and values. Hole compensation stays 0 on the object: Partailor's
 * holes already have the profile's compensation in their shape, so a value set for models from elsewhere must not
 * add to it.
 */
export function bambuObjectSettings(s: PrintSettings): Record<string, string> {
  return {
    xy_hole_compensation: "0",
    layer_height: String(s.layer),
    wall_loops: String(s.walls),
    sparse_infill_density: `${s.infill}%`,
    sparse_infill_pattern: s.pattern,
    enable_support: s.support === "off" ? "0" : "1",
    ...(s.support !== "off" ? { support_type: s.support === "tree" ? "tree(auto)" : "normal(auto)" } : {}),
    brim_type: s.brim === "auto" ? "auto_brim" : s.brim === "off" ? "no_brim" : "outer_only",
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function nearest(options: readonly number[], n: number): number {
  return options.reduce((best, o) => (Math.abs(o - n) < Math.abs(best - n) ? o : best));
}
