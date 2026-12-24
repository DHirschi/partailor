/**
 * MCP server (Model Context Protocol, Streamable HTTP, stateless JSON responses) at /mcp: AI assistants such as Claude
 * Code, Claude Desktop or Cursor design with the user's calibrated fit profile, using their own subscription.
 *
 * Off by default. Switched on in ⚙︎, it needs a bearer token on every request, even without an app password; from
 * outside the home network it also needs an app password (like every other change). The tools read profiles and
 * templates, render, and save parts as new parts or new versions; nothing is ever deleted or overwritten.
 */
import {
  DEFAULT_PRINTER,
  MATERIALS,
  TRACE_DEFINES,
  isFitEcho,
  parseCustomizer,
  parseFitEchoes,
  parseTranslations,
  profileId,
  profileName,
  startingProfileInfo,
  systemPrompt,
  toDefineArgs,
  toProfileScad,
  checkName,
  type FitProfile,
  type Material,
  type ScadValue,
} from "@partailor/core";
import { PREVIEW_DESCRIPTION, renderPreview, toBase64 } from "@partailor/core/design";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readFilament } from "./ams.js";
import { outsideWithoutPassword } from "./auth.js";
import type { Store } from "./library/store.js";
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
}

export function mcpState(): McpState {
  const s = readSettings();
  return { enabled: !!s.mcpEnabled && !!s.mcpToken, ...(s.mcpToken ? { token: s.mcpToken } : {}) };
}

export function newToken(): string {
  return `ptl_${randomBytes(24).toString("base64url")}`;
}

/** Switches the server on or off; a new token on the first switch-on or when asked. */
export function updateMcp(change: { enabled?: boolean; regenerate?: boolean }): McpState {
  const s = readSettings();
  const next = { ...s };
  if (change.enabled !== undefined) next.mcpEnabled = change.enabled;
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
    const header = code.split(/\r?\n/).filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/\s?/, ""));
    const first = header[0] ?? "";
    const title = first.replace(/^Partailor template:\s*/i, "").replace(/\.$/, "") || f.replace(/\.scad$/, "");
    const description = header.slice(1).filter((l) => !l.startsWith("@") && !l.startsWith("[")).slice(0, 3).join(" ");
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

export interface ProfileChoice {
  profile: FitProfile;
  source: string;
}

/** The profile a tool call uses: the saved one for printer and material, or the starting values. */
export async function chooseProfile(store: Store, args: { printer?: unknown; material?: unknown }, amsMaterial: () => Promise<Material | undefined>): Promise<ProfileChoice> {
  const saved = store.listProfiles();
  const printer = typeof args.printer === "string" && args.printer.trim() ? args.printer.trim() : defaultPrinter(saved);
  if (args.material !== undefined && !isMaterial(args.material)) throw new ToolError(`material must be one of ${MATERIALS.join(", ")}`);
  const material = (args.material as Material | undefined) ?? (await amsMaterial()) ?? "PLA";
  const own = saved.find((p) => p.id === profileId(printer, material));
  if (own) return { profile: own, source: own.calibratedAt.printed || own.calibratedAt.external ? "calibrated" : "saved, not calibrated" };
  const { profile, start } = startingProfileInfo(material, printer, saved);
  const source = start.kind === "own" ? `estimated from the calibrated ${start.from} profile of this printer` : start.kind === "atlas" ? `tolerance atlas median (${start.atlas?.count} prints)` : "generic starting values";
  return { profile, source };
}

