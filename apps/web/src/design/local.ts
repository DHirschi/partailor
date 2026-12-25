/**
 * The AI design in Partailor Online: there is no server, so the user's own API key stays in this browser and the
 * design loop runs in the page. Claude (or OpenAI / OpenRouter) is called directly; renders run in a web worker.
 * Only providers that allow calls from a web page are offered, and the site's Content-Security-Policy lists them.
 */
import Anthropic from "@anthropic-ai/sdk";
import { ownLibsPrompt, scadFilesFor } from "../scadLibs";
import { designContext, joinMesh, LEGACY_LIBRARY, parseCustomizer, parseStl, boundingBox, splitMesh, systemPrompt, toProfileScad, userMessage } from "@partailor/core";
import {
  addSpend,
  classifyError,
  cleanBaseUrl,
  cleanLimit,
  EMPTY_SPEND,
  overDailyLimit,
  pricedModel,
  spentToday,
  type SpendLog,
  DESIGN_MODELS,
  EFFORTS,
  listModels,
  looksLikeApiKey,
  openaiStreamFactory,
  renderPreview,
  runDesignTurn,
  sdkStreamFactory,
  type DesignModel,
  type Effort,
  type RenderOutcome,
  type UserImage,
} from "@partailor/core/design";
import partailorLib from "@partailor/scad-lib/partailor.scad?raw";
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";
import { ScadRenderer } from "../scad/renderer";
import { LocalJobs } from "./localJobs";
import { isLocalJob, ONLINE_OPENAI_HOSTS } from "./localIds";

export { isLocalJob, ONLINE_OPENAI_HOSTS };
import type { DesignEvent, DesignRequest, Provider, Settings } from "./api";


export interface StoredAi {
  provider?: Provider;
  anthropicKey?: string;
  openai?: { baseUrl: string; apiKey: string; model: string; vision: boolean };
  model?: DesignModel;
  effort?: Effort;
  previews?: boolean;
  /** Warning amount per day in US dollars. */
  dailyWarnUsd?: number;
}

const KEY = storageKey("ai");
const SPEND = storageKey("spend");
const readSpend = (store?: Store): SpendLog => readJson<SpendLog>(SPEND, EMPTY_SPEND, store);
const recordSpend = (usd: number, store?: Store) => writeJson(SPEND, addSpend(readSpend(store), usd), store);
type Store = Storage;

export const readAi = (store?: Store): StoredAi => readJson<StoredAi>(KEY, {}, store);
const writeAi = (ai: StoredAi, store?: Store) => writeJson(KEY, ai, store);

/** The settings the chat shows, in the server's shape (never with a key). */
export function aiView(ai: StoredAi): Settings {
  const provider: Provider = ai.provider === "openai" && ai.openai ? "openai" : "anthropic";
  return {
    apiKeyConfigured: provider === "openai" ? true : !!ai.anthropicKey,
    apiKeySource: ai.anthropicKey ? "browser" : null,
    provider,
    anthropicConfigured: !!ai.anthropicKey,
    openai: ai.openai ? { baseUrl: ai.openai.baseUrl, model: ai.openai.model, vision: ai.openai.vision, hasKey: true } : null,
    model: DESIGN_MODELS.includes(ai.model as DesignModel) ? ai.model! : DESIGN_MODELS[0],
    effort: EFFORTS.includes(ai.effort as Effort) ? ai.effort! : "high",
    previews: ai.previews !== false,
    dailyWarnUsd: cleanLimit(ai.dailyWarnUsd) ?? null,
    spentTodayUsd: spentToday(readSpend()),
    models: [...DESIGN_MODELS],
    efforts: [...EFFORTS],
  };
}

/** Thrown like the server's 400 answers, so the forms show the same messages. */
export class LocalSettingsError extends Error {
  override name = "LocalSettingsError";
}

/** A provider error, with the code and detail the forms show (api.ts reads them without loading this module). */
const withClassified = (e: unknown) => Object.assign(e instanceof Error ? e : new Error(String(e)), { classified: classifyError(e) });

export function localSettings(): Settings {
  return aiView(readAi());
}

export function localSaveKey(key: string, store?: Store): Settings {
  if (!looksLikeApiKey(key)) throw new LocalSettingsError("invalid_api_key_format");
  const ai = { ...readAi(store), anthropicKey: key.trim(), provider: "anthropic" as const };
  writeAi(ai, store);
  return aiView(ai);
}

