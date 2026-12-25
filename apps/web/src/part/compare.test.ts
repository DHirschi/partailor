import { defaultProfile } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { compareVersions, type SavedVersion } from "./compare";

const code = `include <partailor.scad>
// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto
pipe_d = 20; // [4:0.1:80]
pipe_fit = "slide"; // [loose:Loose, slide:Slides]
// @i18n de
//   pipe_d => Rohrdurchmesser
//   Slides => Gleitend
//   Loose => Locker
`;
const pla = defaultProfile("PLA");
const v = (x: Partial<SavedVersion> = {}): SavedVersion => ({ code, values: {}, profile: pla, ...x });

describe("compareVersions", () => {
  it("finds nothing between equal versions", () => {
    expect(compareVersions(v(), v(), "de")).toEqual({ params: [], print: [], clearances: [], codeChanged: false });
  });

  it("lists values, and parameters only one of them has", () => {
    const more = code.replace("pipe_fit", "wall = 2; // [1:0.2:5]\npipe_fit");
    const there = compareVersions(v({ values: { pipe_d: 24.2 } }), v({ code: more, values: { pipe_d: 25 } }), "de");
    expect(there.params).toEqual([
      { label: "Rohrdurchmesser", from: "24,2", to: "25" },
      { label: "Wall", from: "–", to: "2" },
    ]);
    expect(there.codeChanged).toBe(true);
    expect(compareVersions(v({ code: more }), v(), "de").params).toEqual([{ label: "Wall", from: "2", to: "–" }]);
  });

  it("shows print settings on their own, not as a code change", () => {
    const r = compareVersions(v(), v({ code: code.replace("walls=3 infill=20%", "walls=4 infill=30%") }), "en");
    expect(r.print).toEqual([{ key: "walls", from: 3, to: 4 }, { key: "infill", from: 20, to: 30 }]);
    expect(r.codeChanged).toBe(false);
  });

  it("reads layer heights for the nozzle of each version", () => {
    expect(compareVersions(v(), v({ profile: defaultProfile("PLA", undefined, 0.6) }), "en").print).toEqual([{ key: "layer", from: 0.2, to: 0.3 }]);
  });

  it("leaves clearances out where the code does not use them", () => {
    const own = code.replace("include <partailor.scad>\n", "");
    expect(compareVersions(v({ code: own }), v({ code: own, profile: { ...pla, holeComp: 0.3 } }), "en").clearances).toEqual([]);
  });

  it("lists clearances the same way in both directions", () => {
    const thread = { loose: 0.6, slide: 0.42, press: 0.1 };
    const b = { ...pla, printed: { ...pla.printed, slide: 0.35 }, thread, holes: { insert: { M3: 0.15, M4: 0.3 } } };
    const there = compareVersions(v(), v({ profile: b }), "en").clearances;
    expect(there.map((c) => c.what)).toEqual(["printed.slide", "thread.loose", "thread.slide", "thread.press", "hole.insert.M4"]);
    const back = compareVersions(v({ profile: b }), v(), "en").clearances;
    expect(back.map((c) => ({ what: c.what, from: c.to, to: c.from }))).toEqual(there);
  });
});
