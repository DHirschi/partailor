/**
 * The user's own materials, such as "PETG-CF" or a brand's "PLA Matt": a name and the built-in material it behaves
 * like. That one gives the starting values, the strength of snap hooks, the density and the price until the user
 * enters or calibrates something else; the profile is the own material's alone.
 */
import { InputError } from "./library.js";
import { MATERIALS, sameMaterialName, type FitProfile, type Material } from "./profile.js";

export interface OwnMaterial {
  name: string;
  /** The built-in material it behaves like. */
  base: Material;
  /** g/cm³; the base material's when not given. */
  density?: number;
  /** Spool price per kg; the base material's when not given. */
  pricePerKg?: number;
  updatedAt?: string;
}

export const MAX_MATERIAL_NAME = 40;
export const MIN_DENSITY = 0.3;
export const MAX_DENSITY = 10;
export const MAX_PRICE_PER_KG = 1000;

/** Own materials are stored under this key, so a name exists once whatever its capitals. */
export const materialKey = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

/** Cleans the name of an own material. Empty, too long and built-in names are an InputError. */
export function checkMaterialName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (!name || name.length > MAX_MATERIAL_NAME) throw new InputError(`material: name must be 1–${MAX_MATERIAL_NAME} characters`);
  if (MATERIALS.some((m) => sameMaterialName(m, name))) throw new InputError(`material: ${name} is a built-in material`);
  return name;
}

function amount(key: string, v: unknown, min: number, max: number): number | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new InputError(`material: ${key} must be ${min}–${max}`);
  return v;
}

/** Checks an own material from the user, an API call or a backup; unknown fields are dropped. */
export function normalizeOwnMaterial(input: unknown): OwnMaterial {
  const m = input as Partial<OwnMaterial> | null;
  if (!m || typeof m !== "object") throw new InputError("material: object required");
  const name = checkMaterialName(m.name);
  if (!(MATERIALS as readonly unknown[]).includes(m.base)) throw new InputError(`material: it must behave like one of ${MATERIALS.join(", ")}`);
  const density = amount("density", m.density, MIN_DENSITY, MAX_DENSITY);
  const pricePerKg = amount("price", m.pricePerKg, 0, MAX_PRICE_PER_KG);
  const updatedAt = typeof m.updatedAt === "string" && !Number.isNaN(Date.parse(m.updatedAt)) ? m.updatedAt : new Date().toISOString();
  return { name, base: m.base!, ...(density !== undefined && { density }), ...(pricePerKg !== undefined && { pricePerKg }), updatedAt };
}

export function findOwnMaterial(list: readonly OwnMaterial[], name: string | undefined): OwnMaterial | undefined {
  return name === undefined ? undefined : list.find((m) => sameMaterialName(m.name, name));
}

/** What is printed with: a built-in material, or an own one together with the material it behaves like. */
export type MaterialChoice = Pick<FitProfile, "material" | "ownMaterial">;

/**
 * Today's material for what a part was made with: an own one may have a new name (its profile keeps the id) or
 * behave like another material now. One that is no longer in the list stays as it was.
 */
export function currentMaterial(made: FitProfile, profiles: readonly FitProfile[], list: readonly OwnMaterial[]): MaterialChoice {
  if (made.ownMaterial === undefined) return { material: made.material };
  const name = profiles.find((p) => p.id === made.id)?.ownMaterial ?? made.ownMaterial;
  const listed = findOwnMaterial(list, name);
  return listed ? { material: listed.base, ownMaterial: listed.name } : { material: made.material, ownMaterial: name };
}
