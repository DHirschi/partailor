/** Which profile the open part is rendered and saved with, and whether its clearances changed since its version. */
import { clearanceFingerprint, type FitProfile } from "@partailor/core";
import type { OpenPart } from "../components/PartBar";

/** Whether the code includes the fit library: only then does the profile shape the part. */
export const usesLibrary = (code: string): boolean => /^\s*(?:include|use)\s*<(?:partailor|print2fit)\.scad>/m.test(code);

/** What an open part keeps of the profile its version was made with. */
export function madeWith(p: FitProfile): FitProfile {
  const { history: _h, before: _b, ...rest } = p;
  return rest;
}

/** The current profile, or on request the clearances the open version was made with. */
export function partProfile(part: OpenPart | null, own: FitProfile): FitProfile {
  // With another printer or material chosen, the old clearances would be for the wrong thing.
  return part?.asMade && part.madeWith?.id === own.id ? { ...part.madeWith, printer: own.printer } : own;
}

/** True when an export would give another part than the open version, or its rating would go to another profile. */
export function clearancesChanged(part: OpenPart | null, profile: FitProfile, code: string): boolean {
  return !!part?.madeWith && usesLibrary(code) && clearanceFingerprint(part.madeWith) !== clearanceFingerprint(profile);
}
