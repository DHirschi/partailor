/** The welcome card shows once per browser (per edition), until it is closed. */
import { storageKey } from "./mode";
import { writeText } from "./storage";

const KEY = storageKey("welcomed");

/** False when storage is blocked: it could never be closed for good, so it would show on every visit. */
export function welcomeDue(store: Storage | undefined = globalThis.localStorage): boolean {
  try {
    return store?.getItem(KEY) === null;
  } catch {
    return false;
  }
}

export const dismissWelcome = (store?: Storage) => void writeText(KEY, new Date().toISOString(), store);
