import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { boundingBox, exitError, indexMesh, parseStl, toBinaryStl } from "../src/mesh.js";
import { write3mf } from "../src/threemf.js";
import { bambuObjectSettings, DEFAULT_PRINT } from "../src/print.js";

/** Unit cube [0,1]^3 as 12 triangles. */
function cubeSoup(size = 1): Float32Array {
  const s = size;
  const v = [[0,0,0],[s,0,0],[s,s,0],[0,s,0],[0,0,s],[s,0,s],[s,s,s],[0,s,s]];
  const faces = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return new Float32Array(faces.flatMap((f) => f.flatMap((i) => v[i]!)));
}

describe("STL", () => {
  it("round-trips binary STL", () => {
    const positions = cubeSoup(10);
    const parsed = parseStl(toBinaryStl({ positions }));
    expect(Array.from(parsed.positions)).toEqual(Array.from(positions));
  });

  it("reads binary STL whose header starts with 'solid'", () => {
    const bin = toBinaryStl({ positions: cubeSoup() }, "solid trick");
    expect(parseStl(bin).positions.length).toBe(12 * 9);
  });

  it("parses ASCII STL", () => {
    const ascii = `solid t
 facet normal 0 0 1
  outer loop
   vertex 0 0 0
   vertex 1 0 0
   vertex 0 1.5 -2e-1
  endloop
 endfacet
endsolid t`;
    expect(Array.from(parseStl(new TextEncoder().encode(ascii)).positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1.5, expect.closeTo(-0.2)]);
  });

  it("computes bounding boxes", () => {
    const bb = boundingBox(cubeSoup(20));
    expect(bb.size).toEqual([20, 20, 20]);
    expect(bb.min).toEqual([0, 0, 0]);
  });
});

describe("indexMesh", () => {
  it("merges shared corners and drops degenerate triangles", () => {
    const soup = cubeSoup();
    const withDegenerate = new Float32Array([...soup, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
    const mesh = indexMesh({ positions: withDegenerate });
    expect(mesh.vertices.length / 3).toBe(8);
    expect(mesh.triangles.length / 3).toBe(12);
  });
});

describe("3MF", () => {
  it("writes a valid package with millimetre units and metadata", () => {
    const mesh = indexMesh({ positions: cubeSoup(5) });
    const files = unzipSync(write3mf([{ name: "Box <lid>", mesh }], { title: "Box", metadata: { "Partailor:Material": "PLA" } }));
    expect(Object.keys(files).sort()).toEqual(["3D/3dmodel.model", "[Content_Types].xml", "_rels/.rels"]);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    expect(model).toContain('unit="millimeter"');
    expect(model).toContain('name="Box &lt;lid&gt;"');
    expect(model).toContain('<metadata name="Partailor:Material">PLA</metadata>');
    expect(model.match(/<vertex /g)).toHaveLength(8);
    expect(model.match(/<triangle /g)).toHaveLength(12);
    expect(model).toContain('<item objectid="1"/>');
  });

  it("adds Bambu Studio per-object settings", () => {
    const mesh = indexMesh({ positions: cubeSoup(5) });
    const files = unzipSync(write3mf([{ name: "Clip", mesh, settings: bambuObjectSettings({ ...DEFAULT_PRINT, walls: 4, support: "tree" }) }]));
    const config = strFromU8(files["Metadata/model_settings.config"]!);
    expect(config).toContain('<object id="1">');
    expect(config).toContain('<metadata key="wall_loops" value="4"/>');
    expect(config).toContain('<metadata key="sparse_infill_density" value="20%"/>');
    expect(config).toContain('<metadata key="support_type" value="tree(auto)"/>');
    expect(config).toContain('<part id="1" subtype="normal_part">');
  });

  it("refuses an empty package", () => {
    expect(() => write3mf([])).toThrow();
  });
});

describe("exitError", () => {
  it("gives OpenSCAD's reason, not only the exit code", () => {
    const init = "Could not initialize localization (application path is '/').";
    expect(exitError([init, "Current top level object is empty."], 1)).toContain("no 3D geometry");
    expect(exitError([init, "Current top level object is not a 3D object."], 1)).toContain("only 2D");
    expect(exitError([init, "Out of memory"], 3)).toBe("ERROR: OpenSCAD exited with code 3: Out of memory");
    expect(exitError([init], 3)).toBe("ERROR: OpenSCAD exited with code 3");
  });
});
