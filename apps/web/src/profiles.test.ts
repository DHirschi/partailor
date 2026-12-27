import "fake-indexeddb/auto";
import { defaultProfile, findProfile, startingProfileInfo, type FitProfile } from "@partailor/core";
import { expect, it } from "vitest";
import { BrowserLibrary } from "./library/browser";
import { changeProfiles, currentProfile, madeForOther, movedProfiles, ratedUnderNewName, renamedMaterial, nozzleOfPrinter, withNozzle } from "./profiles";

it("takes a renamed printer's profiles along under their old ids", () => {
  const pla = { ...defaultProfile("PLA", "Old"), holeComp: 0.3 };
  const other = defaultProfile("PLA", "Other");
  const moved = movedProfiles([pla, defaultProfile("PETG", "old"), other], "Old", " New  name ");
  expect(moved.map((p) => [p.id, p.printer])).toEqual([[pla.id, "New name"], ["old::petg", "New name"]]);
  expect(findProfile(moved, "New name", "PLA")!.holeComp).toBe(0.3);
});

it("never replaces a profile the new name already has", () => {
  const all = [defaultProfile("PLA", "Old"), defaultProfile("PETG", "Old"), defaultProfile("PLA", "New")];
  expect(movedProfiles(all, "Old", "New").map((p) => p.material)).toEqual(["PETG"]);
});

it("follows a change of capitals only", () => {
  expect(movedProfiles([defaultProfile("PLA", "p2s")], "p2s", "P2S").map((p) => p.printer)).toEqual(["P2S"]);
});

it("moves the profiles of every nozzle, and compares each with its own", () => {
  const all = [defaultProfile("PLA", "Old"), defaultProfile("PLA", "Old", 0.6), defaultProfile("PLA", "New")];
  expect(movedProfiles(all, "Old", "New").map((p) => p.id)).toEqual(["old::pla::0-6"]);
});

it("remembers the nozzle per printer, whatever the spelling", () => {
  const map = withNozzle(withNozzle({}, "Bambu Lab P2S", 0.6), "Other", 0.2);
  expect(nozzleOfPrinter(map, "bambu lab  p2s", [])).toBe(0.6);
  expect(nozzleOfPrinter(map, "Third", [])).toBe(0.4);
  expect(nozzleOfPrinter({ "third": 7 as never }, "Third", [])).toBe(0.4);
  expect(nozzleOfPrinter({}, "Third", [defaultProfile("PETG", "Third", 0.8)])).toBe(0.8);
});

it("tells when a part was made for another printer or nozzle", () => {
  const p = defaultProfile("PLA", "A", 0.6);
  expect(madeForOther(p, [], "A", 0.6)).toBeUndefined();
  expect(madeForOther(p, [], "A", 0.4)).toEqual({ printer: "A", nozzle: 0.6 });
  expect(madeForOther(p, [], "B", 0.6)).toEqual({ printer: "A", nozzle: 0.6 });
  // Renamed: the profile keeps its id under the new name.
  const renamed = { ...p, printer: "B" };
  expect(madeForOther(p, [renamed], "B", 0.6)).toBeUndefined();
  expect(madeForOther(p, [renamed], "B", 0.4)).toEqual({ printer: "B", nozzle: 0.6 });
});

it("finds today's profile for what a part was made with", () => {
  const made = defaultProfile("PLA", "A", 0.6);
  const now = { ...made, holeComp: 0.33 };
  expect(currentProfile([defaultProfile("PLA", "A"), now], made)).toBe(now);
  // Renamed printer: the id stays.
  const renamed = { ...now, printer: "B" };
  expect(currentProfile([renamed], made)).toBe(renamed);
  // Never saved: the values a new profile would start with, for the same printer, material and nozzle.
  const fresh = currentProfile([], made);
  expect([fresh.printer, fresh.material, fresh.nozzle]).toEqual(["A", "PLA", 0.6]);
});

const cf = (printer = "A", nozzle: 0.4 | 0.6 = 0.4) => startingProfileInfo("PETG", printer, [], [], nozzle, "PETG-CF").profile;

it("takes the profiles of a renamed own material along, of every printer, and replaces none", () => {
  const all = [cf(), cf("B"), cf("A", 0.6), defaultProfile("PETG", "A"), { ...cf("B"), id: "x", ownMaterial: "Carbon" }];
  const moved = renamedMaterial(all, "petg-cf", "Carbon");
  expect(moved.map((p) => [p.id, p.ownMaterial])).toEqual([[cf().id, "Carbon"], [cf("A", 0.6).id, "Carbon"]]);
  expect(renamedMaterial([cf()], "PETG-CF", "Petg-CF").map((p) => p.ownMaterial)).toEqual(["Petg-CF"]);
});

it("moves own materials with a renamed printer beside the plain ones", () => {
  expect(movedProfiles([cf("Old"), defaultProfile("PETG", "New")], "Old", "New").map((p) => p.ownMaterial)).toEqual(["PETG-CF"]);
});

