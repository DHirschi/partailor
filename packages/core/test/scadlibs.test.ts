import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { includedPaths, libsPrompt, loadUsedLibs, mountedFiles, normalizeScadLib, readScadLib, reachesLib, scadDefinitions, scadIncludes, scadSignatures, type ScadLib } from "../src/scadlibs.js";
import { readShareFile, shareFile } from "../src/scadfile.js";
import { manualPrompt, systemPrompt } from "../src/prompt.js";

const lib = (name: string, files: Record<string, string>, ai = false): ScadLib => normalizeScadLib({ name, files, ai });
const threads = lib("threads.scad", { "threads.scad": "module thread(d, h = [1, 2]) { cylinder(d = d); }" });
const nop = lib("Nop", { "core.scad": "include <utils/a.scad>\nuse <threads.scad>\nmodule nut() {}", "utils/a.scad": "x = 1;", LICENSE: "MIT" });

describe("own libraries", () => {
  it("checks name and files", () => {
    expect(threads).toMatchObject({ name: "threads.scad", ai: false, files: { "threads.scad": expect.any(String) } });
    expect(lib(" Nop ", { "a\\b.scad": "", "./c.scad": "" }).files).toEqual({ "a/b.scad": "", "c.scad": "" });
    for (const [name, files] of [["", { "a.scad": "" }], ["a/b", { "a.scad": "" }], ["..", { "a.scad": "" }], ["BOSL2", { "a.scad": "" }], ["Partailor.scad", { "Partailor.scad": "" }], ["x.scad", { "y.scad": "" }], ["x.scad", { "x.scad": "", "y.scad": "" }], ["L", {}], ["L", { LICENSE: "" }], ["L", { "../a.scad": "" }], ["L", { "/a.scad": "" }], ["L", { "a.scad": 1 }], ["L", { "a.scad": "x".repeat(10_000_001) }]] as const)
      expect(() => normalizeScadLib({ name, files }), name).toThrow(/library/);
  });

  it("puts a single file beside the others and a folder below its name", () => {
    expect(Object.keys(mountedFiles([threads, nop]))).toEqual(["threads.scad", "Nop/core.scad", "Nop/utils/a.scad", "Nop/LICENSE"]);
  });

  it("finds what code includes, but not in comments", () => {
    expect(includedPaths('include <a.scad>\nuse<b/c.scad> x = 1; include <d.scad>;\n// include <no.scad>\n/* use <no2.scad>\n*/ s = "// ";use <e.scad>')).toEqual(["a.scad", "b/c.scad", "d.scad", "e.scad"]);
  });

  it("loads only the libraries code needs, also through one another", async () => {
    const asked: string[] = [];
    const all = [threads, nop, lib("other.scad", { "other.scad": "" })];
    const load = (n: string) => (asked.push(n), all.find((l) => l.name === n));
    expect((await loadUsedLibs("include <Nop/core.scad>", all.map((l) => l.name), load)).map((l) => l.name)).toEqual(["Nop", "threads.scad"]);
    expect(asked).toEqual(["Nop", "threads.scad"]);
    expect(await loadUsedLibs("include <partailor.scad>\ncube(1);", ["Nop"], load)).toEqual([]);
    expect([...reachesLib(all, "threads.scad")].sort()).toEqual(["Nop", "threads.scad"]);
  });

  it("reads a file, and a zip without the folder GitHub adds", () => {
    expect(readScadLib("threads.scad", strToU8("cube(1);"))).toEqual({ name: "threads.scad", files: { "threads.scad": "cube(1);" } });
    const zip = zipSync({ "Nop-master/core.scad": strToU8("a=1;"), "Nop-master/utils/b.scad": strToU8("b=1;"), "Nop-master/LICENSE.md": strToU8("MIT"), "Nop-master/x.stl": strToU8("x"), "Nop-master/.github/y.scad": strToU8("") });
    expect(readScadLib("Nop-master.zip", zip)).toEqual({ name: "Nop", files: { "core.scad": "a=1;", "utils/b.scad": "b=1;", "LICENSE.md": "MIT" } });
    expect(readScadLib("My Lib-1.2.zip", zipSync({ "a.scad": strToU8(""), "b.scad": strToU8("") })).name).toBe("My Lib");
    expect(readScadLib("t.zip", zipSync({ "t-main/threads.scad": strToU8("x=1;"), "t-main/README.md": strToU8("") })).name).toBe("threads.scad");
    expect(() => readScadLib("x.zip", zipSync({ "a.txt": strToU8("") }))).toThrow("no_scad");
    expect(() => readScadLib("x.zip", strToU8("nope"))).toThrow("not_zip");
    expect(() => readScadLib("x.scad", new Uint8Array([1, 0, 2]))).toThrow("not_text");
    expect(() => readScadLib("x.zip", zipSync({ "a.scad": new Uint8Array(6_000_000).fill(32), "b.scad": new Uint8Array(6_000_000).fill(32) }))).toThrow("lib_too_big");
  });

  it("lists modules and functions with their parameters", () => {
    expect(scadSignatures('module a(x = "),(",\n  y = [1, 2]) {}\n// module no()\nfunction f(n) = n;\nmodule _inner() {}')).toEqual(['module a(x = "),(", y = [1, 2])', "function f(n)"]);
  });

  it("lists every definition and include for the code editor", () => {
    expect(scadDefinitions("module _a(x, y = 2) {}\nfunction f() = 1;")).toEqual([{ kind: "module", name: "_a", params: "x, y = 2" }, { kind: "function", name: "f", params: "" }]);
    expect(scadIncludes("include <a.scad>\nuse <b/c.scad>")).toEqual([{ use: false, path: "a.scad" }, { use: true, path: "b/c.scad" }]);
  });

  it("tells the AI only about libraries it may use, without their code", () => {
    const p = libsPrompt([threads, { ...nop, ai: true }]);
    expect(p).toContain("include <Nop/core.scad>");
    expect(p).toContain("module nut()");
    expect(p).not.toContain("module thread(");
    expect(p).not.toContain("x = 1");
    expect(libsPrompt([threads])).toBe("");
    const huge = lib("Big", Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`f${i}.scad`, `module some_long_module_name_${i}(alpha, beta, gamma) {}`])), true);
    expect(libsPrompt([huge]).length).toBeLessThan(17_000);
    expect(libsPrompt([huge])).toContain("more");
    expect(systemPrompt("LIB", "api", p)).toContain("module nut()");
    expect(systemPrompt("LIB", "api", "")).toBe(systemPrompt("LIB"));
    const ctx = { message: "m", profileName: "P", calibrated: "c" };
    expect(manualPrompt("LIB", ctx, true, p)).toContain("module nut()");
    expect(manualPrompt("LIB", ctx, false, p)).not.toContain("module nut()");
  });

  it("travels with a part in its zip and comes back", () => {
    const code = "include <Nop/core.scad>\nnut();\n";
    const f = shareFile("Teil", code, { lib: "// lib", profile: "// p" }, [nop, threads]);
    expect(Object.keys(unzipSync(f.data)).sort()).toEqual(["Nop/LICENSE", "Nop/core.scad", "Nop/utils/a.scad", "Teil.scad", "threads.scad"]);
    const back = readShareFile(f.name, f.data);
    expect(back).toMatchObject({ name: "Teil", code });
    expect(back.libraries!.map((l) => [l.name, l.files])).toEqual([["Nop", nop.files], ["threads.scad", threads.files]]);
    // A library beside the part that only another library uses is not the part, whatever comes first by name.
    const z = shareFile("z", code, { lib: "", profile: "" }, [nop, threads]);
    expect(readShareFile(z.name, z.data)).toMatchObject({ name: "z", code });
    // A library that uses partailor.scad needs it in the zip too, and a part must not take a library's name.
    const own = lib("mine.scad", { "mine.scad": "include <partailor.scad>\n" });
    expect(Object.keys(unzipSync(shareFile("mine", "use <mine.scad>\n", { lib: "", profile: "" }, [own]).data)).sort()).toEqual(["mine.scad", "mine_part.scad", "partailor.scad", "partailor_profile.scad"]);
  });

  it("takes the part, not a helper file, out of a zip from elsewhere", () => {
    const zip = zipSync({ "t/a_helper.scad": strToU8("x=1;"), "t/part.scad": strToU8("use <a_helper.scad>\ncube(1);") });
    expect(readShareFile("t.zip", zip)).toMatchObject({ name: "part", libraries: [{ name: "a_helper.scad" }] });
  });
});
