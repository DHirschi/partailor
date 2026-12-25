import Anthropic from "@anthropic-ai/sdk";
import { defaultProfile, newStlPart, splitMesh, toProfileScad } from "@partailor/core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { addUsage, DesignError, runDesignTurn, type DesignEvent } from "@partailor/core/design";
import { renderPreview } from "@partailor/core/design";
import { systemPrompt, userMessage } from "@partailor/core";
import { librarySource, MAX_RENDERS, renderScad, renderTimeoutMs, withRenderSlot } from "../src/scad.js";
import { fakeModel, message, renderCall, text } from "./fake-model.js";

const PROFILE = toProfileScad(defaultProfile("PLA"));
const render = (code: string) => renderScad(code, PROFILE);
const SYSTEM = systemPrompt(librarySource());

const GOOD = `include <partailor.scad>
// Rod diameter (mm)
rod_d = 12; // [3:0.1:40]
rod_fit = "slide"; // [loose, slide, press]
difference() { cube([30, 30, 8]); translate([15, 15, 0]) fit_hole(rod_d, 8, rod_fit); }`;
const BROKEN = "include <partailor.scad>\ncube([10, 10, 10]\n";

describe("renderPreview", () => {
  it("draws eight views at one scale as a valid PNG", async () => {
    const r = await render(GOOD);
    const png = renderPreview(r.positions!, r.bbox!, 100);
    expect(Buffer.from(png.subarray(0, 8)).toString("hex")).toBe("89504e470d0a1a0a");
    expect(Buffer.from(png).readUInt32BE(16)).toBe(400); // width: 4 tiles
    expect(Buffer.from(png).readUInt32BE(20)).toBe(200); // height: 2 tiles
    const { inflateSync } = await import("node:zlib");
    const idat = Buffer.from(png).indexOf("IDAT");
    const len = Buffer.from(png).readUInt32BE(idat - 4);
    const raw = inflateSync(Buffer.from(png).subarray(idat + 4, idat + 4 + len));
    const pixel = (x: number, y: number) => [...raw.subarray(y * 1201 + 1 + x * 3, y * 1201 + 4 + x * 3)];
    const orange = ([r, , b]: number[]) => r! > 150 && b! < 120;
    // the top view (top row, 4th tile) and the bottom view (bottom row, 4th tile) show the through hole in the
    // middle of the 30×30 plate: background, not orange
    for (const y of [50, 150]) {
      expect(pixel(350, y)[2]).toBeGreaterThan(200);
      expect(pixel(350 - 20, y)).toSatisfy(orange);
    }
  });
});

