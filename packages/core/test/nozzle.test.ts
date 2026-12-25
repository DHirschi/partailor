import { describe, expect, it } from "vitest";
import {
  atlasEntryFromProfile, defaultProfile, estimateFilament, estimatePrintTime, findProfile, freeProfileId, layersFor, minWall, nozzleOf, normalizeProfile,
  parsePrintSettings, profileName, resetToStart, lineWidth, startingProfileInfo, type FitProfile,
} from "../src/index.js";
import { usualNozzle } from "../src/profile.js";
import { designContext } from "../src/prompt.js";

const P = "Bambu Lab P2S";
const done = (p: FitProfile): FitProfile => ({ ...p, printed: { loose: 0.7, slide: 0.45, press: 0.15 }, calibratedAt: { printed: "2026-12-01T10:00:00Z" } });

describe("profiles per nozzle", () => {
  it("leaves 0.4 mm profiles exactly as they were", () => {
    const p = defaultProfile("PLA", P, 0.4);
    expect(p).toEqual(defaultProfile("PLA", P));
    expect(p).not.toHaveProperty("nozzle");
    expect(p.id).toBe("bambu-lab-p2s::pla");
    expect(profileName(p)).toBe("Bambu Lab P2S · PLA");
    expect(nozzleOf(p)).toBe(0.4);
    expect(normalizeProfile({ ...p, nozzle: 0.4 })).not.toHaveProperty("nozzle");
  });

  it("keeps other nozzles apart by id, name and lookup", () => {
    const small = defaultProfile("PLA", P);
    const big = defaultProfile("PLA", P, 0.6);
    expect(big.id).toBe("bambu-lab-p2s::pla::0-6");
    expect(profileName(big)).toBe("Bambu Lab P2S · PLA · 0.6 mm");
    expect(findProfile([big, small], P, "PLA")).toBe(small);
    expect(findProfile([big, small], P, "PLA", 0.6)).toBe(big);
    expect(findProfile([big], P, "PLA")).toBeUndefined();
    expect(normalizeProfile(big).nozzle).toBe(0.6);
    expect(() => normalizeProfile({ ...big, nozzle: 7 })).toThrow(/nozzle/);
  });

  it("finds a free id for a name that reads like another printer's", () => {
    const taken = { ...defaultProfile("PLA", "Drucker ä", 0.6), id: "drucker-::pla::0-6" };
    expect(freeProfileId([taken], "Drucker ö", "PLA", 0.6)).toMatch(/^drucker--[a-z0-9]+::pla::0-6$/);
  });
});

it("takes the only other nozzle a printer has profiles for as its usual one", () => {
  const at = (n: 0.4 | 0.6 | 0.8, printer = P) => defaultProfile("PLA", printer, n);
  expect(usualNozzle([], P)).toBe(0.4);
  expect(usualNozzle([at(0.6), at(0.4, "Other")], "bambu lab p2s")).toBe(0.6);
  expect(usualNozzle([at(0.6), at(0.4)], P)).toBe(0.4);
  expect(usualNozzle([at(0.6), at(0.8)], P)).toBe(0.4);
});

describe("starting values per nozzle", () => {
  it("prefers another material with the same nozzle, then the same material with another nozzle", () => {
    const pla4 = done(defaultProfile("PLA", P));
    const petg6 = done(defaultProfile("PETG", P, 0.6));
    const one = startingProfileInfo("PLA", P, [pla4], [], 0.6);
    expect(one.start).toEqual({ kind: "own", from: "PLA", fromNozzle: 0.4 });
    expect(one.profile).toMatchObject({ id: "bambu-lab-p2s::pla::0-6", nozzle: 0.6, printed: pla4.printed, calibratedAt: {} });
    expect(startingProfileInfo("PLA", P, [pla4, petg6], [], 0.6).start).toEqual({ kind: "own", from: "PETG" });
    const back = startingProfileInfo("PETG", P, [petg6]);
    expect(back.profile).not.toHaveProperty("nozzle");
    expect(back.start).toMatchObject({ from: "PETG", fromNozzle: 0.6 });
  });

  it("uses only atlas entries of the nozzle, and shares it", () => {
    const entry = { printer: P, material: "PLA" as const, printed: { loose: 0.8, slide: 0.6, press: 0.3 }, month: "2026-12" };
    const entries = [1, 2, 3].map(() => ({ ...entry, nozzle: 0.6 }));
    expect(startingProfileInfo("PLA", P, [], entries, 0.6).start.kind).toBe("atlas");
    expect(startingProfileInfo("PLA", P, [], entries).start.kind).toBe("default");
    expect(atlasEntryFromProfile(done(defaultProfile("PLA", P, 0.6)))).toMatchObject({ nozzle: 0.6 });
  });

  it("resets to the same nozzle", () => {
    expect(resetToStart(done(defaultProfile("PLA", P, 0.8)))).toEqual(defaultProfile("PLA", P, 0.8));
  });
});

describe("print values per nozzle", () => {
  const layer = (code: string, nozzle?: 0.2 | 0.4 | 0.6 | 0.8) => parsePrintSettings(code, nozzle).settings.layer;

  it("scales layer heights the nozzle does not have and keeps those it has", () => {
    expect([layer("", 0.2), layer(""), layer("", 0.6), layer("", 0.8)]).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(layer("// @print layer=0.2", 0.6)).toBe(0.3);
    expect(layer("// @print layer=0.36", 0.6)).toBe(0.36);
    expect(layer("// @print layer=0.36")).toBe(0.28);
    for (const n of [0.2, 0.4, 0.6, 0.8] as const) for (const l of layersFor(n)) expect(l).toBeLessThanOrEqual(n * 0.7 + 1e-9);
  });

  it("measures walls, filament and time with the nozzle's lines", () => {
    expect([minWall(0.4), minWall(0.6)]).toEqual([0.8, 1.2]);
    expect([lineWidth(0.4), lineWidth(0.8)]).toEqual([0.42, 0.82]);

    const box = cube(40);
    const s = parsePrintSettings("").settings;
    const four = estimateFilament(box, s, "PLA");
    expect(estimateFilament(box, s, "PLA", 0.4)).toEqual(four);
    expect(estimateFilament(box, s, "PLA", 0.6).grams).toBeGreaterThan(four.grams * 1.1);
    expect(estimatePrintTime(four, s, 40, 1, 0.4)).toBe(estimatePrintTime(four, s, 40));
    expect(estimatePrintTime(four, s, 40, 1, 0.2)).toBeGreaterThan(estimatePrintTime(four, s, 40) * 2);
    expect(estimatePrintTime(four, s, 40, 1, 0.6)).toBeLessThan(estimatePrintTime(four, s, 40));
  });

  it("tells the AI about another nozzle, and what it means for layers and walls", () => {
    const say = (p: FitProfile) => designContext({ message: "x", profile: p }).nozzle;
    expect(say(defaultProfile("PLA", P))).toBeUndefined();
    expect(say(defaultProfile("PLA", P, 0.6))).toEqual({ mm: 0.6, layers: [0.18, 0.42], minWall: 1.2 });
  });
});

function cube(a: number): Float32Array {
  const v = (i: number) => [i & 1 ? a : 0, i & 2 ? a : 0, i & 4 ? a : 0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return new Float32Array(quads.flatMap(([p, q, r, s]) => [p!, q!, r!, p!, r!, s!].flatMap(v)));
}
