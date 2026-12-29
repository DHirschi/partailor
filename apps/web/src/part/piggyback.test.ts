import { defaultProfile, type FitUse } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { afterExport, fitAlong, fitsAlong, PAUSE } from "./piggyback";
import { probePrint } from "./reminders";

const profile = defaultProfile("PLA");
const box = (w: number, d: number) => new Float32Array([0, 0, 0, w, 0, 0, 0, d, 10]);

describe("test piece along with a part", () => {
  it("is offered with every third export at most", () => {
    let since = 0;
    const offered: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      const due = since >= PAUSE;
      offered.push(due);
      since = afterExport(since, due);
    }
    expect(offered).toEqual([false, false, true, false, false, true, false]);
    // Exports without a fit to offer do not pile up.
    expect(afterExport(PAUSE, false)).toBe(PAUSE);
  });
  it("needs room on the plate", () => {
    expect(fitsAlong(box(100, 100), [256, 256], "")).toBe(true);
    expect(fitsAlong(box(238, 100), [256, 256], "")).toBe(true); // in front of or behind it
    expect(fitsAlong(box(238, 230), [256, 256], "")).toBe(false);
    expect(fitsAlong(box(300, 20), [256, 256], "")).toBe(false);
  });
  it("does not repeat a test piece that waits for its rating", () => {
    const slide: FitUse = { kind: "round", size: [8], fit: "slide", mate: "printed" };
    const waiting = [{ ...probePrint(profile.id, slide, 0.2), at: 0 }];
    expect(fitAlong(profile, [], [], [], 0)).toEqual(slide);
    expect(fitAlong(profile, [], [], waiting, 0)?.fit).toBe("press");
    expect(fitAlong({ ...profile, id: "other" }, [], [], waiting, 0)?.fit).toBe("slide");
  });
});
