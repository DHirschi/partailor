/**
 * Reminds to download a backup when the library lives only in this browser: Safari may clear the
 * site's data, and a lost phone takes the library with it. After every `EVERY` saved versions
 * since the last backup (or since "later") the app shows a reminder, and also when a version has waited
 * `DAYS` days for a backup (after "later": `DAYS` more days).
 */
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";
const KEY = storageKey("backupReminder");
export const EVERY = 5;
export const DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
/** Fired on window whenever the counter changes, so the reminder can update. */
export const REMINDER_CHANGED = "partailor:backup-reminder";

interface State {
  /** Versions saved since the last backup. */
  saved: number;
  /** Value of `saved` when the user chose "later". */
  snoozedAt: number;
  /** When the first version since the last backup was saved (ms), or since "later". */
  waitingSince?: number;
}

function read(store?: Storage): State {
  const s = readJson<Partial<State> | null>(KEY, {}, store) ?? {};
  return { saved: Number(s.saved) || 0, snoozedAt: Number(s.snoozedAt) || 0, ...(Number(s.waitingSince) > 0 ? { waitingSince: Number(s.waitingSince) } : {}) };
}

function write(store: Storage | undefined, s: State) {
  writeJson(KEY, s, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REMINDER_CHANGED));
}

export function noteSaved(store?: Storage, now = Date.now()) {
  const s = read(store);
  write(store, { ...s, saved: s.saved + 1, waitingSince: s.waitingSince ?? now });
}

export const noteBackedUp = (store?: Storage) => write(store, { saved: 0, snoozedAt: 0 });

export function snooze(store?: Storage, now = Date.now()) {
  const s = read(store);
  write(store, { ...s, snoozedAt: s.saved, ...(s.saved > 0 ? { waitingSince: now } : {}) });
}

/** Number of versions saved since the last backup when a reminder is due, otherwise 0. */
export function reminderDue(store?: Storage, now = Date.now()): number {
  const s = read(store);
  const byCount = s.saved >= EVERY && s.saved - s.snoozedAt >= EVERY;
  const byTime = s.saved > 0 && s.waitingSince !== undefined && now - s.waitingSince >= DAYS * DAY;
  return byCount || byTime ? s.saved : 0;
}
