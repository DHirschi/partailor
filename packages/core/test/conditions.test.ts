import { describe, expect, it } from "vitest";
import { evalCondition, parseCustomizer, parseFileNameParams } from "../src/customizer.js";

describe("@show / @measure directives", () => {
  const src = `
mount = "screw"; // [screw, tape]
// @show mount == "screw"
// @measure Measure the thread outer diameter.
// Screw size
screw = 4; // [3:1:6]
`;
  it("attaches directives and keeps them out of the description", () => {
    const p = parseCustomizer(src).find((x) => x.name === "screw")!;
    expect(p.showIf).toBe('mount == "screw"');
    expect(p.measure).toBe("Measure the thread outer diameter.");
    expect(p.description).toBe("Screw size");
    expect(parseCustomizer(src).find((x) => x.name === "mount")!.showIf).toBeUndefined();
  });
  it("reads @filename", () => {
    expect(parseFileNameParams("// @filename pipe_d fit\nx = 1;")).toEqual(["pipe_d", "fit"]);
    expect(parseFileNameParams("x = 1;")).toEqual([]);
  });
});

describe("evalCondition", () => {
  const v = { mount: "screw", n: 3, on: false, size: 0 };
  it.each([
    ['mount == "screw"', true],
    ['mount != "screw"', false],
    ["n > 2", true],
    ["n <= 2", false],
    ["!on", true],
    ["on", false],
    ["size > 0 || n == 3", true],
    ['(mount == "tape" || on) && n > 1', false],
    ["n >= -1", true],
  ])("%s → %s", (expr, want) => expect(evalCondition(expr, v)).toBe(want));
  it("treats broken or unknown expressions as visible", () => {
    expect(evalCondition("nope == 1", v)).toBe(true);
    expect(evalCondition("n ==", v)).toBe(true);
    expect(evalCondition("n # 2", v)).toBe(true);
  });
});
