import { defaultProfile, findProfile } from "@partailor/core";
import { expect, it } from "vitest";
import { movedProfiles } from "./profiles";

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
