import { describe, expect, it } from "vitest";
import { clearanceFingerprint, defaultProfile, findProfile, profileId, resetToStart, samePrinter, startingProfileInfo, undoLastChange, withHistory, type FitProfile } from "../src/index.js";

const own = (printer: string, extra: Partial<FitProfile> = {}): FitProfile => ({ ...defaultProfile("PLA", printer), ...extra });

describe("profiles of printers with similar names", () => {
  it("tells names apart that share a plain id, but not spellings that differ in case or spaces", () => {
    expect(samePrinter("Drucker Ä", "Drucker Ö")).toBe(false);
    expect(samePrinter("P2S #1", "P2S 1")).toBe(false);
    expect(samePrinter("My  printer ", "my Printer")).toBe(true);
  });

  it("finds a profile by printer name and material, whatever its id", () => {
    const renamed = { ...own("Old"), printer: "New" };
    expect(findProfile([renamed], "New", "PLA")).toBe(renamed);
    expect(findProfile([renamed], "Old", "PLA")).toBeUndefined();
    expect(findProfile([renamed], "New", "PETG")).toBeUndefined();
  });

  it("prefers the exact spelling when two spellings have profiles", () => {
    const a = own("my printer");
    const b = { ...own("My Printer"), id: "other" };
    expect(findProfile([a, b], "My Printer", "PLA")).toBe(b);
  });

  it("keeps the plain id while it is free and gives a second printer its own, always the same one", () => {
    const first = own("Drucker Ä");
    expect(startingProfileInfo("PLA", "Drucker Ä").profile.id).toBe(profileId("Drucker Ä", "PLA"));
    const second = startingProfileInfo("PLA", "Drucker Ö", [first]).profile;
    expect(second.id).not.toBe(first.id);
    expect(second.id).toBe(startingProfileInfo("PLA", "Drucker Ö", [first]).profile.id);
    expect(second.id.endsWith("::pla")).toBe(true);
  });

  it("does not estimate from a printer with a similar name", () => {
    const calibrated = own("Drucker Ä", { calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } });
    expect(startingProfileInfo("PETG", "Drucker Ä", [calibrated]).start.kind).toBe("own");
    expect(startingProfileInfo("PETG", "Drucker Ö", [calibrated]).start.kind).toBe("default");
  });
});

describe("clearanceFingerprint", () => {
  const p = own("X");
  it("changes with the clearances and the profile", () => {
    expect(clearanceFingerprint({ ...p, printed: { ...p.printed, slide: 0.31 } })).not.toBe(clearanceFingerprint(p));
    expect(clearanceFingerprint({ ...p, holes: { insert: { M3: 0.1 } } })).not.toBe(clearanceFingerprint(p));
    expect(clearanceFingerprint({ ...p, id: "y::pla" })).not.toBe(clearanceFingerprint(p));
  });
  it("ignores names, dates, history and the order of holes", () => {
    const a = { ...p, holes: { insert: { M3: 0.1, M4: 0.2 }, tap: { M3: 0 } } };
    const b = { ...withHistory(a, p, "calibration"), printer: "Z", holes: { tap: { M3: 0 }, insert: { M4: 0.2, M3: 0.1 } }, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } };
    expect(clearanceFingerprint(b)).toBe(clearanceFingerprint(a));
    expect(clearanceFingerprint({ ...p, thread: { ...p.printed } })).toBe(clearanceFingerprint(p));
  });
});

describe("undoing the last profile change", () => {
  it("brings back everything the change touched, once", () => {
    const start = own("X");
    const first = withHistory({ ...start, external: { ...start.external, slide: 0.28 }, calibratedAt: { external: "2026-12-01T00:00:00.000Z" } }, start, "calibration");
    const second = withHistory(
      { ...first, thread: { loose: 0.6, slide: 0.4, press: 0.2 }, holes: { insert: { M3: 0.1 } }, calibratedAt: { ...first.calibratedAt, thread: "2026-12-02T00:00:00.000Z" } },
      first,
      "calibration",
    );
    const undone = undoLastChange(second)!;
    expect(undone.thread).toBeUndefined();
    expect(undone.holes).toBeUndefined();
    expect(undone.calibratedAt).toEqual(first.calibratedAt);
    expect(undone.external).toEqual(first.external);
    expect(undone.history).toHaveLength(1);
    expect(undoLastChange(undone)).toBeUndefined();
  });

  it("is not offered for a profile changed before this was kept", () => {
    const p = own("X", { history: [{ at: "2026-12-01T00:00:00.000Z", source: "feedback", changes: [] }] });
    expect(undoLastChange(p)).toBeUndefined();
  });

  it("does not nest what was before", () => {
    let p = own("X");
    for (let i = 0; i < 5; i++) p = withHistory({ ...p, holeComp: 0.1 + i / 100 }, p, "calibration");
    expect(JSON.stringify(p.before)).not.toContain("before");
    expect(undoLastChange(p)!.holeComp).toBeCloseTo(0.13);
  });
});

it("resetToStart forgets what was learned but keeps the profile's id, so its ratings stay with it", () => {
  const p = withHistory({ ...own("X"), id: "old-name::pla", holeComp: 0.4, calibratedAt: { external: "2026-12-01T00:00:00.000Z" } }, own("X"), "calibration");
  expect(resetToStart(p, [p])).toEqual({ ...defaultProfile("PLA", "X"), id: "old-name::pla" });
});
