/**
 * "Did you print it?": every export remembers the saved version, and a while later the app asks how it fitted.
 * The answers feed the profile suggestions, so this is what makes the profile learn from real prints.
 */
import { fitKey, type FitUse } from "@partailor/core";
import { useCallback, useEffect, useState } from "react";
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";

/** A printed test piece: the fit it has and what it was made with. */
export interface ProbePrint {
  profileId: string;
  use: FitUse;
  /** The fit's clearance (mm) at that time. */
  clearance: number;
}

export interface PrintReminder {
  /** The part, or a key of its own for a test piece. */
  partId: string;
  n: number;
  name: string;
  /** Set when it is a test piece, which is no part of the library. */
  probe?: ProbePrint;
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
/** Room for a full plate. */
const MAX = 50;

/**
 * Adds what was exported together: one part, or everything on a plate. A newer export of the same part replaces the
 * older ones (that version is what gets printed), but a plate can hold several versions of one part.
 */
export function addReminders(list: PrintReminder[], added: PrintReminder[]): PrintReminder[] {
  return [...list.filter((x) => !added.some((r) => r.partId === x.partId)), ...added].slice(-MAX);
}

export const addReminder = (list: PrintReminder[], r: PrintReminder): PrintReminder[] => addReminders(list, [r]);

/** Without `n`: every version of the part. */
const about = (x: PrintReminder, partId: string, n?: number) => x.partId === partId && (n === undefined || x.n === n);

export function removeReminder(list: PrintReminder[], partId: string, n?: number): PrintReminder[] {
  return list.filter((x) => !about(x, partId, n));
}

export function snoozeReminder(list: PrintReminder[], partId: string, now: number, n?: number): PrintReminder[] {
  return list.map((x) => (about(x, partId, n) ? { ...x, snoozedUntil: now + SNOOZE } : x));
}

export function pruneReminders(list: PrintReminder[], now: number): PrintReminder[] {
  return list.filter((x) => now - x.at < EXPIRE);
}

/** The oldest reminder that is due now, if any. */
export function dueReminder(list: PrintReminder[], now: number): PrintReminder | undefined {
  return list.find((x) => now - x.at < EXPIRE && now >= (x.snoozedUntil ?? x.at + REMIND_AFTER));
}

/** What to remember when a test piece is exported. A new clearance makes it another print. */
export const probePrint = (profileId: string, use: FitUse, clearance: number) => ({ partId: `probe:${profileId}|${fitKey(use)}|${clearance}`, n: 1, name: "", probe: { profileId, use, clearance } });

/** The latest test piece of a fit that was exported with this profile and not answered yet. */
export function printedProbe(list: readonly PrintReminder[], profileId: string, use: FitUse): PrintReminder | undefined {
  return list.filter((x) => x.probe?.profileId === profileId && fitKey(x.probe.use) === fitKey(use)).sort((a, b) => b.at - a.at)[0];
}

const KEY = storageKey("printReminders");

function valid(x: unknown): x is PrintReminder {
  const r = x as PrintReminder;
  if (r?.probe !== undefined && !(typeof r.probe?.profileId === "string" && Array.isArray(r.probe.use?.size) && Number.isFinite(r.probe.clearance))) return false;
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

  const remember = useCallback((prints: Pick<PrintReminder, "partId" | "n" | "name" | "probe">[]) => {
    const at = Date.now();
    setList((l) => addReminders(l, prints.map(({ partId, n, name, probe }) => ({ partId, n, name, ...(probe ? { probe } : {}), at }))));
  }, []);
  const forget = useCallback((partId: string, n?: number) => setList((l) => removeReminder(l, partId, n)), []);
  const snooze = useCallback((partId: string, n?: number) => setList((l) => snoozeReminder(l, partId, Date.now(), n)), []);
  return { list, due: dueReminder(list, now), remember, forget, snooze };
}
