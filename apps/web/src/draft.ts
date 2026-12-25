/**
 * The part in the editor, kept across reloads: code, changed values and the library part it belongs to. The three
 * belong together, so they are always written together: with one of them from another tab, an export would save the
 * wrong design. Each tab keeps its own draft (sessionStorage); a new tab starts from the last one used (localStorage).
 */
import { normalizeProfile, type ScadValue } from "@partailor/core";
import type { OpenPart } from "./components/PartBar";
import { storageKey } from "./mode";
import { wayBack, type PartState } from "./part/lastGood";
import { local, readJson, readText, tabStorage, writeJson, writeText } from "./storage";

const CODE_KEY = storageKey("code.v2");
const VALUES_KEY = storageKey("values");
const PART_KEY = storageKey("part");
/** The last state that worked, while the draft does not; without `code` when only the values differ. */
const GOOD_KEY = storageKey("good");

export interface Draft {
  code: string;
  values: Record<string, ScadValue>;
  openPart: OpenPart | null;
  /** What to go back to when the part does not render. */
  good?: PartState;
}

/** A profile that is not usable would stop every render: better without it. */
function cleanPart(part: OpenPart | null): OpenPart | null {
  if (!part?.madeWith) return part;
  const { madeWith, asMade, ...rest } = part;
  try {
    return { ...rest, madeWith: normalizeProfile(madeWith), ...(asMade ? { asMade } : {}) };
  } catch {
    return rest;
  }
}

export function loadDraft(stores = [tabStorage(), local()]): Draft | undefined {
  for (const store of stores) {
    if (!store) continue;
    const code = readText(CODE_KEY, store);
    if (code === null) continue;
    const good = readJson<Partial<PartState> | null>(GOOD_KEY, null, store);
    return {
      code,
      values: readJson<Draft["values"] | null>(VALUES_KEY, null, store) ?? {},
      openPart: cleanPart(readJson<OpenPart | null>(PART_KEY, null, store)),
      ...(good?.values ? { good: { code: good.code ?? code, values: good.values } } : {}),
    };
  }
  return undefined;
}

export function saveDraft(draft: Draft, stores = [tabStorage(), local()]): void {
  for (const store of stores) {
    if (!store) continue;
    // The code can carry an imported mesh of several MB, so it is only written when it changed.
    const keep = () =>
      (readText(CODE_KEY, store) === draft.code || writeText(CODE_KEY, draft.code, store)) &&
      writeJson(VALUES_KEY, draft.values, store) &&
      writeJson(PART_KEY, draft.openPart, store);
    const good = wayBack(draft.good, draft, false);
    if (!good) writeText(GOOD_KEY, null, store);
    // Storage full: the way back goes first, and better no draft than a mixed one.
    const kept = keep() || (writeText(GOOD_KEY, null, store), keep());
    if (!kept) for (const key of [CODE_KEY, VALUES_KEY, PART_KEY]) writeText(key, null, store);
    else if (good && !writeJson(GOOD_KEY, good.code === draft.code ? { values: good.values } : good, store)) writeText(GOOD_KEY, null, store);
  }
}
