/**
 * MCP server (Model Context Protocol, Streamable HTTP, stateless JSON responses) at /mcp: AI assistants such as Claude
 * Code, Claude Desktop or Cursor design with the user's calibrated fit profile, using their own subscription.
 *
 * Off by default. Switched on in ⚙︎, it needs a bearer token on every request, even without an app password; from
 * outside the home network it also needs an app password (like every other change). The tools read profiles and
 * templates, render, and save parts as new parts or new versions; nothing is ever deleted or overwritten. Listing and
 * opening the parts in the library needs a switch of its own, as what an assistant reads goes to its provider.
 */
import {
  cleanPrinterName,
  currentMaterial,
  DEFAULT_PRINTER,
  findOwnMaterial,
  findProfile,
  materialName,
  sameMaterialName,
  MATERIALS,
  PRINTERS,
  TRACE_DEFINES,
  isFitEcho,
  mateFits,
  parseCustomizer,
  parseFitEchoes,
  parseTranslations,
  profileId,
  profileName,
  startingProfileInfo,
  isNozzle,
  layersFor,
  minWall,
  nozzleOf,
  NOZZLES,
  samePrinter,
  usualNozzle,
  type Nozzle,
  libsPrompt,
  systemPrompt,
  toDefineArgs,
  toProfileScad,
  checkName,
  type FitProfile,
  type Material,
  type MaterialChoice,
  type Param,
  type ScadValue,
} from "@partailor/core";
import { PREVIEW_DESCRIPTION, renderPreview, renderThumbnail, toBase64 } from "@partailor/core/design";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { amsMaterial, readAms } from "./ams.js";
import { outsideWithoutPassword } from "./auth.js";
import type { Store } from "./library/store.js";
import { viaHttps } from "./security.js";
import { librarySource, renderScad, scadLibDir, type NodeRenderResult } from "./scad.js";
import { readSettings, writeSettings } from "./settings.js";
import { versionInfo } from "./system/update.js";

export const MCP_PATH = "/mcp";
/** Protocol versions this server speaks; the newest is answered when a client asks for an unknown one. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

// --- Settings -----------------------------------------------------------------------------------------------------

export interface McpState {
  enabled: boolean;
  token?: string;
  /** Whether assistants may read the library. */
  library?: boolean;
}

export function mcpState(): McpState {
  const s = readSettings();
  return { enabled: !!s.mcpEnabled && !!s.mcpToken, ...(s.mcpToken ? { token: s.mcpToken } : {}), library: s.mcpLibrary === true };
}

export function newToken(): string {
  return `ptl_${randomBytes(24).toString("base64url")}`;
}

/** Switches the server on or off; a new token on the first switch-on or when asked. */
export function updateMcp(change: { enabled?: boolean; regenerate?: boolean; library?: boolean }): McpState {
  const s = readSettings();
  const next = { ...s };
  if (change.enabled !== undefined) next.mcpEnabled = change.enabled;
  if (change.library !== undefined) next.mcpLibrary = change.library;
  if (change.regenerate || (next.mcpEnabled && !next.mcpToken)) next.mcpToken = newToken();
  writeSettings(next);
  return mcpState();
}

export function tokenMatches(header: string | undefined, token: string | undefined): boolean {
  if (!header || !token) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!m) return false;
  const a = Buffer.from(m[1]!);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// --- Templates ----------------------------------------------------------------------------------------------------

export interface TemplateInfo {
  id: string;
  title: string;
  description: string;
  code: string;
}

/** The templates next to partailor.scad (packages/scad-lib/templates, /app/scad/templates in the image). */
export function loadTemplates(dir = path.join(scadLibDir(), "templates")): TemplateInfo[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".scad")).sort();
  } catch {
    return [];
  }
  return files.map((f) => {
    const code = fs.readFileSync(path.join(dir, f), "utf8");
    // The comment at the top: its first sentence is the title, the rest the description.
    const lines = code.split(/\r?\n/);
    const end = lines.findIndex((l) => !l.startsWith("//"));
    const header = lines.slice(0, end < 0 ? undefined : end).map((l) => l.replace(/^\/\/\s?/, "")).filter((l) => !l.startsWith("@")).join(" ").replace(/^Partailor template:\s*/i, "").trim();
    const [first = ""] = header.split(/\.(?=\s+[A-Z]|$)/);
    const title = first || f.replace(/\.scad$/, "");
    const description = header.slice(first.length + 1).trim();
    return { id: f.replace(/\.scad$/, ""), title, description, code };
  });
}

