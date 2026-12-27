/**
 * One design turn: the user's message goes to Claude, which may call
 * render_part repeatedly (rendered here in Node with the active profile)
 * until the part is right, then replies.
 *
 * A turn is atomic: on any failure the returned history is the one passed in,
 * so the conversation never ends with an unanswered tool call.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BoundingBox } from "../mesh.js";
import type { Param } from "../customizer.js";
import { replacementModel } from "./models.js";
import { PREVIEW_DESCRIPTION } from "./preview.js";

/** What a render tells the design loop (the server renders in Node, Partailor Online in a web worker). */
export interface RenderOutcome {
  ok: boolean;
  bbox?: BoundingBox;
  params: Param[];
  echoes: string[];
  warnings: string[];
  errors: string[];
  triangles: number;
  /** Triangle soup of the result (9 floats per triangle), for the preview image. */
  positions?: Float32Array;
}

type MessageParam = Anthropic.Beta.BetaMessageParam;
type Message = Anthropic.Beta.BetaMessage;
type StreamParams = Anthropic.Beta.MessageCreateParamsStreaming;

export const MODEL = "claude-opus-5-6";
export const MAX_RENDERS_PER_TURN = 8;

/** The subset of the SDK's message stream the loop uses (lets tests pass a fake). */
export interface MessageStreamLike {
  on(event: "text", cb: (delta: string) => void): unknown;
  finalMessage(): Promise<Message>;
}
export type StreamFactory = (params: Omit<StreamParams, "stream">, signal?: AbortSignal) => MessageStreamLike;

export function sdkStreamFactory(client: Anthropic): StreamFactory {
  return (params, signal) => client.beta.messages.stream(params, signal ? { signal } : undefined);
}

export type DesignEvent =
  | { type: "text"; delta: string }
  | { type: "render"; attempt: number; ok: boolean; errors: string[]; warnings: string[]; size?: [number, number, number] }
  | { type: "code"; code: string };

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
}

export interface TurnResult {
  history: MessageParam[];
  /** Last code that rendered successfully in this turn, if any. */
  code?: string;
  reply: string;
  usage: Usage;
  renders: number;
  model: string;
}

export class DesignError extends Error {
  constructor(
    readonly code: "refusal" | "max_tokens" | "no_reply" | "aborted",
    message: string,
  ) {
    super(message);
  }
}

// USD per million tokens. Fallback models (server-side refusal fallback) are priced by the model that answered.
type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
const PRICES: Record<string, Price> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};
// Haiku 5.5 bills prompts over 100K tokens at a second, higher rate card.
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 };

const FREE: Price = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** Claude prices; other providers' models are not priced here (their cost shows on the provider's bill). */
function priceFor(model: string, promptTokens: number): Price {
  if (!model.startsWith("claude-")) return FREE;
  if (model.startsWith("claude-haiku-5-5") && promptTokens > 100_000) return HAIKU_LONG;
  return PRICES[model] ?? PRICES[MODEL]!;
}

/** Models with server-side refusal fallback (Claude except Haiku 5.5). */
const hasFallback = (model: string) => model.startsWith("claude-") && !model.startsWith("claude-haiku");

const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };

export function addUsage(total: Usage, message: Message): Usage {
  const u = message.usage;
  const input = u.input_tokens ?? 0;
  const output = u.output_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const price = priceFor(message.model, input + read + write);
  const cost = (input * price.input + output * price.output + read * price.cacheRead + write * price.cacheWrite) / 1e6;
  return {
    inputTokens: total.inputTokens + input,
    outputTokens: total.outputTokens + output,
    cacheReadTokens: total.cacheReadTokens + read,
    cacheWriteTokens: total.cacheWriteTokens + write,
    costUsd: total.costUsd + cost,
  };
}

export const RENDER_TOOL: Anthropic.Beta.BetaTool = {
  name: "render_part",
  description:
    "Render OpenSCAD code with partailor.scad, BOSL2 and the user's active tolerance profile. Returns errors, " +
    "warnings, echo output, the bounding box in mm, the customizer parameters found and, unless the user switched " +
    "previews off, a preview image (eight views). Call it after writing or " +
    "changing the code; the last code that renders without errors is what the user sees.",
  input_schema: {
    type: "object",
    properties: { code: { type: "string", description: "The complete OpenSCAD source of the part." } },
    required: ["code"],
    additionalProperties: false,
  },
  eager_input_streaming: true,
};

/** A render, plus a PNG preview when it succeeded. */
export type Renderer = (code: string) => Promise<RenderOutcome & { preview?: Uint8Array }>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Base64 without Node's Buffer, so the loop also runs in the browser. */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function renderReport(r: RenderOutcome): string {
  return JSON.stringify({
    ok: r.ok,
    errors: r.errors.slice(0, 10),
    warnings: r.warnings.slice(0, 10),
    echo: r.echoes.slice(0, 20),
    ...(r.bbox
      ? { bounding_box_mm: { size: r.bbox.size.map(round2), min: r.bbox.min.map(round2), max: r.bbox.max.map(round2) } }
      : {}),
    parameters: r.params.map((p) => ({ name: p.name, type: p.type, default: p.default, group: p.group })),
    triangles: r.triangles,
  });
}

function toolContent(r: Awaited<ReturnType<Renderer>>): Anthropic.Beta.BetaToolResultBlockParam["content"] {
  if (!r.preview) return renderReport(r);
  return [
    { type: "text", text: `${renderReport(r)}\n${PREVIEW_DESCRIPTION}` },
    { type: "image", source: { type: "base64", media_type: "image/png", data: toBase64(r.preview) } },
  ];
}

