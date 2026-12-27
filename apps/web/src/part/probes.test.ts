import { defaultProfile, type FitUse } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { probesToPrint, type RatedCounts } from "./probes";

const use = (mate: FitUse["mate"], fit: FitUse["fit"] = "slide", kind: FitUse["kind"] = "round"): FitUse => ({ kind, size: kind === "gap" ? [] : [8], fit, mate });
const none = { loose: 0, slide: 0, press: 0 };
const counts = (external = none): RatedCounts => ({ printed: none, thread: none, external });
const profile = defaultProfile("PLA");

describe("test pieces to print together", () => {
  it("takes all while nothing is sure, but none for a gap to a real object", () => {
    expect(probesToPrint([use("external"), use("printed"), use("external", "loose", "gap")], profile, counts())).toEqual({ uses: [use("external"), use("printed")], all: true });
  });
  it("leaves out what is calibrated or rated", () => {
    const calibrated = { ...profile, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } };
    expect(probesToPrint([use("external"), use("external", "press"), use("printed")], calibrated, counts({ ...none, press: 1 }))).toEqual({ uses: [use("external")], all: false });
  });
  it("takes all again once everything is sure", () => {
    const calibrated = { ...profile, calibratedAt: { external: "2026-12-01T00:00:00.000Z" } };
    expect(probesToPrint([use("external"), use("external", "press")], calibrated, counts())).toEqual({ uses: [use("external"), use("external", "press")], all: true });
  });
});
