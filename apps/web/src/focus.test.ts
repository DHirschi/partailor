import { afterEach, describe, expect, it, vi } from "vitest";
import { focusHeading } from "./focus";

/** Whether the heading took the focus. */
function focused(browser: { hasBeenActive?: boolean; elsewhere?: boolean }): boolean {
  const body = {};
  const { hasBeenActive, elsewhere } = browser;
  vi.stubGlobal("document", { body, activeElement: elsewhere ? {} : body });
  vi.stubGlobal("navigator", hasBeenActive === undefined ? {} : { userActivation: { hasBeenActive } });
  let took = false;
  focusHeading({ focus: () => void (took = true) } as unknown as HTMLElement);
  return took;
}

describe("focusHeading", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("goes on at the heading of a view that replaced the pressed button", () => {
    expect(focused({ hasBeenActive: true })).toBe(true);
    expect(focused({})).toBe(true);
  });

  it("leaves the focus alone while something else has it", () => {
    expect(focused({ hasBeenActive: true, elsewhere: true })).toBe(false);
  });

  it("does not take the focus while the page loads", () => {
    expect(focused({ hasBeenActive: false })).toBe(false);
  });
});
