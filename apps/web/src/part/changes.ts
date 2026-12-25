/** What changed between two saved versions of a part, for the list under each version in My parts. */
import { parseCustomizer, parseTranslations, type Param } from "@partailor/core";

export interface VersionData {
  code: string;
  values: Record<string, unknown>;
}

export interface Change {
  label: string;
  from: string;
  to: string;
}

export interface VersionChanges {
  changes: Change[];
  /** The code changed apart from the parameter values (e.g. an AI edit or other print settings). */
  codeChanged: boolean;
}

export function versionChanges(prev: VersionData, cur: VersionData, lang: string): VersionChanges {
  const prevParams = new Map(parseCustomizer(prev.code).map((p) => [p.name, p]));
  const tr = parseTranslations(cur.code, lang);
  const changes: Change[] = [];
  for (const p of parseCustomizer(cur.code)) {
    const before = prevParams.get(p.name);
    if (!before) continue;
    const a = prev.values[p.name] ?? before.default;
    const b = cur.values[p.name] ?? p.default;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    changes.push({ label: tr[p.name] ?? humanize(p.name), from: showValue(p, a, tr, lang), to: showValue(p, b, tr, lang) });
  }
  return { changes, codeChanged: normalize(prev.code) !== normalize(cur.code) };
}

export function showValue(p: Param, v: unknown, tr: Record<string, string>, lang: string): string {
  if (p.type === "enum") {
    const label = p.options.find((o) => o.value === v)?.label ?? String(v);
    return tr[label] ?? label;
  }
  if (typeof v === "number") return v.toLocaleString(lang, { maximumFractionDigits: 3 });
  if (typeof v === "boolean") return v ? "✓" : "✗";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "number" ? x.toLocaleString(lang, { maximumFractionDigits: 3 }) : String(x))).join(" × ");
  return String(v);
}

export function humanize(name: string) {
  const s = name.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const normalize = (code: string) => code.replace(/\s+/g, " ").trim();
