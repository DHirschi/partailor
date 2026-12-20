/**
 * A part as one self-contained .scad file for online customizers such as MakerWorld's Parametric Model Maker,
 * which cannot load our include files. Layout: the part's parameters, then a "Fit" group (material and an overall
 * tighter/normal/looser choice), then the generic starting clearances and the fit library, then the rest of the
 * part. People there have no calibrated profile, so the starting values stand in, with a pointer to Partailor.
 */
import { parseCustomizer } from "./customizer.js";
import { defaultProfile, FITS, MATERIALS, threadFits, type Material } from "./profile.js";

/** Shift of every clearance (mm) for the "Fit" choice. Strings, since online customizers mishandle negative numbers. */
export const FIT_ADJUST = { tighter: -0.1, normal: 0, looser: 0.1 } as const;

/** Parameter names the export adds; a part that already uses one cannot be exported (fit_code it keeps as is). */
export const MAKERWORLD_PARAMS = ["print_material", "fit_adjust"] as const;

export const PARTAILOR_URL = "https://github.com/dhirschi/partailor";

const LIB_INCLUDE = /^\s*(include|use)\s*<\s*(partailor|print2fit)\.scad\s*>\s*;?\s*$/;
const PROFILE_INCLUDE = /^\s*include\s*<\s*partailor_profile\.scad\s*>\s*;?\s*$/;
const HIDDEN = /^\s*\/\*\s*\[\s*Hidden\s*\]\s*\*\/\s*$/i;
const DEFINITION = /^\s*(module|function)\s/;
const KEEP_IN_HEAD = /^\s*(\/\/.*|\/\*.*\*\/\s*|)$/;

/** Drops the Partailor-only comments: `// @…` directives and the `// @i18n` translation blocks. */
export function stripDirectives(lines: string[]): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/^\/\/ @i18n\b/.test(line)) {
      inBlock = true;
      continue;
    }
    if (inBlock && /^\/\//.test(line)) continue;
    inBlock = false;
    if (/^\s*\/\/ ?@/.test(line)) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1]!.trim() === "") out.pop();
  return out;
}

const num = (v: number) => String(Number(v.toFixed(4)));

/** The starting clearances of one material: printed, external and thread fits (loose, slide, press), then hole compensation. */
function startingRow(material: Material): string {
  const p = defaultProfile(material);
  const t = threadFits(p);
  return `[${[...FITS.map((f) => p.printed[f]), ...FITS.map((f) => p.external[f]), ...FITS.map((f) => t[f]), p.holeComp].map(num).join(", ")}]`;
}

/** The hidden profile block: starting values chosen by print_material, shifted by fit_adjust. */
function profileBlock(): string[] {
  const [first, ...rest] = MATERIALS;
  const choice = rest.map((m) => `print_material == "${m}" ? ${startingRow(m)} :`);
  const vars = ["printed", "external", "thread"].flatMap((mate, i) => FITS.map((f, j) => `p2f_${mate}_${f} = p2f_start[${i * 3 + j}];`));
  return [
    "// Starting clearances (mm, on the diameter) for a 0.4 mm nozzle, by material:",
    "// printed loose/slide/press, external loose/slide/press, thread loose/slide/press, hole compensation.",
    `p2f_start = ${choice.join(" ")} ${startingRow(first)};`,
    "// partailor.scad adds this to every clearance (also to a fit code's).",
    `p2f_fit_offset = fit_adjust == "tighter" ? ${num(FIT_ADJUST.tighter)} : fit_adjust == "looser" ? ${num(FIT_ADJUST.looser)} : 0;`,
    'p2f_profile_name = str("Partailor starting values · ", print_material);',
    "p2f_calibrated = false;",
    "p2f_material = print_material;",
    ...vars,
    "p2f_hole_comp = p2f_start[9];",
    "p2f_hole_deltas = [];",
  ];
}

export interface MakerworldOptions {
  /** Default of the material choice. */
  material?: Material;
  url?: string;
}

/**
 * @param source   the part (with `include <partailor.scad>` or without), current values already written in
 * @param library  partailor.scad
 */
export function makerworldScad(source: string, library: string, opts: MakerworldOptions = {}): string {
  const url = opts.url ?? PARTAILOR_URL;
  const material = opts.material ?? "PLA";
  const names = parseCustomizer(source).map((p) => p.name);
  const taken = names.filter((n) => (MAKERWORLD_PARAMS as readonly string[]).includes(n));
  const ownCode = names.includes("fit_code");
  if (taken.length) throw new Error(`makerworld_param:${taken.join(",")}`);

  const all = source.replace(/\r\n/g, "\n").split("\n");
  const usesLib = all.some((l) => LIB_INCLUDE.test(l));
  const lines = stripDirectives(all.filter((l) => !LIB_INCLUDE.test(l)));
  const header = [
    `// Made with Partailor, ${url}`,
    "// Paste your Partailor fit code under \"Fit\" and this part uses your printer's calibrated clearances. Without",
    "// one it uses generic starting values; if parts wobble or jam, change \"fit_adjust\".",
  ];
  if (!usesLib) return [...header, "", ...lines, ""].join("\n");

  // Where the parameters end: the Hidden group, the first module or function, else after the last parameter.
  let cut = lines.findIndex((l) => HIDDEN.test(l) || DEFINITION.test(l));
  if (cut < 0) {
    const last = Math.max(0, ...parseCustomizer(lines.join("\n")).map((p) => p.line));
    cut = last;
  }
  // Statements among the parameters may use the library, so they move behind it; parameters and comments stay.
  const paramLines = new Set(parseCustomizer(lines.slice(0, cut).join("\n")).map((p) => p.line - 1));
  const head: string[] = [];
  const moved: string[] = [];
  let inComment = false;
  lines.slice(0, cut).forEach((l, i) => {
    const comment = inComment || /^\s*\/\*/.test(l);
    if (comment) inComment = !l.includes("*/");
    (comment || paramLines.has(i) || KEEP_IN_HEAD.test(l) ? head : moved).push(l);
  });
  const tail = lines.slice(cut).filter((l) => !HIDDEN.test(l));
  const lib = library
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => !PROFILE_INCLUDE.test(l))
    .join("\n")
    .trim();
  while (head.length && head[head.length - 1]!.trim() === "") head.pop();

  return [
    ...header,
    "// The fit library below (partailor.scad) is under the MIT licence.",
    "",
    ...head,
    "",
    "/* [Fit] */",
    ...(ownCode
      ? []
      : [
          "// Your fit code from the free Partailor app (Profile, after the calibration print); empty = starting values",
          'fit_code = ""; // 40',
        ]),
    "// Material of the print (sets the starting clearances; snap hooks bend more in PETG and TPU)",
    `print_material = "${material}"; // [${MATERIALS.join(", ")}]`,
    "// All fits of this part: tighter if parts wobble, looser if they jam (0.1 mm per step)",
    'fit_adjust = "normal"; // [tighter:Tighter, normal:Normal, looser:Looser]',
    "",
    "/* [Hidden] */",
    ...profileBlock(),
    "",
    "// ======== partailor.scad (MIT) ========",
    lib,
    "// ======== end of partailor.scad ========",
    "",
    ...moved,
    ...tail,
    "",
    "p2f_code_status();",
    "",
  ].join("\n");
}
