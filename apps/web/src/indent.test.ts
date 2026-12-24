import { describe, expect, it } from "vitest";
import { indentLines } from "./indent";

const apply = (s: string, start: number, end: number, out: boolean) => {
  const r = indentLines(s, start, end, out);
  return { code: s.slice(0, r.from) + r.text + s.slice(r.to), selected: [r.start, r.end] };
};

describe("indenting lines", () => {
  it("moves every selected line and keeps the selection", () => {
    expect(apply("a\nbc\nd", 2, 6, false)).toEqual({ code: "a\n  bc\n  d", selected: [4, 10] });
    expect(apply("a\n  bc\n  d", 4, 10, true)).toEqual({ code: "a\nbc\nd", selected: [2, 6] });
  });
  it("leaves out a line only its start is selected of, and empty lines", () => {
    expect(apply("a\n\nb\nc", 0, 5, false).code).toBe("  a\n\n  b\nc");
  });
  it("outdents a single line without a selection, and stops at the margin", () => {
    expect(apply("x\n    y", 6, 6, true)).toEqual({ code: "x\n  y", selected: [4, 4] });
    expect(apply("y", 1, 1, true)).toEqual({ code: "y", selected: [1, 1] });
  });
});