export interface UserImage {
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  data: string;
}

export interface TurnOptions {
  stream: StreamFactory;
  render: Renderer;
  system: string;
  history: MessageParam[];
  userText: string;
  /** Photos the user attached to this message (base64, already downscaled by the browser). */
  userImages?: UserImage[];
  onEvent?: (e: DesignEvent) => void;
  /** What each answered request cost, as soon as it is known: also counts turns that are stopped or fail later. */
  onSpend?: (costUsd: number, model: string) => void;
  signal?: AbortSignal;
  maxRenders?: number;
  /** Defaults to MODEL at effort "high". */
  model?: string;
  effort?: "low" | "medium" | "high";
}

export async function runDesignTurn(opts: TurnOptions): Promise<TurnResult> {
  const { stream, render, system, onEvent = () => {}, signal } = opts;
  const maxRenders = opts.maxRenders ?? MAX_RENDERS_PER_TURN;
  const content: MessageParam["content"] = opts.userImages?.length
    ? [
        ...opts.userImages.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.data } })),
        { type: "text" as const, text: opts.userText },
      ]
    : opts.userText;
  const messages: MessageParam[] = [...opts.history, { role: "user", content }];
  let usage: Usage = NO_USAGE;
  let renders = 0;
  let code: string | undefined;
  let jsonRetries = 0;
  let requested = opts.model ?? MODEL;
  let model = requested;
  let requests = 0;

  while (true) {
    if (signal?.aborted) throw new DesignError("aborted", "Cancelled");
    // Safety net if the model keeps calling tools after the render limit.
    // The history then ends with tool results, which the next user message simply follows.
    if (++requests > maxRenders + 4) return { history: messages, ...(code ? { code } : {}), reply: "", usage, renders, model };
    const s = stream(
      {
        model: requested,
        max_tokens: 64000,
        // Thinking blocks from earlier turns are bound to the conversation they came from. When the
        // system prompt changes (app update) or the model switches, drop those blocks instead of failing.
        betas: ["thinking-binding-controls-2026-08-01", ...(hasFallback(requested) ? ["server-side-fallback-2026-07-01"] : [])],
        ...(hasFallback(requested) ? { fallbacks: "default" as const } : {}),
        thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        output_config: { effort: opts.effort ?? "high" },
        // Breakpoint on the (static) system prompt plus automatic caching of the conversation.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        cache_control: { type: "ephemeral" },
        tools: [RENDER_TOOL],
        messages,
      },
      signal,
    );
    s.on("text", (delta) => onEvent({ type: "text", delta }));

    let message: Message;
    try {
      message = await s.finalMessage();
      jsonRetries = 0;
    } catch (err) {
      if (signal?.aborted) throw new DesignError("aborted", "Cancelled");
      // A Claude model that is retired or closed to this account: carry on with another one; the reply names the model that answered.
      const next = replacementModel(err, requested);
      if (next) {
        requested = next;
        continue;
      }
      // Unparseable streamed tool input or a dropped connection: re-issue the request. API errors propagate.
      if (err instanceof Anthropic.APIError) throw err;
      if (jsonRetries++ >= 2) {
        // The SDK's own errors here are streams that ended early.
        if (err instanceof Anthropic.AnthropicError) throw new Anthropic.APIConnectionError({ message: err.message, cause: err });
        throw err;
      }
      continue;
    }
    usage = addUsage(usage, message);
    opts.onSpend?.(addUsage(NO_USAGE, message).costUsd, message.model);
    model = message.model;

    if (message.stop_reason === "refusal") {
      const why = message.stop_details && "explanation" in message.stop_details ? message.stop_details.explanation : undefined;
      throw new DesignError("refusal", why ?? "The request was declined.");
    }
    if (message.stop_reason === "max_tokens") {
      throw new DesignError("max_tokens", "The response was too long and got cut off.");
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }

    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    messages.push({ role: "assistant", content: message.content });

    if (toolUses.length === 0) {
      const reply = message.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (!reply && !code) throw new DesignError("no_reply", "The model finished without a reply or a part.");
      return { history: messages, ...(code ? { code } : {}), reply, usage, renders, model };
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const tool of toolUses) {
      const input = tool.input as { code?: unknown } | null;
      if (tool.name !== "render_part" || typeof input?.code !== "string" || input.code.trim() === "") {
        results.push({
          type: "tool_result",
          tool_use_id: tool.id,
          is_error: true,
          content: JSON.stringify({ INVALID_INPUT: "render_part expects {code: string}" }),
        });
        continue;
      }
      if (renders >= maxRenders) {
        results.push({
          type: "tool_result",
          tool_use_id: tool.id,
          is_error: true,
          content: "Render limit for this message reached. Do not call tools again; tell the user what works and what is still open.",
        });
        continue;
      }
      renders++;
      const r = await render(input.code).catch((e: unknown) => {
        // A stopped turn also stops its render.
        throw signal?.aborted ? new DesignError("aborted", "Cancelled") : e;
      });
      onEvent({
        type: "render",
        attempt: renders,
        ok: r.ok,
        errors: r.errors,
        warnings: r.warnings,
        ...(r.bbox ? { size: r.bbox.size } : {}),
      });
      if (r.ok) {
        code = input.code;
        onEvent({ type: "code", code });
      }
      results.push({ type: "tool_result", tool_use_id: tool.id, is_error: !r.ok, content: toolContent(r) });
    }
    messages.push({ role: "user", content: results });
  }
}
