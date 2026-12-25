/** Pure helpers for the open part: which slider values still fit, change detection and file names. */
import type { Param, ScadValue } from "@partailor/core";

function compatible(p: Param, v: ScadValue): boolean {
  switch (p.type) {
    case "number": return typeof v === "number";
    case "boolean": return typeof v === "boolean";
    case "string": return typeof v === "string";
    case "vector": return Array.isArray(v) && v.length === p.default.length;
    case "enum": return p.options.some((o) => o.value === v);
  }
}

/** The values that still fit the (possibly edited) parameter list. */
export function keepCompatible(params: Param[], values: Record<string, ScadValue>): Record<string, ScadValue> {
  const next: Record<string, ScadValue> = {};
  for (const p of params) {
    const v = values[p.name];
    if (v !== undefined && compatible(p, v)) next[p.name] = v;
  }
  return next;
}

/** Order-independent JSON of the changed values. */
export function fingerprintValues(values: Record<string, ScadValue>): string {
  return JSON.stringify(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
}

/** Changes when anything that is saved with a version changes. */
export function partFingerprint(code: string, values: Record<string, ScadValue>, material: string): string {
  return JSON.stringify([code, fingerprintValues(values), material]);
}

/**
 * Whether an unsaved part holds anything to lose: changed sliders, code of its own (not one of the `known` starting
 * codes) or a conversation.
 */
export function hasWork(part: { code: string; values: Record<string, ScadValue>; params: Param[]; talked: boolean }, known: readonly string[]): boolean {
  if (part.talked) return true;
  if (!part.code.trim()) return false;
  if (!known.includes(part.code)) return true;
  return part.params.some((p) => part.values[p.name] !== undefined && JSON.stringify(part.values[p.name]) !== JSON.stringify(p.default));
}

/** ASCII-only file name: some browsers and printer storage drop or mangle umlauts. */
export function fileName(name: string): string {
  const ascii = name
    .trim()
    .replace(/\s*×\s*/g, "x")
    .replace(/[äÄöÖüÜß]/g, (c) => ({ ä: "ae", Ä: "Ae", ö: "oe", Ö: "Oe", ü: "ue", Ü: "Ue", ß: "ss" })[c]!)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
  return ascii.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "partailor-part";
}
