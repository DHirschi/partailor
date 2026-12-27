import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { boundingBox, indexMesh } from "../src/mesh.js";
import { read3mf } from "../src/read3mf.js";
import { write3mf } from "../src/threemf.js";

/** A tetrahedron with its corner at (x, y, z), 10 mm along each axis, as 3MF mesh. */
const tetra = (x = 0, y = 0, z = 0) =>
  `<mesh><vertices>${[[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]].map(([a, b, c]) => `<vertex x="${a! + x}" y="${b! + y}" z="${c! + z}"/>`).join("")}</vertices><triangles>${["0 2 1", "0 1 3", "1 2 3", "0 3 2"].map((t) => t.split(" ")).map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}" pid="1"/>`).join("")}</triangles></mesh>`;
const model = (resources: string, build: string, attrs = 'unit="millimeter"') => `<?xml version="1.0"?><model ${attrs} xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources>${resources}</resources><build>${build}</build></model>`;
const file = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
const single = (resources: string, build: string, attrs?: string) => file({ "3D/3dmodel.model": model(resources, build, attrs) });
/** Positive when the triangles face outwards. */
const volume = (p: Float32Array) => {
  let v = 0;
  for (let i = 0; i < p.length; i += 9) v += (p[i]! * (p[i + 4]! * p[i + 8]! - p[i + 5]! * p[i + 7]!) - p[i + 1]! * (p[i + 3]! * p[i + 8]! - p[i + 5]! * p[i + 6]!) + p[i + 2]! * (p[i + 3]! * p[i + 7]! - p[i + 4]! * p[i + 6]!)) / 6;
  return v;
};

describe("reading a 3MF", () => {
  it("reads what Partailor writes", () => {
    const soup = { positions: new Float32Array([0, 0, 0, 0, 10, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 10, 10, 0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 10, 0]) };
    const [a, b, ...more] = read3mf(write3mf([{ name: "Lid & box", mesh: indexMesh(soup) }, { name: "B", mesh: indexMesh(soup), settings: { wall_loops: "3" } }]));
    expect(more).toEqual([]);
    expect(a).toMatchObject({ name: "Lid & box", size: [10, 10, 10], skipped: 0 });
    expect([...a!.mesh.positions]).toEqual([...soup.positions]);
    expect(b!.name).toBe("B");
  });

  it("places, turns and scales, in millimetres, each object once", () => {
    const [m, ...more] = read3mf(single(`<object id="1" type="model" name="T">${tetra()}</object>`, '<item objectid="1" transform="0 2 0 -1 0 0 0 0 1 100 100 0"/><item objectid="1"/>', 'unit="inch"'));
    expect(more).toEqual([]);
    expect(m!.size.map((v) => +v.toFixed(2))).toEqual([254, 508, 254]);
    expect(volume(m!.mesh.positions)).toBeGreaterThan(0);
  });

  it("keeps a mirrored object right side out", () => {
    const [m] = read3mf(single(`<object id="1">${tetra()}</object>`, '<item objectid="1" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/>'));
    expect(volume(m!.mesh.positions)).toBeCloseTo(1000 / 6, 1);
  });

  it("puts a Bambu Studio project together: meshes in their own files, helper volumes left out", () => {
    const [m, ...more] = read3mf(file({
      "_rels/.rels": '<Relationships><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      "3D/3dmodel.model": model('<object id="4" type="model"><components><component p:path="/3D/Objects/a_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/><component p:path="/3D/Objects/a_1.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 20 0 0"/><component p:path="/3D/Objects/a_1.model" objectid="3" transform="1 0 0 0 1 0 0 0 1 90 0 0"/></components></object>', '<item objectid="4" transform="1 0 0 0 1 0 0 0 1 128 128 0" printable="1"/>'),
      "3D/Objects/a_1.model": model(`<object id="1" type="model">${tetra()}</object><object id="2" type="model">${tetra()}</object><object id="3" type="model">${tetra()}</object>`, ""),
      "Metadata/model_settings.config": '<config><object id="4"><metadata key="name" value="Halter"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="x"/></part><part id="2" subtype="normal_part"/><part id="3" subtype="modifier_part"/></object></config>',
    }));
    expect(more).toEqual([]);
    expect(m).toMatchObject({ name: "Halter", size: [30, 10, 10], skipped: 1 });
    expect(m!.mesh.positions).toHaveLength(2 * 4 * 9);
  });

  it("leaves out PrusaSlicer's modifiers", () => {
    const both = tetra().replace("</vertices>", [[50, 0, 0], [60, 0, 0], [50, 10, 0], [50, 0, 10]].map(([a, b, c]) => `<vertex x="${a}" y="${b}" z="${c}"/>`).join("") + "</vertices>").replace("</triangles>", '<triangle v1="4" v2="6" v3="5"/><triangle v1="4" v2="5" v3="7"/><triangle v1="5" v2="6" v3="7"/><triangle v1="4" v2="7" v3="6"/></triangles>');
    const [m] = read3mf(file({
      "3D/3dmodel.model": model(`<object id="1" type="model">${both}</object>`, '<item objectid="1"/>'),
      "Metadata/Slic3r_PE_model.config": '<config><object id="1" instances_count="1"><metadata type="object" key="name" value="Haken"/><volume firstid="0" lastid="3"><metadata type="volume" key="volume_type" value="ModelPart"/></volume><volume firstid="4" lastid="7"><metadata type="volume" key="modifier" value="1"/><metadata type="volume" key="volume_type" value="ParameterModifier"/></volume></object></config>',
    }));
    expect(m).toMatchObject({ name: "Haken", size: [10, 10, 10], skipped: 1 });
  });

  it("keeps the precision of a part far out on the plate", () => {
    const [m] = read3mf(single(`<object id="1">${tetra(0.123)}</object>`, '<item objectid="1" transform="1 0 0 0 1 0 0 0 1 99999 99999 0"/>'));
    expect(boundingBox(m!.mesh.positions).max[0]).toBeCloseTo(10, 5);
  });

  it("counts triangles per object, and marks one that is too big instead of refusing the file", () => {
    // Objects of 4 · 50,000 and 4 · 70,000 triangles, put together from smaller ones.
    const times = (id: number, child: number, n: number) => `<object id="${id}" name="o${id}"><components>${`<component objectid="${child}"/>`.repeat(n)}</components></object>`;
    const resources = `<object id="1">${tetra()}</object>${times(2, 1, 1000)}${[3, 4, 5, 6, 7, 8].map((id) => times(id, 2, 50)).join("")}${times(9, 2, 70)}`;
    const items = (...ids: number[]) => ids.map((id) => `<item objectid="${id}"/>`).join("");
    const models = read3mf(single(resources, items(3, 9, 4, 5, 6, 7, 8)));
    expect(models.map((m) => [m.name, !!m.tooBig])).toEqual([["o3", false], ["o9", true], ["o4", false], ["o5", false], ["o6", false], ["o7", false], ["o8", false]]);
    expect(models[2]!.mesh.positions).toHaveLength(200_000 * 9);
    expect(() => read3mf(single(resources, items(9)))).toThrow("too_big");
  }, 60_000);

  it("refuses what is no 3MF, has no shape, or never ends", () => {
    expect(() => read3mf(strToU8("solid x"))).toThrow("invalid");
    expect(() => read3mf(file({ "a.txt": "x" }))).toThrow("invalid");
    expect(() => read3mf(single("", ""))).toThrow("empty");
    expect(() => read3mf(single(`<object id="1">${tetra().replace('v3="1"', 'v3="99"')}</object>`, '<item objectid="1"/>'))).toThrow("invalid");
    expect(() => read3mf(single('<object id="1"><components><component objectid="1"/></components></object>', '<item objectid="1"/>'))).toThrow("empty");
    // Each object places the one before 30 times: 30^5 tetrahedra from a few lines.
    const nested = [2, 3, 4, 5, 6].map((id) => `<object id="${id}"><components>${`<component objectid="${id - 1}"/>`.repeat(30)}</components></object>`).join("");
    expect(() => read3mf(single(`<object id="1">${tetra()}</object>${nested}`, '<item objectid="6"/>'))).toThrow("too_big");
  });
});
