/**
 * Library actions built on the `LibraryStore` interface, so they work the same for the server and
 * the browser library: sorting the list, renaming or removing a tag on every part, copying a part.
 */
import type { LibraryStore, PartSummary } from "@partailor/core";
import { storageKey } from "../mode";
import { readText, writeText } from "../storage";

export const SORTS = ["changed", "created", "name"] as const;
export type Sort = (typeof SORTS)[number];

/** Newest change first (as the store lists them), newest created first, or by name. */
export function sortParts<T extends Pick<PartSummary, "name" | "createdAt">>(parts: T[], sort: Sort, locale?: string): T[] {
  if (sort === "changed") return parts;
  const out = [...parts];
  if (sort === "created") return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  return out.sort((a, b) => collator.compare(a.name, b.name));
}

const SORT_KEY = storageKey("librarySort");

export function loadSort(store?: Storage): Sort {
  const v = readText(SORT_KEY, store);
  return (SORTS as readonly string[]).includes(v ?? "") ? (v as Sort) : "changed";
}

export const saveSort = (sort: Sort, store?: Storage) => void writeText(SORT_KEY, sort === "changed" ? null : sort, store);

/**
 * A part's tags with `from` (any case) replaced by `to`, or removed when `to` is empty. Keeps the
 * position; when the part already has `to`, the two merge. `undefined` when nothing changes.
 */
export function retag(tags: string[], from: string, to: string): string[] | undefined {
  const lower = from.toLocaleLowerCase();
  const i = tags.findIndex((t) => t.toLocaleLowerCase() === lower);
  if (i < 0) return undefined;
  const clean = to.replace(/\s+/g, " ").trim();
  const next = [...tags];
  if (clean) next[i] = clean;
  else next.splice(i, 1);
  const seen = new Set<string>();
  const out = next.filter((t) => !seen.has(t.toLocaleLowerCase()) && seen.add(t.toLocaleLowerCase()));
  return out.length === tags.length && out.every((t, k) => t === tags[k]) ? undefined : out;
}

/** Renames a tag on every part (or removes it with an empty `to`). Returns how many parts changed. */
export async function renameTag(lib: LibraryStore, from: string, to: string): Promise<number> {
  let changed = 0;
  for (const p of await lib.listParts()) {
    const next = retag(p.tags, from, to);
    if (next && (await lib.setTags(p.id, next))) changed++;
  }
  return changed;
}

/** At most 120 characters, like every part name. */
export function copyName(name: string, suffix: string): string {
  const tail = ` (${suffix})`;
  return name.slice(0, 120 - tail.length).trimEnd() + tail;
}

/**
 * A new part from version `n` of a part: code, values, profile, chat, preview and tags, without the
 * other versions and the print feedback.
 */
export async function duplicatePart(lib: LibraryStore, id: string, n: number, name: string): Promise<{ id: string; n: number } | undefined> {
  const [part, v, thumbnail] = await Promise.all([lib.getPart(id), lib.getVersion(id, n), lib.thumbnail(id, n)]);
  if (!part || !v) return undefined;
  const created = await lib.createPart(name, {
    code: v.code,
    values: v.values,
    profile: v.profile,
    ...(v.chat != null ? { chat: v.chat } : {}),
    ...(thumbnail ? { thumbnail } : {}),
    ...(v.note ? { note: v.note } : {}),
  });
  if (part.tags.length) await lib.setTags(created.id, part.tags);
  return created;
}
