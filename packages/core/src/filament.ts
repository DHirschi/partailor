/**
 * Rough filament use of a part, from its mesh and print settings, before it goes to the slicer.
 * Walls, top and bottom are solid; the rest is filled at the infill density. Brim, supports and the
 * slicer's own details are left out, so expect the slicer to differ by 10-20 %.
 */
import { DEFAULT_NOZZLE, type Material, type Nozzle } from "./profile.js";
import { lineWidth, type PrintSettings } from "./print.js";

/** g/cm³ of common filaments. */
export const DENSITY: Record<Material, number> = { PLA: 1.24, PETG: 1.27, "ABS/ASA": 1.05, TPU: 1.21 };

/** Typical spool prices per kg, as a starting value until the user enters their own. */
export const DEFAULT_PRICE_PER_KG: Record<Material, number> = { PLA: 20, PETG: 22, "ABS/ASA": 25, TPU: 30 };

/** Filament diameter (mm). */
const FILAMENT_D = 1.75;

export interface FilamentEstimate {
  /** Volume of the part (mm³). */
  volume: number;
  /** Plastic actually printed (mm³). */
  printed: number;
  /** Of that, solid walls, top and bottom (mm³); the rest is infill. */
  solid: number;
  grams: number;
  /** Length of 1.75 mm filament (m). */
  meters: number;
}

/** Volume (mm³) and the shell volume of a closed triangle soup (9 floats per triangle). */
function measure(positions: Float32Array, wall: number, top: number, bottom: number): { volume: number; shell: number } {
  let volume = 0;
  let shell = 0;
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i]!, ay = positions[i + 1]!, az = positions[i + 2]!;
    const bx = positions[i + 3]!, by = positions[i + 4]!, bz = positions[i + 5]!;
    const cx = positions[i + 6]!, cy = positions[i + 7]!, cz = positions[i + 8]!;
    // signed volume of the tetrahedron with the origin
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    const area = len / 2;
    const up = nz / len;
    // Faces pointing up or down get the top or bottom layers; the steeper, the more they count as walls.
    const flat = Math.abs(up);
    shell += area * (flat * (up > 0 ? top : bottom) + Math.sqrt(1 - flat * flat) * wall);
  }
  return { volume: Math.abs(volume), shell };
}

export function estimateFilament(positions: Float32Array, settings: PrintSettings, material: Material, nozzle?: Nozzle, density = DENSITY[material]): FilamentEstimate {
  const wall = settings.walls * lineWidth(nozzle);
  // Bambu Studio's defaults: top at least 1 mm (5 layers at 0.2), bottom 3 layers.
  const top = Math.max(1, 5 * settings.layer);
  const bottom = Math.max(0.5, 3 * settings.layer);
  const { volume, shell } = measure(positions, wall, top, bottom);
  const solid = Math.min(volume, shell);
  const printed = solid + (volume - solid) * (Math.min(100, Math.max(0, settings.infill)) / 100);
  const grams = (printed / 1000) * density;
  const meters = printed / (Math.PI * (FILAMENT_D / 2) ** 2) / 1000;
  return { volume, printed, solid, grams, meters };
}

/** Cost of an estimate for a spool price per kg. */
export const filamentCost = (estimate: FilamentEstimate, pricePerKg: number) => (estimate.grams / 1000) * pricePerKg;

/** Rough plastic flow (mm³/s): a wider line lays more, up to what the hotend melts; a 0.2 mm nozzle lets little through. */
const FLOW: Record<Nozzle, { solid: number; infill: number }> = {
  0.2: { solid: 2, infill: 2 },
  0.4: { solid: 12, infill: 22 },
  0.6: { solid: 18, infill: 22 },
  0.8: { solid: 22, infill: 22 },
};

/**
 * Rough print time (s) on a fast CoreXY printer such as the Bambu Lab P2S with its standard profiles: walls and
 * solid layers at about 12 mm³/s (outer walls slow it down), infill at about 22 mm³/s, a few seconds per layer for
 * travel and layer changes, and about 4 minutes of heating and levelling before the first layer. Slower printers
 * (`speedFactor` from the printer's speed class) take that much longer for everything but the heating.
 */
export function estimatePrintTime(estimate: FilamentEstimate, settings: PrintSettings, height: number, speedFactor = 1, nozzle: Nozzle = DEFAULT_NOZZLE): number {
  const layers = Math.max(1, Math.ceil(height / Math.max(0.05, settings.layer)));
  const infill = Math.max(0, estimate.printed - estimate.solid);
  return WARM_UP + (layers * 3 + estimate.solid / FLOW[nozzle].solid + infill / FLOW[nozzle].infill) * speedFactor;
}

/** Heating and levelling before the first layer (s), once per plate. */
export const WARM_UP = 240;

/** Average draw of a printer while printing PLA or PETG (W), until the user enters their own. */
export const DEFAULT_WATTS = 120;

export interface CostRates {
  /** Spool price per kg. */
  perKg?: number;
  /** Electricity price per kWh. */
  perKwh?: number;
  /** Average draw while printing (W); DEFAULT_WATTS when not given. */
  watts?: number;
  /** Wear and upkeep per print hour: the printer's price over its life, nozzles, plates, belts. */
  perHour?: number;
}

export interface PrintCost {
  filament?: number;
  power?: number;
  wear?: number;
  /** Sum of the parts that have a rate; undefined without any rate. */
  total?: number;
}

/** Cost of a print of `grams` that takes `seconds`, split by what it is for; parts without a rate are left out. */
export function printCost(grams: number, seconds: number, rates: CostRates): PrintCost {
  const hours = Math.max(0, seconds) / 3600;
  const out: PrintCost = {};
  if (rates.perKg !== undefined) out.filament = (grams / 1000) * rates.perKg;
  if (rates.perKwh !== undefined) out.power = ((rates.watts ?? DEFAULT_WATTS) / 1000) * hours * rates.perKwh;
  if (rates.perHour !== undefined) out.wear = hours * rates.perHour;
  const parts = [out.filament, out.power, out.wear].filter((n): n is number => n !== undefined);
  if (parts.length) out.total = parts.reduce((a, b) => a + b, 0);
  return out;
}

/** "45 min" or "2 h 10 min", rounded to 5 minutes above an hour. */
export function formatDuration(seconds: number, hourUnit = "h"): string {
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  const rounded = Math.round(min / 5) * 5;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m ? `${h} ${hourUnit} ${m} min` : `${h} ${hourUnit}`;
}

/**
 * The profile material for a filament type as printers and slicers name it ("PLA Basic", "PETG-CF", "ASA",
 * "TPU 95A"); undefined for types without a profile (PC, PA, PVA …).
 */
export function materialOfFilament(type: string | undefined): Material | undefined {
  const t = (type ?? "").trim().toUpperCase();
  if (!t) return undefined;
  if (/^PLA/.test(t)) return "PLA";
  if (/^PET/.test(t)) return "PETG";
  if (/^(ABS|ASA)/.test(t)) return "ABS/ASA";
  if (/^TPU/.test(t)) return "TPU";
  return undefined;
}
