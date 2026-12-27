import { describe, expect, it } from "vitest";
import {
  atlasEntryFromProfile, costRates, currentMaterial, decodeFitCode, defaultProfile, designContext, encodeFitCode, estimateFilament, findOwnMaterial, findProfile,
  freeProfileId, materialForFilament, materialName, normalizeOwnMaterial, normalizeProfile, parsePrintSettings, profileName, resetToStart, startingProfileInfo, toProfileScad, undoLastChange, withHistory,
  type FitProfile,
} from "../src/index.js";

const at = { printed: "2026-12-01T10:00:00.000Z", external: "2026-12-01T10:00:00.000Z" };
const CF = "PETG-CF";
const own = (name = CF, printer = "A", base: "PETG" | "TPU" = "PETG"): FitProfile => startingProfileInfo(base, printer, [], [], 0.4, name).profile;

describe("an own material", () => {
  it("needs a name and a material it behaves like", () => {
    expect(normalizeOwnMaterial({ name: "  PETG-CF  Black ", base: "PETG", density: 1.3, pricePerKg: 35, extra: 1 })).toEqual({ name: "PETG-CF Black", base: "PETG", density: 1.3, pricePerKg: 35, updatedAt: expect.any(String) });
    expect(normalizeOwnMaterial({ name: "PLA Matt", base: "PLA" })).not.toHaveProperty("density");
    expect(() => normalizeOwnMaterial({ name: " ", base: "PLA" })).toThrow(/material: name/);
    expect(() => normalizeOwnMaterial({ name: "x".repeat(41), base: "PLA" })).toThrow(/material: name/);
    expect(() => normalizeOwnMaterial({ name: "Nylon", base: "PA" })).toThrow(/material: .*PLA/);
    expect(() => normalizeOwnMaterial({ name: "Nylon", base: "PLA", density: 0 })).toThrow(/density/);
    expect(() => normalizeOwnMaterial({ name: "Nylon", base: "PLA", pricePerKg: -1 })).toThrow(/price/);
  });

  it("cannot take a built-in material's name", () => {
    expect(() => normalizeOwnMaterial({ name: "petg", base: "PLA" })).toThrow(/built-in/);
  });

  it("is found whatever the spelling", () => {
    const list = [normalizeOwnMaterial({ name: CF, base: "PETG" })];
    expect(findOwnMaterial(list, "petg-cf ")!.name).toBe(CF);
    expect(findOwnMaterial(list, undefined)).toBeUndefined();
  });
});

describe("profiles of own materials", () => {
  it("stand beside the plain material's and carry the name", () => {
    const p = own();
    expect(p).toMatchObject({ printer: "A", material: "PETG", ownMaterial: CF });
    expect(p.id).not.toBe(defaultProfile("PETG", "A").id);
    expect(materialName(p)).toBe(CF);
    expect(profileName(p)).toBe("A · PETG-CF");
    const all = [p, defaultProfile("PETG", "A")];
    expect(findProfile(all, "A", "PETG")!.ownMaterial).toBeUndefined();
    expect(findProfile(all, "A", "PETG", 0.4, "petg-cf")).toBe(p);
    expect(findProfile(all, "A", "PETG", 0.6, CF)).toBeUndefined();
  });

  it("follow the material when it behaves like another one now", () => {
    expect(findProfile([own()], "A", "ABS/ASA", 0.4, CF)).toMatchObject({ id: own().id, material: "ABS/ASA", ownMaterial: CF });
  });

  it("get ids of their own, also for names that differ in punctuation only or were renamed", () => {
    expect(own("PLA+").id).not.toBe(own("PLA-").id);
    expect(own("PLA+").id).toBe(own("pla+").id);
    const renamed = { ...own("Old"), ownMaterial: "New" };
    const again = freeProfileId([renamed], "A", "PETG", 0.4, "Old");
    expect(again).not.toBe(renamed.id);
    expect(freeProfileId([{ ...own("Old"), id: again }], "A", "PETG", 0.4, "Old")).toBe(renamed.id);
  });

  it("survive a check, and a bad name does not", () => {
    expect(normalizeProfile(own())).toEqual(own());
    expect(() => normalizeProfile({ ...own(), ownMaterial: "PLA" })).toThrow(/material/);
    expect(() => normalizeProfile({ ...own(), ownMaterial: 5 })).toThrow(/material/);
    expect(normalizeProfile({ ...own(), ownMaterial: undefined })).not.toHaveProperty("ownMaterial");
  });

  it("start from the calibrated material they behave like, before any other", () => {
    const petg = { ...defaultProfile("PETG", "A"), printed: { loose: 0.7, slide: 0.5, press: 0.2 }, calibratedAt: { printed: at.printed } };
    const pla = { ...defaultProfile("PLA", "A"), calibratedAt: at };
    const s = startingProfileInfo("PETG", "A", [pla, petg], [], 0.4, CF);
    expect(s.profile.printed).toEqual(petg.printed);
    expect(s.profile.calibratedAt).toEqual({});
    expect(s.start).toEqual({ kind: "own", from: "PETG" });
    // A soft material may start from the same soft one, only not from others.
    const tpu = { ...defaultProfile("TPU", "A"), holeComp: 0.33, calibratedAt: at };
    expect(startingProfileInfo("TPU", "A", [tpu], [], 0.4, "TPU 85A").profile.holeComp).toBe(0.33);
    expect(startingProfileInfo("TPU", "A", [petg], [], 0.4, "TPU 85A").start.kind).toBe("default");
  });

  it("name themselves as the source for another material", () => {
    expect(startingProfileInfo("PLA", "A", [{ ...own(), calibratedAt: at }], []).start).toEqual({ kind: "own", from: CF });
  });

  it("start from the same own material with another nozzle", () => {
    const mine = { ...own(), holeComp: 0.31, calibratedAt: at };
    expect(startingProfileInfo("PETG", "A", [mine], [], 0.6, CF)).toMatchObject({ profile: { holeComp: 0.31, nozzle: 0.6, ownMaterial: CF }, start: { from: CF, fromNozzle: 0.4 } });
    // Another nozzle's own material says nothing certain about the plain one.
    expect(startingProfileInfo("PETG", "A", [mine], [], 0.6).start.kind).toBe("default");
  });

  it("stay what they are when reset or undone, with their nozzle", () => {
    const p = startingProfileInfo("PETG", "A", [], [], 0.6, CF).profile;
    expect(resetToStart({ ...p, holeComp: 0.4 })).toEqual(p);
    const changed = withHistory({ ...p, holeComp: 0.4 }, p, "calibration");
    expect(undoLastChange(changed)).toEqual(p);
  });

  it("hand the library and fit codes the material they behave like", () => {
    const scad = toProfileScad(own());
    expect(scad).toContain('p2f_material = "PETG";');
    expect(scad).toContain("PETG-CF");
    expect(decodeFitCode(encodeFitCode(own()))!.material).toBe("PETG");
  });

  it("are not offered for the shared atlas", () => {
    expect(atlasEntryFromProfile({ ...own(), calibratedAt: at })).toBeUndefined();
  });

  it("tell the AI what they behave like", () => {
    expect(designContext({ message: "x", profile: own() }).profileName).toBe("A · PETG-CF (behaves like PETG)");
  });
});

