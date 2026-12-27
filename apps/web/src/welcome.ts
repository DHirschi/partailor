/** The start card shows once per browser (per edition), until it is closed or the first print is rated. */
import { storageKey } from "./mode";
import { local, readJson, writeJson, writeText } from "./storage";

const KEY = storageKey("welcomed");

/** False when storage is blocked: it could never be closed for good, so it would show on every visit. */
export function welcomeDue(store: Storage | undefined = local()): boolean {
  try {
    return store?.getItem(KEY) === null;
  } catch {
    return false;
  }
}

export const dismissWelcome = (store?: Storage) => void writeText(KEY, new Date().toISOString(), store);

/** The steps of the start card, in order. */
export const START_STEPS = ["calibrate", "part", "rate"] as const;
export type StartStep = (typeof START_STEPS)[number];

const DONE_KEY = storageKey("startDone");

export function readDone(store?: Storage): StartStep[] {
  const list = readJson<unknown>(DONE_KEY, [], store);
  return Array.isArray(list) ? START_STEPS.filter((s) => list.includes(s)) : [];
}

/** Ticks steps off for good; the same list when nothing is new. */
export function addDone(done: StartStep[], more: readonly StartStep[], store?: Storage): StartStep[] {
  if (more.every((s) => done.includes(s))) return done;
  const next = START_STEPS.filter((s) => done.includes(s) || more.includes(s));
  writeJson(DONE_KEY, next, store);
  return next;
}

/**
 * What the card offers as buttons, the main one first. Printing the test piece takes a while, so the step after it is
 * offered too; rating only once there is a part.
 */
export function nextSteps(done: readonly StartStep[]): StartStep[] {
  return START_STEPS.filter((s) => !done.includes(s) && (s !== "rate" || done.includes("part"))).slice(0, 2);
}