function profileSummary({ profile, source }: ProfileChoice) {
  return {
    name: profileName(profile),
    printer: profile.printer,
    material: profile.material,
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
  material: { type: "string", enum: [...MATERIALS], description: "Default: the filament loaded in the AMS (Home Assistant add-on), else PLA." },
};

export const TOOLS = [
  {
    name: "get_fit_profile",
    description:
      "The user's calibrated fit profile for a printer and material: clearances (mm, on the diameter) for loose, slide and press fits, between printed parts and around real objects, plus printed threads and screw holes. Use it to understand which clearances the parts will get; never hard-code clearances yourself.",
    inputSchema: { type: "object", properties: { ...PROFILE_ARGS } },
  },
  {
    name: "design_guide",
    description:
      "How to write OpenSCAD parts for Partailor: the fit library (fit_hole, fit_peg, fit_pocket, screw_hole, nut_trap, snap_hook, …), Customizer parameters and conventions, with the library source. Read it before writing code for render_code.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_templates",
    description: "Ready-made parametric parts (pipe clamp, boxes, hooks, …) with their parameters. Prefer a template when it matches; render it with render_template.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "render_template",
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
    name: "save_part",
    description:
      "Saves code as a part in the user's Partailor library (a new part, or a new version of part_id), with the fit profile it was made with, so the user can open, adjust, print and rate it in Partailor. Never overwrites or deletes anything.",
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
  templates?: () => TemplateInfo[];
  amsMaterial?: () => Promise<Material | undefined>;
  /** Partailor's own address, for links back to the app. */
  appUrl?: string;
}

function cleanValues(params: ReturnType<typeof parseCustomizer>, input: unknown): Record<string, ScadValue> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) throw new ToolError("values must be an object of parameter values");
  const out: Record<string, ScadValue> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const p = params.find((x) => x.name === k);
    if (!p) throw new ToolError(`unknown parameter ${k}; known: ${params.map((x) => x.name).join(", ")}`);
    const ok = typeof v === "number" || typeof v === "string" || typeof v === "boolean" || (Array.isArray(v) && v.every((x) => typeof x === "number"));
    if (!ok) throw new ToolError(`value of ${k} must be a number, string, boolean or list of numbers`);
    out[k] = v as ScadValue;
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

async function renderReport(ctx: McpContext, code: string, valuesIn: unknown, choice: ProfileChoice): Promise<{ content: Content[]; result: NodeRenderResult; values: Record<string, ScadValue> }> {
  if (typeof code !== "string" || !code.trim()) throw new ToolError("code is empty");
  if (code.length > 4 * 1024 * 1024) throw new ToolError("code is too large");
  const params = parseCustomizer(code);
  const values = cleanValues(params, valuesIn);
  const result = await (ctx.render ?? renderScad)(code, toProfileScad(choice.profile), [...toDefineArgs(params, values), ...TRACE_DEFINES]);
  const fits = parseFitEchoes(result.echoes).map((u) => ({
    ...u,
    clearance_mm: choice.profile[u.mate][u.fit],
    calibrated: !!choice.profile.calibratedAt[u.mate],
  }));
  const report = {
    ok: result.ok,
    profile: profileName(choice.profile),
    profile_source: choice.source,
    errors: result.errors.slice(0, 10),
    warnings: result.warnings.slice(0, 10),
    echo: result.echoes.filter((e) => !isFitEcho(e)).slice(0, 20),
    ...(result.bbox ? { bounding_box_mm: { size: result.bbox.size.map(round2), min: result.bbox.min.map(round2), max: result.bbox.max.map(round2) } } : {}),
    fits,
    parameters: params.map((p) => ({ name: p.name, type: p.type, default: p.default, value: values[p.name] ?? p.default, ...(p.description ? { description: p.description } : {}) })),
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

export async function callTool(ctx: McpContext, name: string, args: Record<string, unknown>): Promise<{ content: Content[]; isError?: boolean }> {
  const ams = ctx.amsMaterial ?? (async () => undefined);
  const templates = ctx.templates ?? loadTemplates;
  switch (name) {
    case "get_fit_profile": {
      const choice = await chooseProfile(ctx.store, args, ams);
      const others = ctx.store.listProfiles().map((p) => profileName(p));
      return { content: [{ type: "text", text: JSON.stringify({ ...profileSummary(choice), saved_profiles: others }, null, 1) }] };
    }
    case "design_guide": {
      const guide = systemPrompt(librarySource())
        .replace(/inside Partailor\./, "inside Partailor, through MCP.")
        .concat("\n\n## Through MCP\nRender with the render_code tool (not a tool named render) and look at the preview it returns. Save the result with save_part so the user finds it in Partailor's library.\n");
      return { content: [{ type: "text", text: guide }] };
    }
    case "list_templates": {
      const list = templates().map((t) => {
        const en = parseTranslations(t.code, "en");
        return {
          id: t.id,
          title: t.title,
          description: t.description,
          parameters: parseCustomizer(t.code).map((p) => ({ name: p.name, label: en[p.name] ?? p.name, type: p.type, default: p.default, ...(p.description ? { description: p.description } : {}) })),
        };
      });
      return { content: [{ type: "text", text: JSON.stringify(list, null, 1) }] };
    }
    case "render_template": {
      const t = templates().find((x) => x.id === args.template);
      if (!t) throw new ToolError(`unknown template ${String(args.template)}; see list_templates`);
      const choice = await chooseProfile(ctx.store, args, ams);
      const { content } = await renderReport(ctx, t.code, args.values, choice);
      content.push({ type: "text", text: `Template code (save it with save_part, with the same values):\n${t.code}` });
      return { content };
    }
    case "render_code": {
      const choice = await chooseProfile(ctx.store, args, ams);
      const { content, result } = await renderReport(ctx, args.code as string, args.values, choice);
      return { content, ...(result.ok ? {} : { isError: true }) };
    }
    case "save_part": {
      const choice = await chooseProfile(ctx.store, args, ams);
      const code = args.code;
      if (typeof code !== "string" || !code.trim()) throw new ToolError("code is empty");
      const values = cleanValues(parseCustomizer(code), args.values);
      const note = typeof args.note === "string" && args.note.trim() ? args.note.trim().slice(0, 200) : "Saved by an AI assistant (MCP)";
      const version = { code, values, profile: choice.profile, note };
      if (typeof args.part_id === "string" && args.part_id) {
        const n = ctx.store.addVersion(args.part_id, version);
        if (n === undefined) throw new ToolError(`unknown part ${args.part_id}`);
        return { content: [{ type: "text", text: JSON.stringify({ part_id: args.part_id, version: n, profile: profileName(choice.profile), open_in: ctx.appUrl }) }] };
      }
      if (typeof args.name !== "string") throw new ToolError("name is required for a new part");
      const created = ctx.store.createPart(checkName(args.name), version);
      return { content: [{ type: "text", text: JSON.stringify({ part_id: created.id, version: created.n, profile: profileName(choice.profile), open_in: ctx.appUrl }) }] };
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
  "otherwise read design_guide, write code, check it with render_code and its preview, and save the result with save_part.";

/** Answers one JSON-RPC message; undefined for notifications. */
export async function handleRpc(ctx: McpContext, msg: RpcRequest): Promise<object | undefined> {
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

async function amsMaterialFromHa(): Promise<Material | undefined> {
  const answer = await readFilament();
  return answer.available ? (answer.active?.material ?? undefined) : undefined;
}

export async function registerMcpRoutes(app: FastifyInstance, store: Store, opts: Partial<McpContext> = {}) {
  // Settings, for the logged-in app (the /api/ auth hook applies).
  // From outside without a password Partailor is read-only, and the token would allow changes later on.
  app.get("/api/mcp", async (req) => {
    const state = mcpState();
    return outsideWithoutPassword(req) ? { enabled: state.enabled } : state;
  });
  app.put<{ Body: { enabled?: unknown; regenerate?: unknown } }>("/api/mcp", async (req, reply) => {
    const { enabled, regenerate } = req.body ?? {};
    if (enabled !== undefined && typeof enabled !== "boolean") return reply.code(400).send({ error: "invalid_enabled" });
    if (regenerate !== undefined && typeof regenerate !== "boolean") return reply.code(400).send({ error: "invalid_regenerate" });
    return updateMcp({ ...(enabled !== undefined ? { enabled } : {}), ...(regenerate ? { regenerate } : {}) });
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
    const ctx: McpContext = { store, amsMaterial: amsMaterialFromHa, ...opts };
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
