/** Client for the server's settings and design (SSE) endpoints; in the browser-only build, the local stand-ins. */
import { ownLibsPrompt } from "../scadLibs";
import { designContext, manualPrompt as buildManualPrompt, type FitProfile, type RenderReport } from "@partailor/core";
import partailorLib from "@partailor/scad-lib/partailor.scad?raw";
import { STATIC } from "../mode";
import { isLocalJob } from "./localIds";

/** Partailor Online only: the in-browser AI (with the Anthropic SDK), loaded on first use. */
const local = () => import("./local");

export type { RenderReport } from "@partailor/core";

export type Provider = "anthropic" | "openai";

/** An OpenAI-compatible connection as the server shows it (never with the key). */
export interface OpenAIConnection {
  baseUrl: string;
  model: string;
  vision: boolean;
  hasKey: boolean;
}

export interface Settings {
  /** Whether the AI design can run with the active provider. */
  apiKeyConfigured: boolean;
  apiKeySource: "env" | "settings" | "browser" | null;
  provider?: Provider;
  anthropicConfigured?: boolean;
  openai?: OpenAIConnection | null;
  model: string;
  effort: string;
  /** Whether render previews go to the model; on when absent. */
  previews?: boolean;
  /** Past this many US dollars a day, Partailor asks before each further Claude request. */
  dailyWarnUsd?: number | null;
  /** What Claude cost today (server: all devices; online: this browser). */
  spentTodayUsd?: number;
  models: string[];
  efforts: string[];
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
}

export type DesignEvent =
  | { type: "text"; delta: string }
  | { type: "render"; attempt: number; ok: boolean; errors: string[]; warnings: string[]; size?: [number, number, number] }
  | { type: "code"; code: string }
  | { type: "done"; history: unknown[]; code?: string; reply: string; usage: Usage; renders: number; model: string }
  | { type: "error"; code: string; message: string; /** What the answers before the error cost. */ costUsd?: number };

export interface DesignRequest {
  /** Opaque conversation history as returned by the server (thinking blocks included). */
  history: unknown[];
  message: string;
  measurements?: { label: string; value: number }[];
  profile: FitProfile;
  currentCode?: string;
  changedValues?: Record<string, unknown>;
  images?: { mediaType: string; data: string }[];
  /** The user agreed to go on past the daily warning amount. */
  overLimitOk?: boolean;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Partailor Online keeps the AI settings, key included, in this browser (design/local.ts). */
const offline = <T,>(work: (l: Awaited<ReturnType<typeof local>>) => T | Promise<T>): Promise<T> => local().then(work);

export const getSettings = () => (STATIC ? offline((l) => l.localSettings()) : fetch("api/settings").then((r) => json<Settings>(r)));

export const saveApiKey = (apiKey: string) =>
  STATIC ? offline((l) => l.localSaveKey(apiKey)) : fetch("api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey }) }).then(
    (r) => json<Settings>(r),
  );

export const saveDesignConfig = (config: { model?: string; effort?: string; previews?: boolean; dailyWarnUsd?: number | string | null }) =>
  STATIC ? offline((l) => l.localSaveConfig(config)) : fetch("api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) }).then(
    (r) => json<Settings>(r),
  );

export const saveProvider = (provider: Provider) =>
  STATIC ? offline((l) => l.localSaveConfig({ provider })) : fetch("api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider }) }).then(
    (r) => json<Settings>(r),
  );

/** A failed connection check: the server's error code and the provider's own message. */
export class ProviderError extends Error {
  constructor(
    readonly code: string,
    readonly detail: string,
  ) {
    super(detail || code);
  }
}

/** Online, provider errors come straight from the provider; turn them into what the forms show. */
function asProviderError(e: unknown): never {
  if (e instanceof Error && e.name === "LocalSettingsError") throw new ProviderError(e.message, "");
  const { code, detail } = (e as { classified?: { code: string; detail: string } }).classified ?? { code: "network", detail: "" };
  throw new ProviderError(code, code === "internal" ? "" : detail);
}

async function providerCall<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string; detail?: string };
  if (!res.ok) throw new ProviderError(body.error === "provider_error" ? (body.code ?? "api") : (body.error ?? `http_${res.status}`), body.detail ?? "");
  return body;
}

