/**
 * Bought parts by name: ball bearings, disc magnets and battery cells. The same table as P2F_STOCK in partailor.scad
 * (packages/scad-lib/test/stock.test.ts compares them), for the lists of "Adapt an STL".
 */
export type StockKind = "bearing" | "magnet" | "cell";

export interface StockPart {
  name: string;
  kind: StockKind;
  /** Outside diameter (mm). */
  d: number;
  /** Width of a bearing, height of a magnet or cell (mm). */
  h: number;
  /** Bore of a bearing (mm), else 0. */
  bore: number;
}

export const STOCK: readonly StockPart[] = [
  { name: "623", kind: "bearing", d: 10, h: 4, bore: 3 },
  { name: "624", kind: "bearing", d: 13, h: 5, bore: 4 },
  { name: "625", kind: "bearing", d: 16, h: 5, bore: 5 },
  { name: "626", kind: "bearing", d: 19, h: 6, bore: 6 },
  { name: "688", kind: "bearing", d: 16, h: 5, bore: 8 },
  { name: "608", kind: "bearing", d: 22, h: 7, bore: 8 },
  { name: "693", kind: "bearing", d: 8, h: 4, bore: 3 },
  { name: "695", kind: "bearing", d: 13, h: 4, bore: 5 },
  { name: "MR105", kind: "bearing", d: 10, h: 4, bore: 5 },
  { name: "6800", kind: "bearing", d: 19, h: 5, bore: 10 },
  { name: "6801", kind: "bearing", d: 21, h: 5, bore: 12 },
  { name: "6802", kind: "bearing", d: 24, h: 5, bore: 15 },
  { name: "6900", kind: "bearing", d: 22, h: 6, bore: 10 },
  { name: "6000", kind: "bearing", d: 26, h: 8, bore: 10 },
  { name: "6001", kind: "bearing", d: 28, h: 8, bore: 12 },
  { name: "6002", kind: "bearing", d: 32, h: 9, bore: 15 },
  { name: "6003", kind: "bearing", d: 35, h: 10, bore: 17 },
  { name: "6004", kind: "bearing", d: 42, h: 12, bore: 20 },
  { name: "6200", kind: "bearing", d: 30, h: 9, bore: 10 },
  { name: "6201", kind: "bearing", d: 32, h: 10, bore: 12 },
  { name: "6202", kind: "bearing", d: 35, h: 11, bore: 15 },
  { name: "6203", kind: "bearing", d: 40, h: 12, bore: 17 },
  { name: "6204", kind: "bearing", d: 47, h: 14, bore: 20 },
  { name: "magnet5x2", kind: "magnet", d: 5, h: 2, bore: 0 },
  { name: "magnet5x3", kind: "magnet", d: 5, h: 3, bore: 0 },
  { name: "magnet6x2", kind: "magnet", d: 6, h: 2, bore: 0 },
  { name: "magnet6x3", kind: "magnet", d: 6, h: 3, bore: 0 },
  { name: "magnet8x2", kind: "magnet", d: 8, h: 2, bore: 0 },
  { name: "magnet8x3", kind: "magnet", d: 8, h: 3, bore: 0 },
  { name: "magnet8x5", kind: "magnet", d: 8, h: 5, bore: 0 },
  { name: "magnet10x2", kind: "magnet", d: 10, h: 2, bore: 0 },
  { name: "magnet10x3", kind: "magnet", d: 10, h: 3, bore: 0 },
  { name: "magnet10x5", kind: "magnet", d: 10, h: 5, bore: 0 },
  { name: "magnet12x2", kind: "magnet", d: 12, h: 2, bore: 0 },
  { name: "magnet12x3", kind: "magnet", d: 12, h: 3, bore: 0 },
  { name: "magnet15x3", kind: "magnet", d: 15, h: 3, bore: 0 },
  { name: "magnet15x5", kind: "magnet", d: 15, h: 5, bore: 0 },
  { name: "magnet20x2", kind: "magnet", d: 20, h: 2, bore: 0 },
  { name: "magnet20x3", kind: "magnet", d: 20, h: 3, bore: 0 },
  { name: "magnet20x5", kind: "magnet", d: 20, h: 5, bore: 0 },
  { name: "magnet25x5", kind: "magnet", d: 25, h: 5, bore: 0 },
  { name: "magnet30x5", kind: "magnet", d: 30, h: 5, bore: 0 },
  { name: "AAA", kind: "cell", d: 10.5, h: 44.5, bore: 0 },
  { name: "AA", kind: "cell", d: 14.5, h: 50.5, bore: 0 },
  { name: "C", kind: "cell", d: 26.2, h: 50, bore: 0 },
  { name: "D", kind: "cell", d: 34.2, h: 61.5, bore: 0 },
  { name: "18650", kind: "cell", d: 18.6, h: 65.2, bore: 0 },
  { name: "21700", kind: "cell", d: 21.7, h: 70.2, bore: 0 },
  { name: "26650", kind: "cell", d: 26.5, h: 65.4, bore: 0 },
  { name: "CR123A", kind: "cell", d: 17, h: 34.5, bore: 0 },
  { name: "CR2016", kind: "cell", d: 20, h: 1.6, bore: 0 },
  { name: "CR2025", kind: "cell", d: 20, h: 2.5, bore: 0 },
  { name: "CR2032", kind: "cell", d: 20, h: 3.2, bore: 0 },
  { name: "CR2450", kind: "cell", d: 24.5, h: 5, bore: 0 },
  { name: "LR44", kind: "cell", d: 11.6, h: 5.4, bore: 0 },
];

/** "608 (8×22×7)", "10 × 3 mm", "AA". */
export function stockLabel(p: StockPart): string {
  return p.kind === "bearing" ? `${p.name} (${p.bore}×${p.d}×${p.h})` : p.kind === "magnet" ? `${p.d} × ${p.h} mm` : p.name;
}

/** The dropdown of a Customizer parameter for every part of a kind. */
export const stockOptions = (kind: StockKind): string => STOCK.filter((p) => p.kind === kind).map((p) => (stockLabel(p) === p.name ? p.name : `${p.name}:${stockLabel(p)}`)).join(", ");
