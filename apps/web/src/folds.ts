/**
 * Which parameter groups are folded, remembered per part shape: a part is recognised by its parameter
 * names, so a template, its saved copies and a reopened part share the same state.
 */
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

const KEY = storageKey("folded");
/** Oldest entries go first beyond this many, so the entry cannot grow without end. */
const KEEP = 200;

type Folds = Record<string, string[]>;

export const foldKey = (paramNames: string[]) => [...paramNames].sort().join(",");

export function readFolded(key: string, store?: Storage): Set<string> {
  return new Set(readJson<Folds>(KEY, {}, store)[key] ?? []);
}

export function writeFolded(key: string, folded: Set<string>, store?: Storage) {
  const all = readJson<Folds>(KEY, {}, store);
  delete all[key]; // re-inserted last: the most recently used stays
  if (folded.size > 0) all[key] = [...folded];
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - KEEP))) delete all[old];
  writeJson(KEY, all, store);
}
