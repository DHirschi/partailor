/**
 * Asks once whether the user would like to support Partailor: after the `AFTER`th part download, a card with the
 * support link appears; once closed (either way) it never comes back. Nothing happens without a support link.
 */
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

const KEY = storageKey("support");
export const AFTER = 10;
/** Fired on window when the state changes, so the card can update. */
export const SUPPORT_CHANGED = "partailor:support";

interface State {
  downloads: number;
  done: boolean;
}

function read(store?: Storage): State {
  const s = readJson<Partial<State> | null>(KEY, {}, store) ?? {};
  return { downloads: Number(s.downloads) || 0, done: s.done === true };
}

function write(store: Storage | undefined, s: State) {
  writeJson(KEY, s, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SUPPORT_CHANGED));
}

export function noteDownload(store?: Storage) {
  const s = read(store);
  if (!s.done) write(store, { ...s, downloads: s.downloads + 1 });
}

export const supportDone = (store?: Storage) => write(store, { ...read(store), done: true });

/** Whether the card is due; never without a support link. */
export function supportDue(url: string, store?: Storage): boolean {
  if (!url) return false;
  const s = read(store);
  return !s.done && s.downloads >= AFTER;
}
