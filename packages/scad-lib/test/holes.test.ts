import { DEFAULT_HOLE_ROWS, defaultProfile, holeTestDefines, SCREW_HOLES, screwHoleDiameter, toProfileScad, type HoleType } from "@partailor/core";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { CALIBRATION, evaluate, LIB, render } from "./render.js";

const profileWith = (holes: Parameters<typeof toProfileScad>[0]["holes"]) => {
  const p = { ...defaultProfile("PLA"), holes };
  return { p, scad: toProfileScad(p) };
};

describe("screw hole tables", () => {
  it("match between partailor.scad and the app", () => {
    const metric = [...LIB.matchAll(/\["(M[\d.]+)",\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),/g)].map((m) => [m[1], Number(m[2]), Number(m[3]), Number(m[4])]);
    expect(metric.length).toBeGreaterThan(5);
    for (const [size, through, insert, tap] of metric) expect(SCREW_HOLES[size as string]).toEqual({ through, insert, tap });
    const wood = [...LIB.matchAll(/\["(wood[\d.]+)",\s*([\d.]+)\]/g)].map((m) => m[1]);
    expect(wood.sort()).toEqual(Object.keys(SCREW_HOLES).filter((k) => k.startsWith("wood")).sort());
  });
});

describe("calibrated screw holes", () => {
  it("use the calibrated value, the average of the type, or the hole compensation", async () => {
    const { p, scad } = profileWith({ insert: { M3: 0.1, M4: 0.3 }, tap: { wood4: -0.1 } });
    const cases: [string, HoleType][] = [["M3", "insert"], ["M4", "insert"], ["M5", "insert"], ["wood4", "tap"], ["M3", "tap"], ["M3", "through"]];
    const v = await evaluate(cases.map(([s, t]) => `screw_hole_d("${s}", "${t}")`), scad);
    // M5 insert: average of M3 and M4; M3 tap: average of the tap rows (only wood4); through: hole compensation
    expect(v).toEqual([4.1, 5.9, 6.6, 2.9, 2.5, 3.55].map((x) => expect.closeTo(x, 9)));
    // The app computes the same diameters.
    cases.forEach(([s, t], i) => expect(screwHoleDiameter(p, t, s)).toBeCloseTo(v[i] as number, 9));
  });

  it("profiles without the new values keep the old diameters", async () => {
    const old = fs.readFileSync(new URL("../partailor_profile.scad", import.meta.url), "utf8").replace(/^p2f_hole_deltas.*$/m, "");
    const v = await evaluate(['screw_hole_d("M3", "insert")'], old);
    expect(v[0]).toBeCloseTo(4.15, 9);
  });
});

describe("hole test plate", () => {
  it("renders the default rows without warnings", async () => {
    const r = await render(CALIBRATION, { defines: holeTestDefines("screw", DEFAULT_HOLE_ROWS.screw) });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bbox!.size[2]).toBeCloseTo(8, 4);
  });

  it("is deep enough for the longest insert", async () => {
    const r = await render(CALIBRATION, { defines: holeTestDefines("insert", [{ type: "insert", size: "M5" }, { type: "insert", size: "M3" }]) });
    expect(r.errors).toEqual([]);
    expect(r.bbox!.size[2]).toBeCloseTo(11, 4);
  });

  for (const [row, j] of [[0, 0], [1, 6]] as const) {
    it(`row ${row + 1}, hole ${j + 1} has exactly its diameter`, async () => {
      const probe = (delta: number) => `use <calibration.scad>
        c = hole_center(${row}, ${j});
        intersection() { hole_plate(); translate([c[0], c[1], 1]) cylinder(d = hole_d(${row}, ${j}) + ${delta}, h = 3, $fn = 720); }`;
      const inside = await render(probe(-0.002));
      expect(inside.ok, inside.log.join("\n")).toBe(false);
      const outside = await render(probe(0.06));
      expect(outside.ok).toBe(true);
    });
  }
});
