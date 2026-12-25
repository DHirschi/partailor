import type { ScadLib } from "@partailor/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, ScadLib>();
let reads = 0;
vi.mock("./library/api", () => ({
  LOCAL_FALLBACK: true,
  RETRY_MS: 10,
  library: {
    listScadLibs: async () => [...kept.values()].map(({ files, ...l }) => ({ ...l, paths: Object.keys(files), size: 1 })),
    getScadLib: async (name: string) => (reads++, kept.get(name)),
    putScadLib: async (l: ScadLib) => (kept.set(l.name, l), { name: l.name, ai: l.ai, paths: Object.keys(l.files), size: 1 }),
    setScadLibAi: async (name: string, ai: boolean) => !!kept.set(name, { ...kept.get(name)!, ai }),
    deleteScadLib: async (name: string) => kept.delete(name),
  },
}));

const lib = (name: string, text: string, ai = false): ScadLib => ({ name, files: { [name]: text }, ai });

describe("own libraries in the app", () => {
  let m: typeof import("./scadLibs");
  beforeEach(async () => {
    kept.clear();
    reads = 0;
    vi.resetModules();
    kept.set("a.scad", lib("a.scad", "module a() {}"));
    m = await import("./scadLibs");
  });

  it("loads files only for code that needs them, once, and anew after a change", async () => {
    expect(await m.scadFilesFor("include <partailor.scad>\ninclude <BOSL2/std.scad>")).toEqual({});
    expect(reads).toBe(0);
    expect(await m.scadFilesFor("use <a.scad>")).toEqual({ "a.scad": "module a() {}" });
    await m.scadFilesFor("use <a.scad>");
    expect(reads).toBe(1);
    await m.saveScadLib(lib("a.scad", "module b() {}"));
    expect(await m.scadFilesFor("use <a.scad>")).toEqual({ "a.scad": "module b() {}" });
    await m.deleteScadLib("a.scad");
    expect(await m.scadFilesFor("use <a.scad>")).toEqual({});
  });

  it("lists the files to include", async () => {
    await m.saveScadLib({ name: "Nop", files: { "x/y.scad": "", LICENSE: "" }, ai: false });
    expect(await m.scadLibFiles()).toEqual(["a.scad", "Nop/x/y.scad"]);
  });

  it("tells the AI only what it may know", async () => {
    expect(await m.ownLibsPrompt()).toBe("");
    await m.shareWithAi("a.scad", true);
    expect(await m.ownLibsPrompt()).toContain("module a()");
  });

  it("offers missing libraries of an import and names different ones", async () => {
    const found = [lib("a.scad", "module a() {}"), lib("b.scad", "")];
    expect(await m.compareScadLibs(found)).toEqual({ missing: [found[1]], different: [] });
    expect((await m.compareScadLibs([lib("a.scad", "other")])).different).toEqual(["a.scad"]);
  });
});
