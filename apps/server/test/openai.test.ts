import type Anthropic from "@anthropic-ai/sdk";
import { defaultProfile } from "@partailor/core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { classifyError, runDesignTurn, type DesignEvent, cleanBaseUrl, listModels, openaiStreamFactory, toOpenAIMessages, type OpenAIConfig } from "@partailor/core/design";

const CONFIG: OpenAIConfig = { baseUrl: "https://api.example.test/v1", apiKey: "sk-test-123", model: "gpt-test", vision: true };
const CODE = "include <partailor.scad>\ncube([10, 10, 10]);";
const PNG = "iVBORw0KGgo=";

/** A streamed chat completion made of the given chunks. */
function sse(chunks: object[]): Response {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}
const textChunks = (text: string, model = "gpt-test-2026") => [
  { model, choices: [{ delta: { content: text.slice(0, 3) } }] },
  { model, choices: [{ delta: { content: text.slice(3) }, finish_reason: "stop" }] },
];
const toolChunks = (code: string, id = "call_1") => {
  const args = JSON.stringify({ code });
  return [
    { choices: [{ delta: { content: "Ich rendere." } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name: "render_part", arguments: args.slice(0, 10) } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(10) } }] }, finish_reason: "tool_calls" }] },
  ];
};

/** A fetch that answers chat completions from a script and records the requests. */
function fakeFetch(answers: (Response | (() => Response))[], models = ["gpt-test", "gpt-other"]) {
  const requests: { url: string; body: unknown; headers: Record<string, string> }[] = [];
  const doFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (url.endsWith("/models")) {
      if (headers.Authorization !== "Bearer sk-test-123") return new Response(JSON.stringify({ error: { message: "Incorrect API key", type: "invalid_request_error" } }), { status: 401 });
      return new Response(JSON.stringify({ object: "list", data: models.map((id) => ({ id })) }), { headers: { "content-type": "application/json" } });
    }
    requests.push({ url, body: JSON.parse(String(init?.body)), headers });
    const next = answers.shift();
    if (!next) throw new Error("no more answers");
    return typeof next === "function" ? next() : next;
  }) as typeof fetch;
  return { doFetch, requests };
}

const okRender = async () => ({ ok: true, errors: [], warnings: [], echoes: [], params: [], triangles: 12, bbox: { min: [0, 0, 0], max: [10, 10, 10], size: [10, 10, 10] } as never });

describe("cleanBaseUrl", () => {
  it("accepts http(s) and strips the trailing slash", () => {
    expect(cleanBaseUrl(" https://api.openai.com/v1/ ")).toBe("https://api.openai.com/v1");
    expect(cleanBaseUrl("http://192.168.1.5:11434/v1")).toBe("http://192.168.1.5:11434/v1");
    for (const bad of ["ftp://x/v1", "file:///etc/passwd", "not a url", "https://user:pw@x/v1", "https://x/v1?a=1"]) expect(cleanBaseUrl(bad)).toBeUndefined();
  });
});

describe("toOpenAIMessages", () => {
  const history: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } }, { type: "text", text: "Halter" }] },
    {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "hm", signature: "sig" },
        { type: "text", text: "Mache ich." },
        { type: "tool_use", id: "toolu_1", name: "render_part", input: { code: CODE } },
      ],
    },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "toolu_1", content: [{ type: "text", text: '{"ok":true}' }, { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }] }],
    },
    { role: "assistant", content: [{ type: "text", text: "Fertig." }] },
    { role: "user", content: "Dicker bitte" },
  ];

  it("translates text, photos, tool calls and results; thinking is left out", () => {
    const out = toOpenAIMessages("SYS", history, true);
    expect(out.map((m) => m.role)).toEqual(["system", "user", "assistant", "tool", "user", "assistant", "user"]);
    expect(out[1]).toEqual({ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } }, { type: "text", text: "Halter" }] });
    expect(out[2]).toEqual({ role: "assistant", content: "Mache ich.", tool_calls: [{ id: "toolu_1", type: "function", function: { name: "render_part", arguments: JSON.stringify({ code: CODE }) } }] });
    expect(out[3]).toEqual({ role: "tool", tool_call_id: "toolu_1", content: '{"ok":true}' });
    // The render preview follows the tool message as a user message.
    expect(JSON.stringify(out[4])).toContain(`data:image/png;base64,${PNG}`);
    expect(out[6]).toEqual({ role: "user", content: "Dicker bitte" });
  });

  it("sends no images to a model without vision", () => {
    const out = toOpenAIMessages("SYS", history, false);
    expect(JSON.stringify(out)).not.toContain("image_url");
    expect(out[1]).toEqual({ role: "user", content: "Halter" });
  });
});