// --- Profiles -----------------------------------------------------------------------------------------------------

const isMaterial = (m: unknown): m is Material => typeof m === "string" && (MATERIALS as readonly string[]).includes(m);

/** The printer of the newest calibration, else the default printer. */
export function defaultPrinter(profiles: FitProfile[]): string {
  const latest = (p: FitProfile) => Object.values(p.calibratedAt).filter(Boolean).sort().at(-1) ?? "";
  return [...profiles].sort((a, b) => latest(b).localeCompare(latest(a)))[0]?.printer ?? DEFAULT_PRINTER;
}

const words = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * The printer an assistant means: assistants shorten names ("P2S"), and a name that is not understood must not
 * quietly end in uncalibrated clearances. Exact names first, else the only known printer with all the words.
 */
export function resolvePrinter(store: Store, asked: string): string {
  const known = new Map([...store.listProfiles().map((p) => p.printer), ...store.listPrinters().map((p) => p.name), ...PRINTERS].reverse().map((name) => [cleanPrinterName(name).toLowerCase(), name]));
  const exact = known.get(cleanPrinterName(asked).toLowerCase());
  if (exact) return exact;
  // Other punctuation ("P2S #1" for "P2S 1"), as long as only one printer reads like that.
  const alike = [...known.values()].filter((name) => profileId(name, "PLA") === profileId(cleanPrinterName(asked), "PLA"));
  if (alike.length === 1) return alike[0]!;
  const wanted = words(asked);
  const matches = wanted.length ? [...known.values()].filter((name) => wanted.every((w) => words(name).includes(w))) : [];
  if (matches.length === 1) return matches[0]!;
  throw new ToolError(
    matches.length
      ? `printer "${asked}" could be ${matches.join(", ")}; use the full name`
      : `unknown printer "${asked}"; known: ${[...known.values()].sort().join(", ")}. Leave it out for the user's own printer; other printers are added in Partailor under Fits.`,
  );
}

export interface ProfileChoice {
  profile: FitProfile;
  source: string;
}

/** The profile a tool call uses: the saved one for printer and material, or the starting values. */
export async function chooseProfile(store: Store, args: { printer?: unknown; material?: unknown; nozzle?: unknown }, amsLoaded: (printer: string) => Promise<MaterialChoice | undefined>): Promise<ProfileChoice> {
  const saved = store.listProfiles();
  const printer = typeof args.printer === "string" && args.printer.trim() ? resolvePrinter(store, args.printer) : defaultPrinter(saved);
  const material = args.material === undefined ? ((await amsLoaded(printer)) ?? { material: "PLA" }) : askedMaterial(store, saved, args.material);
  return profileOf(saved, printer, material, askedNozzle(args.nozzle) ?? usualNozzle(saved, printer));
}

/** A built-in material, or an own one: from the user's list, or deleted there but still with a profile. */
function askedMaterial(store: Store, saved: FitProfile[], asked: unknown): MaterialChoice {
  if (isMaterial(asked)) return { material: asked };
  const list = store.listMaterials();
  const name = typeof asked === "string" ? asked : undefined;
  const own = findOwnMaterial(list, name);
  if (own) return { material: own.base, ownMaterial: own.name };
  const profile = name === undefined ? undefined : saved.find((p) => p.ownMaterial !== undefined && sameMaterialName(p.ownMaterial, name));
  if (profile) return { material: profile.material, ownMaterial: profile.ownMaterial! };
  throw new ToolError(`material must be one of ${[...MATERIALS, ...list.map((m) => m.name)].join(", ")}`);
}

function askedNozzle(asked: unknown): Nozzle | undefined {
  if (asked === undefined) return undefined;
  const n = asNumber(asked);
  if (!isNozzle(n)) throw new ToolError(`nozzle must be one of ${NOZZLES.join(", ")} (mm)`);
  return n;
}

function profileOf(saved: FitProfile[], printer: string, { material, ownMaterial }: MaterialChoice, nozzle: Nozzle): ProfileChoice {
  const own = findProfile(saved, printer, material, nozzle, ownMaterial);
  if (own) return { profile: own, source: own.calibratedAt.printed || own.calibratedAt.external ? "calibrated" : "saved, not calibrated" };
  const { profile, start } = startingProfileInfo(material, printer, saved, undefined, nozzle, ownMaterial);
  const source = start.kind === "own" ? `estimated from the calibrated ${start.fromNozzle ? `${start.fromNozzle} mm nozzle` : start.from} profile of this printer` : start.kind === "atlas" ? `tolerance atlas median (${start.atlas?.count} prints)` : "generic starting values";
  return { profile, source };
}