export function localDeleteKey(store?: Store): Settings {
  const { anthropicKey: _removed, ...rest } = readAi(store);
  writeAi(rest, store);
  return aiView(rest);
}

export function localSaveConfig(config: { model?: string; effort?: string; previews?: boolean; provider?: Provider; dailyWarnUsd?: number | string | null }, store?: Store): Settings {
  const ai = readAi(store);
  if (config.dailyWarnUsd !== undefined) {
    const limit = cleanLimit(config.dailyWarnUsd);
    if (limit === undefined) delete ai.dailyWarnUsd;
    else ai.dailyWarnUsd = limit;
  }
  if (config.model !== undefined && DESIGN_MODELS.includes(config.model as DesignModel)) ai.model = config.model as DesignModel;
  if (config.effort !== undefined && EFFORTS.includes(config.effort as Effort)) ai.effort = config.effort as Effort;
  if (config.previews !== undefined) ai.previews = config.previews;
  if (config.provider !== undefined) ai.provider = config.provider === "openai" && ai.openai ? "openai" : "anthropic";
  writeAi(ai, store);
  return aiView(ai);
}

/** A base URL the online version may call, or undefined. */
export function onlineBaseUrl(input: string): string | undefined {
  const url = cleanBaseUrl(input);
  return ONLINE_OPENAI_HOSTS.find((h) => h === url);
}

export async function localListModels(baseUrl: string, apiKey?: string, store?: Store): Promise<string[]> {
  const url = onlineBaseUrl(baseUrl);
  if (!url) throw new LocalSettingsError("invalid_base_url");
  const stored = readAi(store).openai;
  const key = apiKey?.trim() || (stored?.baseUrl === url ? stored.apiKey : undefined);
  return listModels({ baseUrl: url, ...(key ? { apiKey: key } : {}) }).catch((e: unknown) => {
    throw withClassified(e);
  });
}

export async function localSaveOpenAI(config: { baseUrl: string; apiKey?: string; model: string; vision: boolean }, store?: Store): Promise<Settings> {
  const url = onlineBaseUrl(config.baseUrl);
  if (!url) throw new LocalSettingsError("invalid_base_url");
  const model = config.model.trim();
  if (!model || model.length > 200) throw new LocalSettingsError("invalid_model");
  const ai = readAi(store);
  const key = config.apiKey?.trim() || (ai.openai?.baseUrl === url ? ai.openai.apiKey : "");
  await listModels({ baseUrl: url, ...(key ? { apiKey: key } : {}) }).catch((e: unknown) => {
    throw withClassified(e);
  });
  const next: StoredAi = { ...ai, provider: "openai", openai: { baseUrl: url, apiKey: key, model, vision: config.vision } };
  writeAi(next, store);
  return aiView(next);
}

export function localDeleteOpenAI(store?: Store): Settings {
  const { openai: _removed, ...rest } = readAi(store);
  const next: StoredAi = { ...rest, provider: "anthropic" };
  writeAi(next, store);
  return aiView(next);
}

// --- Design turns ----------------------------------------------------------------------------------------------

const jobs = new LocalJobs();

/** Keeps the screen on while a turn runs: a locked phone suspends the page and the turn breaks off. */
async function keepAwake(): Promise<() => void> {
  let lock: WakeLockSentinel | undefined;
  let done = false;
  const acquire = async () => {
    try {
      if (!done && document.visibilityState === "visible" && "wakeLock" in navigator) lock = await navigator.wakeLock.request("screen");
    } catch {
      /* not allowed (e.g. low battery); the turn runs anyway */
    }
  };
  // The browser drops the lock whenever the page is hidden; take it again when it comes back.
  const onVisible = () => {
    if (document.visibilityState === "visible") void acquire();
  };
  await acquire();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    done = true;
    document.removeEventListener("visibilitychange", onVisible);
    void lock?.release().catch(() => {});
  };
}