describe("openaiStreamFactory", () => {
  it("streams text and assembles split tool calls into an Anthropic message", async () => {
    const { doFetch, requests } = fakeFetch([sse(toolChunks(CODE, "call.weird/id"))]);
    const stream = openaiStreamFactory(CONFIG, doFetch)({ model: "x", max_tokens: 10, system: [{ type: "text", text: "SYS" }], messages: [{ role: "user", content: "hi" }], tools: [] });
    const deltas: string[] = [];
    stream.on("text", (d) => deltas.push(d));
    const msg = await stream.finalMessage();
    expect(deltas.join("")).toBe("Ich rendere.");
    expect(msg.stop_reason).toBe("tool_use");
    expect(msg.content).toEqual([
      { type: "text", text: "Ich rendere.", citations: null },
      { type: "tool_use", id: "call_weird_id", name: "render_part", input: { code: CODE } },
    ]);
    expect(requests[0]!.url).toBe("https://api.example.test/v1/chat/completions");
    expect(requests[0]!.headers.Authorization).toBe("Bearer sk-test-123");
    expect(requests[0]!.headers["X-Title"]).toBeUndefined();
    expect(requests[0]!.body).toMatchObject({ model: "gpt-test", stream: true, messages: [{ role: "system", content: "SYS" }, { role: "user", content: "hi" }] });
  });

  const ask = (answer: Response) => openaiStreamFactory(CONFIG, fakeFetch([answer]).doFetch)({ model: "x", max_tokens: 10, messages: [] }).finalMessage();
  const fails = async (p: Promise<unknown>) => classifyError(await p.then(() => undefined, (e: unknown) => e));

  it("reads common variations of the format", async () => {
    // Content as a list of parts (thinking left out), tool arguments as an object, the name in every chunk.
    const parts = await ask(sse([{ choices: [{ delta: { content: [{ type: "thinking", thinking: [{ type: "text", text: "hm" }] }, { type: "text", text: "Hallo" }] }, finish_reason: "stop" }] }]));
    expect(parts.content).toEqual([{ type: "text", text: "Hallo", citations: null }]);
    const call = (fn: object) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c", function: fn }] } }] });
    expect((await ask(sse([call({ name: "render_part", arguments: { code: CODE } })]))).content).toMatchObject([{ name: "render_part", input: { code: CODE } }]);
    const json = JSON.stringify({ code: CODE });
    expect((await ask(sse([call({ name: "render_part", arguments: json.slice(0, 9) }), call({ name: "render_part", arguments: json.slice(9) })]))).content).toMatchObject([{ name: "render_part", input: { code: CODE } }]);
  });

  it("keeps two tool calls apart that a server numbers the same", async () => {
    const delta = (tc: object) => ({ choices: [{ delta: { tool_calls: [tc] } }] });
    const [a, b] = ["cube(1);", "cube(2);"].map((code) => JSON.stringify({ code })) as [string, string];
    const both = [{ name: "render_part", input: { code: "cube(1);" } }, { name: "render_part", input: { code: "cube(2);" } }];
    // The same index: each call whole, or the second one in pieces.
    const whole = (id: string | undefined, args: string) => delta({ index: 0, ...(id ? { id } : {}), function: { name: "render_part", arguments: args } });
    expect((await ask(sse([whole("a", a), whole("b", b)]))).content).toMatchObject(both);
    expect((await ask(sse([whole(undefined, a), whole(undefined, b)]))).content).toMatchObject(both);
    expect((await ask(sse([whole("a", a), whole("b", ""), delta({ index: 0, function: { arguments: b.slice(0, 5) } }), delta({ index: 0, function: { arguments: b.slice(5) } })]))).content).toMatchObject(both);
    // The same id: the results could not be told apart.
    const ids = (await ask(sse([whole("a", a), delta({ index: 1, id: "a", function: { name: "render_part", arguments: b } })]))).content.map((c) => (c as { id: string }).id);
    expect(ids[0]).toBe("a");
    expect(new Set(ids).size).toBe(2);
  });

  it("says that the answer was cut off in the middle of a tool call", async () => {
    const msg = await ask(sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c", function: { name: "render_part", arguments: '{"code": "cu' } }] }, finish_reason: "length" }] }]));
    expect(msg).toMatchObject({ stop_reason: "max_tokens", content: [] });
  });

  it("ends at [DONE] even when the connection stays open", async () => {
    const body = new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')) });
    expect((await ask(new Response(body, { headers: { "content-type": "text/event-stream" } }))).content).toMatchObject([{ text: "Hi" }]);
  });

  it("explains broken connections, web pages and errors inside the stream", async () => {
    const broken = new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"H"}}]}\n\n')), pull: (c) => c.error(new Error("socket hang up")) });
    expect((await fails(ask(new Response(broken, { headers: { "content-type": "text/event-stream" } })))).code).toBe("connection");
    expect(await fails(ask(new Response("<html>Login</html>", { headers: { "content-type": "text/html" } })))).toMatchObject({ code: "api", detail: expect.stringContaining("/v1") });
    expect(await fails(ask(sse([{ error: { message: "slow down", code: 429 } }])))).toEqual({ code: "rate_limit", detail: "slow down" });
    expect(await fails(ask(sse([{ error: "out of memory" }])))).toEqual({ code: "server", detail: "out of memory" });
    expect(await fails(ask(new Response("<html>Bad gateway</html>", { status: 502 })))).toMatchObject({ code: "server", detail: "HTTP 502" });
    const page = (async () => new Response("<html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    expect((await fails(listModels(CONFIG, page))).detail).toContain("/v1");
  });

  it("also takes an answer that is not streamed", async () => {
    const whole = { model: "m", choices: [{ message: { content: "Hallo" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 2 } };
    const { doFetch } = fakeFetch([new Response(JSON.stringify(whole), { headers: { "content-type": "application/json" } })]);
    const msg = await openaiStreamFactory(CONFIG, doFetch)({ model: "x", max_tokens: 10, messages: [] }).finalMessage();
    expect(msg).toMatchObject({ content: [{ type: "text", text: "Hallo" }], stop_reason: "end_turn", usage: { input_tokens: 5, output_tokens: 2 } });
  });
});

describe("design turn with an OpenAI-compatible model", () => {
  it("renders through the tool and keeps the history in Anthropic format, without a cost", async () => {
    const { doFetch, requests } = fakeFetch([sse(toolChunks(CODE)), sse(textChunks("Fertig."))]);
    const events: DesignEvent[] = [];
    const result = await runDesignTurn({
      stream: openaiStreamFactory(CONFIG, doFetch),
      render: okRender,
      system: "SYS",
      history: [],
      userText: "Würfel",
      onEvent: (e) => events.push(e),
      model: CONFIG.model,
    });
    expect(result.code).toBe(CODE);
    expect(result.reply).toBe("Fertig.");
    expect(result.model).toBe("gpt-test-2026");
    expect(result.usage.costUsd).toBe(0);
    expect(result.history.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(events.filter((e) => e.type === "render")).toHaveLength(1);
    // The second request carries the tool call and its result.
    const second = requests[1]!.body as { messages: { role: string }[]; tools: { function: { name: string } }[] };
    expect(second.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "tool"]);
    expect(second.tools[0]!.function.name).toBe("render_part");
  });

  it("asks again when tool arguments are broken JSON", async () => {
    const broken = [{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c", function: { name: "render_part", arguments: "{oops" } }] }, finish_reason: "tool_calls" }] }];
    const { doFetch, requests } = fakeFetch([sse(broken), sse(textChunks("Ok."))]);
    const result = await runDesignTurn({ stream: openaiStreamFactory(CONFIG, doFetch), render: okRender, system: "S", history: [], userText: "x", model: "gpt-test" });
    expect(result.reply).toBe("Ok.");
    expect(requests).toHaveLength(2);
  });

  it("reports API and connection errors like Anthropic's", async () => {
    const unauthorized = new Response(JSON.stringify({ error: { message: "Incorrect API key provided", type: "invalid_request_error" } }), { status: 401 });
    const { doFetch } = fakeFetch([unauthorized]);
    const err = await runDesignTurn({ stream: openaiStreamFactory(CONFIG, doFetch), render: okRender, system: "S", history: [], userText: "x" }).catch((e) => e);
    expect(classifyError(err)).toEqual({ code: "auth", detail: "Incorrect API key provided" });

    const ollama = new Response(JSON.stringify({ error: "model \"llama9\" not found" }), { status: 404 });
    const err404 = await openaiStreamFactory(CONFIG, fakeFetch([ollama]).doFetch)({ model: "x", max_tokens: 1, messages: [] }).finalMessage().catch((e) => e);
    expect(classifyError(err404)).toEqual({ code: "model_gone", detail: 'model "llama9" not found' });

    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const err2 = await openaiStreamFactory(CONFIG, offline)({ model: "x", max_tokens: 1, messages: [] }).finalMessage().catch((e) => e);
    expect(classifyError(err2).code).toBe("connection");
  });

  it("lists models", async () => {
    expect(await listModels(CONFIG, fakeFetch([]).doFetch)).toEqual(["gpt-other", "gpt-test"]);
  });
});

describe("HTTP API with an OpenAI-compatible provider", () => {
  let dir: string;
  const savedKey = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-oa-"));
    process.env.PARTAILOR_DATA_DIR = dir;
    delete process.env.ANTHROPIC_API_KEY;
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (savedKey) process.env.ANTHROPIC_API_KEY = savedKey;
  });

  it("checks the connection, stores it without returning the key, and designs with it", async () => {
    const { doFetch, requests } = fakeFetch([sse(toolChunks(CODE)), sse(textChunks("Fertig."))]);
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", openaiFetch: doFetch });
    const put = (payload: object) => app.inject({ method: "PUT", url: "/api/settings/openai", payload });

    expect((await put({ baseUrl: "file:///etc", model: "m" })).json()).toEqual({ error: "invalid_base_url" });
    expect((await put({ baseUrl: CONFIG.baseUrl, model: " " })).json()).toEqual({ error: "invalid_model" });
    const wrongKey = await put({ baseUrl: CONFIG.baseUrl, apiKey: "sk-wrong", model: "gpt-test" });
    expect(wrongKey.json()).toEqual({ error: "provider_error", code: "auth", detail: "Incorrect API key" });

    const models = await app.inject({ method: "POST", url: "/api/settings/openai/models", payload: { baseUrl: CONFIG.baseUrl + "/", apiKey: CONFIG.apiKey } });
    expect(models.json()).toEqual({ models: ["gpt-other", "gpt-test"] });

    const ok = await put({ baseUrl: CONFIG.baseUrl, apiKey: CONFIG.apiKey, model: "gpt-test", vision: false });
    expect(ok.json()).toMatchObject({ apiKeyConfigured: true, provider: "openai", anthropicConfigured: false, openai: { baseUrl: CONFIG.baseUrl, model: "gpt-test", vision: false, hasKey: true } });
    expect(ok.body).not.toContain(CONFIG.apiKey);
    // Changing the model keeps the stored key.
    expect((await put({ baseUrl: CONFIG.baseUrl, model: "gpt-other", vision: false })).json()).toMatchObject({ openai: { model: "gpt-other", hasKey: true } });
    expect(fs.readFileSync(path.join(dir, "settings.json"), "utf8")).toContain(CONFIG.apiKey);

    const profile = defaultProfile("PLA");
    const photo = await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "x", profile, images: [{ mediaType: "image/jpeg", data: "QUJD" }] } });
    expect(photo.json()).toEqual({ error: "no_vision" });

    const started = await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "Würfel", profile } });
    expect(started.statusCode).toBe(202);
    const body = (await app.inject(`/api/design/jobs/${started.json().jobId}/events`)).body;
    const done = JSON.parse(/data: (\{"type":"done".*)$/m.exec(body)![1]!);
    expect(done).toMatchObject({ reply: "Fertig.", model: "gpt-test-2026" });
    expect(done.code).toContain("cube");
    expect((requests[0]!.body as { model: string }).model).toBe("gpt-other");
    // Without vision, the render result carries no preview image.
    expect(JSON.stringify(done.history)).not.toContain("image/png");

    // Back to Claude: not configured, so not ready.
    const back = await app.inject({ method: "PUT", url: "/api/settings", payload: { provider: "anthropic" } });
    expect(back.json()).toMatchObject({ provider: "anthropic", apiKeyConfigured: false });
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { provider: "gemini" } })).statusCode).toBe(400);
    await app.inject({ method: "DELETE", url: "/api/settings/openai" });
    expect((await app.inject("/api/settings")).json()).toMatchObject({ openai: null, provider: "anthropic" });
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { provider: "openai" } })).json()).toEqual({ error: "openai_not_configured" });
  });
});
