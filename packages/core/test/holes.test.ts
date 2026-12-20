import { describe, expect, it } from "vitest";
import {
  applyHoleTest,
  calibrationDefines,
  cleanHoleRows,
  defaultProfile,
  evaluateHoleTest,
  HOLE_OFFSETS,
  holeDelta,
  normalizeProfile,
  toProfileScad,
  validateProfile,
} from "../src/index.js";

const PLA = defaultProfile("PLA");
const NOW = new Date("2026-12-13T10:00:00.000Z");

describe("hole tests", () => {
  it("keeps the chosen rows in plate order, without duplicates or foreign rows", () => {
    expect(cleanHoleRows("screw", [
      { type: "through", size: "M3" },
      { type: "tap", size: "M3" },
      { type: "tap", size: "M3" },
      { type: "insert", size: "M3" },
    ])).toEqual([{ type: "tap", size: "M3" }, { type: "through", size: "M3" }]);
  });

  it("passes table diameters and offsets to the plate", () => {
    const d = calibrationDefines({ kind: "insert", nominal: 8, rows: [{ type: "insert", size: "M3" }] });
    expect(d).toEqual(["-D", 'kind="holes"', "-D", "hole_rows=[4]", "-D", `clearances=[${HOLE_OFFSETS.join(", ")}]`, "-D", "plate_thickness=7.2"]);
    expect(() => calibrationDefines({ kind: "screw", nominal: 8, rows: [] })).toThrow();
  });

  it("turns the best hole of each row into a value; skipped rows stay as they are", () => {
    const rows = [{ type: "tap" as const, size: "M3" }, { type: "through" as const, size: "M3" }, { type: "tap" as const, size: "M4" }];
    const r = evaluateHoleTest(PLA, rows, [3, null, 6]);
    expect(r.values).toEqual([
      { row: rows[0], from: 0.15, to: 0.2 },
      { row: rows[2], from: 0.15, to: 0.5 },
    ]);
    expect(r.issues).toEqual([{ code: "edge", hole: 3, severity: "warning" }]);
    const next = applyHoleTest(PLA, "screw", r, NOW);
    expect(next.holes).toEqual({ tap: { M3: 0.2, M4: 0.5 } });
    expect(next.calibratedAt.screw).toBe(NOW.toISOString());
    expect(next.history?.at(-1)?.changes).toEqual([
      { what: "hole.tap.M3", from: 0.15, to: 0.2 },
      { what: "hole.tap.M4", from: 0.15, to: 0.5 },
    ]);
    // Untested tap sizes follow the tested ones; through holes keep the hole compensation.
    expect(holeDelta(next, "tap", "M5")).toBeCloseTo(0.35, 9);
    expect(holeDelta(next, "through", "M3")).toBe(0.15);
  });

  it("needs a pick in at least one row", () => {
    const r = evaluateHoleTest(PLA, [{ type: "insert", size: "M3" }], [undefined]);
    expect(r.values).toEqual([]);
    expect(r.issues).toEqual([{ code: "incomplete", severity: "error" }]);
    expect(() => applyHoleTest(PLA, "insert", r)).toThrow();
  });

  it("writes the values into the profile file", () => {
    const scad = toProfileScad({ ...PLA, holes: { insert: { M3: 0.1 }, tap: { wood4: -0.1 } } });
    expect(scad).toContain('p2f_hole_deltas = [["insert", "M3", 0.1], ["tap", "wood4", -0.1]];');
    expect(toProfileScad(PLA)).toContain("p2f_hole_deltas = [];");
  });

  it("refuses unknown sizes and values out of range", () => {
    expect(() => validateProfile({ ...PLA, holes: { insert: { wood4: 0.1 } } })).toThrow(/unknown size/);
    expect(() => validateProfile({ ...PLA, holes: { tap: { M3: 3 } } })).toThrow(/between/);
  });

  it("keeps calibrated holes when a profile is stored, and drops unknown entries", () => {
    const p = normalizeProfile({
      ...PLA,
      holes: { insert: { M3: 0.1, M9: 0.2 }, bogus: { M3: 1 } },
      calibratedAt: { insert: NOW.toISOString() },
      history: [{ at: NOW.toISOString(), source: "calibration", changes: [{ what: "hole.insert.M3", from: 0.15, to: 0.1 }, { what: "hole.x.M3", from: 0, to: 1 }] }],
    });
    expect(p.holes).toEqual({ insert: { M3: 0.1 } });
    expect(p.calibratedAt).toEqual({ insert: NOW.toISOString() });
    expect(p.history?.[0]?.changes).toEqual([{ what: "hole.insert.M3", from: 0.15, to: 0.1 }]);
  });
});
