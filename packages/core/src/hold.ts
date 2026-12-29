/**
 * "Does it still hold?": plastic gives way under constant load, so months after a press fit was rated "fits" the app asks
 * once more. The answers are kept with the ratings of test pieces, but say something else: not how the print came out,
 * but whether that clearance lasts.
 */
import type { FeedbackRating, Mate } from "./feedback.js";
import type { Fit } from "./profile.js";

/** yes: still tight; looser, broken: did not last; gone: no longer in use, only closes the question. */
export const HELD = ["yes", "looser", "broken", "gone"] as const;
export type Held = (typeof HELD)[number];

/** What versions of the app that do not know this question take the answer for. */
export const HELD_RATING: Record<Held, FeedbackRating> = { yes: "fits", looser: "loose", broken: "fits", gone: "fits" };

/** So long after "fits" the app asks (ms): about three months. */
export const HOLD_AFTER = 90 * 24 * 60 * 60 * 1000;
/** So many "became loose" with the same clearance suggest a tighter one; a single one is only shown. */
export const HOLD_RUN = 2;

export interface HoldRating {
  mate: Mate;
  fit: Fit;
  clearance: number;
  held: Held;
}

interface Rated {
  mate: Mate;
  fit: Fit;
  clearance: number;
  rating: FeedbackRating;
  createdAt: string;
}
type PartRating = Rated & { partId: string; partName: string; version: number };
type PieceRating = Rated & { id: string; part?: string; held?: Held; of?: string };

export interface HoldQuestion {
  /** What the answer is about (its `of`). */
  of: string;
  /** Name of the part; empty for an unnamed one from another program. */
  name: string;
  /** Missing for a part from another program. */
  version?: number;
  mate: Mate;
  fit: Fit;
  clearance: number;
  /** When it was rated (ISO). */
  since: string;
}

/**
 * The press fits to ask about now, the longest waiting first. Only the latest rating of a part's press fit counts, and
 * it is asked about once. Test pieces lie in a drawer, so only real parts count. Both lists must be in the order given.
 */
export function holdQuestions(parts: readonly PartRating[], pieces: readonly PieceRating[], now: number): HoldQuestion[] {
  const latest = new Map<string, HoldQuestion & { rating: FeedbackRating }>();
  const add = (of: string, r: Rated, name: string, version?: number) => {
    if (r.fit !== "press" || r.mate === "thread") return;
    latest.set(of, { of, name, ...(version === undefined ? {} : { version }), mate: r.mate, fit: r.fit, clearance: r.clearance, since: r.createdAt, rating: r.rating });
  };
  for (const r of parts) add(`part:${r.partId}|${r.mate}`, r, r.partName, r.version);
  for (const r of pieces) if (!r.held && r.part !== undefined) add(`rating:${r.id}`, r, r.part);
  const answered = (q: HoldQuestion) => pieces.some((p) => p.held && p.of === q.of && Date.parse(p.createdAt) >= Date.parse(q.since));
  return [...latest.values()]
    .filter((q) => q.rating === "fits" && now - Date.parse(q.since) >= HOLD_AFTER && !answered(q))
    .sort((a, b) => Date.parse(a.since) - Date.parse(b.since))
    .map(({ rating: _, ...q }) => q);
}

/** How many of the answers about a fit's clearance say that it lasted; undefined while there are none. */
export function heldCount(holds: readonly HoldRating[], mate: Mate, fit: Fit, clearance: number): { held: number; of: number } | undefined {
  const about = holds.filter((h) => h.mate === mate && h.fit === fit && h.held !== "gone" && Math.abs(h.clearance - clearance) < 1e-6);
  return about.length ? { held: about.filter((h) => h.held === "yes").length, of: about.length } : undefined;
}
