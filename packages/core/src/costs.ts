/**
 * What printing costs the user: spool prices per material, electricity and wear. Kept in the library (server or
 * browser) and in backups; the printer's power belongs to the printer (`PrinterSpec.watts`).
 */
import { DEFAULT_WATTS, type CostRates } from "./filament.js";
import { InputError } from "./library.js";
import { MATERIALS, type Material } from "./profile.js";

export interface CostSettings {
  currency: string;
  /** Spool price per kg, per material. */
  perKg: Partial<Record<Material, number>>;
  /** Electricity price per kWh. */
  perKwh?: number;
  /** What the printer cost; spread over `lifeHours` as wear. */
  printerPrice?: number;
  /** How many print hours the printer lasts; DEFAULT_LIFE_HOURS when not given. */
  lifeHours?: number;
  /** Nozzles, build plates, belts … per print hour. */
  upkeepPerHour?: number;
  /** Set when saved; absent while the user never saved any. */
  updatedAt?: string;
}

export const DEFAULT_CURRENCY = "€";
/** A common guess for a hobby printer's life in print hours. */
export const DEFAULT_LIFE_HOURS = 5000;
export const MAX_CURRENCY = 4;

const LIMITS = { perKg: 1000, perKwh: 10, printerPrice: 100_000, lifeHours: 100_000, upkeepPerHour: 100 } as const;
const OPTIONAL = ["perKwh", "printerPrice", "lifeHours", "upkeepPerHour"] as const;

export const emptyCosts = (): CostSettings => ({ currency: DEFAULT_CURRENCY, perKg: {} });

function amount(key: string, v: unknown, max: number, min = 0): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new InputError(`costs: ${key} must be ${min}–${max}`);
  return v;
}

/** Checks cost settings from the user, an API call or a backup; unknown fields are dropped. */
export function normalizeCosts(input: unknown): CostSettings {
  const c = input as Partial<Record<keyof CostSettings, unknown>> | null;
  if (!c || typeof c !== "object") throw new InputError("costs: object required");
  const currency = typeof c.currency === "string" ? c.currency.trim().slice(0, MAX_CURRENCY) : DEFAULT_CURRENCY;
  const out: CostSettings = { currency, perKg: {} };
  if (c.perKg !== undefined && (typeof c.perKg !== "object" || c.perKg === null)) throw new InputError("costs: perKg must be an object");
  for (const m of MATERIALS) {
    const p = amount(`price for ${m}`, (c.perKg as Record<string, unknown> | undefined)?.[m], LIMITS.perKg);
    if (p !== undefined) out.perKg[m] = p;
  }
  for (const k of OPTIONAL) {
    const v = amount(k, c[k], LIMITS[k], k === "lifeHours" ? 1 : 0);
    if (v !== undefined) out[k] = v;
  }
  if (typeof c.updatedAt === "string" && !Number.isNaN(Date.parse(c.updatedAt))) out.updatedAt = c.updatedAt;
  return out;
}

/** Wear per print hour: the printer's price over its life plus upkeep; undefined when neither is set. */
export function wearPerHour(c: CostSettings): number | undefined {
  if (c.printerPrice === undefined && c.upkeepPerHour === undefined) return undefined;
  return (c.printerPrice ?? 0) / (c.lifeHours ?? DEFAULT_LIFE_HOURS) + (c.upkeepPerHour ?? 0);
}

/** The rates for a print in `material` on a printer drawing `watts`, for `printCost`; an own material may have its own price. */
export function costRates(c: CostSettings, material: Material, watts = DEFAULT_WATTS, ownPrice?: number): CostRates {
  const rates: CostRates = { watts };
  const perKg = ownPrice ?? c.perKg[material];
  if (perKg !== undefined) rates.perKg = perKg;
  if (c.perKwh !== undefined) rates.perKwh = c.perKwh;
  const wear = wearPerHour(c);
  if (wear !== undefined) rates.perHour = wear;
  return rates;
}

/** True while nothing that costs money is entered, so the app offers to set costs up. */
export const hasNoCosts = (c: CostSettings) => Object.keys(c.perKg).length === 0 && OPTIONAL.every((k) => k === "lifeHours" || c[k] === undefined);
