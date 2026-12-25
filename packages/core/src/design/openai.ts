/**
 * Runs the design loop against any OpenAI-compatible chat completions API (OpenAI, Mistral, OpenRouter, Ollama,
 * LM Studio, …). The conversation stays in the Anthropic message format the rest of Partailor uses: requests are
 * translated on the way out, the streamed answer is turned back into an Anthropic message. Errors are raised as the
 * Anthropic SDK's error classes, so the loop and the error classification treat both providers alike.
 */
import Anthropic from "@anthropic-ai/sdk";
import { randomId } from "../random.js";
import type { MessageStreamLike, StreamFactory } from "./agent.js";

type MessageParam = Anthropic.Beta.BetaMessageParam;
type Message = Anthropic.Beta.BetaMessage;

export interface OpenAIConfig {
  /** API base, e.g. https://api.openai.com/v1 (chat completions live at `${baseUrl}/chat/completions`). */
  baseUrl: string;
  apiKey?: string;
  model: string;
  /** Whether the model takes images: photos and render previews are sent only then. */
  vision: boolean;
}

/** Known services; "custom" is any other OpenAI-compatible server. */
export const OPENAI_PRESETS = {
  openai: "https://api.openai.com/v1",
  mistral: "https://api.mistral.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  ollama: "http://localhost:11434/v1",
} as const;

/** A usable base URL (http or https, no trailing slash, no query), or undefined. */
export function cleanBaseUrl(input: string): string | undefined {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password || url.search || url.hash) return undefined;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

// --- Request -------------------------------------------------------------------------------------------------

type OAContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
export type OAMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: OAContent }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

type Block = Anthropic.Beta.BetaContentBlockParam;
type ImageSource = { type: string; media_type?: string; data?: string };

const imageUrl = (src: ImageSource) => (src.type === "base64" && src.data ? `data:${src.media_type};base64,${src.data}` : undefined);

/** Anthropic messages → OpenAI messages. Thinking and server-tool blocks have no counterpart and are left out. */
export function toOpenAIMessages(system: string, messages: MessageParam[], vision: boolean): OAMessage[] {
  const out: OAMessage[] = [{ role: "system", content: system }];
  for (const m of messages) {
    const blocks = (typeof m.content === "string" ? [{ type: "text", text: m.content }] : (m.content ?? [])) as Block[];
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
      const calls = blocks
        .filter((b): b is Anthropic.Beta.BetaToolUseBlockParam => b.type === "tool_use")
        .map((b) => ({ id: b.id, type: "function" as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      if (!text && !calls.length) continue;
      out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    // User turn: tool results become tool messages; their images (render previews) follow in one user message,
    // since tool messages carry text only.
    const parts: Exclude<OAContent, string> = [];
    const previews: Exclude<OAContent, string> = [];
    for (const b of blocks) {
      if (b.type === "text") parts.push({ type: "text", text: b.text });
      else if (b.type === "image") {
        const url = imageUrl(b.source as ImageSource);
        if (vision && url) parts.push({ type: "image_url", image_url: { url } });
      } else if (b.type === "tool_result") {
        const content = typeof b.content === "string" || b.content === undefined ? [{ type: "text" as const, text: b.content ?? "" }] : b.content;
        const text = content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n");
        out.push({ role: "tool", tool_call_id: b.tool_use_id, content: b.is_error ? `ERROR: ${text}` : text });
        for (const c of content) {
          const url = c.type === "image" ? imageUrl(c.source as ImageSource) : undefined;
          if (vision && url) previews.push({ type: "image_url", image_url: { url } });
        }
      }
    }
    if (previews.length) out.push({ role: "user", content: [{ type: "text", text: "Render preview of the tool result above:" }, ...previews] });
    if (parts.length) {
      const onlyText = parts.every((p) => p.type === "text");
      out.push({ role: "user", content: onlyText ? parts.map((p) => (p as { text: string }).text).join("\n") : parts });
    }
  }
  return out;
}

export function toOpenAITools(tools: Anthropic.Beta.BetaToolUnion[] | undefined) {
  return (tools ?? [])
    .filter((t): t is Anthropic.Beta.BetaTool => "input_schema" in t)
    .map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description ?? "", parameters: t.input_schema } }));
}

// --- Response ------------------------------------------------------------------------------------------------

/** Some servers send content as a list of parts (text, thinking, …) and tool arguments as an object. */
type ChunkContent = string | null | { type?: string; text?: unknown }[];
type ToolCallDelta = { index?: number; id?: string; function?: { name?: string; arguments?: string | object | null } };

interface Chunk {
  model?: string;
  choices?: {
    delta?: { content?: ChunkContent; tool_calls?: ToolCallDelta[] | null };
    finish_reason?: string | null;
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: unknown;
}

type ToolCall = { id?: string; name: string; args: string };

function isJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

/** Tool call ids must suit both APIs (Anthropic allows letters, digits, _ and -). */
const safeId = (id: string | undefined) => (id ? id.replace(/[^A-Za-z0-9_-]/g, "_") : "") || `call_${randomId().replace(/-/g, "")}`;

/** The visible text of a message's content; thinking and other parts are left out. */
function textOf(content: ChunkContent | undefined): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((p) => (p && (p.type === undefined || p.type === "text") && typeof p.text === "string" ? p.text : "")).join("");
}

