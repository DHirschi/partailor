/**
 * The print cost settings, shared by every component: loaded from the library (server or browser) once, kept in
 * memory and written back on every change. Without a reachable library (plain `vite` dev) they live in
 * localStorage. Prices that earlier versions kept only in this browser are moved into the library once.
 */
import { emptyCosts, normalizeCosts, printerSpec, type CostSettings, type Material } from "@partailor/core";
import { useSyncExternalStore } from "react";
import { library, LOCAL_FALLBACK, RETRY_MS } from "./library/api";
import { storageKey } from "./mode";
import { currentPrinters, loadPrinters, savePrinter } from "./printers";
import { readJson, readText, writeJson, writeText } from "./storage";

const LOCAL_KEY = storageKey("costs");
/** Where versions up to 2026.12.44 kept spool prices, electricity, power and wear, in this browser only. */
export const LEGACY_KEY = storageKey("filamentPrices");
/** The power from the old browser-only settings, waiting to be given to the printer in use. */
export const LEGACY_WATTS_KEY = storageKey("legacyWatts");

let costs: CostSettings = emptyCosts();
let local = false;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(next: CostSettings) {
  costs = next;
  if (local) writeJson(LOCAL_KEY, costs);
  emit();
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/**
 * The old browser-only settings as cost settings, and the power they held; undefined without any. Broken values
 * are left out rather than refused.
 */
export function legacyCosts(store?: Storage): { costs: CostSettings; watts?: number } | undefined {
  const old = readJson<Record<string, unknown> | null>(LEGACY_KEY, null, store);
  if (!old || typeof old !== "object") return undefined;
  const perKg: Partial<Record<Material, number>> = {};
  if (old.perKg && typeof old.perKg === "object") for (const [m, p] of Object.entries(old.perKg)) if (num(p) !== undefined) perKg[m as Material] = p as number;
  let clean: CostSettings;
  try {
    clean = normalizeCosts({ currency: typeof old.currency === "string" ? old.currency : undefined, perKg, perKwh: num(old.perKwh), upkeepPerHour: num(old.perHour) });
  } catch {
    clean = normalizeCosts({ perKg: {} });
  }
  const watts = num(old.watts);
  return { costs: clean, ...(watts !== undefined && { watts }) };
}

async function fromLibrary(): Promise<CostSettings> {
  const saved = await library.getCosts();
  const old = legacyCosts();
  if (!old) return saved;
  // Taken over only while nothing was saved in the library; the power goes to the printer later.
  const next = saved.updatedAt ? saved : await library.putCosts(old.costs);
  if (old.watts !== undefined) writeText(LEGACY_WATTS_KEY, String(old.watts));
  writeText(LEGACY_KEY, null);
  return next;
}

/** Loads the cost settings (again, e.g. after a backup was restored). */
export function loadCosts(): Promise<void> {
  const load = (): Promise<void> => fromLibrary().then(
    (c) => {
      local = false;
      set(c);
    },
    () => {
      if (!LOCAL_FALLBACK) return new Promise<void>((go) => setTimeout(go, RETRY_MS)).then(load); // as in printers.ts
      local = true;
      try {
        set(normalizeCosts(readJson<unknown>(LOCAL_KEY, null) ?? legacyCosts()?.costs ?? {}));
      } catch {
        set(emptyCosts());
      }
    },
  );
  return (loading = load());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  if (!loading) void loadCosts();
  return () => void listeners.delete(l);
};

export function useCosts(): CostSettings {
  return useSyncExternalStore(subscribe, () => costs, () => costs);
}

/**
 * Changes the settings as they are stored now, so that what another tab or device entered meanwhile stays; rejects
 * with the reason on bad input.
 */
export async function saveCosts(change: (current: CostSettings) => CostSettings): Promise<CostSettings> {
  const next = change(local ? costs : await library.getCosts());
  const saved = local ? { ...normalizeCosts(next), updatedAt: new Date().toISOString() } : await library.putCosts(next);
  set(saved);
  return saved;
}

/**
 * Gives the power from the old browser-only settings to the printer in use, unless it has its own already. Runs
 * once: the waiting value is cleared afterwards.
 */
export async function adoptLegacyWatts(name: string): Promise<void> {
  const raw = readText(LEGACY_WATTS_KEY);
  if (raw === null) return;
  // With the user's own entry loaded, so its sizes stay as they are.
  await loadPrinters();
  const printer = printerSpec(name, currentPrinters());
  const watts = Number(raw);
  if (printer.watts === undefined && Number.isFinite(watts)) await savePrinter({ ...printer, watts: Math.min(3000, Math.max(5, watts)) }).catch(() => undefined);
  writeText(LEGACY_WATTS_KEY, null);
}