/** The profile for a new version: the part's own printer and material (as calibrated today) where none is asked for. */
function profileForVersion(ctx: McpContext, last: FitProfile, args: Record<string, unknown>): ProfileChoice {
  const saved = ctx.store.listProfiles();
  const lasts = currentMaterial(last, saved, ctx.store.listMaterials());
  const same = args.material === undefined || (typeof args.material === "string" && [materialName(lasts), materialName(last)].some((name) => sameMaterialName(name, args.material as string)));
  const material = same ? lasts : askedMaterial(ctx.store, saved, args.material);
  if (typeof args.printer === "string" && args.printer.trim()) {
    const printer = resolvePrinter(ctx.store, args.printer);
    return profileOf(saved, printer, material, askedNozzle(args.nozzle) ?? (samePrinter(printer, last.printer) ? nozzleOf(last) : usualNozzle(saved, printer)));
  }
  const nozzle = askedNozzle(args.nozzle) ?? nozzleOf(last);
  // A calibrated profile that is gone from the library lives on in the version.
  const calibrated = last.calibratedAt.printed || last.calibratedAt.external;
  if (calibrated && same && nozzle === nozzleOf(last) && !findProfile(saved, last.printer, material.material, nozzle, material.ownMaterial)) return { profile: last, source: "from the part's last version" };
  return profileOf(saved, last.printer, material, nozzle);
}

/** The material as the user calls it, and for an own one what it behaves like. */
const materialReport = (p: FitProfile) => ({ material: materialName(p), ...(p.ownMaterial === undefined ? {} : { behaves_like: p.material }) });

function profileSummary({ profile, source }: ProfileChoice) {
  return {
    name: profileName(profile),
    printer: profile.printer,
    ...materialReport(profile),
    nozzle_mm: nozzleOf(profile),
    ...(profile.nozzle ? { layer_heights_mm: layersFor(profile.nozzle), min_wall_mm: minWall(profile.nozzle) } : {}),
    source,
    calibrated: profile.calibratedAt,
    clearances_mm: { printed_into_printed: profile.printed, around_real_objects: profile.external, ...(profile.thread ? { printed_threads: profile.thread } : {}) },
    hole_compensation_mm: profile.holeComp,
    ...(profile.holes ? { calibrated_screw_holes_mm_added: profile.holes } : {}),
  };
}

// --- Tools --------------------------------------------------------------------------------------------------------

export class ToolError extends Error {}

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

const PROFILE_ARGS = {
  printer: { type: "string", description: "Printer name as in Partailor, e.g. \"Bambu Lab P2S\". Default: the printer calibrated last." },
  material: { type: "string", description: `${MATERIALS.join(", ")}, or the name of one of the user's own materials (listed by get_fit_profile). Default: the filament loaded in that printer's AMS (Home Assistant add-on), else PLA.` },
  nozzle: { type: "number", enum: [...NOZZLES], description: "Nozzle diameter in mm. Default: 0.4, or the only one the printer has profiles for; for a new version, the part's own." },
};

/** Clients can run tools that change nothing without asking each time. */
const READ_ONLY = { annotations: { readOnlyHint: true } };

