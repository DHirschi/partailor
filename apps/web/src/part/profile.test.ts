import { defaultProfile } from "@partailor/core";
import { expect, it } from "vitest";
import { clearancesChanged, partProfile, usesLibrary } from "./profile";

const own = defaultProfile("PLA", "X");
const old = { ...own, external: { ...own.external, slide: 0.2 } };
const code = "include <partailor.scad>\nfit_hole(8, 5, \"slide\");";
const part = { id: "a", name: "Hook", n: 1, saved: "" };

it("knows code that uses the fit library, also under its old name", () => {
  expect(usesLibrary(code)).toBe(true);
  expect(usesLibrary("use <print2fit.scad>")).toBe(true);
  expect(usesLibrary("cube(10); // partailor.scad")).toBe(false);
});

it("notices other clearances since the version, only where they matter", () => {
  expect(clearancesChanged({ ...part, madeWith: old }, own, code)).toBe(true);
  expect(clearancesChanged({ ...part, madeWith: own }, own, code)).toBe(false);
  expect(clearancesChanged({ ...part, madeWith: old }, own, "cube(10);")).toBe(false);
  expect(clearancesChanged({ ...part, madeWith: defaultProfile("PLA", "Y") }, own, code)).toBe(true);
});

it("counts parts opened before this was kept, and unsaved ones, as unchanged", () => {
  expect(clearancesChanged(part, own, code)).toBe(false);
  expect(clearancesChanged(null, own, code)).toBe(false);
});

it("uses the clearances of that time only when asked, and only for the same profile", () => {
  expect(partProfile({ ...part, madeWith: old }, own)).toBe(own);
  expect(partProfile({ ...part, madeWith: old, asMade: true }, own).external.slide).toBe(0.2);
  expect(partProfile({ ...part, madeWith: { ...old, printer: "Old name" }, asMade: true }, own).printer).toBe("X");
  const petg = defaultProfile("PETG", "X");
  expect(partProfile({ ...part, madeWith: old, asMade: true }, petg)).toBe(petg);
});
