/** Tag filter for the library list: pure helpers, plus the remembered selection. */
import { storageKey } from "../mode";
import { readJson, writeText } from "../storage";

const KEY = storageKey("libraryTags");
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const has = (tags: string[], tag: string) => tags.some((t) => same(t, tag));

/** Parts that carry every selected tag (case-insensitive). */
export function filterByTags<T extends { tags: string[] }>(parts: T[], selected: string[]): T[] {
  return parts.filter((p) => selected.every((s) => has(p.tags, s)));
}

/**
 * The chips to show: every tag on the parts left after filtering, with how many of them carry it,
 * plus the selected tags (even when no part has them any more, so they can be switched off).
 * Selected first, then by count, then by name.
 */
export function tagChips(parts: { tags: string[] }[], selected: string[]): { tag: string; count: number; on: boolean }[] {
  const shown = filterByTags(parts, selected);
  const counts = new Map<string, { tag: string; count: number }>();
  for (const p of shown)
    for (const t of p.tags) {
      const k = t.toLocaleLowerCase();
      const c = counts.get(k) ?? { tag: t, count: 0 };
      c.count++;
      counts.set(k, c);
    }
  const on = selected.map((s) => ({ tag: counts.get(s.toLocaleLowerCase())?.tag ?? s, count: counts.get(s.toLocaleLowerCase())?.count ?? 0, on: true }));
  const off = [...counts.values()]
    .filter((c) => !has(selected, c.tag))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .map((c) => ({ ...c, on: false }));
  return [...on, ...off];
}

/** Every tag used in the library, for suggestions, sorted by name. */
export function allTags(parts: { tags: string[] }[]): string[] {
  const out = new Map<string, string>();
  for (const p of parts) for (const t of p.tags) if (!out.has(t.toLocaleLowerCase())) out.set(t.toLocaleLowerCase(), t);
  return [...out.values()].sort((a, b) => a.localeCompare(b));
}

export function loadSelected(store?: Storage): string[] {
  const v = readJson<unknown>(KEY, [], store);
  return Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
}

/** When storage is full or blocked the filter just is not remembered. */
export const saveSelected = (tags: string[], store?: Storage) =>
  void writeText(KEY, tags.length ? JSON.stringify(tags) : null, store);
