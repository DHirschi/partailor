/**
 * The filament loaded in a Bambu Lab printer, read from Home Assistant (add-on only). With
 * `homeassistant_api: true` in the add-on's config.yaml, Home Assistant gives the add-on SUPERVISOR_TOKEN and
 * its API at http://supervisor/core/api. The Bambu Lab integration (ha-bambulab) has a sensor per AMS slot and
 * one for the external spool, with the attributes `active`, `type`, `name` and `color`; their entity names differ
 * between versions and languages, so the slots are found by those attributes.
 *
 * With several printers the slot has to come from the right one. The attributes do not name the printer, but Home
 * Assistant's device registry does: a slot belongs to an AMS, and the AMS to its printer ("via device"), whose model
 * is "P2S", "X1C", …. The states API leaves devices out, so a template (/api/template, read-only) asks for them.
 *
 * The printer's print status comes along: Partailor asks how a print fitted when it is really done.
 */
import { cleanPrinterName, filamentLabel, findOwnMaterial, isListedPrinter, MATERIALS, MAX_PRINTER_NAME, materialForFilament, materialKey, samePrinter, sameMaterialName, type Material, type MaterialChoice, type OwnMaterial } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import { homeAssistant } from "./homeassistant.js";
import { readSettings, writeSettings } from "./settings.js";

export interface HaState {
  entity_id: string;
  state?: string;
  /** When the state last changed (ISO). */
  last_changed?: string;
  attributes?: Record<string, unknown>;
}

export interface ActiveFilament {
  entity: string;
  /** The slot as Home Assistant names it, e.g. "P2S AMS 1 Tray 2". */
  label: string;
  type: string;
  /** Filament name, e.g. "Bambu PETG Basic". */
  name?: string;
  /** #rrggbb */
  color?: string;
  /** The material to use; undefined for types without a profile that the user chose none for. */
  material?: Material;
  /** Set when it is one of the user's own, which behaves like `material`. */
  ownMaterial?: string;
  /** The user chose the material for this filament. */
  remembered?: true;
}

const remembered = () => new Map(Object.entries(readSettings().amsFilaments ?? {}));
const saveRemembered = (map: Map<string, { filament: string; material: string }>) => writeSettings({ ...readSettings(), amsFilaments: Object.fromEntries(map) });
/** Room for every spool somebody may own; the oldest go first. */
const MAX_REMEMBERED = 200;

const isSlot = (s: HaState) =>
  s.entity_id.startsWith("sensor.") && typeof s.attributes?.type === "string" && typeof s.attributes?.active === "boolean";

/**
 * The print status of a Bambu Lab printer: a sensor that lists its possible states, "running" and "finish" among them.
 * Found by those, as the entity's name depends on the language.
 */
const isPrintStatus = (s: HaState) => {
  const options = s.attributes?.options;
  if (!s.entity_id.startsWith("sensor.") || !Array.isArray(options)) return false;
  const known = options.map((o) => String(o).toLowerCase());
  return known.includes("running") && known.includes("finish");
};

/** What a printer is doing, as far as it says when to ask about a print. */
export interface PrintState {
  state: "printing" | "finished";
  /** Since when (ISO). Home Assistant starts anew when it restarts. */
  since: string;
}

export function printState(states: HaState[]): PrintState | undefined {
  // Several can only be there when the printers are not told apart: then none of them says anything.
  if (states.length !== 1) return undefined;
  const { state, last_changed } = states[0]!;
  if (!last_changed || Number.isNaN(Date.parse(last_changed))) return undefined;
  const now = state?.toLowerCase();
  if (now === "finish") return { state: "finished", since: last_changed };
  return now === "running" || now === "pause" || now === "prepare" ? { state: "printing", since: last_changed } : undefined;
}

