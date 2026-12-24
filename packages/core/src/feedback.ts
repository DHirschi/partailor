/**
 * Turns print feedback ("too tight", "too loose", "fits") into suggested
 * profile changes. Only feedback printed with the profile's current value for a
 * fit counts: once a suggestion is applied, the old feedback no longer matches.
 */
import type { Param, ScadValue } from "./customizer.js";
import { FITS, validateProfile, type Fit, type FitProfile } from "./profile.js";

export const MATES = ["external", "printed"] as const;
export type Mate = (typeof MATES)[number];
export type FeedbackRating = "fits" | "tight" | "loose";
/** 1 = a little, 2 = clearly. */
export type Severity = 1 | 2;

export interface FitFeedback {
  rating: FeedbackRating;
  mate: Mate;
  fit: Fit;
  severity: Severity;
  /** Clearance (diameter, mm) of that fit in the profile the part was printed with. */
  clearance: number;
}

export interface FitChange {
  mate: Mate;
  fit: Fit;
  from: number;
  to: number;
  /** Why: counts of the feedback that matched the current value. */
  tight: number;
  loose: number;
  fits: number;
  /** Set when the change was only made to keep loose > slide > press. */
  followsFrom?: Fit;
}

export interface ProfileSuggestion {
  profile: FitProfile;
  changes: FitChange[];
}

export const STEP: Record<Severity, number> = { 1: 0.05, 2: 0.1 };
/** Smallest gap kept between neighbouring fits after a change. */
export const MIN_SPACING = 0.05;

const round = (v: number) => Math.round(v * 100) / 100;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export interface DetectedFit {
  name: string;
  fit: Fit;
  /** What the fit is against: another printed piece when the code uses it that way, else a real object. */
  mate: Mate;
}

/** Fit parameters of a part: dropdowns whose options are exactly fit names. */
export function detectFits(params: Param[], values: Record<string, ScadValue> = {}, code = ""): DetectedFit[] {
  const out: DetectedFit[] = [];
  for (const p of params) {
    if (p.type !== "enum" || p.options.length === 0) continue;
    if (!p.options.every((o) => (FITS as readonly ScadValue[]).includes(o.value))) continue;
    const v = values[p.name] ?? p.default;
    const name = p.name.replace(/\$/g, "\\$");
    // Uncalibrated threads follow the printed clearances.
    const printed = new RegExp(`\\b${name}\\s*,\\s*"printed"|p2f_thread_gap\\(\\s*${name}\\b`).test(code);
    out.push({ name: p.name, fit: v as Fit, mate: printed ? "printed" : "external" });
  }
  return out;
}

/**
 * Suggests new clearances. Per mate and fit: if the matching feedback points one
 * way only (some "tight" and no "loose", or the reverse) and "too ..." outnumbers
 * "fits", the clearance moves by the largest reported severity step.
 */
export function suggestProfile(profile: FitProfile, feedback: FitFeedback[]): ProfileSuggestion | undefined {
  const next: FitProfile = { ...profile, printed: { ...profile.printed }, external: { ...profile.external } };
  const changes: FitChange[] = [];

  for (const mate of MATES) {
    for (const fit of FITS) {
      const current = profile[mate][fit];
      const matching = feedback.filter((f) => f.mate === mate && f.fit === fit && same(f.clearance, current));
      const tight = matching.filter((f) => f.rating === "tight");
      const loose = matching.filter((f) => f.rating === "loose");
      const fits = matching.filter((f) => f.rating === "fits").length;
      if ((tight.length > 0) === (loose.length > 0)) continue; // none, or conflicting
      const dir = tight.length > 0 ? tight : loose;
      if (dir.length <= fits) continue;
      const step = Math.max(...dir.map((f) => STEP[f.severity]));
      const to = round(current + (tight.length > 0 ? step : -step));
      next[mate][fit] = to;
      changes.push({ mate, fit, from: current, to, tight: tight.length, loose: loose.length, fits });
    }
    keepOrder(profile, next, mate, changes);
  }

  if (changes.length === 0) return undefined;
  try {
    validateProfile(next);
  } catch {
    return undefined;
  }
  return { profile: next, changes };
}

/** Pushes neighbours so that loose > slide > press holds with MIN_SPACING. */
function keepOrder(before: FitProfile, p: FitProfile, mate: Mate, changes: FitChange[]) {
  const t = p[mate];
  const moved = (fit: Fit) => changes.find((c) => c.mate === mate && c.fit === fit && !c.followsFrom);
  const push = (fit: Fit, to: number, cause: Fit) => {
    t[fit] = round(to);
    const existing = changes.find((c) => c.mate === mate && c.fit === fit);
    if (existing) existing.to = t[fit];
    else changes.push({ mate, fit, from: before[mate][fit], to: t[fit], tight: 0, loose: 0, fits: 0, followsFrom: cause });
  };
  // Upward changes push the looser fits up, downward changes push the tighter fits down.
  if (moved("press") && t.slide - t.press < MIN_SPACING - 1e-9) push("slide", t.press + MIN_SPACING, "press");
  if ((moved("slide") || moved("press")) && t.loose - t.slide < MIN_SPACING - 1e-9) push("loose", t.slide + MIN_SPACING, moved("slide") ? "slide" : "press");
  if (moved("loose") && t.loose - t.slide < MIN_SPACING - 1e-9) push("slide", t.loose - MIN_SPACING, "loose");
  if ((moved("slide") || moved("loose")) && t.slide - t.press < MIN_SPACING - 1e-9) push("press", t.slide - MIN_SPACING, moved("slide") ? "slide" : "loose");
}