export const TOOLS = [
  {
    name: "get_fit_profile",
    ...READ_ONLY,
    description:
      "The user's calibrated fit profile for a printer and material: clearances (mm, on the diameter) for loose, slide and press fits, between printed parts and around real objects, plus printed threads and screw holes. Use it to understand which clearances the parts will get; never hard-code clearances yourself.",
    inputSchema: { type: "object", properties: { ...PROFILE_ARGS } },
  },
  {
    name: "design_guide",
    ...READ_ONLY,
    description:
      "How to write OpenSCAD parts for Partailor: the fit library (fit_hole, fit_peg, fit_pocket, screw_hole, nut_trap, snap_hook, …), Customizer parameters and conventions, with the library source. Read it before writing code for render_code.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_templates",
    ...READ_ONLY,
    description:
      "Ready-made parametric parts (pipe clamp, boxes, hooks, …) with the names of their parameters. Prefer a template when it matches: call this again with its id for the parameters' meaning, defaults, choices and ranges, then render it with render_template.",
    inputSchema: { type: "object", properties: { template: { type: "string", description: "Template id: only this one, with all details of its parameters." } } },
  },
  {
    name: "render_template",
    ...READ_ONLY,
    description: "Renders a template with parameter values and the user's fit profile. Returns size, errors, the fits used with their clearances, the code, and an eight-view preview image.",
    inputSchema: {
      type: "object",
      properties: {
        template: { type: "string", description: "Template id from list_templates." },
        values: { type: "object", description: "Parameter values by name; omitted ones keep their defaults.", additionalProperties: true },
        ...PROFILE_ARGS,
      },
      required: ["template"],
    },
  },
  {
    name: "render_code",
    ...READ_ONLY,
    description:
      "Renders OpenSCAD code (starting with include <partailor.scad>) with the user's fit profile. Returns size, errors and warnings, the fits used with their clearances, the parameters, and an eight-view preview image.",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "The whole OpenSCAD file." },
        values: { type: "object", description: "Customizer parameter values by name; omitted ones keep the defaults in the code.", additionalProperties: true },
        ...PROFILE_ARGS,
      },
      required: ["code"],
    },
  },
  {
    name: "list_parts",
    ...READ_ONLY,
    description: "The parts in the user's Partailor library, last changed first: names, tags, material, number of versions and the last print rating. Works when the user allowed reading the library.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Only parts with this in their name or a tag." },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Default 50." },
      },
    },
  },
  {
    name: "get_part",
    ...READ_ONLY,
    description:
      "Opens a part from the user's library to work on it: code, parameter values, printer, material, the version history with the user's print ratings (tight, loose, fits, with notes), and a render with an eight-view preview. Continue with render_code, giving the same printer and material, and save with save_part and its part_id. Works when the user allowed reading the library.",
    inputSchema: {
      type: "object",
      properties: {
        part_id: { type: "string", description: "From list_parts or save_part." },
        version: { type: "integer", minimum: 1, description: "Default: the latest." },
      },
      required: ["part_id"],
    },
  },
  {
    name: "save_part",
    annotations: { readOnlyHint: false, destructiveHint: false },
    description:
      "Saves code as a part in the user's Partailor library (a new part, or a new version of part_id), with the fit profile it was made with, so the user can open, adjust, print and rate it in Partailor. A new version keeps the part's printer and material unless others are given. Never overwrites or deletes anything.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Part name for a new part." },
        part_id: { type: "string", description: "Adds a new version to this part instead of creating one." },
        code: { type: "string" },
        values: { type: "object", additionalProperties: true },
        note: { type: "string", description: "Short note for the version." },
        ...PROFILE_ARGS,
      },
      required: ["code"],
    },
  },
] as const;

export interface McpContext {
  store: Store;
  render?: typeof renderScad;
  /** Aborted when the client hangs up: its render then makes way for others. */
  signal?: AbortSignal;
  templates?: () => TemplateInfo[];
  amsMaterial?: (printer: string) => Promise<MaterialChoice | undefined>;
  /** Partailor's own address, for links back to the app. */
  appUrl?: string;
}

/** What a value may be, for the assistant: choices of a dropdown, usual range of a number. */
function paramInfo(p: Param) {
  return {
    ...(p.type === "enum" ? { options: p.options.map((o) => (String(o.value) === o.label ? o.value : { value: o.value, label: o.label })) } : {}),
    ...("min" in p && p.min !== undefined ? { min: p.min } : {}),
    ...("max" in p && p.max !== undefined ? { max: p.max } : {}),
    ...("step" in p && p.step !== undefined ? { step: p.step } : {}),
    ...("maxLength" in p && p.maxLength !== undefined ? { max_length: p.maxLength } : {}),
  };
}

const asNumber = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

