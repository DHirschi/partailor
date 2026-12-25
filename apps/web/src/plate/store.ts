/**
 * The print plate: pieces collected with "+ Plate" for one 3MF. Kept in IndexedDB on this device, so it survives a
 * reload; meshes are too large for localStorage.
 */
import type { Material, Nozzle, PrintSettings } from "@partailor/core";
import { useSyncExternalStore } from "react";
import { storageKey } from "../mode";
import type { ProbePrint } from "../part/reminders";

export interface PlateItem {
  id: string;
  name: string;
  count: number;
  positions: Float32Array;
  settings: PrintSettings;
  material: Material;
  /** Missing for a built-in material. */
  ownMaterial?: string;
  /** Missing for 0.4 mm. */
  nozzle?: Nozzle;
  /** Filament for one piece (g). */
  grams: number;
  /** The library version or test piece it is, so its rating can be asked for; missing for what could not be saved. */
  source?: PlatePrint;
}

export interface PlatePrint {
  partId: string;
  n: number;
  name: string;
  /** Set for a test piece. */
  probe?: ProbePrint;
}

/** The library versions and test pieces on the plate, each one once. */
export function platePrints(list: readonly PlateItem[]): PlatePrint[] {
  return [...new Map(list.flatMap((i) => (i.source ? [[`${i.source.partId} ${i.source.n}`, i.source] as const] : []))).values()];
}

const DB = storageKey("plate");
const STORE = "items";

let items: PlateItem[] = [];
let added = 0;
let loaded: Promise<void> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function open(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Loads the plate once; safe to call often. */
export function loadPlate(): Promise<void> {
  loaded ??= (async () => {
    if (typeof indexedDB === "undefined") return;
    try {
      const db = await open();
      const rows = await new Promise<PlateItem[]>((resolve, reject) => {
        const req = db.transaction(STORE).objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result as PlateItem[]);
        req.onerror = () => reject(req.error);
      });
      db.close();
      items = rows.sort((a, b) => a.id.localeCompare(b.id));
      emit();
    } catch {
      /* private mode or blocked storage: the plate lives only in memory */
    }
  })();
  return loaded;
}

function persist(fn: (s: IDBObjectStore) => void) {
  if (typeof indexedDB === "undefined") return;
  run("readwrite", fn).catch(() => undefined);
}

export function plateItems(): PlateItem[] {
  return items;
}

export async function addToPlate(item: Omit<PlateItem, "id" | "count">, count = 1): Promise<void> {
  await loadPlate();
  const row: PlateItem = { ...item, count, id: `${Date.now().toString(36).padStart(9, "0")}-${(added++).toString(36).padStart(4, "0")}` };
  items = [...items, row];
  emit();
  persist((s) => s.put(row));
}

export function setPlateCount(id: string, count: number) {
  if (count < 1) return removeFromPlate(id);
  items = items.map((i) => (i.id === id ? { ...i, count: Math.min(50, Math.round(count)) } : i));
  emit();
  const row = items.find((i) => i.id === id);
  if (row) persist((s) => s.put(row));
}

export function removeFromPlate(id: string) {
  items = items.filter((i) => i.id !== id);
  emit();
  persist((s) => s.delete(id));
}

export function clearPlate() {
  items = [];
  emit();
  persist((s) => s.clear());
}

function subscribe(l: () => void) {
  listeners.add(l);
  void loadPlate();
  return () => listeners.delete(l);
}

export const usePlate = (): PlateItem[] => useSyncExternalStore(subscribe, plateItems, plateItems);

/** For tests: forget the in-memory state. */
export function resetPlateForTests() {
  items = [];
  loaded = undefined;
}

/** The plate is shown in the 3D view while its bar is open; `plate` is the plate picked there (0-based). */
export interface PlateView {
  open: boolean;
  plate: number;
}
let view: PlateView = { open: false, plate: 0 };
const viewListeners = new Set<() => void>();
export function setPlateView(next: Partial<PlateView>) {
  view = { ...view, ...next };
  viewListeners.forEach((l) => l());
}
const subscribeView = (l: () => void) => {
  viewListeners.add(l);
  return () => viewListeners.delete(l);
};
export const usePlateView = (): PlateView => useSyncExternalStore(subscribeView, () => view, () => view);
