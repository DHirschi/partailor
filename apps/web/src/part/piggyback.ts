/**
 * When to offer a test piece along with a part: at most with every third export for printing, so it stays a favour.
 * What it tests is decided in core (piggybackFit).
 */
import { arrange, blockedCorner, footprint, PIGGYBACK_FOOTPRINT, piggybackFit, type Bed, type FitProfile, type FitUse } from "@partailor/core";
import { useCallback, useState } from "react";
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";
import type { PrintReminder } from "./reminders";

/** So many exports without an offer lie between two with one. */
export const PAUSE = 2;
const KEY = storageKey("piggyback");

/** Exports since the last offer, after one more; `offered`: that one had it on screen, taken or not. */
export const afterExport = (since: number, offered: boolean): number => (offered ? 0 : Math.min(PAUSE, since + 1));

/** Whether the test piece goes on the same plate as the part. */
export function fitsAlong(positions: Float32Array, bed: Bed, printer: string): boolean {
  return arrange([footprint(positions), PIGGYBACK_FOOTPRINT], bed, { corner: blockedCorner(printer) }).every((p) => p.plate === 0);
}

/** The fit to test; neither one the part has itself nor one whose test piece still waits for its rating. */
export function fitAlong(profile: FitProfile, ratings: Parameters<typeof piggybackFit>[1], inPart: readonly FitUse[], waiting: readonly PrintReminder[], now: number): FitUse | undefined {
  const printed = waiting.flatMap((r) => (r.probe?.profileId === profile.id ? [r.probe.use] : []));
  return piggybackFit(profile, ratings, [...inPart, ...printed], now);
}

export function usePiggybackPause() {
  const [since, setSince] = useState(() => {
    const n = readJson<unknown>(KEY, 0);
    return Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0;
  });
  const exported = useCallback((offered: boolean) => {
    setSince((n) => {
      const next = afterExport(n, offered);
      writeJson(KEY, next);
      return next;
    });
  }, []);
  return { due: since >= PAUSE, exported };
}