/** A value as the parameter's type needs it, else a ToolError that says what fits. */
function typedValue(p: Param, v: unknown): ScadValue {
  switch (p.type) {
    case "number": {
      const n = asNumber(v);
      if (n === undefined) throw new ToolError(`${p.name} must be a number`);
      return n;
    }
    case "boolean":
      if (typeof v === "boolean") return v;
      if (v === "true" || v === "false") return v === "true";
      throw new ToolError(`${p.name} must be true or false`);
    case "string":
      if (typeof v !== "string" && typeof v !== "number") throw new ToolError(`${p.name} must be a text`);
      return String(v);
    case "vector": {
      const list = Array.isArray(v) ? v.map(asNumber) : [];
      if (list.length !== p.default.length || list.includes(undefined)) throw new ToolError(`${p.name} must be a list of ${p.default.length} numbers`);
      return list as number[];
    }
    case "enum": {
      const option = p.options.find((o) => o.value === v) ?? p.options.find((o) => String(o.value) === String(v));
      if (!option) throw new ToolError(`${p.name} must be one of ${p.options.map((o) => JSON.stringify(o.value)).join(", ")}`);
      return option.value;
    }
  }
}

/** The values in the types the parameters need, and notes on numbers outside their usual range. */
export function cleanValues(params: Param[], input: unknown): { values: Record<string, ScadValue>; notes: string[] } {
  const values: Record<string, ScadValue> = {};
  const notes: string[] = [];
  if (input === undefined || input === null) return { values, notes };
  if (typeof input !== "object" || Array.isArray(input)) throw new ToolError("values must be an object of parameter values");
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const p = params.find((x) => x.name === k);
    if (!p) throw new ToolError(`unknown parameter ${k}; known: ${params.map((x) => x.name).join(", ")}`);
    const value = typedValue(p, v);
    values[k] = value;
    if (p.type !== "number" && p.type !== "vector") continue;
    const { min = -Infinity, max = Infinity } = p;
    // The range is what the slider offers: other values may work, but often do not make a sound part.
    if ([value].flat().some((n) => (n as number) < min || (n as number) > max)) notes.push(`${k} = ${JSON.stringify(value)} is outside its usual range${p.min !== undefined ? ` from ${p.min}` : ""}${p.max !== undefined ? ` to ${p.max}` : ""}; check the result`);
  }
  return { values, notes };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

async function renderReport(ctx: McpContext, code: string, valuesIn: unknown, choice: ProfileChoice): Promise<{ content: Content[]; result: NodeRenderResult; values: Record<string, ScadValue> }> {
  if (typeof code !== "string" || !code.trim()) throw new ToolError("code is empty");
  if (code.length > 4 * 1024 * 1024) throw new ToolError("code is too large");
  const params = parseCustomizer(code);
  const { values, notes } = cleanValues(params, valuesIn);
  const result = await (ctx.render ?? renderScad)(code, toProfileScad(choice.profile), [...toDefineArgs(params, values), ...TRACE_DEFINES], undefined, ctx.signal, await ctx.store.scadFilesFor(code));
  const fits = parseFitEchoes(result.echoes).map((u) => ({
    ...u,
    clearance_mm: mateFits(choice.profile, u.mate)[u.fit],
    calibrated: !!choice.profile.calibratedAt[u.mate],
  }));
  const report = {
    ok: result.ok,
    profile: profileName(choice.profile),
    profile_source: choice.source,
    errors: result.errors.slice(0, 10),
    warnings: [...notes, ...result.warnings.slice(0, 10)],
    echo: result.echoes.filter((e) => !isFitEcho(e)).slice(0, 20),
    ...(result.bbox ? { bounding_box_mm: { size: result.bbox.size.map(round2), min: result.bbox.min.map(round2), max: result.bbox.max.map(round2) } } : {}),
    fits,
    parameters: params.map((p) => ({ name: p.name, type: p.type, default: p.default, value: values[p.name] ?? p.default, ...paramInfo(p), ...(p.description ? { description: p.description } : {}) })),
    triangles: result.triangles,
  };
  const text = JSON.stringify(report, null, 1);
  const content: Content[] = [{ type: "text", text }];
  if (result.ok && result.positions && result.bbox) {
    content[0] = { type: "text", text: `${text}\n${PREVIEW_DESCRIPTION}` };
    content.push({ type: "image", data: toBase64(renderPreview(result.positions, result.bbox)), mimeType: "image/png" });
  }
  return { content, result, values };
}

/** The saved values that the code still has parameters for; the rest would be refused as unknown. */
function usableValues(code: string, saved: Record<string, unknown>): Record<string, ScadValue> {
  const values: Record<string, ScadValue> = {};
  for (const p of parseCustomizer(code)) {
    if (!Object.hasOwn(saved, p.name)) continue;
    try {
      values[p.name] = typedValue(p, saved[p.name]);
    } catch {
      // The parameter changed since: its default is used.
    }
  }
  return values;
}

