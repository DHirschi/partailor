import { describe, expect, it } from "vitest";
import { checkHole, defaultFit, fitHoles, holeGroups, suggestItems, type HoleGroup, type HoleItem } from "../src/holecheck.js";
import { defaultProfile } from "../src/profile.js";
import type { RoundHole } from "../src/stlhole.js";
import { addStlFeature, isGeneratedStlPart, newStlPart, parseStlPart, stlPartCode } from "../src/stlpart.js";

const p = { ...defaultProfile("PLA"), external: { loose: 0.5, slide: 0.25, press: 0.05 }, holeComp: 0.15 };
const hole = (d: number, more: Partial<RoundHole> = {}): RoundHole => ({ center: [0, 0, 5], axis: [0, 0, 1], ends: [{ open: true, room: 50, slant: 0 }, { open: more.through ?? true, room: 50, slant: 0 }], diameter: d, clear: d, depth: 10, through: true, round: 1, triangles: [], ...more });
const group = (d: number, more: Partial<RoundHole> = {}): HoleGroup => holeGroups([hole(d, more)], [])[0]!;
const rod = (d: number): HoleItem => ({ kind: "hole", d });
const names = (items: HoleItem[]) => items.map((i) => (i.kind === "hole" ? `rod ${i.d}` : i.size));

describe("the holes of a model", () => {
  it("are grouped by width and depth, without those a feature changes", () => {
    const holes = [hole(8), hole(3.2, { center: [10, 0, 5] }), hole(3.22, { center: [20, 0, 5], clear: 3.1 }), hole(3.2, { center: [30, 0, 5], through: false, depth: 4 })];
    const groups = holeGroups(holes, []);
    expect(groups.map((g) => [g.diameter, g.holes.length, g.through])).toEqual([[3.2, 1, false], [3.2, 2, true], [8, 1, true]]);
    expect(groups[1]!.clear).toBe(3.1);
    const f = addStlFeature([], fitHoles(groups[1]!, rod(3), "slide"));
    expect(holeGroups(holes, f).map((g) => g.id)).toEqual([groups[0]!.id, groups[2]!.id]);
  });
});

it("keeps a hole that cannot be filled from blocking its equals", () => {
  const groups = holeGroups([hole(9), hole(9, { center: [20, 0, 5], round: 0.8 }), hole(9, { center: [40, 0, 5] })], []);
  expect(new Set(groups.map((g) => g.id)).size).toBe(2);
  expect(groups.map((g) => [g.holes.length, checkHole(g, rod(8), "slide", p).fixable]).sort()).toEqual([[1, false], [2, true]]);
});

describe("what may go in", () => {
  it.each([
    [22, { depth: 7, through: false }, ["608", "rod 22"]],
    [22.2, { depth: 7 }, ["608", "rod 22"]],
    [10.2, { depth: 3.2, through: false }, ["magnet10x3", "rod 10"]],
    [3.4, {}, ["M3", "rod 3"]],
    [3.2, {}, ["M3", "rod 3"]],
    [4.5, {}, ["M4", "rod 4.5"]],
    [5, {}, ["rod 5"]],
    [8.2, {}, ["rod 8"]],
    [7.95, {}, ["rod 8"]],
    // A blind hole takes no screw through it, and nothing is guessed for tiny holes and wide openings.
    [3.4, { through: false }, ["rod 3"]],
    [1.2, {}, []],
    [60, {}, []],
  ] as const)("%s mm", (d, more, wanted) => {
    const found = names(suggestItems(group(d, more)));
    expect(found.slice(0, 1)).toEqual(wanted.slice(0, 1));
    for (const w of wanted) expect(found).toContain(w);
  });
});

