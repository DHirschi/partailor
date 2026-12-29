/** Builds the 3MF for the print plate: every piece as often as asked, arranged on as many plates of the chosen printer as needed. */
import { arrange, blockedCorner, bambuObjectSettings, costRates, estimateFilament, estimatePrintTime, footprint, P2S_BED, placeMesh, plateOrigin, printCost, WARM_UP, write3mf, type Bed, type CostSettings, findOwnMaterial, materialName, type OwnMaterial, type PrintCost, type PrinterRates } from "@partailor/core";
import type { PlateItem } from "./store";

export interface PlateLayout {
  plates: number;
  pieces: { item: PlateItem; k: number; plate: number; x: number; y: number }[];
}

/** Where every copy goes, as in the 3MF; the printer's name tells which corner stays free. */
export function plateLayout(items: PlateItem[], bed: Bed = P2S_BED, printer = ""): PlateLayout {
  const copies = items.flatMap((item) => Array.from({ length: item.count }, (_, k) => ({ item, k })));
  if (copies.length === 0) return { plates: 0, pieces: [] };
  const placed = arrange(copies.map(({ item }) => footprint(item.positions)), bed, { corner: blockedCorner(printer) });
  return { plates: Math.max(...placed.map((p) => p.plate)) + 1, pieces: copies.map((c, i) => ({ ...c, ...placed[i]! })) };
}

/** All pieces of one plate as one triangle soup in plate coordinates (from the plate's corner), for the 3D preview. */
export function platePositions(layout: PlateLayout, plate: number): Float32Array {
  const pieces = layout.pieces.filter((p) => p.plate === plate);
  const out = new Float32Array(pieces.reduce((n, p) => n + p.item.positions.length, 0));
  let o = 0;
  for (const p of pieces) {
    const src = p.item.positions;
    let mx = Infinity, my = Infinity, mz = Infinity;
    for (let i = 0; i < src.length; i += 3) {
      mx = Math.min(mx, src[i]!);
      my = Math.min(my, src[i + 1]!);
      mz = Math.min(mz, src[i + 2]!);
    }
    for (let i = 0; i < src.length; i += 3) {
      out[o++] = src[i]! - mx + p.x;
      out[o++] = src[i + 1]! - my + p.y;
      out[o++] = src[i + 2]! - mz;
    }
  }
  return out;
}

export function buildPlate3mf(items: PlateItem[], title: string, bed: Bed = P2S_BED, printer = ""): { blob: Blob; plates: number } {
  const { plates, pieces } = plateLayout(items, bed, printer);
  if (pieces.length === 0) throw new Error("The plate is empty");
  const objects = pieces.map(({ item, k, ...spot }) => {
    const [ox, oy] = plateOrigin(spot.plate, plates, bed);
    return {
      name: item.count > 1 ? `${item.name} (${k + 1})` : item.name,
      mesh: placeMesh(item.positions, ox + spot.x, oy + spot.y),
      settings: bambuObjectSettings(item.settings),
      plate: spot.plate,
    };
  });
  const data = write3mf(objects, { title });
  return { blob: new Blob([data as BlobPart], { type: "model/3mf" }), plates };
}

export const plateCount = (items: PlateItem[]) => items.reduce((n, i) => n + i.count, 0);
/** Rough print time of all plates (s): every copy's own time, and one warm-up per plate. */
export function plateSeconds(items: PlateItem[], plates: number, speedFactor = 1): number {
  const pieces = items.reduce((sum, i) => {
    const time = estimatePrintTime(estimateFilament(i.positions, i.settings, i.material, i.nozzle), i.settings, pieceSize(i.positions)[2], speedFactor, i.nozzle) - WARM_UP;
    return sum + time * i.count;
  }, 0);
  return pieces + WARM_UP * plates;
}

/**
 * Cost of the plate on this printer: filament per piece at its material's price, power and wear for the
 * whole time. No filament cost when a spool price is missing, so the total never silently leaves out a material.
 */
export function plateCost(items: PlateItem[], seconds: number, costs: CostSettings, printer: PrinterRates = {}, own: readonly OwnMaterial[] = []): PrintCost & { missing: string[] } {
  const price = (i: PlateItem) => costRates(costs, i.material, printer, findOwnMaterial(own, i.ownMaterial)?.pricePerKg).perKg;
  const missing = [...new Set(items.filter((i) => price(i) === undefined).map(materialName))];
  const filament = missing.length ? undefined : items.reduce((sum, i) => sum + (i.grams * i.count * price(i)!) / 1000, 0);
  const { perKg: _, ...rest } = costRates(costs, items[0]?.material ?? "PLA", printer);
  const c = printCost(0, seconds, rest);
  const out: PrintCost & { missing: string[] } = { ...c, missing };
  if (filament !== undefined) {
    out.filament = filament;
    out.total = (c.total ?? 0) + filament;
  }
  return out;
}

export const plateGrams = (items: PlateItem[]) => items.reduce((g, i) => g + i.grams * i.count, 0);

/** Width, depth and height of a piece in mm. */
export function pieceSize(positions: Float32Array): [number, number, number] {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, positions[i + k]!);
      max[k] = Math.max(max[k]!, positions[i + k]!);
    }
  }
  return positions.length ? [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!] : [0, 0, 0];
}