/** The active slot's filament, if a slot is active. */
export function activeFilament(states: HaState[], own: readonly OwnMaterial[] = []): ActiveFilament | undefined {
  const chosen = remembered();
  const active = states
    .filter((s) => isSlot(s) && s.attributes!.active === true)
    .map((slot) => {
      const { type, name } = slot.attributes!;
      const filament = { type: String(type).trim(), ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}) };
      const choice = chosen.get(materialKey(filamentLabel(filament)))?.material;
      const known = choice !== undefined && ((MATERIALS as readonly string[]).includes(choice) || !!findOwnMaterial(own, choice));
      return { slot, filament, material: materialForFilament(filament, own, choice), known };
    });
  // Other integrations may have sensors with these attributes too: a slot with a known filament comes first.
  const found = active.find((s) => s.material) ?? active[0];
  if (!found) return undefined;
  const { slot, filament, material, known } = found;
  const a = slot.attributes!;
  const color = typeof a.color === "string" && /^#?[0-9a-f]{6}/i.test(a.color) ? `#${a.color.replace(/^#/, "").slice(0, 6)}` : undefined;
  return {
    entity: slot.entity_id,
    label: typeof a.friendly_name === "string" ? a.friendly_name : slot.entity_id,
    ...filament,
    ...(color ? { color } : {}),
    ...material,
    ...(known ? { remembered: true as const } : {}),
  };
}

/** A Bambu Lab printer in Home Assistant. */
export interface HaPrinter {
  /** Its device id. */
  id: string;
  name: string;
  /** "P2S", "X1C", "A1MINI", … */
  model: string;
  /** The entity ids of its slots. */
  entities: string[];
  /** The entity id of its print status. */
  status?: string;
}

/** One row per slot: the printer it belongs to. The external spool and the AMS hang off the printer. */
const DEVICES_TEMPLATE = `{% set ns = namespace(out=[]) %}{% for e in ids %}{% set own = device_id(e) %}{% if own %}{% set p = device_attr(own, 'via_device_id') or own %}{% set ns.out = ns.out + [{'entity': e, 'id': p, 'name': device_attr(p, 'name_by_user') or device_attr(p, 'name'), 'model': device_attr(p, 'model'), 'maker': device_attr(p, 'manufacturer')}] %}{% endif %}{% endfor %}{{ ns.out | to_json }}`;

/** "P2S_01P00A123456789", the integration's own name, as "P2S (…6789)"; names given by the user stay. */
const shortName = (name: string) => name.replace(/^([A-Z0-9]+)_[A-Z0-9]{8,}([A-Z0-9]{4})$/, "$1 (…$2)");

function printersOf(rows: unknown, statuses: ReadonlySet<string>): HaPrinter[] {
  const printers = new Map<string, HaPrinter>();
  for (const row of Array.isArray(rows) ? rows : []) {
    const { entity, id, name, model, maker } = (row ?? {}) as Record<string, unknown>;
    if (typeof entity !== "string" || typeof id !== "string" || !/bambu/i.test(String(maker))) continue;
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    const printer = printers.get(id) ?? { id, name: shortName(text(name) || text(model) || id), model: text(model), entities: [] };
    if (statuses.has(entity)) printer.status = entity;
    else printer.entities.push(entity);
    printers.set(id, printer);
  }
  return [...printers.values()];
}

/** Model names as the integration writes them (its `Printers` list, December 2026). */
const MODELS = ["A1", "A1MINI", "A2L", "P1P", "P1S", "P2S", "P3C", "H2C", "H3C", "H2D", "H2DPRO", "H2S", "X2D", "X1E", "X1C", "X1"];

/** The Bambu Lab model a printer name speaks of, in the integration's spelling. */
function modelIn(name: string, more: string[]): string | undefined {
  const words = name
    .toUpperCase()
    .replace(/\bX1[\s-]*CARBON\b/, "X1C")
    .replace(/\bA1[\s-]*MINI\b/, "A1MINI")
    .replace(/\bH2D[\s-]*PRO\b/, "H2DPRO")
    .split(/[^A-Z0-9]+/);
  return words.find((w) => w && (MODELS.includes(w) || more.includes(w)));
}

/** The choice "no AMS for this printer". */
export const NO_AMS = "none";

/** Why no printer in Home Assistant belongs to the profile's: none fits, several do, or the user switched it off. */
export type NoMatch = "none" | "several" | "off";

