/**
 * Printers: the build volume and a rough speed class for every printer in the picker, plus printers the user
 * adds with their own sizes. The build volume decides plate layout, plate preview, the grid under a part and the
 * "too big" warnings; the speed class scales the print time estimate.
 */
import { cleanPrinterName, PRINTERS } from "./profile.js";
import { InputError } from "./library.js";

/** How fast a printer prints with its standard profiles: fast CoreXY (Bambu, K1), normal (MK4), slow (older bed slingers). */
export const PRINTER_SPEEDS = ["fast", "normal", "slow"] as const;
export type PrinterSpeed = (typeof PRINTER_SPEEDS)[number];

/** What running a printer costs; missing values fall back to the general ones in the cost settings. */
export interface PrinterRates {
  /** Average power while printing (W), for the electricity cost; DEFAULT_WATTS when not given. */
  watts?: number;
  /** What the printer cost; spread over its life as wear. */
  price?: number;
  /** How many print hours it lasts. */
  lifeHours?: number;
  /** Nozzles, build plates, belts … per print hour. */
  upkeepPerHour?: number;
}

export interface PrinterSpec extends PrinterRates {
  name: string;
  /** Build volume: width (x), depth (y), height (z) in mm. */
  volume: [number, number, number];
  speed: PrinterSpeed;
}

/** Printers the user added (or gave their own sizes); stored in the library and in backups. */
export interface CustomPrinter extends PrinterSpec {
  updatedAt?: string;
}

/** Sizes for a printer nobody described yet: the P2S's. */
export const DEFAULT_VOLUME: [number, number, number] = [256, 256, 256];
export const MIN_SIZE = 50;
export const MAX_SIZE = 1000;
export const MIN_WATTS = 5;
export const MAX_WATTS = 3000;
export const MAX_PRINTER_PRICE = 100_000;
export const MAX_LIFE_HOURS = 100_000;
export const MAX_UPKEEP = 100;

/** Label in errors, smallest and largest value, decimal places. */
const RATES: Record<keyof PrinterRates, [string, number, number, number]> = {
  watts: ["power (W)", MIN_WATTS, MAX_WATTS, 0],
  price: ["price", 0, MAX_PRINTER_PRICE, 2],
  lifeHours: ["life (hours)", 1, MAX_LIFE_HOURS, 0],
  upkeepPerHour: ["upkeep per hour", 0, MAX_UPKEEP, 4],
};
const RATE_KEYS = Object.keys(RATES) as (keyof PrinterRates)[];

const ratesOf = (p: PrinterRates): PrinterRates => Object.fromEntries(RATE_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));

/**
 * Build volumes from the makers' data sheets (December 2026). Voron printers come in several sizes; the list uses a
 * common one, and anyone with another size adds it as their own printer.
 */
const CATALOG: Record<string, { volume: [number, number, number]; speed: PrinterSpeed }> = {
  "Bambu Lab P2S": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab P1S": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab P1P": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab X1 Carbon": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab X1E": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab A1": { volume: [256, 256, 256], speed: "fast" },
  "Bambu Lab A1 mini": { volume: [180, 180, 180], speed: "fast" },
  "Bambu Lab H2D": { volume: [325, 320, 325], speed: "fast" },
  "Bambu Lab H2S": { volume: [340, 320, 340], speed: "fast" },
  "Prusa Core One": { volume: [250, 220, 270], speed: "fast" },
  "Prusa MK4S": { volume: [250, 210, 220], speed: "normal" },
  "Prusa MK4": { volume: [250, 210, 220], speed: "normal" },
  "Prusa MINI+": { volume: [180, 180, 180], speed: "normal" },
  "Prusa XL": { volume: [360, 360, 360], speed: "normal" },
  "Creality K2 Plus": { volume: [350, 350, 350], speed: "fast" },
  "Creality K1C": { volume: [220, 220, 250], speed: "fast" },
  "Creality K1 Max": { volume: [300, 300, 300], speed: "fast" },
  "Creality Ender-3 V3": { volume: [220, 220, 250], speed: "fast" },
  "Creality Ender-3 V3 SE": { volume: [220, 220, 250], speed: "slow" },
  "Elegoo Centauri Carbon": { volume: [256, 256, 256], speed: "fast" },
  "Elegoo Neptune 4 Pro": { volume: [225, 225, 265], speed: "normal" },
  "Anycubic Kobra S1": { volume: [250, 250, 250], speed: "fast" },
  "Anycubic Kobra 3": { volume: [250, 250, 260], speed: "normal" },
  "Voron 2.4": { volume: [300, 300, 280], speed: "fast" },
  "Voron Trident": { volume: [300, 300, 250], speed: "fast" },
  "Voron 0.2": { volume: [120, 120, 120], speed: "fast" },
};