function libraryAllowed(): void {
  if (!mcpState().library) throw new ToolError("Reading the library is not allowed. The user can switch it on in Partailor under ⚙︎ → AI assistants.");
}

export async function callTool(ctx: McpContext, name: string, args: Record<string, unknown>): Promise<{ content: Content[]; isError?: boolean }> {
  const ams = ctx.amsMaterial ?? (async () => undefined);
  const templates = ctx.templates ?? loadTemplates;
  switch (name) {
    case "get_fit_profile": {
      const choice = await chooseProfile(ctx.store, args, ams);
      const own = ctx.store.listMaterials();
      const others = ctx.store.listProfiles().map((p) => profileName(p));
      return { content: [{ type: "text", text: JSON.stringify({ ...profileSummary(choice), saved_profiles: others, ...(own.length ? { own_materials: own.map((m) => ({ name: m.name, behaves_like: m.base })) } : {}) }, null, 1) }] };
    }
    case "design_guide": {
      const guide = systemPrompt(librarySource(), "api", libsPrompt(ctx.store.scadLibs()))
        .replace(/inside Partailor\./, "inside Partailor, through MCP.")
        .replace(/render_part/g, "render_code")
        .concat("\n\n## Through MCP\nRender with the render_code tool and look at the preview it returns. Save the result with save_part so the user finds it in Partailor's library.\n");
      return { content: [{ type: "text", text: guide }] };
    }
    case "list_templates": {
      if (args.template === undefined) {
        const list = templates().map((t) => ({ id: t.id, title: t.title, description: t.description, parameters: parseCustomizer(t.code).map((p) => p.name) }));
        return { content: [{ type: "text", text: JSON.stringify(list) }] };
      }
      const t = templates().find((x) => x.id === args.template);
      if (!t) throw new ToolError(`unknown template ${String(args.template)}; see list_templates`);
      const en = parseTranslations(t.code, "en");
      const parameters = parseCustomizer(t.code).map((p) => ({ name: p.name, label: en[p.name] ?? p.name, type: p.type, default: p.default, ...paramInfo(p), ...(p.description ? { description: p.description } : {}) }));
      return { content: [{ type: "text", text: JSON.stringify({ id: t.id, title: t.title, description: t.description, parameters }) }] };
    }
    case "render_template": {
      const t = templates().find((x) => x.id === args.template);
      if (!t) throw new ToolError(`unknown template ${String(args.template)}; see list_templates`);
      const choice = await chooseProfile(ctx.store, args, ams);
      const { content, result } = await renderReport(ctx, t.code, args.values, choice);
      content.push({ type: "text", text: `Template code (save it with save_part, with the same values):\n${t.code}` });
      return { content, ...(result.ok ? {} : { isError: true }) };
    }
    case "render_code": {
      const choice = await chooseProfile(ctx.store, args, ams);
      const { content, result } = await renderReport(ctx, args.code as string, args.values, choice);
      return { content, ...(result.ok ? {} : { isError: true }) };
    }
    case "list_parts": {
      libraryAllowed();
      const { query = "", limit = 50 } = args;
      if (typeof query !== "string") throw new ToolError("query must be a text");
      const n = asNumber(limit);
      if (n === undefined || n < 1) throw new ToolError("limit must be a number from 1 to 200");
      const found = ctx.store.listParts(query.trim());
      const parts = found.slice(0, Math.min(200, Math.floor(n))).map((p) => ({ part_id: p.id, name: p.name, tags: p.tags, material: materialName(p.latest), versions: p.versions, last_rating: p.lastRating, updated_at: p.updatedAt }));
      return { content: [{ type: "text", text: JSON.stringify({ total: found.length, parts }) }] };
    }
    case "get_part": {
      libraryAllowed();
      if (typeof args.part_id !== "string" || !args.part_id) throw new ToolError("part_id is required; see list_parts");
      const part = ctx.store.getPart(args.part_id);
      if (!part) throw new ToolError(`unknown part ${args.part_id}; see list_parts`);
      const n = args.version === undefined ? part.history[0]!.n : asNumber(args.version);
      const v = n === undefined ? undefined : ctx.store.getVersion(part.id, n);
      if (!v) throw new ToolError(`no version ${String(args.version)}; there are ${part.history.map((h) => h.n).join(", ")}`);
      // The design conversation stays out: it may hold the user's photos.
      const opened = {
        part_id: part.id,
        name: part.name,
        tags: part.tags,
        version: v.n,
        printer: v.profile.printer,
        ...materialReport(v.profile),
        nozzle_mm: nozzleOf(v.profile),
        values: v.values,
        history: part.history.map((h) => ({
          version: h.n,
          created_at: h.createdAt,
          material: materialName(h),
          profile: h.profileName,
          note: h.note,
          ratings: h.feedback.map(({ rating, mate, fit, severity, note, createdAt }) => ({ rating, mate, fit, severity, note, created_at: createdAt })),
        })),
      };
      const { content } = await renderReport(ctx, v.code, usableValues(v.code, v.values), { profile: v.profile, source: "saved with this version" });
      return { content: [{ type: "text", text: JSON.stringify(opened, null, 1) }, ...content, { type: "text", text: `Code of version ${v.n}:\n${v.code}` }] };
    }
    case "save_part": {
      const partId = typeof args.part_id === "string" && args.part_id ? args.part_id : undefined;
      const last = partId ? ctx.store.getPart(partId)?.history[0]?.n : undefined;
      if (partId && last === undefined) throw new ToolError(`unknown part ${partId}`);
      const choice = partId ? profileForVersion(ctx, ctx.store.getVersion(partId, last!)!.profile, args) : await chooseProfile(ctx.store, args, ams);
      const code = args.code;
      if (typeof code !== "string" || !code.trim()) throw new ToolError("code is empty");
      const params = parseCustomizer(code);
      const { values, notes } = cleanValues(params, args.values);
      if (!partId && typeof args.name !== "string") throw new ToolError("name is required for a new part");
      const name = partId ? "" : checkName(args.name);
      const note = typeof args.note === "string" && args.note.trim() ? args.note.trim().slice(0, 200) : "Saved by an AI assistant (MCP)";
      // Saved either way (a draft may be worth keeping), but the assistant has to know when it does not render.
      const r = await (ctx.render ?? renderScad)(code, toProfileScad(choice.profile), toDefineArgs(params, values), undefined, ctx.signal, await ctx.store.scadFilesFor(code)).catch((e: Error) => ({ ok: false as const, errors: [e.message], positions: undefined, bbox: undefined }));
      const thumbnail = r.ok && r.positions && r.bbox ? `data:image/png;base64,${toBase64(renderThumbnail(r.positions, r.bbox))}` : undefined;
      const version = { code, values, profile: choice.profile, note, ...(thumbnail ? { thumbnail } : {}) };
      let saved: { part_id: string; version: number };
      if (partId) {
        const n = ctx.store.addVersion(partId, version);
        if (n === undefined) throw new ToolError(`unknown part ${partId}`);
        saved = { part_id: partId, version: n };
      } else {
        const created = ctx.store.createPart(name, version);
        saved = { part_id: created.id, version: created.n };
      }
      const report = { ...saved, profile: profileName(choice.profile), profile_source: choice.source, renders: r.ok, ...(r.ok ? {} : { errors: r.errors.slice(0, 10) }), ...(notes.length ? { warnings: notes } : {}), open_in: ctx.appUrl };
      return { content: [{ type: "text", text: JSON.stringify(report) }] };
    }
    default:
      throw new RpcError(-32602, `unknown tool ${name}`);
  }
}

