/**
 * Turns print feedback ("too tight", "too loose", "fits") into suggested
 * profile changes. Only feedback printed with the profile's current value for a
 * fit counts: once a suggestion is applied, the old feedback no longer matches.
 */
import type { Param, ScadValue } from "./customizer.js";
import { HOLD_RUN, type HoldRating } from "./hold.js";
import { FITS, threadFits, validateProfile, type Fit, type FitProfile, type FitTable } from "./profile.js";

/** What a fit is against: a real object, another printed part, or a printed thread on a printed thread. */
export const MATES = ["external", "printed", "thread"] as const;
export type Mate = (typeof MATES)[number];

/** The clearances a profile uses against a mate. */
export const mateFits = (p: FitProfile, mate: Mate): FitTable => (mate === "thread" ? threadFits(p) : p[mate]);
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
  /** Set when fits that became loose over time are the reason: how many. */
  looser?: number;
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
  /** What the fit is against, read from how the code uses it; a real object when it does not say. */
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
    const thread = new RegExp(`p2f_thread_gap\\(\\s*${name}\\b`).test(code);
    const printed = new RegExp(`\\b${name}\\s*,\\s*"printed"`).test(code);
    out.push({ name: p.name, fit: v as Fit, mate: thread ? "thread" : printed ? "printed" : "external" });
  }
  return out;
}

/**
 * Suggests new clearances. Per mate and fit: if the matching feedback points one
 * way only (some "tight" and no "loose", or the reverse) and "too ..." outnumbers
 * "fits", the clearance moves by the largest reported severity step. An uncalibrated thread uses the printed
 * clearances; feedback about it gives it its own. `holds`: whether fits lasted; several that became loose make the
 * clearance a little smaller, unless the ratings themselves already move it or call it too tight.
 */
export function suggestProfile(profile: FitProfile, feedback: FitFeedback[], holds: readonly HoldRating[] = []): ProfileSuggestion | undefined {
  const tables: Record<Mate, FitTable> = { external: { ...profile.external }, printed: { ...profile.printed }, thread: { ...threadFits(profile) } };
  const changes: FitChange[] = [];

  for (const mate of MATES) {
    for (const fit of FITS) {
      const current = mateFits(profile, mate)[fit];
      const matching = feedback.filter((f) => f.mate === mate && f.fit === fit && same(f.clearance, current));
      const tight = matching.filter((f) => f.rating === "tight");
      const loose = matching.filter((f) => f.rating === "loose");
      const fits = matching.filter((f) => f.rating === "fits").length;
      const dir = tight.length > 0 ? tight : loose;
      // None, conflicting, or outnumbered by "fits".
      if ((tight.length > 0) === (loose.length > 0) || dir.length <= fits) {
        const about = holds.filter((h) => h.mate === mate && h.fit === fit && same(h.clearance, current));
        const looser = about.filter((h) => h.held === "looser").length;
        if (tight.length > 0 || looser < HOLD_RUN || looser <= about.filter((h) => h.held === "yes").length) continue;
        const to = round(current - STEP[1]);
        tables[mate][fit] = to;
        changes.push({ mate, fit, from: current, to, tight: 0, loose: loose.length, fits, looser });
        continue;
      }
      const step = Math.max(...dir.map((f) => STEP[f.severity]));
      const to = round(current + (tight.length > 0 ? step : -step));
      tables[mate][fit] = to;
      changes.push({ mate, fit, from: current, to, tight: tight.length, loose: loose.length, fits });
    }
    keepOrder(mateFits(profile, mate), tables[mate], mate, changes);
  }

  if (changes.length === 0) return undefined;
  const { thread, ...rest } = tables;
  const next: FitProfile = { ...profile, ...rest, ...(profile.thread || changes.some((c) => c.mate === "thread") ? { thread } : {}) };
  try {
    validateProfile(next);
  } catch {
    // Without the lasting fits the ratings alone may still give a valid change.
    return holds.length ? suggestProfile(profile, feedback) : undefined;
  }
  return { profile: next, changes };
}

/** The profile with a suggestion's clearances; everything else stays as it is now, not as it was when it was suggested. */
export function applySuggestion(current: FitProfile, suggestion: Pick<ProfileSuggestion, "profile">): FitProfile {
  const { printed, external, thread } = suggestion.profile;
  return { ...current, printed, external, ...(thread ? { thread } : {}) };
}

/** Pushes neighbours so that loose > slide > press holds with MIN_SPACING. */
function keepOrder(before: FitTable, t: FitTable, mate: Mate, changes: FitChange[]) {
  const moved = (fit: Fit) => changes.find((c) => c.mate === mate && c.fit === fit && !c.followsFrom);
  const push = (fit: Fit, to: number, cause: Fit) => {
    t[fit] = round(to);
    const existing = changes.find((c) => c.mate === mate && c.fit === fit);
    if (existing) existing.to = t[fit];
    else changes.push({ mate, fit, from: before[fit], to: t[fit], tight: 0, loose: 0, fits: 0, followsFrom: cause });
  };
  // Upward changes push the looser fits up, downward changes push the tighter fits down.
  if (moved("press") && t.slide - t.press < MIN_SPACING - 1e-9) push("slide", t.press + MIN_SPACING, "press");
  if ((moved("slide") || moved("press")) && t.loose - t.slide < MIN_SPACING - 1e-9) push("loose", t.slide + MIN_SPACING, moved("slide") ? "slide" : "press");
  if (moved("loose") && t.loose - t.slide < MIN_SPACING - 1e-9) push("slide", t.loose - MIN_SPACING, "loose");
  if ((moved("slide") || moved("loose")) && t.slide - t.press < MIN_SPACING - 1e-9) push("press", t.slide - MIN_SPACING, moved("slide") ? "slide" : "loose");
}