/** Renders in a worker of its own, so the part on screen keeps rendering while the AI works. */
function designRenderer(profileScad: string) {
  const renderer = new ScadRenderer();
  const render = async (code: string): Promise<RenderOutcome> => {
    // Nobody else can stop this renderer, so there is always a result.
    const r = (await renderer.renderAlways({ code, defines: [], libraries: { ...(await scadFilesFor(code)), "partailor.scad": partailorLib, "partailor_profile.scad": profileScad, ...LEGACY_LIBRARY } }))!;
    const params = parseCustomizer(code);
    if (!r.ok || !r.stl) return { ok: false, params, echoes: r.echoes, warnings: r.warnings, errors: r.errors, triangles: 0 };
    const { positions } = parseStl(r.stl);
    const triangles = positions.length / 9;
    if (!triangles) return { ok: false, params, echoes: r.echoes, warnings: r.warnings, errors: [...r.errors, "ERROR: The model produced no 3D geometry."], triangles: 0 };
    return { ok: r.errors.length === 0, bbox: boundingBox(positions), params, echoes: r.echoes, warnings: r.warnings, errors: r.errors, triangles, positions };
  };
  return { render, dispose: () => renderer.dispose() };
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function localStartDesign(req: DesignRequest): Promise<{ jobId: string } | { error: string; spentTodayUsd?: number; dailyWarnUsd?: number }> {
  const ai = readAi();
  const view = aiView(ai);
  const openai = view.provider === "openai" ? ai.openai : undefined;
  if (!openai && !ai.anthropicKey) return { error: "no_api_key" };
  const limit = cleanLimit(ai.dailyWarnUsd);
  if (!openai && !req.overLimitOk && overDailyLimit(readSpend(), limit)) return { error: "over_daily_limit", spentTodayUsd: spentToday(readSpend()), dailyWarnUsd: limit! };
  const images = (req.images ?? []).filter((i): i is UserImage => IMAGE_TYPES.has(i.mediaType));
  if (images.length && openai && !openai.vision) return { error: "no_vision" };
  let profileScad: string;
  try {
    profileScad = toProfileScad(req.profile);
  } catch {
    return { error: "bad_profile" };
  }
  const previews = (!openai || openai.vision) && view.previews !== false;
  const ctx = designContext(req);
  // As on the server: the model works without an imported STL mesh, which goes back in for rendering.
  const mesh = splitMesh(req.currentCode ?? "").mesh;
  const withMesh = <T extends { type: string; code?: string }>(e: T): T => (e.code !== undefined && e.type !== "error" ? { ...e, code: joinMesh(e.code, mesh) } : e);
  const stream = openai
    ? openaiStreamFactory({ baseUrl: openai.baseUrl, ...(openai.apiKey ? { apiKey: openai.apiKey } : {}), model: openai.model, vision: openai.vision })
    : sdkStreamFactory(new Anthropic({ apiKey: ai.anthropicKey!, dangerouslyAllowBrowser: true }));

  const jobId = jobs.start(async (emit, signal) => {
    const release = await keepAwake();
    let costUsd = 0;
    const renderer = designRenderer(profileScad);
    try {
      const result = await runDesignTurn({
        stream,
        render: async (code) => {
          const r = await renderer.render(joinMesh(code, mesh));
          return previews && r.ok && r.positions && r.bbox ? { ...r, preview: renderPreview(r.positions, r.bbox) } : r;
        },
        system: systemPrompt(partailorLib, "api", await ownLibsPrompt()),
        history: req.history as Parameters<typeof runDesignTurn>[0]["history"],
        userText: userMessage(ctx),
        ...(images.length ? { userImages: images } : {}),
        onEvent: (e) => emit(withMesh(e)),
        onSpend: (usd, model) => {
          if (!pricedModel(model)) return;
          costUsd += usd;
          recordSpend(usd);
        },
        signal,
        ...(openai ? { model: openai.model } : { model: view.model, effort: view.effort as Effort }),
      });
      emit(withMesh({ type: "done", ...result }));
    } catch (e) {
      const { code, detail } = classifyError(e);
      if (code === "internal") console.error(e);
      emit({ type: "error", code, message: code === "internal" ? "" : detail, ...(costUsd ? { costUsd } : {}) });
    } finally {
      renderer.dispose();
      release();
    }
  });
  return { jobId };
}

/** Follows a local turn; undefined when the page no longer has it (it was reloaded). */
export const localFollow = (jobId: string, from: number, onEvent: (e: DesignEvent) => void) => jobs.follow(jobId, from, onEvent as (e: { type: string }) => void);

export const localCancel = (jobId: string) => jobs.cancel(jobId);