describe("does it fit", () => {
  const check = (d: number, item: HoleItem, fit = defaultFit(item), more: Partial<RoundHole> = {}) => checkHole(group(d, more), item, fit, p);

  it("measures against the profile", () => {
    expect(check(8, rod(8))).toEqual({ verdict: "tight", has: 8, needs: 8.25, fixable: true });
    expect(check(8.2, rod(8)).verdict).toBe("fits");
    expect(check(8.25, rod(8)).verdict).toBe("fits");
    expect(check(8.5, rod(8)).verdict).toBe("loose");
    expect(check(8.5, rod(8), "loose").verdict).toBe("fits");
    expect(check(8.25, rod(8), "press").verdict).toBe("loose");
    expect(check(8.05, rod(8), "press").verdict).toBe("fits");
    // Another printer, another answer.
    expect(checkHole(group(8.25), rod(8), "slide", { ...p, external: { loose: 0.7, slide: 0.45, press: 0.2 } }).verdict).toBe("tight");
  });

  it("goes by what gets through a coarse hole, not by its corners", () => {
    expect(check(8.25, rod(8), "slide", { clear: 8.25 * Math.cos(Math.PI / 12) })).toMatchObject({ verdict: "tight", has: 7.97 });
  });

  it("lets a screw pass, and wants the exact hole for an insert", () => {
    const m3 = { kind: "screw", size: "M3", type: "through" } as const;
    expect(check(3, m3).verdict).toBe("tight");
    expect(check(3.4, m3).verdict).toBe("fits");
    expect(check(4.5, m3).verdict).toBe("loose");
    const insert = { ...m3, type: "insert" } as const;
    const { needs } = check(3.4, insert);
    expect(check(needs, insert).verdict).toBe("fits");
    expect(check(needs - 0.2, insert).verdict).toBe("tight");
    expect(check(needs + 0.2, insert).verdict).toBe("loose");
  });

  it("notices a pocket that is too shallow", () => {
    const magnet = { kind: "magnet", size: "magnet10x3" } as const;
    expect(check(10.05, magnet, "press", { through: false, depth: 2 }).verdict).toBe("shallow");
    expect(check(10.05, magnet, "press", { through: false, depth: 3 }).verdict).toBe("fits");
  });

  it("lets no screw through a blind hole, whatever its width", () => {
    const m3 = { kind: "screw", size: "M3", type: "through" } as const;
    for (const d of [3, 3.4, 5]) expect(check(d, m3, "press", { through: false, depth: 3 })).toMatchObject({ verdict: "blind", fixable: false });
  });

  it("wants enough depth for an insert, which no cut can add", () => {
    const m3 = { kind: "screw", size: "M3", type: "insert" } as const;
    const { needs } = check(4, m3);
    for (const through of [false, true]) {
      expect(check(needs, m3, "press", { through, depth: 0.5 })).toMatchObject({ verdict: "shallow", fixable: false, minDepth: 3 });
      expect(check(needs - 0.5, m3, "press", { through, depth: 0.5 })).toMatchObject({ verdict: "shallow", fixable: false });
      expect(check(needs, m3, "press", { through, depth: 4 }).verdict).toBe("fits");
    }
  });

  it("notices a plate that is too thin for a bearing, but deepens a pocket", () => {
    const bearing = { kind: "bearing", size: "608" } as const;
    expect(check(22.05, bearing, "press", { depth: 2 })).toMatchObject({ verdict: "shallow", fixable: false, minDepth: 7 });
    expect(check(22, bearing, "press", { depth: 2 }).verdict).toBe("shallow");
    // As thin as a bearing is still suggested for.
    expect(check(22.05, bearing, "press", { depth: 6.5 }).verdict).toBe("fits");
    expect(check(22.05, bearing, "press", { depth: 5, through: false })).toMatchObject({ verdict: "shallow", fixable: true });
  });

  it("says when a hole open at one side cannot get narrower", () => {
    expect(check(8.6, rod(8), "slide", { round: 0.8 })).toMatchObject({ verdict: "loose", fixable: false });
    expect(check(8, rod(8), "slide", { round: 0.8 })).toMatchObject({ verdict: "tight", fixable: true });
  });
});

it("starts the sliders with what was chosen, and parts without a choice keep their code", () => {
  const base = parseStlPart(newStlPart("x", { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) }).code)!;
  const code = (g: HoleGroup, item: HoleItem, fit: "press" | "slide" | "loose") => stlPartCode({ ...base, features: addStlFeature([], fitHoles(g, item, fit)) });
  expect(code(group(8), rod(7.5), "loose")).toMatch(/hole1_d = 7\.5;[\s\S]*hole1_fit = "loose";/);
  // Exactly what was checked, also below the slider's usual start.
  expect(code(group(6), rod(6.35), "slide")).toMatch(/hole1_d = 6\.35; \/\/ \[1:0\.01:60\]/);
  expect(code(group(1), rod(0.8), "slide")).toMatch(/hole1_d = 0\.8; \/\/ \[0\.5:0\.01:60\]/);
  // A part saved before that keeps its code, or it would count as edited by hand.
  const before = addStlFeature([], { ...fitHoles(group(6), rod(6), "slide"), start: { d: 6.35, fit: "slide" } });
  expect(stlPartCode({ ...base, features: before })).toMatch(/hole1_d = 6\.\d; \/\/ \[1:0\.1:60\]/);
  expect(code(group(22, { through: false }), { kind: "bearing", size: "6900" }, "slide")).toMatch(/bearing1_size = "6900";[\s\S]*bearing1_fit = "slide";/);
  const insert = code(group(4), { kind: "screw", size: "M3", type: "insert" }, "press");
  expect(insert).toMatch(/screw1_size = "M3";[\s\S]*screw1_type = "insert";/);
  expect(isGeneratedStlPart(insert)).toBe(true);
});
