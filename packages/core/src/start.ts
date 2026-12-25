/**
 * Where a profile that was never saved gets its values from, best first:
 * 1. "own": another material calibrated on the same printer, moved by the usual difference between the two
 *    materials. The printer's own behaviour (hole compensation, wall placement) carries over; only the material
 *    changes.
 *    Without one, the same material calibrated with another nozzle on this printer.
 * 2. "atlas": the medians that other owners of the same printer model shared, once ATLAS_MIN are in.
 * 3. "default": generic community values.
 */
import { ATLAS_ENTRIES } from "./atlasData.js";
import { atlasStart, withAtlas, type AtlasEntry, type AtlasStart } from "./atlas.js";
import { DEFAULT_NOZZLE, defaultProfile, FITS, freeProfileId, nozzleOf, samePrinter, validateProfile, type FitProfile, type FitTable, type Material, type Nozzle } from "./profile.js";

export type StartKind = "default" | "atlas" | "own";

export interface StartInfo {
  kind: StartKind;
  /** "own": the calibrated material the values were estimated from. */
  from?: Material;
  /** "own": the nozzle they were calibrated with, when it is another one. */
  fromNozzle?: Nozzle;
  /** "atlas": medians, entry count and spread. */
  atlas?: AtlasStart;
}

/** Materials whose fits behave too differently to estimate one from the other (TPU is soft and squeezes). */
const NO_TRANSFER: readonly Material[] = ["TPU"];

const round = (v: number) => Math.round(v * 100) / 100;

function shift(own: FitTable, ownBase: FitTable, targetBase: FitTable): FitTable {
  const out = {} as FitTable;
  for (const f of FITS) out[f] = round(own[f] + targetBase[f] - ownBase[f]);
  return out;
}

/** The calibrated profile of the same printer that an estimate for `material` should start from, if any. */
export function transferSource(material: Material, printer: string, own: readonly FitProfile[], nozzle = DEFAULT_NOZZLE): FitProfile | undefined {
  const score = (p: FitProfile) => (p.calibratedAt.printed ? 1 : 0) + (p.calibratedAt.external ? 1 : 0);
  const latest = (p: FitProfile) => [p.calibratedAt.printed, p.calibratedAt.external].filter(Boolean).sort().at(-1) ?? "";
  const sameNozzle = (p: FitProfile) => nozzleOf(p) === nozzle;
  const mayMove = (p: FitProfile) => p.material !== material && !NO_TRANSFER.includes(p.material) && !NO_TRANSFER.includes(material);
  return own
    .filter((p) => samePrinter(p.printer, printer) && score(p) > 0 && (sameNozzle(p) ? mayMove(p) : p.material === material))
    .sort((a, b) => Number(sameNozzle(b)) - Number(sameNozzle(a)) || score(b) - score(a) || latest(b).localeCompare(latest(a)))[0];
}

/**
 * Estimates a material's profile from another calibrated material of the same printer: each calibrated clearance
 * moves by the difference of the two materials' generic starting values. Tests that the source did not calibrate
 * keep the generic values. Returns undefined if the estimate would be invalid.
 */
export function transferProfile(source: FitProfile, material: Material, nozzle = nozzleOf(source)): FitProfile | undefined {
  const base = defaultProfile(material, source.printer, nozzle);
  const from = defaultProfile(source.material, source.printer);
  const next: FitProfile = {
    ...base,
    ...(source.calibratedAt.printed ? { printed: shift(source.printed, from.printed, base.printed) } : {}),
    ...(source.calibratedAt.external
      ? { external: shift(source.external, from.external, base.external), holeComp: round(source.holeComp + base.holeComp - from.holeComp) }
      : {}),
  };
  try {
    validateProfile(next);
    return next;
  } catch {
    return undefined;
  }
}

/** The starting profile of a printer and material that has none saved, and where its values come from. */
export function startingProfileInfo(
  material: Material,
  printer: string | undefined,
  own: readonly FitProfile[] = [],
  entries: readonly AtlasEntry[] = ATLAS_ENTRIES,
  nozzle = DEFAULT_NOZZLE,
): { profile: FitProfile; start: StartInfo } {
  const generic = defaultProfile(material, printer, nozzle);
  const base = { ...generic, id: freeProfileId(own, generic.printer, material, nozzle) };
  const source = transferSource(material, base.printer, own, nozzle);
  const estimate = source && transferProfile(source, material, nozzle);
  if (source && estimate) return { profile: { ...estimate, id: base.id, printer: base.printer }, start: { kind: "own", from: source.material, ...(nozzleOf(source) === nozzle ? {} : { fromNozzle: nozzleOf(source) }) } };
  const atlas = atlasStart(entries, base.printer, material, nozzle);
  const withValues = withAtlas(base, atlas);
  if (atlas && withValues !== base) return { profile: withValues, start: { kind: "atlas", atlas } };
  return { profile: base, start: { kind: "default" } };
}

/** A profile with nothing learned any more: the values it would start from, under its old id, so its ratings stay with it. */
export function resetToStart(profile: FitProfile, own: readonly FitProfile[] = []): FitProfile {
  const others = own.filter((p) => p.id !== profile.id);
  return { ...startingProfileInfo(profile.material, profile.printer, others, undefined, nozzleOf(profile)).profile, id: profile.id };
}
