import { describe, expect, it } from "vitest";
import { addDone, dismissWelcome, nextSteps, readDone, welcomeDue } from "./welcome";

describe("welcome card", () => {
  it("shows until closed", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage;
    expect(welcomeDue(store)).toBe(true);
    dismissWelcome(store);
    expect(welcomeDue(store)).toBe(false);
    expect([...m.keys()]).toEqual(["partailor.welcomed"]);
  });
  it("stays away when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    expect(welcomeDue(blocked)).toBe(false);
    expect(() => dismissWelcome(blocked)).not.toThrow();
  });
});

describe("start card steps", () => {
  it("offers what comes next, and a part while the test piece prints", () => {
    expect(nextSteps([])).toEqual(["calibrate", "part"]);
    expect(nextSteps(["calibrate"])).toEqual(["part"]);
    expect(nextSteps(["part"])).toEqual(["calibrate", "rate"]);
    expect(nextSteps(["calibrate", "part"])).toEqual(["rate"]);
  });
  it("remembers what is done, in order, and ignores what it does not know", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage;
    expect(readDone(store)).toEqual([]);
    const part = addDone([], ["part"], store);
    expect(addDone(part, [], store)).toBe(part);
    expect(addDone(part, ["part"], store)).toBe(part);
    expect(addDone(part, ["calibrate"], store)).toEqual(["calibrate", "part"]);
    expect(readDone(store)).toEqual(["calibrate", "part"]);
    m.set("partailor.startDone", '["gone","part"]');
    expect(readDone(store)).toEqual(["part"]);
    m.set("partailor.startDone", '{"a":1}');
    expect(readDone(store)).toEqual([]);
  });
});