it("finds today's profile and printer of a part in an own material", () => {
  const now = { ...cf(), ownMaterial: "Carbon", holeComp: 0.4 };
  const list = [{ name: "Carbon", base: "ABS/ASA" as const }];
  expect(currentProfile([defaultProfile("PETG", "A"), now], cf(), list)).toEqual({ ...now, material: "ABS/ASA" });
  expect(currentProfile([defaultProfile("PETG", "A")], cf(), [])).toMatchObject({ material: "PETG", ownMaterial: "PETG-CF" });
  expect(madeForOther(cf(), [{ ...cf(), printer: "B" }], "B", 0.4)).toBeUndefined();
});

/** A library in which another device saves `other` right after each of the first `times` lists. */
async function busyLibrary(name: string, other: FitProfile, times: number) {
  const lib = await BrowserLibrary.open(name);
  return {
    lib,
    raced: {
      listProfiles: async () => {
        const list = await lib.listProfiles();
        if (times-- > 0) await lib.putProfile({ ...other, holeComp: 0.2 + times / 1000 });
        return list;
      },
      putProfile: lib.putProfile.bind(lib),
    },
  };
}

it("keeps what another device saved between reading and writing a profile", async () => {
  const pla = defaultProfile("PLA", "A");
  const { lib, raced } = await busyLibrary("race", pla, 1);
  const at = { calibratedAt: { printed: "2026-12-27T10:00:00.000Z" } };
  await changeProfiles(raced, (all) => [{ ...(all[0] ?? pla), ...at }]);
  expect(await lib.listProfiles()).toEqual([{ ...pla, holeComp: 0.2, ...at }]);
});

it("gives up on a profile that never stops changing, and leaves it alone", async () => {
  const pla = defaultProfile("PLA", "A");
  const { lib, raced } = await busyLibrary("storm", pla, 99);
  await expect(changeProfiles(raced, (all) => [{ ...(all[0] ?? pla), calibratedAt: { printed: "2026-12-27T10:00:00.000Z" } }])).rejects.toThrow();
  // The fifth and last of the other device's changes, untouched.
  expect(await lib.listProfiles()).toEqual([{ ...pla, holeComp: 0.2 + 94 / 1000 }]);
});

it("names every profile it changed, also when it had to start over halfway", async () => {
  const [pla, petg] = [defaultProfile("PLA", "Old"), defaultProfile("PETG", "Old")];
  const lib = await BrowserLibrary.open("halfway");
  await lib.putProfile(pla);
  await lib.putProfile(petg);
  let first = true;
  const raced = {
    listProfiles: () => lib.listProfiles(),
    putProfile: async (p: unknown, seen?: FitProfile | null) => {
      const done = await lib.putProfile(p, seen);
      if (first) await lib.putProfile({ ...pla, holeComp: 0.3 }); // petg comes first by id
      first = false;
      return done;
    },
  };
  const changed = await changeProfiles(raced, (all) => movedProfiles(all, "Old", "New"));
  expect(changed.map((p) => [p.material, p.printer, p.holeComp])).toEqual([["PETG", "New", petg.holeComp], ["PLA", "New", 0.3]]);
});

const from = { printer: "Old", material: "PLA" as const };
it("saves the profile of a rated but never calibrated printer under its new name, so the ratings stay", () => {
  const kept = ratedUnderNewName([], ["old::pla", "other::pla"], [[from, { ...from, printer: "New" }], [{ ...from, material: "PETG" }, { printer: "New", material: "PETG" }]]);
  expect(kept).toEqual([{ ...defaultProfile("PLA", "Old"), printer: "New" }]);
  expect(findProfile(kept, "New", "PLA")!.id).toBe("old::pla");
  // A nozzle has its own profile.
  expect(ratedUnderNewName([], ["old::pla::0-6"], [[from, { ...from, printer: "New" }]]).map((p) => p.nozzle)).toEqual([0.6]);
});

it("keeps the starting values the rated prints were made with", () => {
  const petg = { ...defaultProfile("PETG", "Old"), holeComp: 0.4, calibratedAt: { external: "2026-12-01T10:00:00.000Z" } };
  const [kept] = ratedUnderNewName([petg], ["old::pla"], [[from, { ...from, printer: "New" }]]);
  expect(kept!.holeComp).toBe(startingProfileInfo("PLA", "Old", [petg]).profile.holeComp);
  expect(kept!.holeComp).not.toBe(defaultProfile("PLA").holeComp);
});

it("takes no ratings along where the new name has a profile or ratings, or the old one is saved", () => {
  const pair = [[from, { ...from, printer: "New" }]] as const;
  expect(ratedUnderNewName([defaultProfile("PLA", "New")], ["old::pla"], pair)).toEqual([]);
  expect(ratedUnderNewName([], ["old::pla", "new::pla"], pair)).toEqual([]);
  expect(ratedUnderNewName([defaultProfile("PLA", "Old")], ["old::pla"], pair)).toEqual([]);
  // Only the capitals change: it is found under its id anyway.
  expect(ratedUnderNewName([], ["old::pla"], [[from, { ...from, printer: "OLD" }]])).toEqual([]);
});

it("takes the ratings of a never calibrated own material along", () => {
  const own = { printer: "A", material: "PETG" as const, ownMaterial: "PETG-CF" };
  expect(ratedUnderNewName([], [cf().id], [[own, { ...own, ownMaterial: "Carbon" }]]).map((p) => [p.id, p.ownMaterial, p.material])).toEqual([[cf().id, "Carbon", "PETG"]]);
});
