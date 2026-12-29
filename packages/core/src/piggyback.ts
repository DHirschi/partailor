/**
 * A tiny test piece that is printed along with a part ("piggyback"), for the clearance the profile is least sure about.
 * Only printed in printed: anything else needs a real counterpart at hand.
 */
import { mateFits, type Mate } from "./feedback.js";
import type { FitUse } from "./probe.js";
import type { Fit, FitProfile } from "./profile.js";

/** A ring and a peg of this diameter (mm), like the calibration plate's. */
const SIZE = 8;
/** Footprint of ring and peg side by side, with some reserve (mm). */
export const PIGGYBACK_FOOTPRINT: [number, number] = [30, 16];
/** Older ratings no longer say how the printer prints today. */
export const FRESH = 180 * 24 * 60 * 60 * 1000;

/** The most used fits first, for a tie. */
const ORDER: readonly Fit[] = ["slide", "press", "loose"];

interface Rated {
  mate: Mate;
  fit: Fit;
  clearance: number;
  createdAt: string;
}

/**
 * The fit worth a test piece now, if any: without a calibration a clearance is sure after three recent ratings, with one
 * after a single one. `inPart`: fits the part has itself, as rating the part answers those.
 */
export function piggybackFit(profile: FitProfile, ratings: readonly Rated[], inPart: readonly Pick<FitUse, "mate" | "fit">[], now: number): FitUse | undefined {
  const enough = profile.calibratedAt.printed ? 1 : 3;
  const open = ORDER.filter((fit) => !inPart.some((u) => u.mate === "printed" && u.fit === fit))
    .map((fit) => {
      const clearance = mateFits(profile, "printed")[fit];
      const n = ratings.filter((r) => r.mate === "printed" && r.fit === fit && Math.abs(r.clearance - clearance) < 1e-6 && now - Date.parse(r.createdAt) < FRESH).length;
      return { fit, n };
    })
    .filter((x) => x.n < enough)
    .sort((a, b) => a.n - b.n);
  return open[0] && { kind: "round", size: [SIZE], fit: open[0].fit, mate: "printed" };
}
