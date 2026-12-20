/**
 * "Did you print it?": every export remembers the saved version, and a while later the app asks how it fitted.
 * The answers feed the profile suggestions, so this is what makes the profile learn from real prints.
 */
import { useCallback, useEffect, useState } from "react";
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";

export interface PrintReminder {
  partId: string;
  n: number;
  name: string;
  /** When it was exported (ms). */
  at: number;
  /** "Not yet": ask again after this time (ms). */
  snoozedUntil?: number;
}

const HOUR = 60 * 60 * 1000;
/** A print of a small part takes about this long; asking earlier only interrupts. */
export const REMIND_AFTER = 2 * HOUR;
export const SNOOZE = 24 * HOUR;
/** After this the print is either rated, forgotten or never happened. */
export const EXPIRE = 30 * 24 * HOUR;
const MAX = 10;

/** Adds an export; a newer export of the same part replaces the older one (that version is what gets printed). */
export function addReminder(list: PrintReminder[], r: PrintReminder): PrintReminder[] {
  return [...list.filter((x) => x.partId !== r.partId), r].slice(-MAX);
}

export function removeReminder(list: PrintReminder[], partId: string): PrintReminder[] {
  return list.filter((x) => x.partId !== partId);
}

export function snoozeReminder(list: PrintReminder[], partId: string, now: number): PrintReminder[] {
  return list.map((x) => (x.partId === partId ? { ...x, snoozedUntil: now + SNOOZE } : x));
}

export function pruneReminders(list: PrintReminder[], now: number): PrintReminder[] {
  return list.filter((x) => now - x.at < EXPIRE);
}

/** The oldest reminder that is due now, if any. */
export function dueReminder(list: PrintReminder[], now: number): PrintReminder | undefined {
  return list.find((x) => now - x.at < EXPIRE && now >= (x.snoozedUntil ?? x.at + REMIND_AFTER));
}

const KEY = storageKey("printReminders");

function valid(x: unknown): x is PrintReminder {
  const r = x as PrintReminder;
  return !!r && typeof r.partId === "string" && Number.isInteger(r.n) && typeof r.name === "string" && Number.isFinite(r.at);
}

export function usePrintReminders() {
  const [list, setList] = useState<PrintReminder[]>(() => {
    const raw = readJson<unknown[]>(KEY, []);
    return pruneReminders(Array.isArray(raw) ? raw.filter(valid) : [], Date.now());
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => void writeJson(KEY, list), [list]);
  // Re-check now and then, and when the app comes back to the front (e.g. the phone after printing).
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const remember = useCallback((partId: string, n: number, name: string) => setList((l) => addReminder(l, { partId, n, name, at: Date.now() })), []);
  const forget = useCallback((partId: string) => setList((l) => removeReminder(l, partId)), []);
  const snooze = useCallback((partId: string) => setList((l) => snoozeReminder(l, partId, Date.now())), []);
  return { due: dueReminder(list, now), remember, forget, snooze };
}
