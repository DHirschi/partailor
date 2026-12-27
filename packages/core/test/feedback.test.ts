import { describe, expect, it } from "vitest";
import { parseCustomizer } from "../src/customizer.js";
import { detectFits, applySuggestion, suggestProfile, type FitFeedback } from "../src/feedback.js";
import { defaultProfile } from "../src/profile.js";

const PLA = defaultProfile("PLA"); // external 0.5 / 0.25 / 0.05, printed 0.5 / 0.3 / 0.05
const fb = (rating: FitFeedback["rating"], extra: Partial<FitFeedback> = {}): FitFeedback => ({
  rating,
  mate: "external",
  fit: "slide",
  severity: 1,
  clearance: PLA.external.slide,
  ...extra,
});

describe("feedback on printed threads", () => {
  const tight = fb("tight", { mate: "thread", clearance: PLA.printed.slide });
  it("moves the calibrated thread clearance and leaves the printed fits alone", () => {
    const p = { ...PLA, thread: { loose: 0.7, slide: 0.5, press: 0.3 } };
    const s = suggestProfile(p, [{ ...tight, clearance: 0.5 }])!;
    expect(s.profile.thread).toEqual({ loose: 0.7, slide: 0.55, press: 0.3 });
    expect(s.profile.printed).toEqual(PLA.printed);
    expect(p.thread.slide).toBe(0.5);
  });
  it("gives an uncalibrated thread its own clearances, starting from the printed fits", () => {
    const s = suggestProfile(PLA, [tight])!;
    expect(s.profile.thread).toEqual({ ...PLA.printed, slide: 0.35 });
    expect(s.changes).toMatchObject([{ mate: "thread", fit: "slide", from: 0.3, to: 0.35 }]);
  });
  it("leaves an uncalibrated thread following the printed fits when other fits change", () => {
    expect(suggestProfile(PLA, [fb("tight")])!.profile.thread).toBeUndefined();
  });
});

describe("suggestProfile", () => {
  it("widens a fit reported as too tight and narrows one reported as too loose", () => {
    const s = suggestProfile(PLA, [fb("tight"), fb("loose", { mate: "printed", fit: "loose", severity: 2, clearance: 0.5 })])!;
    expect(s.profile.external.slide).toBe(0.3);
    expect(s.profile.printed.loose).toBe(0.4);
    expect(s.changes.map((c) => [c.mate, c.fit, c.from, c.to])).toEqual([
      ["external", "slide", 0.25, 0.3],
      ["printed", "loose", 0.5, 0.4],
    ]);
  });

  it("uses the largest severity", () => {
    expect(suggestProfile(PLA, [fb("tight"), fb("tight", { severity: 2 })])!.profile.external.slide).toBe(0.35);
  });

  it("ignores feedback printed with an older value, conflicts and outvoted reports", () => {
    expect(suggestProfile(PLA, [fb("tight", { clearance: 0.2 })])).toBeUndefined();
    expect(suggestProfile(PLA, [fb("tight"), fb("loose")])).toBeUndefined();
    expect(suggestProfile(PLA, [fb("tight"), fb("fits")])).toBeUndefined();
    expect(suggestProfile(PLA, [fb("tight"), fb("tight"), fb("fits")])).toBeDefined();
    expect(suggestProfile(PLA, [fb("fits")])).toBeUndefined();
  });

  it("keeps loose > slide > press by pushing neighbours", () => {
    const tightLid = { ...PLA, external: { loose: 0.3, slide: 0.25, press: 0.05 } };
    const s = suggestProfile(tightLid, [fb("tight", { severity: 2 })])!;
    expect(s.profile.external).toEqual({ loose: 0.4, slide: 0.35, press: 0.05 });
    expect(s.changes[1]).toMatchObject({ fit: "loose", from: 0.3, to: 0.4, followsFrom: "slide" });

    const looseSlide = { ...PLA, external: { loose: 0.5, slide: 0.1, press: 0.05 } };
    const d = suggestProfile(looseSlide, [fb("loose", { clearance: 0.1 })])!;
    expect(d.profile.external).toEqual({ loose: 0.5, slide: 0.05, press: 0 });
  });

  it("applies a pending change once: the feedback no longer matches afterwards", () => {
    const s = suggestProfile(PLA, [fb("tight")])!;
    expect(suggestProfile(s.profile, [fb("tight")])).toBeUndefined();
  });
});

describe("detectFits", () => {
  it("finds dropdowns of fit names", () => {
    const params = parseCustomizer(`// How the rod sits
rod_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
lid_fit = "loose"; // [loose, slide]
style = "round"; // [round, square]
`);
    expect(detectFits(params, { lid_fit: "slide" })).toEqual([
      { name: "rod_fit", fit: "slide", mate: "external" },
      { name: "lid_fit", fit: "slide", mate: "external" },
    ]);
  });

  it("knows which fits are between two printed pieces", () => {
    const code = 'rod_fit = "slide"; // [loose, slide]\nlid_fit = "press"; // [slide, press]\nthread_fit = "slide"; // [loose, slide]\nfit_hole(8, 5, rod_fit);\ng = p2f_side(lid_fit, "printed");\nc = p2f_thread_gap(thread_fit) / 2;\n';
    expect(detectFits(parseCustomizer(code), {}, code).map((d) => d.mate)).toEqual(["external", "printed", "thread"]);
  });
});

it("applies a suggestion to the profile as it is now, keeping what was calibrated meanwhile", () => {
  const seen = defaultProfile("PLA");
  const suggestion = suggestProfile(seen, [{ mate: "printed", fit: "slide", rating: "tight", severity: 1, clearance: seen.printed.slide }])!;
  const now = { ...seen, holeComp: 0.22, holes: { through: { M3: 0.4 } }, calibratedAt: { screw: "2026-12-27T10:00:00.000Z" } };
  const next = applySuggestion(now, suggestion);
  expect(next).toEqual({ ...now, printed: suggestion.profile.printed, external: suggestion.profile.external });
  expect(applySuggestion({ ...now, thread: seen.printed }, suggestion).thread).toEqual(seen.printed);
});
