import "fake-indexeddb/auto";
import { DEFAULT_PRINT } from "@partailor/core";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { buildPlate3mf, plateCount, plateGrams, plateLayout, platePositions } from "./export";
import { addToPlate, clearPlate, loadPlate, plateItems, platePrints, removeFromPlate, resetPlateForTests, setPlateCount } from "./store";

const cube = (s: number) => {
  // two triangles are enough for a footprint
  return new Float32Array([0, 0, 0, s, 0, 0, s, s, 0, 0, 0, s, s, s, s, 0, s, s]);
};
const item = (name: string, size: number) => ({ name, positions: cube(size), settings: DEFAULT_PRINT, material: "PLA" as const, grams: 5 });

describe("print plate", () => {
  beforeEach(() => {
    clearPlate();
    resetPlateForTests();
  });

  it("adds, counts and survives a reload", async () => {
    await addToPlate(item("Clip", 20));
    await addToPlate(item("Cap", 30), 2);
    const [first] = plateItems();
    setPlateCount(first!.id, 3);
    expect(plateCount(plateItems())).toBe(5);
    expect(plateGrams(plateItems())).toBe(25);
    await new Promise((r) => setTimeout(r, 20));
    resetPlateForTests();
    await loadPlate();
    expect(plateItems().map((i) => [i.name, i.count])).toEqual([["Clip", 3], ["Cap", 2]]);
    removeFromPlate(first!.id);
    expect(plateItems()).toHaveLength(1);
  });

  it("knows after a reload which library versions it holds, each one once", async () => {
    const source = { partId: "a", n: 2, name: "Clip" };
    await addToPlate({ ...item("Clip v2", 20), source });
    await addToPlate({ ...item("Clip v2", 20), source }, 4);
    await addToPlate({ ...item("Clip v3", 25), source: { ...source, n: 3 } });
    await addToPlate(item("Test piece", 10));
    await new Promise((r) => setTimeout(r, 20));
    resetPlateForTests();
    await loadPlate();
    expect(platePrints(plateItems())).toEqual([source, { ...source, n: 3 }]);
  });

  it("writes one object per piece and splits onto more plates", async () => {
    await addToPlate(item("Big", 150), 3);
    const { blob, plates } = buildPlate3mf(plateItems(), "plate");
    expect(plates).toBe(3);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const model = strFromU8(files["3D/3dmodel.model"]!);
    expect(model.match(/<object /g)).toHaveLength(3);
    expect(strFromU8(files["Metadata/model_settings.config"]!).match(/<plate>/g)).toHaveLength(3);
  });

  it("lays out the preview per plate in plate coordinates", async () => {
    await addToPlate(item("Big", 150), 3);
    const layout = plateLayout(plateItems());
    expect(layout.plates).toBe(3);
    const second = platePositions(layout, 1);
    expect(second.length).toBe(cube(150).length);
    expect(Math.min(...second.filter((_, i) => i % 3 === 0))).toBe(53);
  });
});
