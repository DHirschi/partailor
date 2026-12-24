/**
 * Browser storage that never throws. Blocked storage (private mode) or a full quota (a long chat with
 * photos) must not break the app: reads fall back, writes report failure.
 */
export function local(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined; // site data blocked: even looking at it throws
  }
}

export function readText(key: string, store = local()): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Stores `value`, or removes the entry for `null`. False when the browser refused. */
export function writeText(key: string, value: string | null, store = local()): boolean {
  try {
    if (!store) return false;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readJson<T>(key: string, fallback: T, store = local()): T {
  try {
    const raw = readText(key, store);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export const writeJson = (key: string, value: unknown, store = local()): boolean => writeText(key, JSON.stringify(value), store);
