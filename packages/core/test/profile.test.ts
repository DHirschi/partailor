import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanPrinterName, defaultProfile, DEFAULT_PRINTER, MATERIALS, MAX_HISTORY, MAX_PRINTER_NAME, PRINTERS, threadFits, withHistory, profileId, toProfileScad, validateProfile } from "../src/profile.js";
import { normalizeProfile } from "../src/library.js";

const shipped = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../scad-lib/partailor_profile.scad"),
  "utf8",
);

function assignments(scad: string): Record<string, string> {
  return Object.fromEntries([...scad.matchAll(/^(p2f_\w+)\s*=\s*(.+?);/gm)].map((m) => [m[1]!, m[2]!]));
}

describe("profiles", () => {
  it("has valid starting values for every material", () => {
    for (const m of MATERIALS) expect(() => validateProfile(defaultProfile(m))).not.toThrow();
  });

  it("matches the default profile shipped with partailor.scad", () => {
    expect(assignments(toProfileScad(defaultProfile("PLA")))).toEqual(assignments(shipped));
  });

  it("renders all variables and escapes the name", () => {
    const p = { ...defaultProfile("PETG", 'My "Printer"'), calibratedAt: { printed: "2026-12-09", external: "2026-12-09" } };
    const scad = toProfileScad(p);
    expect(scad).toContain('p2f_profile_name = "My \\"Printer\\" · PETG";');
    expect(scad).toContain("p2f_calibrated = true;");
    expect(scad).toContain("p2f_printed_slide = 0.4;");
    expect(scad).toContain("p2f_external_press = 0.1;");
    expect(scad).toContain(`p2f_material = "PETG";`);
    expect(Object.keys(assignments(scad))).toHaveLength(14);
  });

  it("rejects inconsistent profiles", () => {
    const p = defaultProfile("PLA");
    expect(() => validateProfile({ ...p, printed: { loose: 0.2, slide: 0.3, press: 0 } })).toThrow(/loose > slide > press/);
    expect(() => validateProfile({ ...p, external: { ...p.external, loose: Number.NaN } })).toThrow();
  });

  it("builds stable ids", () => {
    expect(profileId("Bambu Lab P2S", "ABS/ASA")).toBe("bambu-lab-p2s::abs-asa");
  });
});

describe("printers", () => {
  it("offers known printers and cleans typed-in names", () => {
    expect(PRINTERS).toContain(DEFAULT_PRINTER);
    expect(new Set(PRINTERS).size).toBe(PRINTERS.length);
    expect(cleanPrinterName("  Ender-5   S1 ")).toBe("Ender-5 S1");
    expect(cleanPrinterName("x".repeat(80))).toHaveLength(MAX_PRINTER_NAME);
  });

  it("keeps a profile per printer and refuses unusable names from the library", () => {
    expect(defaultProfile("PLA", "Prusa Core One").id).toBe("prusa-core-one::pla");
    expect(normalizeProfile(defaultProfile("PLA", "Prusa Core One")).printer).toBe("Prusa Core One");
    expect(() => normalizeProfile(defaultProfile("PLA", " "))).toThrow(/printer/);
    expect(() => normalizeProfile(defaultProfile("PLA", "x".repeat(61)))).toThrow(/printer/);
  });
});

describe("profile history", () => {
  const at = new Date("2026-12-11T10:00:00Z");

  it("records which clearances a step changed", () => {
    const prev = defaultProfile("PLA");
    const next = { ...prev, printed: { ...prev.printed, slide: 0.35 }, holeComp: 0.2 };
    const p = withHistory(next, prev, "feedback", at);
    expect(p.history).toEqual([
      { at: at.toISOString(), source: "feedback", changes: [{ what: "printed.slide", from: 0.3, to: 0.35 }, { what: "holeComp", from: 0.15, to: 0.2 }] },
    ]);
    expect(withHistory(prev, prev, "feedback", at).history).toBeUndefined();
    expect(withHistory(prev, prev, "calibration", at).history).toHaveLength(1);
  });

  it("keeps the last entries only", () => {
    let p = defaultProfile("PLA");
    for (let i = 0; i < MAX_HISTORY + 5; i++) p = withHistory(p, p, "calibration", at);
    expect(p.history).toHaveLength(MAX_HISTORY);
  });

  it("survives the library and drops malformed entries", () => {
    const p = withHistory({ ...defaultProfile("PLA"), external: { loose: 0.6, slide: 0.3, press: 0.05 } }, defaultProfile("PLA"), "calibration", at);
    const bad = { ...p, history: [...p.history!, { at: "never", source: "feedback", changes: [] }, { at: at.toISOString(), source: "x", changes: [] }] };
    expect(normalizeProfile(bad).history).toEqual(p.history);
    expect(normalizeProfile(defaultProfile("PLA")).history).toBeUndefined();
  });
});

describe("thread clearances", () => {
  const pla = defaultProfile("PLA");

  it("follow the printed fits until the thread test is done", () => {
    expect(threadFits(pla)).toEqual(pla.printed);
    expect(toProfileScad(pla)).toContain(`p2f_thread_slide = ${pla.printed.slide};`);
  });

  it("use their own table once calibrated", () => {
    const p = { ...pla, thread: { loose: 0.8, slide: 0.5, press: 0.2 }, calibratedAt: { thread: "2026-12-11T00:00:00.000Z" } };
    expect(toProfileScad(p)).toContain("p2f_thread_slide = 0.5;");
    expect(toProfileScad(p)).toContain("thread: 2026-12-11T00:00:00.000Z");
    expect(normalizeProfile(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("are checked like the other tables", () => {
    expect(() => validateProfile({ ...pla, thread: { loose: 0.2, slide: 0.5, press: 0.1 } })).toThrow(/thread/);
  });

  it("show up in the history as changes from the printed fits", () => {
    const next = withHistory({ ...pla, thread: { ...pla.printed, slide: 0.45 } }, pla, "calibration");
    expect(next.history!.at(-1)!.changes).toEqual([{ what: "thread.slide", from: pla.printed.slide, to: 0.45 }]);
    expect(normalizeProfile(next).history).toEqual(next.history);
  });

  it("are in the profile file shipped with the library", () => {
    for (const fit of ["loose", "slide", "press"] as const) expect(shipped).toContain(`p2f_thread_${fit} = ${pla.printed[fit]};`);
  });
});
