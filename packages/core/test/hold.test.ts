import { describe, expect, it } from "vitest";
import { defaultProfile, heldCount, HOLD_AFTER, holdQuestions, suggestProfile, type FitFeedback, type Held, type HoldRating } from "../src/index.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2027-06-01T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const base = { mate: "external", fit: "press", clearance: 0.1, rating: "fits" } as const;
const part = (days: number, extra = {}) => ({ ...base, partId: "p1", partName: "Halter", version: 1, createdAt: ago(days), ...extra });
const piece = (days: number, extra = {}) => ({ ...base, id: "r1", createdAt: ago(days), ...extra });

describe("does it still hold", () => {
  it("asks about a press fit three months after it fitted, not before", () => {
    expect(holdQuestions([part(89)], [], NOW)).toEqual([]);
    expect(holdQuestions([part(HOLD_AFTER / DAY)], [], NOW)).toEqual([{ of: "part:p1|external", name: "Halter", version: 1, mate: "external", fit: "press", clearance: 0.1, since: ago(90) }]);
  });
  it("leaves out other fits, threads and what did not fit", () => {
    expect(holdQuestions([part(100, { fit: "slide" }), part(100, { mate: "thread" }), part(100, { mate: "printed", rating: "tight" })], [], NOW)).toEqual([]);
  });
  it("goes by the latest rating of a part", () => {
    expect(holdQuestions([part(200), part(100, { rating: "loose", version: 2 })], [], NOW)).toEqual([]);
    expect(holdQuestions([part(200), part(10, { version: 2 })], [], NOW)).toEqual([]);
    expect(holdQuestions([part(200), part(100, { version: 2 })], [], NOW)).toMatchObject([{ version: 2 }]);
  });
  it("asks once, and again after a newer print fitted", () => {
    const answer = piece(105, { held: "yes", of: "part:p1|external" });
    expect(holdQuestions([part(200)], [answer], NOW)).toEqual([]);
    expect(holdQuestions([part(200), part(95, { version: 2 })], [answer], NOW)).toHaveLength(1);
  });
  it("asks about parts from other programs, but not about test pieces, the oldest first", () => {
    const pieces = [piece(300), piece(200, { id: "r2", part: "Adapter" })];
    expect(holdQuestions([part(100)], pieces, NOW).map((q) => q.of)).toEqual(["rating:r2", "part:p1|external"]);
    expect(holdQuestions([], [...pieces, piece(1, { id: "r3", held: "gone", of: "rating:r2" })], NOW)).toEqual([]);
  });
});

describe("what the answers do", () => {
  const p = defaultProfile("PLA");
  const c = p.external.press;
  const hold = (held: Held, clearance = c): HoldRating => ({ mate: "external", fit: "press", clearance, held });
  const rated = (rating: FitFeedback["rating"]): FitFeedback => ({ rating, mate: "external", fit: "press", severity: 1, clearance: c });

  it("counts those with the current clearance, without parts no longer in use", () => {
    expect(heldCount([hold("yes"), hold("looser"), hold("broken"), hold("gone"), hold("yes", c + 0.1)], "external", "press", c)).toEqual({ held: 1, of: 3 });
    expect(heldCount([hold("gone")], "external", "press", c)).toBeUndefined();
  });
  it("suggests a little less clearance from the second loose one on", () => {
    expect(suggestProfile(p, [rated("fits")], [hold("looser")])).toBeUndefined();
    const s = suggestProfile(p, [rated("fits"), rated("fits")], [hold("looser"), hold("looser")])!;
    expect(s.changes).toEqual([{ mate: "external", fit: "press", from: c, to: Math.round((c - 0.05) * 100) / 100, tight: 0, loose: 0, fits: 2, looser: 2 }]);
  });
  it("does not when as many lasted, the clearance has changed since, or prints came out too tight", () => {
    expect(suggestProfile(p, [], [hold("looser"), hold("looser"), hold("yes"), hold("yes")])).toBeUndefined();
    expect(suggestProfile(p, [], [hold("looser", c + 0.05), hold("looser", c + 0.05)])).toBeUndefined();
    expect(suggestProfile(p, [rated("tight"), rated("fits")], [hold("looser"), hold("looser")])).toBeUndefined();
    expect(suggestProfile(p, [], [hold("broken"), hold("broken")])).toBeUndefined();
  });
  it("lets the ratings themselves decide first", () => {
    const s = suggestProfile(p, [{ ...rated("loose"), severity: 2 }], [hold("looser"), hold("looser")])!;
    expect(s.changes[0]).toMatchObject({ to: Math.round((c - 0.1) * 100) / 100, loose: 1 });
    expect(s.changes[0]!.looser).toBeUndefined();
  });
});