describe("renderScad (Node)", () => {
  it("runs only a few renders at once, and the rest in order", async () => {
    let now = 0;
    let most = 0;
    const order: number[] = [];
    const jobs = [0, 1, 2, 3, 4, 5].map((i) =>
      withRenderSlot(async () => {
        most = Math.max(most, ++now);
        order.push(i);
        await new Promise((r) => setTimeout(r, 5));
        now--;
        if (i === 1) throw new Error("a failing render frees its place too");
      }),
    );
    expect((await Promise.allSettled(jobs)).filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(most).toBe(MAX_RENDERS);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("stops a render nobody waits for any more, running or waiting, and frees its place", async () => {
    const heavy = "minkowski(){sphere(20,$fn=200);sphere(5,$fn=200);}";
    const stop = new AbortController();
    const started = performance.now();
    const all = [1, 2, 3].map(() => renderScad(heavy, "", [], 60_000, stop.signal));
    const next = render(GOOD);
    setTimeout(() => stop.abort(), 300);
    expect((await Promise.allSettled(all)).map((r) => r.status)).toEqual(["rejected", "rejected", "rejected"]);
    expect((await next).ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(40_000);
    await expect(renderScad(GOOD, "", [], undefined, stop.signal)).rejects.toThrow();
  }, 60_000);

  it("renders with the library and reports size and parameters", async () => {
    const r = await render(GOOD);
    expect(r.ok).toBe(true);
    expect(r.bbox!.size).toEqual([30, 30, 8]);
    expect(r.params.map((p) => p.name)).toEqual(["rod_d", "rod_fit"]);
  });

  it("reports syntax errors and empty output", async () => {
    expect((await render(BROKEN)).errors.join()).toMatch(/Parser error/);
    expect((await render("include <partailor.scad>\necho(1);")).errors.join()).toMatch(/no 3D geometry/);
  });

  it("reports pieces that float above the build plate", async () => {
    const r = await render("cube(10);\ntranslate([0, 0, 15]) cube(5);");
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/floats 15\.0 mm above the build plate/);
    expect((await render("cube(10);\ntranslate([20, 0, 0]) cube(5);")).ok).toBe(true);
  });

  it("stops a render that takes too long, and the server stays responsive", async () => {
    let ticks = 0;
    const tick = setInterval(() => ticks++, 50);
    const r = await renderScad("function f(i) = i == 0 ? 0 : f(i - 1);\nx = f(1e12);\ncube(1);", PROFILE, [], 1000);
    clearInterval(tick);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/longer than 1 s and was stopped/);
    expect(r.ms).toBeLessThan(5000);
    // the main thread kept running while OpenSCAD was busy
    expect(ticks).toBeGreaterThan(10);
  });

  it("reads the time limit from the environment", () => {
    expect(renderTimeoutMs({})).toBe(120_000);
    expect(renderTimeoutMs({ PARTAILOR_RENDER_TIMEOUT_S: "30" })).toBe(30_000);
    expect(renderTimeoutMs({ PARTAILOR_RENDER_TIMEOUT_S: "nope" })).toBe(120_000);
  });

  it("can use BOSL2", async () => {
    const r = await render("include <BOSL2/std.scad>\ncuboid([20, 10, 5], rounding = 1, edges = \"Z\", anchor = BOTTOM);");
    expect(r.ok, r.errors.join()).toBe(true);
  });
});

describe("prompts", () => {
  it("system prompt is stable and contains the library", () => {
    expect(systemPrompt(librarySource())).toBe(SYSTEM);
    expect(SYSTEM).toContain("module fit_hole(");
    // Both ways ask for the print settings line that goes into the 3MF.
    expect(SYSTEM).toContain("// @print layer=0.2");
    expect(systemPrompt(librarySource(), "manual")).toContain("// @print layer=0.2");
  });

  it("user message carries context, measurements and the request", () => {
    const m = userMessage({
      message: "Halter für Besenstiel",
      measurements: [{ label: "Stiel", value: 24.2 }],
      profileName: "Bambu Lab P2S · PLA",
      calibrated: "calibrated",
      currentCode: "cube(1);",
      changedValues: { width: 40 },
    });
    expect(m).toContain("Bambu Lab P2S · PLA (calibrated)");
    expect(m).toContain("- Stiel: 24.2");
    expect(m).toContain("cube(1);");
    expect(m).toContain('{"width":40}');
    expect(m.endsWith("Halter für Besenstiel")).toBe(true);
  });
});

describe("runDesignTurn", () => {
  it("renders, fixes errors from feedback and returns the last good code", async () => {
    const { factory, requests } = fakeModel([
      message([text("Ich baue einen Halter."), renderCall(BROKEN)], "tool_use"),
      message([renderCall(GOOD)], "tool_use"),
      message([text("Fertig: 30 × 30 × 8 mm, Loch mit Gleitpassung.")]),
    ]);
    const events: DesignEvent[] = [];
    const result = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "Halter", onEvent: (e) => events.push(e) });

    expect(result.code).toBe(GOOD);
    expect(result.reply).toBe("Fertig: 30 × 30 × 8 mm, Loch mit Gleitpassung.");
    expect(result.renders).toBe(2);
    expect(events.filter((e) => e.type === "render").map((e) => (e as { ok: boolean }).ok)).toEqual([false, true]);
    expect(events.some((e) => e.type === "text" && e.delta.startsWith("Ich baue"))).toBe(true);

    // The error report went back to the model as an error tool_result.
    const second = requests[1]!.messages.at(-1)!;
    const toolResult = (second.content as Anthropic.Beta.BetaToolResultBlockParam[])[0]!;
    expect(toolResult.is_error).toBe(true);
    expect(String(toolResult.content)).toContain("Parser error");

    // History: user, assistant(tool_use), user(result), assistant(tool_use), user(result), assistant(text)
    expect(result.history.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);

    // Request shape: cached system prompt, fallbacks, effort, eager tool streaming.
    const req = requests[0]!;
    expect(req.model).toBe("claude-opus-5-6");
    expect(req.fallbacks).toBe("default");
    expect(req.betas).toContain("server-side-fallback-2026-07-01");
    expect(req.output_config).toEqual({ effort: "high" });
    expect(req.betas).toContain("thinking-binding-controls-2026-08-01");
    expect(req.thinking).toEqual({ type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
    expect((req.system as Anthropic.Beta.BetaTextBlockParam[])[0]!.cache_control).toEqual({ type: "ephemeral" });
    expect(req.tools![0]).toMatchObject({ name: "render_part", eager_input_streaming: true });
  });

  it("sums usage and cost across the loop", async () => {
    const { factory } = fakeModel([message([renderCall(GOOD)], "tool_use"), message([text("ok")])]);
    const r = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x" });
    // per message: 1000 in × $4 + 500 out × $20 + 4000 cache-read × $0.20 per MTok = $0.0148
    expect(r.usage.inputTokens).toBe(2000);
    expect(r.usage.costUsd).toBeCloseTo(2 * 0.0148, 8);
  });

  it("reports what answers cost even when the turn fails later", async () => {
    const { factory } = fakeModel([message([renderCall(GOOD)], "tool_use"), message([text("…")], "max_tokens")]);
    const spent: number[] = [];
    await expect(runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x", onSpend: (usd) => spent.push(usd) })).rejects.toThrow(DesignError);
    expect(spent).toEqual([expect.closeTo(0.0148, 8), expect.closeTo(0.0148, 8)]);
  });

  it("prices fallback answers by the model that produced them", () => {
    const zero = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
    expect(addUsage(zero, message([], "end_turn", "claude-opus-4-8")).costUsd).toBeCloseTo((1000 * 5 + 500 * 25 + 4000 * 0.5) / 1e6, 10);
  });

  it("runs on the chosen model and effort; Haiku goes without server-side fallback", async () => {
    const { factory, requests } = fakeModel([message([text("ok")], "end_turn", "claude-haiku-5-5")]);
    const r = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x", model: "claude-haiku-5-5", effort: "medium" });
    expect(r.model).toBe("claude-haiku-5-5");
    expect(requests[0]!.model).toBe("claude-haiku-5-5");
    expect(requests[0]!.output_config).toEqual({ effort: "medium" });
    expect(requests[0]!.fallbacks).toBeUndefined();
    expect(requests[0]!.betas).toEqual(["thinking-binding-controls-2026-08-01"]);
    expect(requests[0]!.thinking).toMatchObject({ type: "adaptive" });
    const sonnet = fakeModel([message([text("ok")], "end_turn", "claude-sonnet-5-6")]);
    await runDesignTurn({ stream: sonnet.factory, render, system: SYSTEM, history: [], userText: "x", model: "claude-sonnet-5-6" });
    expect(sonnet.requests[0]!.fallbacks).toBe("default");
  });

  it("sends attached photos before the text", async () => {
    const { factory, requests } = fakeModel([message([text("ok")])]);
    await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "Halter dafür", userImages: [{ mediaType: "image/jpeg", data: "QUJD" }] });
    const content = requests[0]!.messages[0]!.content as Anthropic.Beta.BetaContentBlockParam[];
    expect(content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } });
    expect(content[1]).toEqual({ type: "text", text: "Halter dafür" });
  });

  it("prices Haiku by prompt length", () => {
    const zero = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
    const short = message([], "end_turn", "claude-haiku-5-5");
    expect(addUsage(zero, short).costUsd).toBeCloseTo((1000 * 0.1 + 500 * 0.5 + 4000 * 0.01) / 1e6, 10);
    const long = { ...short, usage: { ...short.usage, cache_read_input_tokens: 120_000 } };
    expect(addUsage(zero, long).costUsd).toBeCloseTo((1000 * 0.5 + 500 * 2.5 + 120_000 * 0.05) / 1e6, 10);
  });

  it("rejects invalid tool input without rendering", async () => {
    const bad = { type: "tool_use", id: "toolu_x", name: "render_part", input: { source: "cube(1);" } } as unknown as Anthropic.Beta.BetaContentBlock;
    const { factory, requests } = fakeModel([message([bad], "tool_use"), message([text("Sorry")])]);
    const r = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x" });
    expect(r.renders).toBe(0);
    const result = (requests[1]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[])[0]!;
    expect(result.is_error).toBe(true);
  });

  it("stops rendering after the limit and still gets a reply", async () => {
    const { factory, requests } = fakeModel([
      message([renderCall(GOOD)], "tool_use"),
      message([renderCall(GOOD)], "tool_use"),
      message([text("Limit erreicht, hier der Stand.")]),
    ]);
    const r = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x", maxRenders: 1 });
    expect(r.renders).toBe(1);
    const limited = (requests[2]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[])[0]!;
    expect(String(limited.content)).toContain("Render limit");
    expect(r.reply).toContain("Limit");
  });

  it("throws on refusal and truncation instead of returning a broken history", async () => {
    const refused = { ...message([], "refusal"), stop_details: { type: "refusal", category: null, explanation: "nope" } } as Anthropic.Beta.BetaMessage;
    await expect(runDesignTurn({ stream: fakeModel([refused]).factory, render, system: SYSTEM, history: [], userText: "x" })).rejects.toMatchObject({ code: "refusal" });
    await expect(
      runDesignTurn({ stream: fakeModel([message([renderCall("cube(")], "max_tokens")]).factory, render, system: SYSTEM, history: [], userText: "x" }),
    ).rejects.toBeInstanceOf(DesignError);
  });

  it("retries a stream that failed to parse, but not API errors", async () => {
    const { factory } = fakeModel([new SyntaxError("bad json"), message([text("ok")])]);
    await expect(runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x" })).resolves.toMatchObject({ reply: "ok" });

    const gone = (model: string) => Anthropic.APIError.generate(404, { type: "error", error: { type: "not_found_error", message: `model: ${model}` } }, undefined, new Headers());
    const asked: string[] = [];
    const fallback = fakeModel([gone("claude-opus-5-6"), message([text("ok")], "end_turn", "claude-sonnet-5-6")]);
    const r = await runDesignTurn({ stream: (p, s) => (asked.push(p.model), fallback.factory(p, s)), render, system: SYSTEM, history: [], userText: "x" });
    expect(asked).toEqual(["claude-opus-5-6", "claude-sonnet-5-6"]);
    expect(r).toMatchObject({ reply: "ok", model: "claude-sonnet-5-6" });
    // The last model has nothing after it, and other AIs' models are never swapped.
    await expect(runDesignTurn({ stream: fakeModel([gone("claude-haiku-5-5")]).factory, render, system: SYSTEM, history: [], userText: "x", model: "claude-haiku-5-5" })).rejects.toMatchObject({ status: 404 });
    await expect(runDesignTurn({ stream: fakeModel([gone("llama")]).factory, render, system: SYSTEM, history: [], userText: "x", model: "llama" })).rejects.toMatchObject({ status: 404 });
    const apiErr = new Anthropic.APIError(500, { error: { message: "boom" } }, "boom", new Headers());
    await expect(runDesignTurn({ stream: fakeModel([apiErr]).factory, render, system: SYSTEM, history: [], userText: "x" })).rejects.toBe(apiErr);
  });

  it("falls back to Opus 5.5 where an account may not use Opus 5.6 for its data retention", async () => {
    const refused = Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message: "claude-opus-5-6 requires 30-day data retention." } }, undefined, new Headers());
    const { factory, requests } = fakeModel([refused, message([text("ok")], "end_turn", "claude-opus-5-5")]);
    const r = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "x" });
    expect(requests.map((q) => q.model)).toEqual(["claude-opus-5-6", "claude-opus-5-5"]);
    expect(r).toMatchObject({ reply: "ok", model: "claude-opus-5-5" });
    expect(r.usage.costUsd).toBeCloseTo(0.0148, 8);
    // Only Opus 5.6 has a stand-in for this; another model's error reaches the user.
    await expect(runDesignTurn({ stream: fakeModel([refused]).factory, render, system: SYSTEM, history: [], userText: "x", model: "claude-sonnet-5-6" })).rejects.toBe(refused);
  });

  it("continues an existing conversation", async () => {
    const { factory, requests } = fakeModel([message([text("Erste Antwort")]), message([text("Zweite Antwort")])]);
    const first = await runDesignTurn({ stream: factory, render, system: SYSTEM, history: [], userText: "eins" });
    await runDesignTurn({ stream: factory, render, system: SYSTEM, history: first.history, userText: "zwei" });
    expect(requests[1]!.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });
});

