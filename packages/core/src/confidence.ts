/**
 * How sure a profile is about each fit, and whether recent print feedback says the printer changed (worn or new
 * nozzle, other filament): a fit that fitted and then came out too tight or too loose several prints in a row.
 */
import { mateFits, MATES, type FeedbackRating, type FitFeedback, type Mate } from "./feedback.js";
import { FITS, type Fit, type FitProfile } from "./profile.js";

/** Same-direction ratings in a row, after a "fits", that count as a change of the printer or filament. */
export const DRIFT_RUN = 3;

export interface Drift {
  mate: Mate;
  fit: Fit;
  rating: Exclude<FeedbackRating, "fits">;
  /** Ratings in the run. */
  count: number;
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Rated prints per mate and fit, whatever clearance they were printed with. */
export function ratedCounts(feedback: readonly Pick<FitFeedback, "mate" | "fit">[]): Record<Mate, Record<Fit, number>> {
  const out = Object.fromEntries(MATES.map((m) => [m, Object.fromEntries(FITS.map((f) => [f, 0]))])) as Record<Mate, Record<Fit, number>>;
  for (const f of feedback) if (out[f.mate]?.[f.fit] !== undefined) out[f.mate][f.fit]++;
  return out;
}

/** Ratings of parts and of test pieces in the order they were given. */
export function byTime<T extends { createdAt: string }>(...lists: readonly (readonly T[])[]): T[] {
  return lists.flat().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/**
 * Fits whose latest DRIFT_RUN or more ratings with the current clearance all went one way ("too tight" or "too
 * loose"), right after a "fits" with the same clearance. Feedback must be in the order it was given.
 */
export function detectDrift(profile: FitProfile, feedback: readonly FitFeedback[]): Drift[] {
  const out: Drift[] = [];
  for (const mate of MATES) {
    for (const fit of FITS) {
      const current = mateFits(profile, mate)[fit];
      const rows = feedback.filter((f) => f.mate === mate && f.fit === fit && same(f.clearance, current));
      const last = rows.at(-1);
      if (!last || last.rating === "fits") continue;
      let run = 0;
      while (run < rows.length && rows[rows.length - 1 - run]!.rating === last.rating) run++;
      const before = rows[rows.length - 1 - run];
      if (run >= DRIFT_RUN && before?.rating === "fits") out.push({ mate, fit, rating: last.rating, count: run });
    }
  }
  return out;
}
