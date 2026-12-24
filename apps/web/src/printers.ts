/**
 * The user's own printers (name, build volume, speed class), shared by every component: loaded from the library
 * once, kept in memory, and written back on every change. Without a reachable library (plain `vite` dev) they
 * live in localStorage.
 */
import { normalizePrinter, printerSpec, type CustomPrinter, type PrinterSpec } from "@partailor/core";
import { useSyncExternalStore } from "react";
import { library, LOCAL_FALLBACK, RETRY_MS } from "./library/api";
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

const LOCAL_KEY = storageKey("printers");

let printers: CustomPrinter[] = [];
let local = false;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const byName = (a: CustomPrinter, b: CustomPrinter) => a.name.localeCompare(b.name);

function set(next: CustomPrinter[]) {
  printers = [...next].sort(byName);
  if (local) writeJson(LOCAL_KEY, printers);
  emit();
}

/** Loads the printers (again, e.g. after a backup was restored). */
export function loadPrinters(): Promise<void> {
  const load = (): Promise<void> => library.listPrinters().then(
    (list) => {
      local = false;
      set(list);
    },
    () => {
      // A server that does not answer is asked again: what is entered meanwhile must not end up in this browser only.
      if (!LOCAL_FALLBACK) return new Promise<void>((go) => setTimeout(go, RETRY_MS)).then(load);
      local = true;
      set(readJson<unknown[]>(LOCAL_KEY, []).flatMap((p) => {
        try {
          return [normalizePrinter(p)];
        } catch {
          return [];
        }
      }));
    },
  );
  return (loading = load());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  if (!loading) void loadPrinters();
  return () => void listeners.delete(l);
};

/** The user's own printers as loaded now, outside React. */
export const currentPrinters = (): CustomPrinter[] => printers;

/** The user's own printers, sorted by name. */
export function useCustomPrinters(): CustomPrinter[] {
  return useSyncExternalStore(subscribe, () => printers, () => printers);
}

/** Size and speed class of a printer, with the user's own entries taken into account. */
export function usePrinterSpec(name: string): PrinterSpec {
  return printerSpec(name, useCustomPrinters());
}

/** Adds or replaces a printer; `previous` is its old name when it was renamed. Rejects with the reason on bad input. */
export async function savePrinter(input: unknown, previous?: string): Promise<CustomPrinter> {
  const saved = local ? normalizePrinter(input) : await library.putPrinter(input);
  if (previous && previous !== saved.name && !local) await library.deletePrinter(previous);
  set([...printers.filter((p) => p.name !== saved.name && p.name !== previous), saved]);
  return saved;
}

export async function deletePrinter(name: string): Promise<void> {
  if (!local) await library.deletePrinter(name);
  set(printers.filter((p) => p.name !== name));
}
