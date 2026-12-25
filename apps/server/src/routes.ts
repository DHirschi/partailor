import Anthropic from "@anthropic-ai/sdk";
import { designContext, joinMesh, libsPrompt, manualPrompt, splitMesh, systemPrompt, toProfileScad, userMessage, type FitProfile, type RenderReport } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import { classifyError, cleanBaseUrl, cleanLimit, listModels, openaiStreamFactory, overDailyLimit, pricedModel, renderPreview, runDesignTurn, sdkStreamFactory, spentToday, type StreamFactory, type UserImage } from "@partailor/core/design";
import { readSpend, recordSpend } from "./spend.js";
import { JobStore } from "./design/jobs.js";
import type { Store } from "./library/store.js";
import { librarySource, renderScad } from "./scad.js";
import {
  apiKey,
  DESIGN_MODELS,
  designConfig,
  EFFORTS,
  looksLikeApiKey,
  openaiSettings,
  provider,
  PROVIDERS,
  readSettings,
  writeSettings,
  type DesignModel,
  type Effort,
  type Provider,
} from "./settings.js";

interface DesignBody {
  history: Anthropic.Beta.BetaMessageParam[];
  message: string;
  measurements?: { label: string; value: number }[];
  profile: FitProfile;
  currentCode?: string;
  changedValues?: Record<string, unknown>;
  images?: UserImage[];
  /** The user agreed to go on past the daily warning amount. */
  overLimitOk?: boolean;
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Up to four photos, each a sane base64 image the browser has already downscaled. */
function validImages(images: unknown): UserImage[] | undefined | false {
  if (images === undefined) return undefined;
  if (!Array.isArray(images) || images.length > 4) return false;
  for (const img of images as UserImage[]) {
    if (!img || !IMAGE_TYPES.has(img.mediaType) || typeof img.data !== "string" || img.data.length > 4_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(img.data)) {
      return false;
    }
  }
  return images.length ? (images as UserImage[]) : undefined;
}

interface ManualBody extends Omit<DesignBody, "history" | "images"> {
  /** Photos the user attaches in claude.ai themselves. */
  photosAttached?: number;
  /** First message of the claude.ai conversation: include the instructions. */
  first?: boolean;
  renderReport?: RenderReport;
}

export interface RouteOptions {
  /** Tests inject a fake model; production builds one from the stored API key. */
  streamFactory?: (key: string) => StreamFactory;
  jobs?: JobStore;
  /** Tests stand in for OpenAI-compatible servers. */
  openaiFetch?: typeof fetch;
}

const MAX_MODEL_NAME = 200;

export async function registerRoutes(app: FastifyInstance, store: Store, opts: RouteOptions = {}) {
  const jobs = opts.jobs ?? new JobStore();
  const view = () => {
    const { source } = apiKey();
    const active = provider();
    const openai = openaiSettings();
    return {
      // Whether design turns can run with the active provider.
      apiKeyConfigured: active === "openai" ? openai !== undefined : source !== null,
      apiKeySource: source,
      provider: active,
      anthropicConfigured: source !== null,
      // Never the key itself.
      openai: openai ? { baseUrl: openai.baseUrl, model: openai.model, vision: openai.vision, hasKey: !!openai.apiKey } : null,
      ...designConfig(),
      previews: readSettings().designPreviews !== false,
      dailyWarnUsd: cleanLimit(readSettings().dailyWarnUsd) ?? null,
      spentTodayUsd: spentToday(readSpend()),
      models: DESIGN_MODELS,
      efforts: EFFORTS,
    };
  };
  /** A provider error as the settings form shows it. */
  const providerError = (e: unknown) => {
    const { code, detail } = classifyError(e);
    return { error: "provider_error", code, detail: code === "internal" ? "" : detail };
  };
  /** The key to use for a base URL: the one given, else the stored one if it belongs to the same server. */
  const keyFor = (baseUrl: string, given: unknown) => {
    if (typeof given === "string" && given.trim()) return given.trim();
    const stored = openaiSettings();
    return stored?.baseUrl === baseUrl ? stored.apiKey : undefined;
  };
  app.get("/api/settings", async () => view());

  app.put<{ Body: { apiKey?: string; model?: string; effort?: string; provider?: string; previews?: boolean; dailyWarnUsd?: number | string | null } }>("/api/settings", async (req, reply) => {
    const { apiKey: rawKey, model, effort, provider: chosen, previews, dailyWarnUsd } = req.body ?? {};
    const next = readSettings();
    if (chosen !== undefined) {
      if (!PROVIDERS.includes(chosen as Provider)) return reply.code(400).send({ error: "invalid_provider" });
      if (chosen === "openai" && !openaiSettings()) return reply.code(400).send({ error: "openai_not_configured" });
      next.provider = chosen as Provider;
    }
    if (rawKey !== undefined) {
      const key = String(rawKey).trim();
      if (!looksLikeApiKey(key)) return reply.code(400).send({ error: "invalid_api_key_format" });
      next.anthropicApiKey = key;
    }
    if (model !== undefined) {
      if (!DESIGN_MODELS.includes(model as DesignModel)) return reply.code(400).send({ error: "invalid_model" });
      next.designModel = model as DesignModel;
    }
    if (effort !== undefined) {
      if (!EFFORTS.includes(effort as Effort)) return reply.code(400).send({ error: "invalid_effort" });
      next.designEffort = effort as Effort;
    }
    if (previews !== undefined) {
      if (typeof previews !== "boolean") return reply.code(400).send({ error: "invalid_previews" });
      next.designPreviews = previews;
    }
    if (dailyWarnUsd !== undefined) {
      const limit = cleanLimit(dailyWarnUsd);
      if (dailyWarnUsd !== null && dailyWarnUsd !== "" && limit === undefined) return reply.code(400).send({ error: "invalid_limit" });
      if (limit === undefined) delete next.dailyWarnUsd;
      else next.dailyWarnUsd = limit;
    }
    writeSettings(next);
    return view();
  });

  // OpenAI-compatible provider: lists the server's models, to check the connection and fill the model field.
  app.post<{ Body: { baseUrl?: string; apiKey?: string } }>("/api/settings/openai/models", async (req, reply) => {
    const baseUrl = cleanBaseUrl(String(req.body?.baseUrl ?? ""));
    if (!baseUrl) return reply.code(400).send({ error: "invalid_base_url" });
    const key = keyFor(baseUrl, req.body?.apiKey);
    try {
      return { models: await listModels({ baseUrl, ...(key ? { apiKey: key } : {}) }, opts.openaiFetch) };
    } catch (e) {
      return reply.code(400).send(providerError(e));
    }
  });

  // Sets up the OpenAI-compatible provider after checking the connection, and makes it the active one.
  app.put<{ Body: { baseUrl?: string; apiKey?: string; model?: string; vision?: boolean } }>("/api/settings/openai", async (req, reply) => {
    const baseUrl = cleanBaseUrl(String(req.body?.baseUrl ?? ""));
    if (!baseUrl) return reply.code(400).send({ error: "invalid_base_url" });
    const model = typeof req.body?.model === "string" ? req.body.model.trim() : "";
    if (!model || model.length > MAX_MODEL_NAME) return reply.code(400).send({ error: "invalid_model" });
    const key = keyFor(baseUrl, req.body?.apiKey);
    try {
      await listModels({ baseUrl, ...(key ? { apiKey: key } : {}) }, opts.openaiFetch);
    } catch (e) {
      return reply.code(400).send(providerError(e));
    }
    writeSettings({ ...readSettings(), provider: "openai", openai: { baseUrl, ...(key ? { apiKey: key } : {}), model, vision: req.body?.vision !== false } });
    return view();
  });

  app.delete("/api/settings/openai", async () => {
    const { openai: _removed, ...rest } = readSettings();
    writeSettings({ ...rest, provider: "anthropic" });
    return view();
  });

  app.delete("/api/settings/api-key", async () => {
    const { anthropicApiKey: _removed, ...rest } = readSettings();
    writeSettings(rest);
    return view();
  });

  // Copy mode: builds the text the user pastes into claude.ai. Needs no API key.
  app.post<{ Body: ManualBody }>("/api/design/manual-prompt", { bodyLimit: 32 * 1024 * 1024 }, async (req, reply) => {
    const body = req.body;
    if (!body || typeof body.message !== "string" || !body.profile) return reply.code(400).send({ error: "bad_request" });
    try {
      toProfileScad(body.profile);
    } catch (e) {
      return reply.code(400).send({ error: "bad_profile", message: (e as Error).message });
    }
    return { text: manualPrompt(librarySource(), designContext(body), body.first === true, libsPrompt(store.scadLibs())) };
  });

  app.post<{ Body: DesignBody }>("/api/design", { bodyLimit: 32 * 1024 * 1024 }, async (req, reply) => {
    const body = req.body;
    if (!body || typeof body.message !== "string" || !body.message.trim() || !Array.isArray(body.history) || !body.profile) {
      return reply.code(400).send({ error: "bad_request" });
    }
    const images = validImages(body.images);
    if (images === false) return reply.code(400).send({ error: "bad_images" });
    const active = provider();
    const openai = active === "openai" ? openaiSettings() : undefined;
    const { key } = apiKey();
    if (active === "openai" ? !openai : !key) return reply.code(412).send({ error: "no_api_key" });
    if (images && openai && !openai.vision) return reply.code(400).send({ error: "no_vision" });
    // Past the daily warning amount, each further Claude request needs the user's go-ahead.
    const limit = cleanLimit(readSettings().dailyWarnUsd);
    if (!openai && body.overLimitOk !== true && overDailyLimit(readSpend(), limit)) {
      return reply.code(409).send({ error: "over_daily_limit", spentTodayUsd: spentToday(readSpend()), dailyWarnUsd: limit });
    }
    // Render previews go to the model only if it can look at them, and only while they are switched on.
    const previews = (!openai || openai.vision) && readSettings().designPreviews !== false;

    let profileScad: string;
    try {
      profileScad = toProfileScad(body.profile);
    } catch (e) {
      return reply.code(400).send({ error: "bad_profile", message: (e as Error).message });
    }
    const ctx = designContext(body);
    // The model works on the code without an imported STL mesh; it goes back in for rendering and for the app.
    const mesh = splitMesh(body.currentCode ?? "").mesh;
    const withMesh = <T extends { type: string; code?: string }>(e: T): T => (e.code !== undefined && e.type !== "error" ? { ...e, code: joinMesh(e.code, mesh) } : e);

    // The turn runs as a background job; the client follows it via /api/design/jobs/:id/events.
    const stream = openai
      ? openaiStreamFactory(openai, opts.openaiFetch)
      : opts.streamFactory
        ? opts.streamFactory(key!)
        : sdkStreamFactory(new Anthropic({ apiKey: key! }));
    const jobId = jobs.start(async (emit, signal) => {
      let costUsd = 0;
      try {
        const result = await runDesignTurn({
          stream,
          render: async (code) => {
            const r = await renderScad(joinMesh(code, mesh), profileScad, [], undefined, signal, await store.scadFilesFor(code));
            return previews && r.ok && r.positions && r.bbox ? { ...r, preview: renderPreview(r.positions, r.bbox) } : r;
          },
          system: systemPrompt(librarySource(), "api", libsPrompt(store.scadLibs())),
          history: body.history,
          userText: userMessage(ctx),
          ...(images ? { userImages: images } : {}),
          onEvent: (e) => emit(withMesh(e)),
          onSpend: (usd, model) => {
            if (!pricedModel(model)) return;
            costUsd += usd;
            recordSpend(usd);
          },
          signal,
          ...(openai ? { model: openai.model } : designConfig()),
        });
        emit(withMesh({ type: "done", ...result }));
      } catch (e) {
        const { code, detail } = classifyError(e);
        if (code === "internal") req.log.error(e);
        else if (code !== "aborted") req.log.warn({ code, status: (e as { status?: number }).status, detail }, "Design turn failed");
        // Internal errors stay in the log; the chat shows the API's own message for the rest.
        emit({ type: "error", code, message: code === "internal" ? "" : detail, ...(costUsd ? { costUsd } : {}) });
      }
    });
    return reply.code(202).send({ jobId });
  });

  // Server-sent events of a job from index `from` on: text deltas, render attempts, code, then "done" or "error".
  // Each event carries its index as the SSE id, so a client can resume after a dropped connection.
  app.get<{ Params: { id: string }; Querystring: { from?: string } }>("/api/design/jobs/:id/events", async (req, reply) => {
    const from = Math.max(0, Number.parseInt(req.query.from ?? "0", 10) || 0);
    if (!jobs.get(req.params.id)) return reply.code(404).send({ error: "job_not_found" });
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    const keepAlive = setInterval(() => res.write(": keep-alive\n\n"), 15000);
    let stop: (() => void) | undefined;
    const close = () => {
      clearInterval(keepAlive);
      stop?.();
    };
    stop = jobs.follow(req.params.id, from, (event, index) => {
      res.write(`id: ${index}\ndata: ${JSON.stringify(event)}\n\n`);
      if (event.type === "done" || event.type === "error") {
        close();
        res.end();
      }
    });
    // Closing the connection only stops following; the job keeps running.
    res.on("close", close);
  });

  app.post<{ Params: { id: string } }>("/api/design/jobs/:id/cancel", async (req, reply) =>
    jobs.cancel(req.params.id) ? reply.code(202).send({ ok: true }) : reply.code(404).send({ error: "job_not_found" }),
  );
}