/** The models an OpenAI-compatible server offers; also checks address and key. Without a key, a stored one is used. */
export const listOpenAIModels = (baseUrl: string, apiKey?: string) =>
  STATIC ? offline((l) => l.localListModels(baseUrl, apiKey)).catch(asProviderError) : fetch("api/settings/openai/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseUrl, ...(apiKey ? { apiKey } : {}) }) })
    .then((r) => providerCall<{ models: string[] }>(r))
    .then((b) => b.models);

export const saveOpenAI = (config: { baseUrl: string; apiKey?: string; model: string; vision: boolean }) =>
  STATIC ? offline((l) => l.localSaveOpenAI(config)).catch(asProviderError) : fetch("api/settings/openai", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) }).then((r) => providerCall<Settings>(r));

export const deleteOpenAI = () => STATIC ? offline((l) => l.localDeleteOpenAI()) : fetch("api/settings/openai", { method: "DELETE" }).then((r) => json<Settings>(r));

export const deleteApiKey = () => STATIC ? offline((l) => l.localDeleteKey()) : fetch("api/settings/api-key", { method: "DELETE" }).then((r) => json<Settings>(r));

/** Starts a design turn on the server; it runs on even if this page goes away. */
export type StartResult = { jobId: string } | { error: string; spentTodayUsd?: number; dailyWarnUsd?: number };

export async function startDesign(req: DesignRequest): Promise<StartResult> {
  if (STATIC) return (await local()).localStartDesign(req);
  const res = await fetch("api/design", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
  const body = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string; spentTodayUsd?: number; dailyWarnUsd?: number };
  if (res.ok && body.jobId) return { jobId: body.jobId };
  return { error: body.error ?? `http_${res.status}`, ...(body.spentTodayUsd !== undefined ? { spentTodayUsd: body.spentTodayUsd } : {}), ...(body.dailyWarnUsd !== undefined ? { dailyWarnUsd: body.dailyWarnUsd } : {}) };
}

export const cancelDesign = (jobId: string) =>
  STATIC ? offline((l) => l.localCancel(jobId)) : fetch(`api/design/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });

/** The server no longer knows the job (e.g. it restarted). */
export class JobLostError extends Error {}

/**
 * Follows a job's events from index `from` on. Resolves after the final event
 * ("done" or "error"); throws when the connection drops before that, so the
 * caller can reconnect with the number of events it has seen.
 */
export async function followDesign(jobId: string, from: number, onEvent: (e: DesignEvent) => void, signal?: AbortSignal): Promise<void> {
  if (isLocalJob(jobId)) {
    const following = (await local()).localFollow(jobId, from, onEvent);
    if (!following) throw new JobLostError("job not found");
    return following;
  }
  const res = await fetch(`api/design/jobs/${encodeURIComponent(jobId)}/events?from=${from}`, signal ? { signal } : {});
  if (res.status === 404) throw new JobLostError("job not found");
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const data = chunk.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("\n");
      if (!data) continue; // keep-alive comment
      const event = JSON.parse(data) as DesignEvent;
      onEvent(event);
      if (event.type === "done" || event.type === "error") return;
    }
  }
  throw new Error("stream ended early");
}


export interface ManualPromptRequest extends Omit<DesignRequest, "history" | "images"> {
  photosAttached?: number;
  /** First message of the AI chat conversation: the instructions go along. */
  first: boolean;
  renderReport?: RenderReport;
}

/** Copy mode: the text to paste into the AI chat. */
export async function manualPrompt(req: ManualPromptRequest): Promise<string> {
  if (STATIC) return buildManualPrompt(partailorLib, designContext(req), req.first, req.first ? await ownLibsPrompt() : "");
  const res = await fetch("api/design/manual-prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
  return (await json<{ text: string }>(res)).text;
}

/**
 * Copies text; call it straight from the click handler. The async clipboard API needs HTTPS, which a home server
 * reached by IP usually lacks, so the hidden-text-field way goes first. Inside a modal dialog, pass the dialog as
 * `parent`: everything outside it is inert, so a field there cannot be selected.
 */
export async function copyText(text: string, parent: HTMLElement = document.body): Promise<boolean> {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  parent.appendChild(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    area.remove();
  }
  if (ok || !navigator.clipboard) return ok;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
