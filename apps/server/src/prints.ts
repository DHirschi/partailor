/**
 * What was exported to be printed, and not rated yet (add-on only): the server keeps it, so it can ask on the phone when
 * the printer is done, without Partailor being open. A small file next to the settings; it is not part of a backup.
 */
import fs from "node:fs";
import path from "node:path";
import { checkProbeRating, InputError } from "@partailor/core";
import { dataDir, writeFileWhole } from "./settings.js";

export interface PendingPrint {
  /** The part, or a key of its own for a test piece. */
  partId: string;
  n: number;
  name: string;
  probe?: { profileId: string; use: { kind: string; size: number[]; fit: string; mate: string }; clearance: number; part?: string };
  /** When it was exported, by the browser's clock (ms). What was exported together has the same time. */
  at: number;
  /** The same by the server's clock: never later than when it was told. */
  from: number;
  /** The profile's printer it was exported for. */
  printer: string;
  /** Set once the printer was done and the chosen phones, if any, were asked; `key` marks the answers. */
  asked?: { at: string; key: string };
  /** Answered on the phone, but which of its fits it was is still to be said in Partailor. */
  rating?: "tight" | "loose";
}

/** Rated or put away: other browsers then forget it too. */
export interface ClosedPrint {
  partId: string;
  n: number;
  at: number;
}

interface PrintsFile {
  prints: PendingPrint[];
  closed: ClosedPrint[];
  /** Per printer: since when it has been seen printing. */
  started: Record<string, string>;
}

const EXPIRE = 30 * 24 * 60 * 60 * 1000;
const MAX = 200;
const file = () => path.join(dataDir(), "prints.json");

/** Only a reminder: a missing or damaged file means none are open. */
function read(): PrintsFile {
  try {
    const f = JSON.parse(fs.readFileSync(file(), "utf8")) as Partial<PrintsFile>;
    const old = Date.now() - EXPIRE;
    const list = <T extends { at: number }>(v: unknown) => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === "object" && x.at > old) : []);
    return { prints: list<PendingPrint>(f.prints), closed: list<ClosedPrint>(f.closed), started: f.started && typeof f.started === "object" ? f.started : {} };
  } catch {
    return { prints: [], closed: [], started: {} };
  }
}
const save = (f: PrintsFile) => writeFileWhole(file(), JSON.stringify({ ...f, prints: f.prints.slice(-MAX), closed: f.closed.slice(-MAX) }));

export const readPrints = (): PrintsFile => read();

/** Changes the file's contents; what `change` returns is passed on. */
export function changePrints<T>(change: (f: PrintsFile) => T): T {
  const f = read();
  const out = change(f);
  save(f);
  return out;
}

export function checkPrint(input: unknown, printer: string, now = Date.now()): PendingPrint {
  const { partId, n, name, probe, at } = (input ?? {}) as Record<string, unknown>;
  if (typeof partId !== "string" || !partId || partId.length > 500) throw new InputError("partId missing");
  if (!Number.isInteger(n) || (n as number) < 1) throw new InputError("n must be a version number");
  if (typeof name !== "string" || name.length > 300) throw new InputError("name missing");
  if (typeof at !== "number" || !Number.isFinite(at)) throw new InputError("at missing");
  const base = { partId, n: n as number, name, at, from: Math.min(at, now), printer };
  if (probe === undefined) return base;
  const p = probe as { profileId?: unknown; use?: Record<string, unknown>; clearance?: unknown; part?: unknown };
  // The same checks as for its rating, so that can be saved later.
  const r = checkProbeRating(p?.profileId, { ...(p?.use as object), clearance: p?.clearance, part: p?.part, rating: "fits" } as never);
  return { ...base, probe: { profileId: r.profileId, use: { kind: r.kind, size: r.size, fit: r.fit, mate: r.mate }, clearance: r.clearance, ...(r.part === undefined ? {} : { part: r.part }) } };
}

/** Adds what was exported together. A newer export of a part replaces the older ones, as in the browser (reminders.ts). */
export function addPrints(added: PendingPrint[]): void {
  changePrints((f) => {
    const fresh = added.filter((a) => !f.closed.some((c) => c.partId === a.partId && c.n === a.n && c.at >= a.at) && !f.prints.some((p) => p.partId === a.partId && p.at >= a.at));
    f.prints = [...f.prints.filter((p) => !fresh.some((a) => a.partId === p.partId)), ...fresh];
  });
}

/** Rated or never printed. Returns what was open. */
export function closePrints(partId: string, n?: number): PendingPrint[] {
  return changePrints((f) => {
    const gone = f.prints.filter((p) => p.partId === partId && (n === undefined || p.n === n));
    f.prints = f.prints.filter((p) => !gone.includes(p));
    f.closed.push(...gone.map((p) => ({ partId: p.partId, n: p.n, at: p.at })));
    return gone;
  });
}

/**
 * What the printer has just finished, as far as one can tell: the latest export from before it started. Exports made
 * while it was printing are for the next print.
 */
export function finishedPrints(prints: PendingPrint[], printer: string, started: number): PendingPrint[] {
  const before = prints.filter((p) => p.printer === printer && !p.asked && p.from <= started);
  const latest = Math.max(...before.map((p) => p.at));
  return before.filter((p) => p.at === latest);
}
