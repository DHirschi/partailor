/** The templates picked last, newest first, for the "Recently used" row. */
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

const KEY = storageKey("recentTemplates");
export const RECENT_SHOWN = 4;

export const readRecent = (store?: Storage): string[] => {
  const list = readJson<unknown>(KEY, [], store);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
};

export function noteRecent(id: string, store?: Storage): string[] {
  const next = [id, ...readRecent(store).filter((x) => x !== id)].slice(0, RECENT_SHOWN);
  writeJson(KEY, next, store);
  return next;
}
