import { describe, expect, it } from "vitest";
import { atlasIsWide, atlasStart, type AtlasEntry } from "../src/atlas.js";
import { defaultProfile, validateProfile, type FitProfile } from "../src/profile.js";
import { startingProfileInfo, transferProfile, transferSource } from "../src/start.js";

const calibrated = (material: FitProfile["material"], extra: Partial<FitProfile> = {}): FitProfile => ({
  ...defaultProfile(material),
  printed: { loose: 0.6, slide: 0.4, press: 0.15 },
  external: { loose: 0.55, slide: 0.35, press: 0.1 },
  holeComp: 0.25,
  calibratedAt: { printed: "2026-12-01T10:00:00Z", external: "2026-12-01T10:00:00Z" },
  ...extra,
});

const entry = (slide: number): AtlasEntry => ({
  printer: "Bambu Lab P2S",
  material: "PETG",
  nozzle: 0.4,
  printed: { loose: slide + 0.2, slide, press: slide - 0.2 },
  month: "2026-12",
});

describe("transferProfile", () => {
  it("moves calibrated values by the difference of the generic starting values", () => {
    const pla = calibrated("PLA");
    const petg = transferProfile(pla, "PETG")!;
    const dPla = defaultProfile("PLA");
    const dPetg = defaultProfile("PETG");
    expect(petg.material).toBe("PETG");
    expect(petg.printed.slide).toBeCloseTo(0.4 + dPetg.printed.slide - dPla.printed.slide, 6);
    expect(petg.external.press).toBeCloseTo(0.1 + dPetg.external.press - dPla.external.press, 6);
    expect(petg.holeComp).toBeCloseTo(0.25 + dPetg.holeComp - dPla.holeComp, 6);
    expect(petg.calibratedAt).toEqual({});
    expect(() => validateProfile(petg)).not.toThrow();
  });

  it("keeps generic values for tests the source did not calibrate", () => {
    const pla = calibrated("PLA", { calibratedAt: { printed: "2026-12-01T10:00:00Z" } });
    const petg = transferProfile(pla, "PETG")!;
    expect(petg.external).toEqual(defaultProfile("PETG").external);
    expect(petg.holeComp).toBe(defaultProfile("PETG").holeComp);
  });
});

describe("transferSource", () => {
  it("picks a calibrated profile of the same printer, never TPU and never for TPU", () => {
    const pla = calibrated("PLA");
    const other = { ...calibrated("ABS/ASA"), printer: "Prusa MK4", id: "prusa-mk4::abs-asa" };
    const tpu = calibrated("TPU");
    expect(transferSource("PETG", "Bambu Lab P2S", [other, tpu, pla])).toBe(pla);
    expect(transferSource("PETG", "Bambu Lab P2S", [other, tpu])).toBeUndefined();
    expect(transferSource("TPU", "Bambu Lab P2S", [pla])).toBeUndefined();
    expect(transferSource("PLA", "Bambu Lab P2S", [pla])).toBeUndefined();
  });

  it("prefers the profile with more calibrated tests, then the newest", () => {
    const half = calibrated("PLA", { calibratedAt: { printed: "2026-12-10T10:00:00Z" } });
    const full = calibrated("ABS/ASA");
    expect(transferSource("PETG", "Bambu Lab P2S", [half, full])).toBe(full);
    const newer = calibrated("PLA", { calibratedAt: { printed: "2026-12-10T10:00:00Z", external: "2026-12-10T10:00:00Z" } });
    expect(transferSource("PETG", "Bambu Lab P2S", [full, newer])).toBe(newer);
  });
});

describe("startingProfileInfo", () => {
  it("prefers the own printer over the atlas over the defaults", () => {
    const atlas = [entry(0.3), entry(0.35), entry(0.4)];
    expect(startingProfileInfo("PETG", "Bambu Lab P2S", [calibrated("PLA")], atlas).start).toEqual({ kind: "own", from: "PLA" });
    const fromAtlas = startingProfileInfo("PETG", "Bambu Lab P2S", [], atlas);
    expect(fromAtlas.start.kind).toBe("atlas");
    expect(fromAtlas.profile.printed.slide).toBe(0.35);
    expect(startingProfileInfo("PETG", "Bambu Lab P2S", [], []).start).toEqual({ kind: "default" });
  });
});

describe("atlas spread", () => {
  it("reports the range of the slide clearances and flags a wide one", () => {
    const narrow = atlasStart([entry(0.3), entry(0.35), entry(0.4)], "Bambu Lab P2S", "PETG")!;
    expect(narrow.range).toEqual({ printed: { min: 0.3, max: 0.4 } });
    expect(atlasIsWide(narrow)).toBe(false);
    const wide = atlasStart([entry(0.2), entry(0.3), entry(0.45)], "Bambu Lab P2S", "PETG")!;
    expect(atlasIsWide(wide)).toBe(true);
  });
});
