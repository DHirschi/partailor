import { describe, expect, it } from "vitest";
import { defaultProfile, piggybackFit, type Fit } from "../src/index.js";

const NOW = Date.parse("2027-06-01T12:00:00Z");
const p = defaultProfile("PLA");
const calibrated = { ...p, calibratedAt: { printed: "2027-01-01T00:00:00.000Z" } };
const rated = (fit: Fit, days = 1, clearance = p.printed[fit]) => ({ mate: "printed" as const, fit, clearance, createdAt: new Date(NOW - days * 86_400_000).toISOString() });
const fitOf = (...a: Parameters<typeof piggybackFit>) => piggybackFit(...a)?.fit;

describe("the test piece to print along", () => {
  it("is a small printed ring and peg for the least rated fit", () => {
    expect(piggybackFit(p, [], [], NOW)).toEqual({ kind: "round", size: [8], fit: "slide", mate: "printed" });
    expect(fitOf(p, [rated("slide")], [], NOW)).toBe("press");
    expect(fitOf(p, [rated("slide"), rated("press")], [], NOW)).toBe("loose");
  });
  it("skips the fits the part has itself, but not the same fit around a real object", () => {
    expect(fitOf(p, [], [{ mate: "printed", fit: "slide" }], NOW)).toBe("press");
    expect(fitOf(p, [], [{ mate: "external", fit: "slide" }], NOW)).toBe("slide");
  });
  it("stops when all are sure: one recent rating each once calibrated, else three", () => {
    const one = [rated("slide"), rated("press"), rated("loose")];
    expect(fitOf(calibrated, one, [], NOW)).toBeUndefined();
    expect(fitOf(p, one, [], NOW)).toBe("slide");
    expect(fitOf(p, [...one, ...one, ...one], [], NOW)).toBeUndefined();
  });
  it("does not count old ratings or those of another clearance", () => {
    expect(fitOf(calibrated, [rated("slide", 200), rated("press"), rated("loose")], [], NOW)).toBe("slide");
    expect(fitOf(calibrated, [rated("slide"), rated("press", 1, 0.99), rated("loose")], [], NOW)).toBe("press");
  });
});
