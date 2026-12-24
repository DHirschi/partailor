import { describe, expect, it } from "vitest";
import {
  applyCalibration,
  CALIBRATION_STEPS,
  calibrationDefines,
  evaluateCalibration,
  type Rating,
} from "../src/calibration.js";
import { calibrationState, defaultProfile, toProfileScad } from "../src/profile.js";

// printed steps: 0, .05, .1, .15, .2, .25, .3, .35, .4, .5, .6, .7
const r = (s: string): Rating[] =>
  s.split(" ").map((c) => ({ n: "none", p: "press", s: "slide", l: "loose" })[c] as Rating);

describe("evaluateCalibration", () => {
  it("derives all three fits from a typical result", () => {
    const res = evaluateCalibration("printed", r("n n p p p s s s l l l l"));
    expect(res.fits).toEqual({ press: 0.15, slide: 0.25, loose: 0.4 });
    expect(res.issues).toEqual([]);
    expect(res.holeComp).toBeUndefined();
  });

  it("uses the middle press hole (rounded down for an even count)", () => {
    expect(evaluateCalibration("printed", r("p p p p s s l l l l l l")).fits?.press).toBe(0.05);
  });

  it("needs every hole rated", () => {
    const ratings: (Rating | undefined)[] = r("n n p p p s s s l l l l");
    ratings[3] = undefined;
    expect(evaluateCalibration("printed", ratings)).toEqual({ issues: [{ code: "incomplete", severity: "error" }] });
  });

  it("estimates missing press and loose fits with warnings", () => {
    const res = evaluateCalibration("printed", r("n n n n n s s s s s s s"));
    expect(res.fits).toEqual({ press: 0.15, slide: 0.25, loose: 0.45 });
    expect(res.issues.map((i) => i.code)).toEqual(["estimated-press", "estimated-loose"]);
  });

  it("interpolates slide between press and loose", () => {
    const res = evaluateCalibration("printed", r("n p p p p p l l l l l l"));
    expect(res.fits?.slide).toBeCloseTo((0.25 + 0.3) / 2, 6); // last press hole .25, first loose .3
    expect(res.issues).toContainEqual({ code: "no-slide", severity: "warning" });
  });

  it("fails without anything that slides or brackets it", () => {
    expect(evaluateCalibration("printed", r("n n n n n n n n n n n n")).issues[0]!.code).toBe("none-fit");
    expect(evaluateCalibration("printed", r("n n n n p p p p p p p p")).issues.at(-1)).toEqual({ code: "no-estimate", severity: "error" });
  });

  it("flags ratings that go backwards", () => {
    const res = evaluateCalibration("printed", r("n p n p p s s s l l l l"));
    expect(res.issues).toContainEqual({ code: "not-monotonic", hole: 3, severity: "warning" });
    expect(res.fits).toBeDefined();
  });

  it("derives hole compensation from the external test", () => {
    // external steps: -.1, -.05, 0, .05, .1, .15, .2, .25, .3, .4, .5, .6
    const res = evaluateCalibration("external", r("n n n n p p s s l l l l"));
    expect(res.holeComp).toBe(0.1);
    expect(res.fits).toEqual({ press: 0.1, slide: 0.2, loose: 0.3 });
  });

  it("warns when even the smallest external hole fits", () => {
    const res = evaluateCalibration("external", r("p s s s l l l l l l l l"));
    expect(res.holeComp).toBe(0);
    expect(res.issues).toContainEqual({ code: "all-fit", severity: "warning" });
  });
});

describe("applyCalibration", () => {
  const now = new Date("2026-12-09T12:00:00Z");

  it("updates one table and marks the profile partially calibrated", () => {
    const base = defaultProfile("PLA");
    const p = applyCalibration(base, "printed", evaluateCalibration("printed", r("n n p p p s s s l l l l")), now);
    expect(p.printed).toEqual({ press: 0.15, slide: 0.25, loose: 0.4 });
    expect(p.external).toEqual(base.external);
    expect(p.holeComp).toBe(base.holeComp);
    expect(calibrationState(p)).toBe("partial");
    expect(toProfileScad(p)).toContain("p2f_calibrated = false;");
  });

  it("is fully calibrated after both tests", () => {
    let p = applyCalibration(defaultProfile("PETG"), "printed", evaluateCalibration("printed", r("n n p p p s s s l l l l")), now);
    p = applyCalibration(p, "external", evaluateCalibration("external", r("n n n n p p s s l l l l")), now);
    expect(p.holeComp).toBe(0.1);
    expect(calibrationState(p)).toBe("full");
    expect(p.calibratedAt).toEqual({ printed: now.toISOString(), external: now.toISOString() });
    expect(toProfileScad(p)).toContain("p2f_calibrated = true;");
  });

  it("refuses an unusable result", () => {
    expect(() => applyCalibration(defaultProfile("PLA"), "printed", { issues: [] })).toThrow();
  });
});

describe("calibrationDefines", () => {
  it("passes kind, nominal and the step list", () => {
    expect(calibrationDefines({ kind: "external", nominal: 7.96 })).toEqual([
      "-D", 'kind="external"',
      "-D", "nominal=7.96",
      "-D", `clearances=[${CALIBRATION_STEPS.external.join(", ")}]`,
    ]);
  });

  it("rejects implausible diameters", () => {
    expect(() => calibrationDefines({ kind: "printed", nominal: 1 })).toThrow();
    expect(() => calibrationDefines({ kind: "printed", nominal: Number.NaN })).toThrow();
  });
});

describe("thread calibration", () => {
  it("saves its own table and leaves the printed fits alone", () => {
    const pla = defaultProfile("PLA");
    const ratings: Rating[] = ["none", "press", "press", "slide", "slide", "loose", "loose", "loose"];
    const result = evaluateCalibration("thread", ratings);
    expect(result.fits).toEqual({ press: 0.1, slide: 0.3, loose: 0.5 });
    const next = applyCalibration(pla, "thread", result, new Date("2026-12-11T00:00:00Z"));
    expect(next.thread).toEqual(result.fits);
    expect(next.printed).toEqual(pla.printed);
    expect(next.calibratedAt.thread).toBe("2026-12-11T00:00:00.000Z");
    expect(calibrationState(next)).toBe("none");
  });

  it("passes the thread steps to the test piece", () => {
    expect(calibrationDefines({ kind: "thread", nominal: 16 })).toEqual([
      "-D", 'kind="thread"', "-D", "nominal=16", "-D", `clearances=[${CALIBRATION_STEPS.thread.join(", ")}]`,
    ]);
  });
});