describe("HTTP API", () => {
  let dir: string;
  const savedKey = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-"));
    process.env.PARTAILOR_DATA_DIR = dir;
    delete process.env.ANTHROPIC_API_KEY;
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (savedKey) process.env.ANTHROPIC_API_KEY = savedKey;
  });

  it("stores the API key without ever returning it", async () => {
    const app = await buildApp({ logLevel: "silent" });
    expect((await app.inject({ method: "GET", url: "/api/settings" })).json()).toMatchObject({ apiKeyConfigured: false });
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "nope" } })).statusCode).toBe(400);

    const key = "sk-ant-api03-" + "x".repeat(40);
    const put = await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: key } });
    expect(put.json()).toMatchObject({ apiKeyConfigured: true, apiKeySource: "settings", model: "claude-opus-5-6", effort: "high" });
    expect(put.body).not.toContain(key);
    const file = path.join(dir, "settings.json");
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);

    await app.inject({ method: "DELETE", url: "/api/settings/api-key" });
    expect((await app.inject({ method: "GET", url: "/api/settings" })).json()).toMatchObject({ apiKeyConfigured: false });
  });

  it("stores the design model and effort", async () => {
    const app = await buildApp({ logLevel: "silent" });
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { model: "gpt-5" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { effort: "max" } })).statusCode).toBe(400);
    const put = await app.inject({ method: "PUT", url: "/api/settings", payload: { model: "claude-sonnet-5-6", effort: "medium" } });
    expect(put.json()).toMatchObject({ model: "claude-sonnet-5-6", effort: "medium", models: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] });
    expect((await app.inject("/api/settings")).json()).toMatchObject({ model: "claude-sonnet-5-6", effort: "medium" });
    await app.inject({ method: "PUT", url: "/api/settings", payload: { model: "claude-opus-5-6", effort: "high" } });
  });

  it("moves a stored model to the current one of its family", async () => {
    const app = await buildApp({ logLevel: "silent" });
    const file = path.join(dir, "settings.json");
    const before = JSON.parse(fs.readFileSync(file, "utf8")) as object;
    for (const [stored, now] of [["claude-sonnet-5-5", "claude-sonnet-5-6"], ["claude-opus-5-5", "claude-opus-5-6"], ["claude-haiku-5-5", "claude-haiku-5-5"]]) {
      fs.writeFileSync(file, JSON.stringify({ ...before, designModel: stored }));
      expect((await app.inject("/api/settings")).json()).toMatchObject({ model: now });
    }
    // A page still open from before the update sends the old name.
    const put = await app.inject({ method: "PUT", url: "/api/settings", payload: { model: "claude-sonnet-5-5" } });
    expect(put.json()).toMatchObject({ model: "claude-sonnet-5-6" });
    fs.writeFileSync(file, JSON.stringify(before));
  });

  it("rejects broken photos", async () => {
    const app = await buildApp({ logLevel: "silent" });
    const profile = defaultProfile("PLA");
    for (const images of [[{ mediaType: "image/svg+xml", data: "QUJD" }], [{ mediaType: "image/jpeg", data: "not base64!" }], Array(5).fill({ mediaType: "image/jpeg", data: "QUJD" })]) {
      const res = await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "x", profile, images } });
      expect(res.json()).toEqual({ error: "bad_images" });
    }
  });

  it("needs a key before designing", async () => {
    const app = await buildApp({ logLevel: "silent" });
    const res = await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "x", profile: defaultProfile("PLA") } });
    expect(res.statusCode).toBe(412);
  });

  it("builds copy-mode prompts for claude.ai without a key", async () => {
    const app = await buildApp({ logLevel: "silent" });
    const profile = defaultProfile("PLA");
    const first = await app.inject({ method: "POST", url: "/api/design/manual-prompt", payload: { first: true, message: "Halter für 12 mm Stab", profile } });
    expect(first.statusCode).toBe(200);
    const text = first.json().text as string;
    expect(text).toMatch(/^<instructions>/);
    expect(text).toContain("exactly one ```openscad code block");
    expect(text).not.toContain("render_part");
    expect(text).toContain("module fit_hole");
    expect(text.trim().endsWith("Halter für 12 mm Stab")).toBe(true);

    const next = await app.inject({
      method: "POST",
      url: "/api/design/manual-prompt",
      payload: { message: "Bitte korrigieren", profile, currentCode: "cube(1);", renderReport: { ok: false, errors: ["Parser error in line 3"], warnings: [], size: [10, 20, 5] } },
    });
    const t2 = next.json().text as string;
    expect(t2).not.toContain("<instructions>");
    expect(t2).toContain("FAILED");
    expect(t2).toContain("- Parser error in line 3");
    expect(t2).toContain("10.0 × 20.0 × 5.0 mm");
    expect(t2).toContain("cube(1);");
    expect((await app.inject({ method: "POST", url: "/api/design/manual-prompt", payload: { message: "x" } })).statusCode).toBe(400);
    const withPhoto = await app.inject({ method: "POST", url: "/api/design/manual-prompt", payload: { message: "Halter", profile, photosAttached: 2 } });
    expect(withPhoto.json().text).toContain("(I attach 2 photos of the object to this message.)");
  });

  it("keeps an imported STL mesh away from the model but renders with it", async () => {
    // A closed tetrahedron-like solid: a 10 mm corner piece.
    const positions = new Float32Array([...[0, 0, 0, 0, 10, 0, 10, 0, 0], ...[0, 0, 0, 10, 0, 0, 0, 0, 10], ...[0, 0, 0, 0, 0, 10, 0, 10, 0], ...[10, 0, 0, 0, 10, 0, 0, 0, 10]]);
    const stlCode = newStlPart("corner", { positions }).code;
    const short = splitMesh(stlCode).code;
    const edited = short.replace("  stl_model();", "  stl_model();\n  translate([0, 0, -1]) cylinder(d = 2, h = 3, $fn = 12);");
    const { factory, requests } = fakeModel([message([renderCall(edited)], "tool_use"), message([text("Loch drin.")])]);
    const app = await buildApp({ logLevel: "silent", streamFactory: () => factory, dbFile: ":memory:" });
    await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "sk-ant-api03-" + "y".repeat(40) } });
    const started = await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "Loch", profile: defaultProfile("PLA"), currentCode: stlCode } });
    const { jobId } = started.json<{ jobId: string }>();
    const body = (await app.inject(`/api/design/jobs/${jobId}/events`)).body;
    const events = body.split("\n\n").filter((c) => c.includes("data: ")).map((c) => JSON.parse(c.slice(c.indexOf("data: ") + 6)) as { type: string; ok?: boolean; code?: string });
    expect(events.find((e) => e.type === "render")!.ok).toBe(true);
    const done = events.find((e) => e.type === "done")!;
    expect(done.code).toContain("// @mesh begin");
    expect(done.code).toContain("cylinder(d = 2");
    const sent = JSON.stringify(requests[0]!.messages);
    expect(sent).toContain("@mesh (imported model with 4 triangles");
    expect(sent).not.toContain("polyhedron");
  });

  it("runs a design turn as a job and streams its events, resumable from an index", async () => {
    const { factory } = fakeModel([message([renderCall(GOOD)], "tool_use"), message([text("Fertig.")])]);
    const app = await buildApp({ logLevel: "silent", streamFactory: () => factory, dbFile: ":memory:" });
    await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "sk-ant-api03-" + "y".repeat(40) } });
    const started = await app.inject({
      method: "POST",
      url: "/api/design",
      payload: { history: [], message: "Halter", profile: defaultProfile("PETG") },
    });
    expect(started.statusCode).toBe(202);
    const { jobId } = started.json<{ jobId: string }>();
    const res = await app.inject(`/api/design/jobs/${jobId}/events`);
    expect(res.headers["content-type"]).toBe("text/event-stream");
    const parse = (body: string) =>
      body.split("\n\n").filter((c) => c.includes("data: ")).map((c) => ({
        id: Number(/^id: (\d+)/m.exec(c)![1]),
        ...JSON.parse(/^data: (.*)$/m.exec(c)![1]!),
      }));
    const events = parse(res.body);
    expect(events.map((e) => e.type)).toEqual(["render", "code", "text", "done"]);
    expect(events.map((e) => e.id)).toEqual([0, 1, 2, 3]);
    // a client that already saw two events resumes with the rest
    const resumed = parse((await app.inject(`/api/design/jobs/${jobId}/events?from=2`)).body);
    expect(resumed.map((e) => e.type)).toEqual(["text", "done"]);
    expect((await app.inject("/api/design/jobs/nope/events")).statusCode).toBe(404);
    const done = events.at(-1);
    expect(done.code).toBe(GOOD);
    expect(done.history).toHaveLength(4);
    expect(done.history[0].content).toContain("Bambu Lab P2S · PETG");
    // The render result carries the report and a PNG preview for Claude to look at.
    const [report, image] = done.history[2].content[0].content;
    expect(report.text).toMatch(/"ok":true[\s\S]*4×2 views/);
    expect(image.source.media_type).toBe("image/png");
    expect(Buffer.from(image.source.data, "base64").subarray(1, 4).toString()).toBe("PNG");
  });

  it("counts what Claude cost today and asks before going past the warning amount", async () => {
    const { factory } = fakeModel([message([text("Fertig.")]), message([text("Noch mal.")])]);
    const app = await buildApp({ logLevel: "silent", streamFactory: () => factory, dbFile: ":memory:" });
    await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "sk-ant-api03-" + "y".repeat(40) } });
    const design = (extra = {}) => app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "Halter", profile: defaultProfile("PLA"), ...extra } });
    const before = (await app.inject("/api/settings")).json<{ spentTodayUsd: number }>().spentTodayUsd;
    const first = await design();
    await app.inject(`/api/design/jobs/${first.json<{ jobId: string }>().jobId}/events`);
    const spent = (await app.inject("/api/settings")).json<{ spentTodayUsd: number; dailyWarnUsd: number | null }>();
    expect(spent.spentTodayUsd).toBeGreaterThan(before);
    expect(spent.dailyWarnUsd).toBeNull();

    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { dailyWarnUsd: "viel" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { dailyWarnUsd: "0,01" } })).json()).toMatchObject({ dailyWarnUsd: 0.01 });
    const refused = await design();
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: "over_daily_limit", dailyWarnUsd: 0.01 });
    expect((await design({ overLimitOk: true })).statusCode).toBe(202);
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { dailyWarnUsd: null } })).json()).toMatchObject({ dailyWarnUsd: null });
    await app.close();
  });

  it("leaves the preview image out when previews are switched off", async () => {
    const { factory } = fakeModel([message([renderCall(GOOD)], "tool_use"), message([text("Fertig.")])]);
    const app = await buildApp({ logLevel: "silent", streamFactory: () => factory, dbFile: ":memory:" });
    await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "sk-ant-api03-" + "y".repeat(40) } });
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: "no" } })).statusCode).toBe(400);
    const put = await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false } });
    expect(put.json()).toMatchObject({ previews: false });
    const { jobId } = (await app.inject({ method: "POST", url: "/api/design", payload: { history: [], message: "Halter", profile: defaultProfile("PETG") } })).json<{ jobId: string }>();
    const body = (await app.inject(`/api/design/jobs/${jobId}/events`)).body;
    const done = JSON.parse(/^data: (.*"type":"done".*)$/m.exec(body)![1]!);
    // only the text report, no image
    expect(typeof done.history[2].content[0].content).toBe("string");
    await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: true } });
    expect((await app.inject("/api/settings")).json()).toMatchObject({ previews: true });
  });
});