// --- JSON-RPC -----------------------------------------------------------------------------------------------------

class RpcError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export const INSTRUCTIONS =
  "Partailor designs 3D-printable parts that fit, using the user's calibrated fit profile (clearances measured on their own printer). " +
  "Never hard-code clearances: use the fit library (fit_hole, fit_peg, …) so the profile decides. Prefer a template (list_templates) when one matches; " +
  "otherwise read design_guide, write code, check it with render_code and its preview, and save the result with save_part. " +
  "To continue a part the user already has, find it with list_parts and open it with get_part.";

/** Answers one JSON-RPC message; undefined for notifications. */
export async function handleRpc(ctx: McpContext, msg: RpcRequest): Promise<object | undefined> {
  if (!msg || typeof msg !== "object") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } };
  const id = msg.id ?? null;
  const notification = msg.id === undefined;
  try {
    if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") throw new RpcError(-32600, "invalid request");
    let result: unknown;
    switch (msg.method) {
      case "initialize": {
        const asked = msg.params?.protocolVersion;
        result = {
          protocolVersion: typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "partailor", title: "Partailor", version: versionInfo().commit ?? versionInfo().version },
          instructions: INSTRUCTIONS,
        };
        break;
      }
      case "ping":
        result = {};
        break;
      case "tools/list":
        result = { tools: TOOLS };
        break;
      case "tools/call": {
        const name = msg.params?.name;
        if (typeof name !== "string") throw new RpcError(-32602, "tool name missing");
        const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
        try {
          result = await callTool(ctx, name, args);
        } catch (e) {
          if (e instanceof RpcError) throw e;
          // Problems with the input go back to the model as a tool error it can fix.
          result = { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true };
        }
        break;
      }
      default:
        if (msg.method.startsWith("notifications/")) return undefined;
        throw new RpcError(-32601, `method not found: ${msg.method}`);
    }
    return notification ? undefined : { jsonrpc: "2.0", id, result };
  } catch (e) {
    if (notification) return undefined;
    const code = e instanceof RpcError ? e.code : -32603;
    return { jsonrpc: "2.0", id, error: { code, message: e instanceof RpcError ? e.message : "internal error" } };
  }
}

