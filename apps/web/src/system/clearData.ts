/**
 * "Delete all data in this browser" (Partailor Online): the library database and every setting the online edition
 * keeps in localStorage. Entries of a server install on the same address (served under /online/) stay, and so does
 * the app itself in the service worker cache, so it still starts offline afterwards.
 */
import { storageKey } from "../mode";

/** The localStorage keys this edition owns. */
export function ownKeys(store: Storage): string[] {
  const prefix = storageKey("");
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(prefix)) keys.push(k);
  }
  return keys;
}

export async function clearBrowserData(store: Storage = localStorage, tab: Storage | undefined = globalThis.sessionStorage): Promise<void> {
  const { deleteLibraryDb } = await import("../library/browser");
  await deleteLibraryDb();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(storageKey("plate"));
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  for (const s of [store, tab]) if (s) for (const k of ownKeys(s)) s.removeItem(k);
}
