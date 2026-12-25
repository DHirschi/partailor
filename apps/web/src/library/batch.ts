/** Makes several saved parts at once, for the plate or a zip. */
import { nozzleOf, parseCustomizer, parsePrintSettings, parseStl, toDefineArgs, toProfileScad, type FitProfile, type LibraryStore, type PrintSettings, type ScadValue } from "@partailor/core";
import { clearancesChanged } from "../part/profile";
import { keepCompatible } from "../part/values";
import type { RenderResult } from "../scad/protocol";

/** One made part: its latest version, or a new one where the clearances changed since. */
export interface Piece {
  id: string;
  name: string;
  n: number;
  isNew: boolean;
  /** The version it was made from. */
  from: number;
  code: string;
  values: Record<string, ScadValue>;
  profile: FitProfile;
  settings: PrintSettings;
  stl: Uint8Array;
  positions: Float32Array;
  /** OpenSCAD reported a problem although there is a model, e.g. a piece in the air. */
  doubtful: boolean;
}

export interface BatchDeps {
  lib: LibraryStore;
  /** Today's profile for the one a version was made with. */
  profileFor: (made: FitProfile) => FitProfile;
  /** Undefined when the render was stopped. */
  render: (job: { code: string; defines: string[]; profileScad: string }) => Promise<RenderResult | undefined>;
  /** Note of a version saved for this. */
  note: string;
  onProgress?: (done: number, name: string) => void;
  cancelled?: () => boolean;
}

/**
 * Renders the latest version of every part with today's clearances. Versions are saved only once all are rendered, so
 * cancelling (which returns undefined) leaves nothing behind. Parts that could not be made are named in `failed`.
 */
export async function makePieces(parts: readonly { id: string; name: string }[], deps: BatchDeps): Promise<{ pieces: Piece[]; failed: string[] } | undefined> {
  const made: (Piece & { save?: () => Promise<number | undefined> } | { failed: string })[] = [];
  for (const [i, part] of parts.entries()) {
    if (deps.cancelled?.()) return undefined;
    deps.onProgress?.(i, part.name);
    made.push((await make(part, deps).catch(() => undefined)) ?? { failed: part.name });
  }
  if (deps.cancelled?.()) return undefined;

  const pieces: Piece[] = [];
  const failed: string[] = [];
  for (const m of made) {
    if ("failed" in m) {
      failed.push(m.failed);
      continue;
    }
    const { save, ...piece } = m;
    const n = save ? await save().catch(() => undefined) : piece.n;
    if (n === undefined) failed.push(piece.name);
    else pieces.push({ ...piece, n });
  }
  return { pieces, failed };
}

async function make({ id }: { id: string }, { lib, profileFor, render, note }: BatchDeps): Promise<Piece & { save?: () => Promise<number | undefined> } | undefined> {
  const part = await lib.getPart(id);
  const latest = part?.history[0];
  const v = latest && (await lib.getVersion(id, latest.n));
  if (!part || !v) return undefined;
  const { code } = v;
  const params = parseCustomizer(code);
  const values = keepCompatible(params, v.values as Record<string, ScadValue>);
  const profile = profileFor(v.profile);
  const result = await render({ code, defines: toDefineArgs(params, values), profileScad: toProfileScad(profile) });
  if (!result?.ok || !result.stl) return undefined;
  const isNew = clearancesChanged({ id, name: part.name, n: v.n, saved: "", madeWith: v.profile }, profile, code);
  const save = async () => {
    // The shape is nearly the same, so the old preview still fits.
    const thumbnail = v.hasThumbnail ? await lib.thumbnail(id, v.n).catch(() => undefined) : undefined;
    return lib.addVersion(id, { code, values: v.values, profile, note, ...(v.chat != null ? { chat: v.chat } : {}), ...(thumbnail ? { thumbnail } : {}) });
  };
  return {
    id,
    name: part.name,
    n: v.n,
    from: v.n,
    isNew,
    code,
    values,
    profile,
    settings: parsePrintSettings(code, nozzleOf(profile)).settings,
    stl: result.stl,
    positions: parseStl(result.stl).positions,
    doubtful: result.errors.length > 0,
    ...(isNew ? { save } : {}),
  };
}
