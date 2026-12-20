/**
 * In a Safari tab on iPhone and iPad, the browser deletes a site's data when it was not opened for 7 days; started
 * from the Home Screen it does not. Once the browser library holds a part, a card says so, with the way out. After
 * "Got it" it comes back after `AGAIN_DAYS` days, as long as Partailor still runs in a tab.
 *
 * The Home Screen app has its own storage, separate from Safari's (only cookies are copied). So the way out is a
 * backup: download it in the tab, restore it in the app. The app, started with an empty library, offers that once.
 */
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";

const KEY = storageKey("safariHint");
const MOVE_KEY = storageKey("homeScreenMoveAsked");
export const AGAIN_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
export const SAFARI_HINT_CHANGED = "partailor:safari-hint";

export function safariHintDue(o: { iosTab: boolean; hasParts: boolean; dismissedAt?: number; now?: number }): boolean {
  if (!o.iosTab || !o.hasParts) return false;
  return o.dismissedAt === undefined || (o.now ?? Date.now()) - o.dismissedAt >= AGAIN_DAYS * DAY;
}

export function dismissedAt(store?: Storage): number | undefined {
  const at = Number(readJson<{ dismissedAt?: number } | null>(KEY, {}, store)?.dismissedAt);
  return at > 0 ? at : undefined;
}

export function dismissSafariHint(store?: Storage, now = Date.now()) {
  writeJson(KEY, { dismissedAt: now }, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SAFARI_HINT_CHANGED));
}

/** The Home Screen app with an empty library, not asked before: offer to bring the parts over from Safari. */
export function moveOfferDue(o: { iosApp: boolean; hasParts: boolean; asked: boolean }): boolean {
  return o.iosApp && !o.hasParts && !o.asked;
}

export const moveAsked = (store?: Storage) => readJson<boolean>(MOVE_KEY, false, store) === true;

export function noteMoveAsked(store?: Storage) {
  writeJson(MOVE_KEY, true, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SAFARI_HINT_CHANGED));
}