it("finds today's material for what a part was made with", () => {
  const list = [normalizeOwnMaterial({ name: "PETG Carbon", base: "ABS/ASA" })];
  expect(currentMaterial(defaultProfile("PLA"), [], list)).toEqual({ material: "PLA" });
  // Renamed: the profile keeps its id.
  expect(currentMaterial(own(), [{ ...own(), ownMaterial: "PETG Carbon" }], list)).toEqual({ material: "ABS/ASA", ownMaterial: "PETG Carbon" });
  // Deleted from the list: as it was.
  expect(currentMaterial(own(), [], [])).toEqual({ material: "PETG", ownMaterial: CF });
});

it("weighs and costs by the own values, else the base material's", () => {
  const positions = new Float32Array([0, 0, 0, 0, 30, 0, 30, 0, 0, 0, 0, 0, 30, 0, 0, 0, 0, 30, 0, 0, 0, 0, 0, 30, 0, 30, 0, 30, 0, 0, 0, 30, 0, 0, 0, 30]);
  const { settings } = parsePrintSettings("");
  const plain = estimateFilament(positions, settings, "PETG");
  expect(estimateFilament(positions, settings, "PETG", undefined, 2.54).grams).toBeCloseTo(plain.grams * 2);
  const costs = { currency: "€", perKg: { PETG: 22 } };
  expect(costRates(costs, "PETG", { watts: 100 }, 35).perKg).toBe(35);
  expect(costRates(costs, "PETG", { watts: 100 }, undefined).perKg).toBe(22);
});

describe("the material for a filament in the printer", () => {
  const own = [
    { name: "PETG-CF", base: "PETG" as const },
    { name: "Nylon", base: "ABS/ASA" as const },
    { name: "PLA Matte", base: "PLA" as const },
  ];
  it("finds an own material by the filament's name or type", () => {
    expect(materialForFilament({ type: "PETG-CF", name: "Bambu PETG-CF" }, own)).toEqual({ material: "PETG", ownMaterial: "PETG-CF" });
    expect(materialForFilament({ type: "petg cf" }, own)).toEqual({ material: "PETG", ownMaterial: "PETG-CF" });
    expect(materialForFilament({ type: "PLA", name: "Bambu PLA Matte" }, own)).toEqual({ material: "PLA", ownMaterial: "PLA Matte" });
    expect(materialForFilament({ type: "PLA", name: "Bambu PLA Basic" }, own)).toEqual({ material: "PLA" });
    expect(materialForFilament({ type: "PA-CF" }, own)).toBeUndefined();
  });
  it("puts the user's choice first, unless it is gone", () => {
    expect(materialForFilament({ type: "PA-CF" }, own, "nylon")).toEqual({ material: "ABS/ASA", ownMaterial: "Nylon" });
    expect(materialForFilament({ type: "PETG-CF" }, own, "PETG")).toEqual({ material: "PETG" });
    expect(materialForFilament({ type: "PETG-CF" }, own, "Deleted")).toEqual({ material: "PETG", ownMaterial: "PETG-CF" });
  });
});
