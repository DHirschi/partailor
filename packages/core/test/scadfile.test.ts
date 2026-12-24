import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseCustomizer } from "../src/customizer.js";
import { applyValues, readShareFile, shareFile, usesLibrary } from "../src/scadfile.js";

const CODE = `include <partailor.scad>
/* [Pipe] */
// Pipe diameter (mm)
pipe_d = 20; // [4:0.1:80]
pipe_fit = "slide"; // [loose:Loose, slide:Slides]
screws = true;
size = [10, 20];
cube(pipe_d);
`;
const LIB = { lib: "// lib\n", profile: "// profile\n" };

describe("applyValues", () => {
  it("writes slider values into the code and keeps annotations", () => {
    const out = applyValues(CODE, parseCustomizer(CODE), { pipe_d: 25.5, pipe_fit: "loose", screws: false, size: [1, 2] });
    expect(out).toContain("pipe_d = 25.5; // [4:0.1:80]");
    expect(out).toContain('pipe_fit = "loose"; // [loose:Loose, slide:Slides]');
    expect(out).toContain("screws = false;");
    expect(out).toContain("size = [1, 2];");
    expect(out).toContain("cube(pipe_d);");
    expect(parseCustomizer(out).find((p) => p.name === "pipe_d")!.default).toBe(25.5);
  });
});

describe("share files", () => {
  it("is a plain .scad without the library", () => {
    const f = shareFile("Teil", "cube(5);", LIB);
    expect(f).toMatchObject({ name: "Teil.scad", kind: "scad" });
    expect(strFromU8(f.data)).toBe("cube(5);\n");
    expect(usesLibrary("cube(5);")).toBe(false);
  });

  it("is a zip with library and profile when the code includes it, and reads back", () => {
    const f = shareFile("Rohrschelle", CODE, LIB);
    expect(f.kind).toBe("zip");
    expect(Object.keys(unzipSync(f.data)).sort()).toEqual(["Rohrschelle.scad", "partailor.scad", "partailor_profile.scad"]);
    expect(readShareFile(f.name, f.data)).toEqual({ name: "Rohrschelle", code: CODE });
  });

  it("packs the library's old name for parts from before the rename", () => {
    const f = shareFile("Alt", "include <print2fit.scad>\ncube(1);\n", LIB);
    expect(Object.keys(unzipSync(f.data))).toContain("print2fit.scad");
    expect(readShareFile(f.name, f.data).name).toBe("Alt");
  });

  it("replaces text values that contain a semicolon or quotes", () => {
    const code = 'label = "a;\\"b"; // 12\nw = 5; // [1:9]\n';
    expect(applyValues(code, parseCustomizer(code), { label: "new", w: 6 })).toBe('label = "new"; // 12\nw = 6; // [1:9]\n');
  });

  it("reads a plain .scad and a zip from elsewhere, and rejects junk", () => {
    expect(readShareFile("Haken.scad", strToU8("cube(1);"))).toEqual({ name: "Haken", code: "cube(1);" });
    const zip = zipSync({ "thing/files/box.scad": strToU8("cube(2);"), "thing/README.txt": strToU8("hi"), "__MACOSX/x.scad": strToU8("") });
    expect(readShareFile("download.zip", zip)).toEqual({ name: "box", code: "cube(2);" });
    expect(() => readShareFile("x.zip", zipSync({ "a.txt": strToU8("") }))).toThrow("no_scad");
    expect(() => readShareFile("x.scad", new Uint8Array([1, 0, 2]))).toThrow("not_text");
  });

  it("unpacks only the part files of a zip and skips huge ones", () => {
    const stl = new Uint8Array(3_000_000).fill(32);
    const zip = zipSync({ "model.stl": stl, "a/huge.scad": stl, "a/b/part.scad": strToU8("cube(3);") });
    expect(readShareFile("thing.zip", zip)).toEqual({ name: "part", code: "cube(3);" });
  });
});
