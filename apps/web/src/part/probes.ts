import { fitKey, hasProbe, type Fit, type FitProfile, type FitUse, type Mate } from "@partailor/core";

export type RatedCounts = Record<Mate, Record<Fit, number>>;

/** Whether nothing says yet that this fit works: not calibrated and never rated. */
export const isUnsure = (u: FitUse, profile: FitProfile | undefined, counts?: RatedCounts): boolean => !!profile && !profile.calibratedAt[u.mate] && !counts?.[u.mate][u.fit];

/** The test pieces worth printing together: those of the unsure fits, or all when there are none. */
export function probesToPrint(fits: readonly FitUse[], profile: FitProfile | undefined, counts?: RatedCounts): { uses: FitUse[]; all: boolean } {
  const pieces = [...new Map(fits.filter(hasProbe).map((u) => [fitKey(u), u])).values()];
  const unsure = pieces.filter((u) => isUnsure(u, profile, counts));
  return unsure.length ? { uses: unsure, all: unsure.length === pieces.length } : { uses: pieces, all: true };
}
