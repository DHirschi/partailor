import { describe, expect, it } from "vitest";
import { COALESCE_MS, record, redo, startHistory, undo } from "./history";

const same = (a: number, b: number) => a === b;

describe("history", () => {
  it("undoes and redoes steps", () => {
    let h = startHistory(1);
    h = record(h, 2, 0, same);
    h = record(h, 3, 10_000, same);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(undo(h)).toBe(h);
    h = redo(redo(h));
    expect(h.present).toBe(3);
  });

  it("counts quick changes as one step", () => {
    let h = startHistory(1);
    h = record(h, 2, 1000, same);
    h = record(h, 3, 1000 + COALESCE_MS / 2, same);
    h = record(h, 4, 1000 + COALESCE_MS, same);
    expect(undo(h).present).toBe(1);
  });

  it("drops the redo steps after a new change, and ignores no-ops", () => {
    let h = startHistory(1);
    h = record(h, 2, 0, same);
    h = undo(h);
    expect(record(h, 1, 5000, same)).toBe(h);
    h = record(h, 5, 5000, same);
    expect(h.future).toEqual([]);
    expect(undo(h).present).toBe(1);
  });
});
