import { describe, expect, it } from "vitest";
import { dismissWelcome, welcomeDue } from "./welcome";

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