/** Collects streamed chunks into one Anthropic-style message. */
export class Accumulator {
  text = "";
  model: string;
  finish: string | null = null;
  usage = { input: 0, output: 0 };
  private calls: ToolCall[] = [];
  /** The call each index of the stream belongs to. */
  private slots = new Map<number, ToolCall>();

  constructor(model: string) {
    this.model = model;
  }

  /** Adds a chunk; returns the text it added. */
  add(chunk: Chunk): string {
    if (chunk.model) this.model = chunk.model;
    if (chunk.usage) this.usage = { input: chunk.usage.prompt_tokens ?? 0, output: chunk.usage.completion_tokens ?? 0 };
    const choice = chunk.choices?.[0];
    if (!choice) return "";
    if (choice.finish_reason) this.finish = choice.finish_reason;
    for (const tc of choice.delta?.tool_calls ?? []) {
      const args = tc.function?.arguments;
      const argText = !args ? "" : typeof args === "string" ? args : JSON.stringify(args);
      const i = tc.index ?? this.calls.length;
      let call = this.slots.get(i);
      // Some servers give every call the same index: after complete arguments, more can only be the next call.
      const another = argText.trim() !== "" || (!!tc.function?.name && !!tc.id && tc.id !== call?.id);
      if (!call || (another && isJson(call.args))) {
        call = { name: "", args: "" };
        this.slots.set(i, call);
        this.calls.push(call);
      }
      if (tc.id) call.id = tc.id;
      // Usually the name comes once (or in pieces); some servers repeat it in every chunk.
      if (tc.function?.name && tc.function.name !== call.name) call.name += tc.function.name;
      call.args += argText;
    }
    const delta = textOf(choice.delta?.content);
    this.text += delta;
    return delta;
  }

  /** The message; throws when a tool call's arguments are not valid JSON (the loop then asks again). */
  message(): Message {
    // Cut off at the length limit: a tool call is incomplete then, and asking again would end the same way.
    const cutOff = this.finish === "length";
    const ids = new Set<string>();
    const toolUses = (cutOff ? [] : this.calls).map((c) => {
      let input: unknown;
      try {
        input = c.args.trim() ? JSON.parse(c.args) : {};
      } catch {
        throw new Error(`Tool call arguments are not valid JSON: ${c.args.slice(0, 200)}`);
      }
      // Two calls with one id: their results could not be told apart.
      let id = safeId(c.id);
      if (ids.has(id)) id = safeId(undefined);
      ids.add(id);
      return { type: "tool_use" as const, id, name: c.name, input };
    });
    const stop = toolUses.length ? "tool_use" : cutOff ? "max_tokens" : this.finish === "content_filter" ? "refusal" : "end_turn";
    return {
      id: `msg_${randomId().replace(/-/g, "")}`,
      type: "message",
      role: "assistant",
      model: this.model,
      content: [...(this.text.trim() ? [{ type: "text" as const, text: this.text, citations: null }] : []), ...toolUses],
      stop_reason: stop,
      stop_sequence: null,
      usage: { input_tokens: this.usage.input, output_tokens: this.usage.output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    } as unknown as Message;
  }
}

function headers(config: OpenAIConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    // OpenRouter lists the app by these in its dashboard; nothing like it goes to other servers.
    ...(new URL(config.baseUrl).hostname === "openrouter.ai" ? { "HTTP-Referer": "https://github.com/dhirschi/partailor", "X-Title": "Partailor" } : {}),
  };
}

/** An error body in the shape classifyError reads: OpenAI-style, or Ollama's {error: "text"}, or plain text. */
function errorBody(inner: unknown, fallback: string): { message: string; type?: string } {
  if (inner && typeof inner === "object" && typeof (inner as { message?: unknown }).message === "string") return inner as { message: string; type?: string };
  return { message: typeof inner === "string" && inner ? inner : fallback };
}

async function apiError(res: Response): Promise<Error> {
  const text = await res.text().catch(() => "");
  let body: { error?: unknown } | undefined;
  try {
    body = JSON.parse(text) as { error?: unknown };
  } catch {
    body = undefined;
  }
  // The HTML error page of a proxy in between says nothing useful.
  const plain = /^\s*</.test(text) ? "" : text.trim().slice(0, 300);
  const error = errorBody(body?.error, plain || `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`);
  return Anthropic.APIError.generate(res.status, { error }, error.message, res.headers);
}

/** An error the server reports inside an answer that began well. */
function answerError(inner: unknown): Error {
  const error = errorBody(inner, "The AI provider reported an error.");
  const code = Number((inner as { code?: unknown } | null)?.code);
  // Without headers the SDK takes it for a connection error.
  return Anthropic.APIError.generate(code >= 400 && code < 600 ? code : 500, { error }, error.message, new Headers());
}

