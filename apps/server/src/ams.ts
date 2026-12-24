/**
 * The filament loaded in a Bambu Lab printer, read from Home Assistant (add-on only). With
 * `homeassistant_api: true` in the add-on's config.yaml, Home Assistant gives the add-on SUPERVISOR_TOKEN and
 * its API at http://supervisor/core/api. The Bambu Lab integration (ha-bambulab) has a sensor per AMS slot and
 * one for the external spool, with the attributes `active`, `type`, `name` and `color`; their entity names differ
 * between versions and languages, so the slots are found by those attributes.
 */
import { materialOfFilament, type Material } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import { homeAssistant } from "./homeassistant.js";

export interface HaState {
  entity_id: string;
  state?: string;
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
  /** Profile material for the type; undefined for types without a profile. */
  material?: Material;
}

const isSlot = (s: HaState) =>
  s.entity_id.startsWith("sensor.") && typeof s.attributes?.type === "string" && typeof s.attributes?.active === "boolean";

/** The active slot's filament, if a slot is active. */
export function activeFilament(states: HaState[]): ActiveFilament | undefined {
  // Other integrations may have sensors with these attributes too: a slot with a known filament type comes first.
  const active = states.filter((s) => isSlot(s) && s.attributes!.active === true);
  const slot = active.find((s) => materialOfFilament(String(s.attributes!.type).trim())) ?? active[0];
  if (!slot) return undefined;
  const a = slot.attributes!;
  const type = String(a.type).trim();
  const color = typeof a.color === "string" && /^#?[0-9a-f]{6}/i.test(a.color) ? `#${a.color.replace(/^#/, "").slice(0, 6)}` : undefined;
  const material = materialOfFilament(type);
  return {
    entity: slot.entity_id,
    label: typeof a.friendly_name === "string" ? a.friendly_name : slot.entity_id,
    type,
    ...(typeof a.name === "string" && a.name.trim() ? { name: a.name.trim() } : {}),
    ...(color ? { color } : {}),
    ...(material ? { material } : {}),
  };
}

export type FilamentAnswer =
  | { available: false; reason: "not_addon" | "no_api" | "error" }
  | { available: true; slots: number; active: ActiveFilament | null };

const CACHE_MS = 15_000;

export async function readFilament(env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch): Promise<FilamentAnswer> {
  if (!homeAssistant(env)) return { available: false, reason: "not_addon" };
  const token = env.SUPERVISOR_TOKEN;
  if (!token) return { available: false, reason: "no_api" };
  try {
    const res = await fetchFn("http://supervisor/core/api/states", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { available: false, reason: "error" };
    const states = (await res.json()) as HaState[];
    if (!Array.isArray(states)) return { available: false, reason: "error" };
    return { available: true, slots: states.filter(isSlot).length, active: activeFilament(states) ?? null };
  } catch {
    return { available: false, reason: "error" };
  }
}

export async function registerAmsRoutes(app: FastifyInstance, opts: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch } = {}) {
  let cached: { at: number; answer: FilamentAnswer } | undefined;
  app.get("/api/filament", async () => {
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.answer;
    const answer = await readFilament(opts.env ?? process.env, opts.fetch ?? fetch);
    cached = { at: Date.now(), answer };
    return answer;
  });
}