/** The printer in Home Assistant that belongs to the profile's printer: the user's choice, else by name and model. */
export function matchPrinter(printer: string, found: HaPrinter[], choice?: string): { id: string; why?: undefined } | { id?: undefined; why: NoMatch } {
  if (choice === NO_AMS) return { why: "off" };
  const chosen = found.find((p) => p.id === choice);
  if (chosen) return { id: chosen.id };
  const named = found.filter((p) => samePrinter(p.name, printer));
  if (named.length === 1) return { id: named[0]!.id };
  const model = modelIn(printer, found.map((p) => p.model.toUpperCase()));
  if (model) {
    const same = found.filter((p) => p.model.toUpperCase() === model);
    return same.length === 1 ? { id: same[0]!.id } : { why: same.length ? "several" : "none" };
  }
  // A name of the user's own that says no model: with a single printer there is no doubt.
  return found.length === 1 && !isListedPrinter(printer) ? { id: found[0]!.id } : { why: "none" };
}

/** What Home Assistant says: the slots, and the printers they belong to (empty when it does not tell). */
export type AmsReading = { available: false; reason: "not_addon" | "no_api" | "error" } | { available: true; slots: HaState[]; printers: HaPrinter[]; statuses: HaState[] };

export async function readAms(env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch): Promise<AmsReading> {
  if (!homeAssistant(env)) return { available: false, reason: "not_addon" };
  const token = env.SUPERVISOR_TOKEN;
  if (!token) return { available: false, reason: "no_api" };
  const headers = { Authorization: `Bearer ${token}` };
  let slots: HaState[];
  let statuses: HaState[];
  try {
    const res = await fetchFn("http://supervisor/core/api/states", { headers, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { available: false, reason: "error" };
    const states = (await res.json()) as HaState[];
    if (!Array.isArray(states)) return { available: false, reason: "error" };
    slots = states.filter(isSlot);
    statuses = states.filter(isPrintStatus);
  } catch {
    return { available: false, reason: "error" };
  }
  if (!slots.length) return { available: true, slots, printers: [], statuses };
  let printers: HaPrinter[] = [];
  try {
    const res = await fetchFn("http://supervisor/core/api/template", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ template: DEVICES_TEMPLATE, variables: { ids: [...slots, ...statuses].map((s) => s.entity_id) } }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) printers = printersOf(await res.json(), new Set(statuses.map((s) => s.entity_id))).filter((p) => p.entities.length > 0);
  } catch {
    // Without the printers it still works for one of them, see filamentFor.
  }
  return { available: true, slots, printers, statuses };
}

export type FilamentAnswer =
  | { available: false; reason: "not_addon" | "no_api" | "error" }
  | {
      available: true;
      slots: number;
      active: ActiveFilament | null;
      /** The printers to choose from. */
      printers: { id: string; name: string }[];
      /** The one in use for the profile's printer, or why there is none. */
      match: string | null;
      why?: NoMatch;
      /** What the user chose: a printer's id, "none", or null for automatic. */
      choice: string | null;
      /** The materials the user chose for filaments, whichever printer they are in. */
      filaments: { filament: string; material: string }[];
      /** What that printer is doing, when Home Assistant says so. */
      print?: PrintState;
    };

const keyOf = (printer: string) => cleanPrinterName(printer).toLowerCase();
const choices = () => new Map(Object.entries(readSettings().amsPrinters ?? {}));
const saveChoices = (map: Map<string, string>) => writeSettings({ ...readSettings(), amsPrinters: Object.fromEntries(map) });

/** The active filament of the profile's printer; without a printer (or when Home Assistant names none), of any. */
export function filamentFor(ams: AmsReading, printer?: string, own: readonly OwnMaterial[] = []): FilamentAnswer {
  if (!ams.available) return ams;
  const choice = (printer !== undefined && choices().get(keyOf(printer))) || null;
  const base = { available: true as const, slots: ams.printers.length ? ams.printers.reduce((n, p) => n + p.entities.length, 0) : ams.slots.length, printers: ams.printers.map(({ id, name }) => ({ id, name })), choice, filaments: [...remembered().values()] };
  if (choice === NO_AMS) return { ...base, match: null, why: "off", active: null };
  const doing = (states: HaState[]) => {
    const print = printState(states);
    return print ? { print } : {};
  };
  if (printer === undefined || !ams.printers.length) return { ...base, match: null, active: activeFilament(ams.slots, own) ?? null, ...doing(ams.statuses) };
  const { id, why } = matchPrinter(printer, ams.printers, choice ?? undefined);
  if (!id) return { ...base, match: null, why: why!, active: null };
  const { entities, status } = ams.printers.find((p) => p.id === id)!;
  const mine = new Set(entities);
  return { ...base, match: id, active: activeFilament(ams.slots.filter((s) => mine.has(s.entity_id)), own) ?? null, ...doing(ams.statuses.filter((s) => s.entity_id === status)) };
}

/** Keeps the choice when a printer gets another name. */
export function moveAmsPrinter(from: string, to: string): void {
  const map = choices();
  const choice = map.get(keyOf(from));
  if (choice === undefined || keyOf(from) === keyOf(to)) return;
  map.delete(keyOf(from));
  saveChoices(map.set(keyOf(to), choice));
}

/** Remembers the material for a filament; null forgets it. */
export function rememberFilament(filament: string, material: string | null): void {
  const map = remembered();
  map.delete(materialKey(filament));
  if (material !== null) map.set(materialKey(filament), { filament: filament.trim(), material });
  saveRemembered(new Map([...map].slice(-MAX_REMEMBERED)));
}

/** Keeps the choices when an own material gets another name. */
export function renameRemembered(from: string, to: string): void {
  const map = remembered();
  if (![...map.values()].some((f) => sameMaterialName(f.material, from))) return;
  saveRemembered(new Map([...map].map(([k, f]) => [k, sameMaterialName(f.material, from) ? { ...f, material: to } : f])));
}

/** What to print with, as Home Assistant tells it. */
export function amsMaterial(ams: AmsReading, printer: string | undefined, own: readonly OwnMaterial[]): MaterialChoice | undefined {
  const answer = filamentFor(ams, printer, own);
  const active = answer.available ? answer.active : null;
  return active?.material ? { material: active.material, ...(active.ownMaterial === undefined ? {} : { ownMaterial: active.ownMaterial }) } : undefined;
}

const CACHE_MS = 15_000;

export async function registerAmsRoutes(app: FastifyInstance, opts: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; ownMaterials?: () => OwnMaterial[] } = {}) {
  const own = () => opts.ownMaterials?.() ?? [];
  let cached: { at: number; reading: AmsReading } | undefined;
  const reading = async () => {
    if (!cached || Date.now() - cached.at >= CACHE_MS) {
      const read = await readAms(opts.env ?? process.env, opts.fetch ?? fetch);
      cached = { at: Date.now(), reading: read };
    }
    return cached.reading;
  };
  app.get<{ Querystring: { printer?: unknown } }>("/api/filament", async (req) => {
    const { printer } = req.query;
    return filamentFor(await reading(), typeof printer === "string" && printer.trim() ? printer : undefined, own());
  });
  // `device`: the printer in Home Assistant for the profile's printer, "none", or null for automatic.
  // `previous` instead: the printer was renamed. `filament` instead: `material` is the one for it, null for automatic.
  // `previousMaterial` instead: an own material was renamed to `material`.
  app.put<{ Body: { printer?: unknown; device?: unknown; previous?: unknown; filament?: unknown; material?: unknown; previousMaterial?: unknown } }>("/api/filament", async (req, reply) => {
    const { printer, device, previous, filament, material, previousMaterial } = req.body ?? {};
    const isName = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 2 * MAX_PRINTER_NAME;
    if (!isName(printer)) return reply.code(400).send({ error: "invalid_printer" });
    const usable = typeof material === "string" && ((MATERIALS as readonly string[]).includes(material) || !!findOwnMaterial(own(), material));
    if (filament !== undefined || previousMaterial !== undefined) {
      if (!usable && !(material === null && filament !== undefined)) return reply.code(400).send({ error: "invalid_material" });
      if (typeof previousMaterial === "string") renameRemembered(previousMaterial, material as string);
      else if (typeof filament === "string" && filament.trim() && filament.length <= 100) rememberFilament(filament, material as string | null);
      else return reply.code(400).send({ error: "invalid_filament" });
    } else if (isName(previous)) moveAmsPrinter(previous, printer);
    else {
      if (device !== null && !(typeof device === "string" && device && device.length <= 100)) return reply.code(400).send({ error: "invalid_device" });
      const map = choices();
      if (device === null) map.delete(keyOf(printer));
      else map.set(keyOf(printer), device);
      saveChoices(map);
    }
    return filamentFor(await reading(), printer, own());
  });
}