/** The address answers, but not as an OpenAI-compatible API (a web page, an address without /v1, …). */
function notAnApi(baseUrl: string): Error {
  const message = `${baseUrl} did not answer like an OpenAI-compatible API. Check the address; it usually ends in /v1.`;
  return Anthropic.APIError.generate(422, { error: { message } }, message, new Headers());
}

type Fetch = typeof fetch;

/** A stream factory for the design loop that talks to an OpenAI-compatible API. */
export function openaiStreamFactory(config: OpenAIConfig, doFetch: Fetch = fetch): StreamFactory {
  return (params, signal) => {
    const listeners: ((delta: string) => void)[] = [];
    const system = Array.isArray(params.system) ? params.system.map((s) => s.text).join("\n") : (params.system ?? "");
    const body = {
      model: config.model,
      stream: true,
      messages: toOpenAIMessages(system, params.messages, config.vision),
      tools: toOpenAITools(params.tools),
    };
    const done = (async () => {
      let res: Response;
      try {
        res = await doFetch(`${config.baseUrl}/chat/completions`, { method: "POST", headers: headers(config), body: JSON.stringify(body), ...(signal ? { signal } : {}) });
      } catch (e) {
        if (signal?.aborted) throw e;
        throw new Anthropic.APIConnectionError({ message: `Could not reach ${config.baseUrl}: ${(e as Error).message}`, cause: e as Error });
      }
      if (!res.ok) throw await apiError(res);
      const acc = new Accumulator(config.model);
      const take = (chunk: Chunk) => {
        if (chunk.error) throw answerError(chunk.error);
        const delta = acc.add(chunk);
        if (delta) for (const l of listeners) l(delta);
      };
      const lost = (e: unknown) => (signal?.aborted ? e : new Anthropic.APIConnectionError({ message: `The connection to ${config.baseUrl} broke off: ${(e as Error).message}`, cause: e as Error }));
      const parse = (json: string): unknown => {
        try {
          return JSON.parse(json);
        } catch {
          throw notAnApi(config.baseUrl);
        }
      };
      // Some servers answer without streaming; take the whole message then.
      if (!(res.headers.get("content-type") ?? "").includes("text/event-stream")) {
        const body = await res.text().catch((e: unknown) => {
          throw lost(e);
        });
        const whole = parse(body) as { model?: string; choices?: { message?: { content?: ChunkContent; tool_calls?: ToolCallDelta[] | null }; finish_reason?: string }[]; usage?: Chunk["usage"]; error?: unknown } | null;
        if (!whole?.error && !Array.isArray(whole?.choices)) throw notAnApi(config.baseUrl);
        const choice = whole.choices?.[0];
        take({
          ...(whole.error ? { error: whole.error } : {}),
          ...(whole.model ? { model: whole.model } : {}),
          usage: whole.usage ?? null,
          choices: [{ delta: { content: choice?.message?.content ?? "", tool_calls: (choice?.message?.tool_calls ?? []).map((c, index) => ({ ...c, index })) }, finish_reason: choice?.finish_reason ?? null }],
        });
        return acc.message();
      }
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      /** Takes one line of the stream; true at its end marker. */
      const line = (raw: string): boolean => {
        const text = raw.trim();
        if (!text.startsWith("data:")) return false;
        const data = text.slice(5).trim();
        if (data === "[DONE]") return true;
        if (data) take(parse(data) as Chunk);
        return false;
      };
      for (;;) {
        const { value, done: end } = await reader.read().catch((e: unknown) => {
          throw lost(e);
        });
        if (end) {
          line(buffer);
          return acc.message();
        }
        buffer += value;
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const next = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (line(next)) {
            // Some servers keep the connection open after the end.
            void reader.cancel().catch(() => {});
            return acc.message();
          }
        }
      }
    })();
    // The loop always awaits finalMessage(); this only keeps an early failure from counting as unhandled.
    done.catch(() => {});
    const stream: MessageStreamLike = {
      on(_event, cb) {
        listeners.push(cb);
        return stream;
      },
      finalMessage: () => done,
    };
    return stream;
  };
}

/** The model ids a server offers (GET /models); throws the same errors as a design request. */
export async function listModels(config: Omit<OpenAIConfig, "model" | "vision">, doFetch: Fetch = fetch): Promise<string[]> {
  let res: Response;
  try {
    res = await doFetch(`${config.baseUrl}/models`, { headers: headers({ ...config, model: "", vision: false }), signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new Anthropic.APIConnectionError({ message: `Could not reach ${config.baseUrl}: ${(e as Error).message}`, cause: e as Error });
  }
  if (!res.ok) throw await apiError(res);
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[]; models?: { id?: unknown; name?: unknown }[] } | null;
  const list = body?.data ?? body?.models;
  if (!Array.isArray(list)) throw notAnApi(config.baseUrl);
  return [...new Set(list.map((m) => (typeof m.id === "string" ? m.id : typeof (m as { name?: unknown }).name === "string" ? (m as { name: string }).name : "")).filter(Boolean))].sort();
}
