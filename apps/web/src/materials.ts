/**
 * The user's own materials, shared by every component: loaded from the library once, kept in memory, and written back
 * on every change. Without a reachable library (plain `vite` dev) they live in localStorage. As in printers.ts.
 */
import { normalizeOwnMaterial, sameMaterialName, type OwnMaterial } from "@partailor/core";
import { useSyncExternalStore } from "react";
import { library, LOCAL_FALLBACK, RETRY_MS } from "./library/api";
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

const LOCAL_KEY = storageKey("materials");

let materials: OwnMaterial[] = [];
let local = false;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

function set(next: OwnMaterial[]) {
  materials = [...next].sort((a, b) => a.name.localeCompare(b.name));
  if (local) writeJson(LOCAL_KEY, materials);
  listeners.forEach((l) => l());
}

/** Loads the materials (again, e.g. after a backup was restored). */
export function loadMaterials(): Promise<void> {
  const load = (): Promise<void> => library.listMaterials().then(
    (list) => {
      local = false;
      set(list);
    },
    () => {
      if (!LOCAL_FALLBACK) return new Promise<void>((go) => setTimeout(go, RETRY_MS)).then(load);
      local = true;
      set(readJson<unknown[]>(LOCAL_KEY, []).flatMap((m) => {
        try {
          return [normalizeOwnMaterial(m)];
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
  if (!loading) void loadMaterials();
  return () => void listeners.delete(l);
};

/** The user's own materials, sorted by name. */
export function useOwnMaterials(): OwnMaterial[] {
  return useSyncExternalStore(subscribe, () => materials, () => materials);
}

/** Adds or replaces a material; `previous` is its old name when it was renamed. Rejects with the reason on bad input. */
export async function saveMaterial(input: unknown, previous?: string): Promise<OwnMaterial> {
  const saved = local ? normalizeOwnMaterial(input) : await library.putMaterial(input);
  const renamed = previous !== undefined && !sameMaterialName(previous, saved.name);
  if (renamed && !local) await library.deleteMaterial(previous);
  set([...materials.filter((m) => !sameMaterialName(m.name, saved.name) && !(renamed && sameMaterialName(m.name, previous))), saved]);
  return saved;
}

export async function deleteMaterial(name: string): Promise<void> {
  if (!local) await library.deleteMaterial(name);
  set(materials.filter((m) => !sameMaterialName(m.name, name)));
}