/**
 * Width and depth (mm) of the front-left corner a printer cannot use: there the head of these models pushes its
 * filament cutter. As `bed_exclude_area` in Bambu Studio's printer profiles (December 2026).
 */
export function blockedCorner(printer: string): readonly [number, number] | undefined {
  return ["Bambu Lab P1S", "Bambu Lab P1P", "Bambu Lab X1 Carbon", "Bambu Lab X1E"].includes(printer) ? [18, 28] : undefined;
}

/** Every printer in the picker, in picker order. */
export const PRINTER_SPECS: PrinterSpec[] = PRINTERS.map((name) => ({ name, ...CATALOG[name]! }));

export const isListedPrinter = (name: string) => PRINTERS.includes(name);

/**
 * The spec for a printer name: the user's own entry first (it may give a listed printer other sizes, e.g. a
 * different Voron), then the list, else the default sizes.
 */
export function printerSpec(name: string, custom: readonly PrinterSpec[] = []): PrinterSpec {
  const own = custom.find((p) => p.name === name);
  if (own) return { name, volume: [...own.volume], speed: own.speed, ...ratesOf(own) };
  const listed = CATALOG[name];
  return listed ? { name, volume: [...listed.volume], speed: listed.speed } : { name, volume: [...DEFAULT_VOLUME], speed: "fast" };
}

/** True when a printer has no sizes of its own and is not in the list, so it runs on the default sizes. */
export const isUndescribed = (name: string, custom: readonly PrinterSpec[]) => !CATALOG[name] && !custom.some((p) => p.name === name);

/** A listed printer back at its listed sizes, with what the user entered about its costs; undefined when nothing of that is left to keep. */
export function listedSizes(p: PrinterSpec): PrinterSpec | undefined {
  const rates = ratesOf(p);
  return Object.keys(rates).length ? { ...printerSpec(p.name), ...rates } : undefined;
}

/** Checks a printer entry from the user, an API call or a backup. */
export function normalizePrinter(input: unknown): CustomPrinter {
  const p = input as Partial<CustomPrinter> | null;
  if (!p || typeof p !== "object" || typeof p.name !== "string") throw new InputError("printer: name required");
  const name = cleanPrinterName(p.name);
  if (!name) throw new InputError("printer: name empty");
  if (!Array.isArray(p.volume) || p.volume.length !== 3) throw new InputError("printer: volume needs width, depth and height");
  const volume = p.volume.map((v) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < MIN_SIZE || v > MAX_SIZE) throw new InputError(`printer: sizes must be ${MIN_SIZE}–${MAX_SIZE} mm`);
    return Math.round(v * 10) / 10;
  }) as [number, number, number];
  const speed = (PRINTER_SPEEDS as readonly string[]).includes(p.speed as string) ? (p.speed as PrinterSpeed) : "fast";
  const rates: PrinterRates = {};
  for (const k of RATE_KEYS) {
    const v: unknown = p[k];
    if (v === undefined || v === null) continue;
    const [label, min, max, digits] = RATES[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new InputError(`printer: ${label} must be ${min}–${max}`);
    rates[k] = Number(v.toFixed(digits));
  }
  return { name, volume, speed, ...rates, updatedAt: typeof p.updatedAt === "string" && !Number.isNaN(Date.parse(p.updatedAt)) ? p.updatedAt : new Date().toISOString() };
}

/** Which limits a part exceeds in the build volume (as placed, not turned); empty when it fits. */
export function oversize(size: readonly number[], volume: readonly number[]): ("footprint" | "height")[] {
  const out: ("footprint" | "height")[] = [];
  if (size[0]! > volume[0]! || size[1]! > volume[1]!) out.push("footprint");
  if (size[2]! > volume[2]!) out.push("height");
  return out;
}

/** Factor on the print time of a fast printer. */
export const SPEED_FACTOR: Record<PrinterSpeed, number> = { fast: 1, normal: 1.7, slow: 2.6 };

