import { describe, expect, it } from "vitest";
import { byTime, detectDrift, ratedCounts } from "../src/confidence.js";
import type { FeedbackRating, FitFeedback } from "../src/feedback.js";
import { defaultProfile } from "../src/profile.js";

const p = defaultProfile("PLA");
const fb = (rating: FeedbackRating, clearance = p.external.slide): FitFeedback => ({ rating, mate: "external", fit: "slide", severity: 1, clearance });

describe("ratedCounts", () => {
  it("counts per mate and fit", () => {
    const c = ratedCounts([fb("fits"), fb("tight", 0.9), { ...fb("loose"), mate: "printed", fit: "press" }]);
    expect(c.external.slide).toBe(2);
    expect(c.printed.press).toBe(1);
    expect(c.printed.slide).toBe(0);
  });
});

describe("detectDrift", () => {
  it("finds three same-way ratings right after a fits", () => {
    expect(detectDrift(p, [fb("fits"), fb("tight"), fb("tight"), fb("tight")])).toEqual([{ mate: "external", fit: "slide", rating: "tight", count: 3 }]);
    expect(detectDrift(p, [fb("loose"), fb("fits"), fb("loose"), fb("loose"), fb("loose"), fb("loose")])).toMatchObject([{ rating: "loose", count: 4 }]);
  });

  it("needs a fits before the run, a run of three, and the current clearance", () => {
    expect(detectDrift(p, [fb("tight"), fb("tight"), fb("tight")])).toEqual([]);
    expect(detectDrift(p, [fb("fits"), fb("tight"), fb("tight")])).toEqual([]);
    expect(detectDrift(p, [fb("fits"), fb("tight"), fb("loose"), fb("tight")])).toEqual([]);
    expect(detectDrift(p, [fb("fits"), fb("tight"), fb("tight"), fb("tight"), fb("fits")])).toEqual([]);
    expect(detectDrift(p, [fb("fits", 0.9), fb("tight", 0.9), fb("tight", 0.9), fb("tight", 0.9)])).toEqual([]);
  });
});

describe("ratings in the order they were given", () => {
  it("mixes parts and test pieces by time, so a drift is seen across both", () => {
    const base = defaultProfile("PLA");
    const at = (rating: "fits" | "tight", minute: number) => ({ rating, mate: "external", fit: "slide", severity: 1, clearance: base.external.slide, createdAt: `2026-12-01T10:0${minute}:00.000Z` }) as const;
    const mixed = byTime([at("tight", 2), at("tight", 4)], [at("fits", 1), at("tight", 3)]);
    expect(mixed.map((f) => f.createdAt.slice(15, 16))).toEqual(["1", "2", "3", "4"]);
    expect(detectDrift(base, mixed)).toEqual([{ mate: "external", fit: "slide", rating: "tight", count: 3 }]);
  });
});
