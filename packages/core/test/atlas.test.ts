import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ATLAS_FIELDS,
  ATLAS_LABELS,
  atlasCount,
  atlasDataModule,
  atlasEntryFromProfile,
  atlasIssueUrl,
  atlasStart,
  checkAtlasEntry,
  parseAtlasIssue,
  startingProfile,
  type AtlasEntry,
} from "../src/atlas.js";
import { ATLAS_ENTRIES } from "../src/atlasData.js";
import { defaultProfile } from "../src/profile.js";

const root = new URL("../../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

const entry = (printed: [number, number, number], extra: Partial<AtlasEntry> = {}): AtlasEntry => ({
  printer: "Bambu Lab P2S",
  material: "PLA",
  nozzle: 0.4,
  printed: { loose: printed[0], slide: printed[1], press: printed[2] },
  month: "2026-12",
  ...extra,
});

describe("checkAtlasEntry", () => {
  it("accepts a valid entry and cleans the printer name", () => {
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), printer: "  Bambu  Lab P2S " })).toEqual(entry([0.5, 0.3, 0.1]));
  });

  it("refuses bad values", () => {
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), material: "Wood" })).toMatch(/material/);
    expect(checkAtlasEntry(entry([0.3, 0.5, 0.1]))).toMatch(/printed/);
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), month: "2026-13" })).toMatch(/month/);
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), printed: undefined })).toMatch(/no calibrated/);
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), holeComp: 0.1 })).toMatch(/hole/);
    expect(checkAtlasEntry({ ...entry([0.5, 0.3, 0.1]), nozzle: 0 })).toMatch(/nozzle/);
  });
});

describe("atlasStart", () => {
  const three = [entry([0.5, 0.3, 0.1]), entry([0.6, 0.35, 0.05]), entry([0.4, 0.25, 0.1], { printer: "bambu lab p2s" })];

  it("needs at least three prints", () => {
    expect(atlasStart(three.slice(0, 2), "Bambu Lab P2S", "PLA")).toBeUndefined();
  });

  it("takes the medians per printer and material", () => {
    expect(atlasStart(three, "Bambu Lab P2S", "PLA")).toEqual({ printed: { loose: 0.5, slide: 0.3, press: 0.1 }, count: 3, range: { printed: { min: 0.25, max: 0.35 } } });
    expect(atlasStart(three, "Bambu Lab P2S", "PETG")).toBeUndefined();
    expect(atlasStart(three.map((e) => ({ ...e, nozzle: 0.6 })), "Bambu Lab P2S", "PLA")).toBeUndefined();
  });

  it("keeps loose > slide > press when medians tie", () => {
    const tie = [entry([0.5, 0.2, 0.1]), entry([0.5, 0.3, 0.2]), entry([0.5, 0.25, 0.25])];
    const t = atlasStart(tie, "Bambu Lab P2S", "PLA")!.printed!;
    expect(t.loose).toBeGreaterThan(t.slide);
    expect(t.slide).toBeGreaterThan(t.press);
  });

  it("feeds the starting profile, leaving the other table at the defaults", () => {
    const p = startingProfile("PLA", "Bambu Lab P2S", three);
    expect(p.printed).toEqual({ loose: 0.5, slide: 0.3, press: 0.1 });
    expect(p.external).toEqual(defaultProfile("PLA").external);
    expect(p.calibratedAt).toEqual({});
    expect(atlasCount("Bambu Lab P2S", "PLA", three)).toBe(3);
    expect(startingProfile("PETG", "Bambu Lab P2S", three)).toEqual(defaultProfile("PETG"));
  });
});

describe("sharing", () => {
  const calibrated = { ...defaultProfile("PETG"), calibratedAt: { external: "2026-11-30T10:00:00Z" } };

  it("shares only calibrated tests and the month", () => {
    expect(atlasEntryFromProfile(defaultProfile("PLA"))).toBeUndefined();
    const e = atlasEntryFromProfile(calibrated)!;
    expect(e).toEqual({ printer: "Bambu Lab P2S", material: "PETG", nozzle: 0.4, external: calibrated.external, holeComp: calibrated.holeComp, month: "2026-11" });
  });

  it("round-trips through the issue form", () => {
    const e = atlasEntryFromProfile(calibrated)!;
    const url = new URL(atlasIssueUrl("https://github.com/dhirschi/partailor/", e));
    expect(url.pathname).toBe("/dhirschi/partailor/issues/new");
    expect(url.searchParams.get("template")).toBe("atlas.yml");
    // GitHub renders the form as "### Label" sections; empty fields read "_No response_".
    const body = (Object.keys(ATLAS_FIELDS) as (keyof typeof ATLAS_FIELDS)[])
      .map((k) => `### ${ATLAS_LABELS[k]}\n\n${url.searchParams.get(ATLAS_FIELDS[k]) || "_No response_"}`)
      .concat("### Notes\n\nSunlu PETG, 0,4 nozzle")
      .join("\n\n");
    expect(parseAtlasIssue(body)).toEqual(e);
    expect(parseAtlasIssue(body.replace(/\n/g, "\r\n"))).toEqual(e);
  });

  it("refuses a garbled issue", () => {
    expect(parseAtlasIssue("hello")).toMatch(/printer/);
    const body = `### Printer\n\nX1C\n\n### Material\n\nPLA\n\n### Nozzle (mm)\n\n0.4\n\n### ${ATLAS_LABELS.printed}\n\n0.5 / 0.3\n\n### ${ATLAS_LABELS.month}\n\n2026-12`;
    expect(parseAtlasIssue(body)).toMatch(/printed/);
  });
});

describe("repository files", () => {
  it("issue form matches the field ids and labels", () => {
    const form = read(".github/ISSUE_TEMPLATE/atlas.yml");
    for (const k of Object.keys(ATLAS_FIELDS) as (keyof typeof ATLAS_FIELDS)[]) {
      expect(form).toContain(`id: ${ATLAS_FIELDS[k]}\n`);
      expect(form).toMatch(new RegExp(`label: "?${ATLAS_LABELS[k].replace(/[()/]/g, "\\$&")}"?\\n`));
    }
  });

  it("atlasData.ts is generated from atlas/entries.json", () => {
    const entries = JSON.parse(read("atlas/entries.json")) as unknown[];
    expect(entries.map((e) => checkAtlasEntry(e))).toEqual(ATLAS_ENTRIES);
    expect(read("packages/core/src/atlasData.ts")).toBe(atlasDataModule(ATLAS_ENTRIES));
  });
});
