import { DEFAULT_PRINT, defaultProfile } from "@partailor/core";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildExport, exportFileName, fileNameSuffix } from "./export";

/** A tetrahedron at x offset `x`: one closed body. */
function tetra(x: number): number[] {
  const a = [x, 0, 0], b = [x + 1, 0, 0], c = [x, 1, 0], d = [x, 0, 1];
  return [a, c, b, a, b, d, a, d, c, b, c, d].flat();
}

const base = {
  stl: new Uint8Array([1, 2, 3]),
  positions: new Float32Array([...tetra(0), ...tetra(5)]),
  profile: defaultProfile("PLA"),
  settings: DEFAULT_PRINT,
  values: { w: 10 },
  code: "cube(1);",
  bodyLabel: (n: number) => `Teil ${n}`,
};

async function files(blob: Blob) {
  const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return Object.fromEntries(Object.entries(zip).map(([k, v]) => [k, strFromU8(v)]));
}

describe("export", () => {
  it("names files for the part version or the calibration piece, in ASCII", () => {
    expect(exportFileName({ target: { name: "Haken für Rohr", n: 3 } })).toBe("Haken-fuer-Rohr-v3");
    expect(exportFileName({ target: { name: "Haken für Rohr" } })).toBe("Haken-fuer-Rohr");
    expect(exportFileName({})).toBe("partailor-part");
    expect(exportFileName({ calibration: { kind: "screw", nominal: 0, rows: [{ type: "tap", size: "M2.5" }, { type: "through", size: "wood3.5" }] } }))
      .toBe("partailor-calibration-screw-tap-M2.5_through-wood3.5");
    expect(exportFileName({ calibration: { kind: "printed", nominal: 8 }, target: { name: "x", n: 1 } })).toBe("partailor-calibration-printed-8mm");
  });

  it("passes the STL through", async () => {
    const f = buildExport({ ...base, kind: "stl", target: { name: "Haken", n: 1 } });
    expect(f.name).toBe("Haken-v1.stl");
    expect(new Uint8Array(await f.blob.arrayBuffer())).toEqual(base.stl);
  });

  it("writes a 3MF with one object per body and the part's metadata", async () => {
    const f = buildExport({ ...base, kind: "3mf", target: { name: "Box", n: 2 } });
    expect(f.name).toBe("Box-v2.3mf");
    const all = Object.values(await files(f.blob)).join("\n");
    expect(all).toContain("Box – Teil 1");
    expect(all).toContain("Box – Teil 2");
    expect(all).toContain("Box v2");
    expect(all).toContain("cube(1);");
  });

  it("puts a test piece beside the part, both on the plate", async () => {
    const along = { name: "Probe 8mm", positions: new Float32Array(tetra(40)), bed: [100, 100] as const, printer: "" };
    const all = await files(buildExport({ ...base, kind: "3mf", target: { name: "Box", n: 2 }, along }).blob);
    const model = all["3D/3dmodel.model"]!;
    const objects = [...model.matchAll(/<object id="\d+" name="([^"]+)"[\s\S]*?<\/object>/g)].map((m) => ({ name: m[1], xs: [...m[0].matchAll(/ x="([^"]+)"/g)].map((x) => Number(x[1])) }));
    expect(objects.map((o) => o.name)).toEqual(["Box – Teil 1", "Box – Teil 2", "Probe 8mm"]);
    // The pieces of the part keep their distance; part (6 mm), gap (6 mm) and test piece (1 mm) are centred.
    expect(objects.map((o) => Math.min(...o.xs))).toEqual([43.5, 48.5, 55.5]);
    expect(all["Metadata/model_settings.config"]).toContain("Probe 8mm");
  });

  it("marks calibration pieces and leaves out the part's source", async () => {
    const f = buildExport({ ...base, kind: "3mf", calibration: { kind: "printed", nominal: 8 } });
    const all = Object.values(await files(f.blob)).join("\n");
    expect(all).toContain("Partailor:Calibration");
    expect(all).not.toContain("cube(1);");
  });
});

describe("fileNameSuffix", () => {
  const code = `// @filename pipe_d:mm pipe_fit count
pipe_d = 24.2; // [4:0.1:80]
pipe_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]
count = 2; // [1:1:4]
`;
  it("joins the named values", () => {
    expect(fileNameSuffix(code, {})).toBe("24.2mm_Slides_2");
    expect(fileNameSuffix(code, { pipe_d: 20, pipe_fit: "press" }, { "Press fit": "Klemmsitz (fest)" })).toBe("20mm_Klemmsitz_2");
  });
  it("is empty without @filename and goes into the name", () => {
    expect(fileNameSuffix("x = 1;", {})).toBe("");
    expect(exportFileName({ target: { name: "Rohrschelle", n: 1 }, suffix: "24.2mm_Slides" })).toBe("Rohrschelle_24.2mm_Slides-v1");
  });
});
