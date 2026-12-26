/**
 * "Did you print it?": every export remembers the saved version, and a while later the app asks how it fitted.
 * The answers feed the profile suggestions, so this is what makes the profile learn from real prints.
 * In Home Assistant the printer says when it is done, and the app asks then.
 */
import { fitKey, type FitUse } from "@partailor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { STATIC, storageKey } from "../mode";
import { readJson, writeJson } from "../storage";
import { closePrint, openPrints, tellPrints, type OpenPrints, type PrintState } from "../system/api";

/** A printed test piece: the fit it has and what it was made with. */
export interface ProbePrint {
  profileId: string;
  use: FitUse;
  /** The fit's clearance (mm) at that time. */
  clearance: number;
  /** Set for a part from another program: what it was. */
  part?: string;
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
  /** The server saw the printer finish it (ISO). */
  finished?: string;
  /** Answered in the phone's notification; which fit it was is still to be said. */
  rating?: "tight" | "loose";
}

const HOUR = 60 * 60 * 1000;
/** A print of a small part takes about this long; asking earlier only interrupts. */
export const REMIND_AFTER = 2 * HOUR;
/** A print that ended sooner after the export was another one: slicing and printing take longer. */
export const MIN_PRINT = 5 * 60 * 1000;
/** So long the app waits for a printer that is still printing. */
export const MAX_WAIT = 24 * HOUR;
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

/** The oldest reminder that is due now, if any; `print` is what the printer is doing, when it is known. */
export function dueReminder(list: PrintReminder[], now: number, print?: PrintState): PrintReminder | undefined {
  return list.find((x) => {
    if (now - x.at >= EXPIRE) return false;
    if (x.snoozedUntil !== undefined) return now >= x.snoozedUntil;
    if (x.finished) return true;
    if (print?.state === "finished" && Date.parse(print.since) - x.at >= MIN_PRINT) return true;
    if (print?.state === "printing" && now - x.at < MAX_WAIT) return false;
    return now >= x.at + REMIND_AFTER;
  });
}

/**
 * This browser's list and the server's as one (Home Assistant add-on): what was exported elsewhere is asked here too,
 * and what was answered elsewhere, or on the phone, no more. `untold`: exports the server does not know yet, as a
 * phone can cut the request off when the download starts.
 */
export function mergeReminders(list: PrintReminder[], remote: Extract<OpenPrints, { available: true }>, now: number): { list: PrintReminder[]; answered: number; untold: PrintReminder[] } {
  const kept = list.filter((x) => !remote.closed.some((c) => c.partId === x.partId && c.n === x.n && c.at >= x.at));
  const known = (x: PrintReminder) => remote.prints.find((p) => p.partId === x.partId && p.n === x.n && p.at === x.at);
  const newer = (x: { partId: string; at: number }) => remote.prints.some((p) => p.partId === x.partId && p.at > x.at);
  const merged = kept
    .filter((x) => !newer(x))
    .map((x) => {
      const p = known(x);
      return p ? { ...x, ...(p.finished ? { finished: p.finished } : {}), ...(p.rating ? { rating: p.rating } : {}) } : x;
    });
  const added = remote.prints.filter((p) => !merged.some((x) => x.partId === p.partId && x.at >= p.at));
  return { list: pruneReminders([...merged, ...added], now), answered: list.length - kept.length, untold: merged.filter((x) => !known(x)) };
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

/** `onElsewhere`: something was answered on the phone or in another browser, so the ratings have changed. */
export function usePrintReminders(printer: string, print?: PrintState, onElsewhere?: () => void) {
  const [list, setList] = useState<PrintReminder[]>(() => {
    const raw = readJson<unknown[]>(KEY, []);
    return pruneReminders(Array.isArray(raw) ? raw.filter(valid) : [], Date.now());
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => void writeJson(KEY, list), [list]);
  const latest = useRef({ list, printer, onElsewhere });
  latest.current = { list, printer, onElsewhere };
  /** Undefined until the server has answered; false where it does not ask on phones. */
  const shared = useRef<boolean>(undefined);
  const take = useCallback((remote: OpenPrints) => {
    shared.current = remote.available;
    if (!remote.available) return [];
    const { list: next, answered, untold } = mergeReminders(latest.current.list, remote, Date.now());
    if (JSON.stringify(next) !== JSON.stringify(latest.current.list)) setList(next);
    if (answered) latest.current.onElsewhere?.();
    return untold;
  }, []);
  const sync = useCallback(async () => {
    if (STATIC || shared.current === false) return;
    try {
      const untold = take(await openPrints());
      if (untold.length) take(await tellPrints(latest.current.printer, untold));
    } catch {
      // Without the server the browser still asks by itself.
    }
  }, [take]);
  useEffect(() => {
    const look = () => document.visibilityState === "visible" && void sync();
    look();
    const timer = setInterval(look, 60 * 1000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [sync]);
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
    const added = prints.map(({ partId, n, name, probe }) => ({ partId, n, name, ...(probe ? { probe } : {}), at }));
    setList((l) => addReminders(l, added));
    if (!STATIC && shared.current !== false) void tellPrints(latest.current.printer, added).catch(() => undefined);
  }, []);
  const forget = useCallback((partId: string, n?: number) => {
    setList((l) => removeReminder(l, partId, n));
    if (!STATIC && shared.current !== false) void closePrint(partId, n).catch(() => undefined);
  }, []);
  const snooze = useCallback((partId: string, n?: number) => setList((l) => snoozeReminder(l, partId, Date.now(), n)), []);
  return { list, due: dueReminder(list, now, print), remember, forget, snooze };
}
