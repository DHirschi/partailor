import { expect, it } from "vitest";
import { changeBetween, newLineIndent } from "./text";

const apply = (a: string, b: string) => {
  const c = changeBetween(a, b)!;
  return a.slice(0, c.from) + c.insert + a.slice(c.to);
};

it("finds the one stretch that differs, so the cursor and scroll position stay", () => {
  expect(changeBetween("abc", "abc")).toBeUndefined();
  expect(changeBetween("a = 1;\nb = 2;", "a = 1;\nb = 3;")).toEqual({ from: 11, to: 12, insert: "3" });
  for (const [a, b] of [["", "x"], ["x", ""], ["aa", "aaa"], ["aaa", "aa"], ["abab", "ab"], ["xy", "zw"]] as const) expect(apply(a, b)).toBe(b);
});

it("indents after an open bracket and takes a closing one back", () => {
  expect(newLineIndent("  cube(1);", "")).toBe(2);
  expect(newLineIndent("  union() {", "")).toBe(4);
  expect(newLineIndent("  union() {", "}")).toBe(2);
  expect(newLineIndent("    cube(1);", "}")).toBe(2);
  expect(newLineIndent("polygon([ // points", "")).toBe(2);
  expect(newLineIndent("\tx();", "")).toBe(2);
  expect(newLineIndent("}", "}")).toBe(0);
  expect(newLineIndent('s = "(";', "")).toBe(0);
});