// --- Routes -------------------------------------------------------------------------------------------------------

export async function registerMcpRoutes(app: FastifyInstance, store: Store, opts: Partial<McpContext> = {}) {
  // Settings, for the logged-in app (the /api/ auth hook applies).
  // From outside without a password Partailor is read-only, and the token would allow changes later on.
  app.get("/api/mcp", async (req) => {
    const state = mcpState();
    return outsideWithoutPassword(req) ? { enabled: state.enabled } : state;
  });
  app.put<{ Body: { enabled?: unknown; regenerate?: unknown; library?: unknown } }>("/api/mcp", async (req, reply) => {
    const { enabled, regenerate, library } = req.body ?? {};
    if (enabled !== undefined && typeof enabled !== "boolean") return reply.code(400).send({ error: "invalid_enabled" });
    if (regenerate !== undefined && typeof regenerate !== "boolean") return reply.code(400).send({ error: "invalid_regenerate" });
    if (library !== undefined && typeof library !== "boolean") return reply.code(400).send({ error: "invalid_library" });
    return updateMcp({ ...(library !== undefined ? { library } : {}), ...(enabled !== undefined ? { enabled } : {}), ...(regenerate ? { regenerate } : {}) });
  });

  const refuse = (reply: FastifyReply, status: number, message: string) =>
    reply.code(status).header("Content-Type", "application/json").send({ jsonrpc: "2.0", id: null, error: { code: -32000, message } });

  const guard = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const state = mcpState();
    if (!state.enabled) {
      void refuse(reply, 404, "The MCP server is switched off (Partailor → ⚙︎ → AI assistants).");
      return false;
    }
    if (!tokenMatches(req.headers.authorization, state.token)) {
      void reply.header("WWW-Authenticate", 'Bearer realm="partailor"');
      void refuse(reply, 401, "Bearer token missing or wrong (Partailor → ⚙︎ → AI assistants).");
      return false;
    }
    if (outsideWithoutPassword(req)) {
      void refuse(reply, 403, "From outside the home network Partailor needs an app password first.");
      return false;
    }
    return true;
  };

  app.post(MCP_PATH, { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    if (!guard(req, reply)) return reply;
    const gone = new AbortController();
    reply.raw.once("close", () => {
      if (!reply.raw.writableFinished) gone.abort();
    });
    const ctx: McpContext = { store, signal: gone.signal, amsMaterial: async (printer) => amsMaterial(await readAms(), printer, store.listMaterials()), appUrl: `${viaHttps(req.headers, (req.raw.socket as { encrypted?: boolean }).encrypted === true) ? "https" : "http"}://${req.host}/`, ...opts };
    const body = req.body;
    if (Array.isArray(body)) {
      const answers = (await Promise.all(body.map((m) => handleRpc(ctx, m as RpcRequest)))).filter(Boolean);
      return answers.length ? reply.header("Content-Type", "application/json").send(answers) : reply.code(202).send();
    }
    const answer = await handleRpc(ctx, (body ?? {}) as RpcRequest);
    return answer ? reply.header("Content-Type", "application/json").send(answer) : reply.code(202).send();
  });
  // No server-sent stream and no sessions: GET and DELETE are not offered.
  app.get(MCP_PATH, async (_req, reply) => reply.code(405).header("Allow", "POST").send());
  app.delete(MCP_PATH, async (_req, reply) => reply.code(405).header("Allow", "POST").send());
}
