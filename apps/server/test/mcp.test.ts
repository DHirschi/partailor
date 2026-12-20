import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultProfile } from "@partailor/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { defaultPrinter, handleRpc, loadTemplates, tokenMatches } from "../src/mcp.js";
import { Store } from "../src/library/store.js";

const rpc = (method: string, params: Record<string, unknown> = {}, id: number | undefined = 1) => ({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), method, params });

describe("MCP helpers", () => {
  it("compares bearer tokens exactly", () => {
    expect(tokenMatches("Bearer abc", "abc")).toBe(true);
    expect(tokenMatches("bearer abc", "abc")).toBe(true);
    expect(tokenMatches("Bearer abd", "abc")).toBe(false);
    expect(tokenMatches("Bearer ab", "abc")).toBe(false);
    expect(tokenMatches("abc", "abc")).toBe(false);
    expect(tokenMatches(undefined, "abc")).toBe(false);
    expect(tokenMatches("Bearer abc", undefined)).toBe(false);
  });

  it("uses the printer calibrated last", () => {
    const a = { ...defaultProfile("PLA", "Prusa MK4"), calibratedAt: { printed: "2026-11-01T00:00:00Z" } };
    const b = { ...defaultProfile("PETG", "Bambu Lab A1"), calibratedAt: { external: "2026-12-01T00:00:00Z" } };
    expect(defaultPrinter([a, b])).toBe("Bambu Lab A1");
    expect(defaultPrinter([])).toBe("Bambu Lab P2S");
  });

  it("finds the templates with a title and parameters", () => {
    const list = loadTemplates();
    expect(list.length).toBeGreaterThanOrEqual(25);
    const clamp = list.find((t) => t.id === "pipe-clamp")!;
    expect(clamp.title).toBe("pipe clamp for wall mounting");
    expect(clamp.code).toContain("include <partailor.scad>");
  });

  it("answers the handshake, lists tools and ignores notifications", async () => {
    const ctx = { store: new Store(":memory:") };
    const init = (await handleRpc(ctx, rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }))) as { result: { protocolVersion: string; capabilities: object } };
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(init.result.capabilities).toEqual({ tools: { listChanged: false } });
    const unknownVersion = (await handleRpc(ctx, rpc("initialize", { protocolVersion: "1999-01-01" }))) as { result: { protocolVersion: string } };
    expect(unknownVersion.result.protocolVersion).toBe("2025-11-25");
    expect(await handleRpc(ctx, rpc("notifications/initialized", {}, undefined))).toBeUndefined();
    const tools = (await handleRpc(ctx, rpc("tools/list"))) as { result: { tools: { name: string }[] } };
    expect(tools.result.tools.map((t) => t.name)).toEqual(["get_fit_profile", "design_guide", "list_templates", "render_template", "render_code", "save_part"]);
    expect(await handleRpc(ctx, rpc("nope"))).toMatchObject({ error: { code: -32601 } });
    expect(await handleRpc(ctx, { id: 3 })).toMatchObject({ error: { code: -32600 } });
  });

  it("returns input problems as tool errors and reads the profile", async () => {
    const store = new Store(":memory:");
    const calibrated = { ...defaultProfile("PLA"), printed: { loose: 0.6, slide: 0.35, press: 0.1 }, calibratedAt: { printed: "2026-12-01T00:00:00Z" } };
    store.putProfile(calibrated);
    const ctx = { store };
    const bad = (await handleRpc(ctx, rpc("tools/call", { name: "get_fit_profile", arguments: { material: "Wood" } }))) as { result: { isError: boolean } };
    expect(bad.result.isError).toBe(true);
    const pla = (await handleRpc(ctx, rpc("tools/call", { name: "get_fit_profile", arguments: { material: "PLA" } }))) as { result: { content: { text: string }[] } };
    expect(JSON.parse(pla.result.content[0]!.text)).toMatchObject({ material: "PLA", source: "calibrated", clearances_mm: { printed_into_printed: { slide: 0.35 } } });
    const petg = (await handleRpc(ctx, rpc("tools/call", { name: "get_fit_profile", arguments: { material: "PETG" } }))) as { result: { content: { text: string }[] } };
    expect(JSON.parse(petg.result.content[0]!.text).source).toContain("estimated from the calibrated PLA");
    const saveNoName = (await handleRpc(ctx, rpc("tools/call", { name: "save_part", arguments: { code: "cube(1);" } }))) as { result: { isError: boolean } };
    expect(saveNoName.result.isError).toBe(true);
  });
});

describe("MCP over HTTP", () => {
  let dir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-mcp-"));
    process.env.PARTAILOR_DATA_DIR = dir;
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("is off by default, then needs the token", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
    expect((await app.inject({ method: "POST", url: "/mcp", payload: rpc("ping") })).statusCode).toBe(404);
    expect((await app.inject("/api/mcp")).json()).toEqual({ enabled: false });
    expect((await app.inject({ method: "PUT", url: "/api/mcp", payload: { enabled: "yes" } })).statusCode).toBe(400);
    const on = (await app.inject({ method: "PUT", url: "/api/mcp", payload: { enabled: true } })).json() as { enabled: boolean; token: string };
    expect(on.enabled).toBe(true);
    expect(on.token).toMatch(/^ptl_/);
    expect((await app.inject({ method: "POST", url: "/mcp", payload: rpc("ping") })).statusCode).toBe(401);
    const ok = await app.inject({ method: "POST", url: "/mcp", payload: rpc("ping"), headers: { authorization: `Bearer ${on.token}` } });
    expect(ok.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    const note = await app.inject({ method: "POST", url: "/mcp", payload: rpc("notifications/initialized", {}, undefined), headers: { authorization: `Bearer ${on.token}` } });
    expect(note.statusCode).toBe(202);
    expect((await app.inject({ method: "GET", url: "/mcp" })).statusCode).toBe(405);

    const again = (await app.inject({ method: "PUT", url: "/api/mcp", payload: { regenerate: true } })).json() as { token: string };
    expect(again.token).not.toBe(on.token);
    expect((await app.inject({ method: "POST", url: "/mcp", payload: rpc("ping"), headers: { authorization: `Bearer ${on.token}` } })).statusCode).toBe(401);
    await app.inject({ method: "PUT", url: "/api/mcp", payload: { enabled: false } });
    expect((await app.inject({ method: "POST", url: "/mcp", payload: rpc("ping"), headers: { authorization: `Bearer ${again.token}` } })).statusCode).toBe(404);
    await app.close();
  });

  it("renders a template with the profile and saves it as a part", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
    const { token } = (await app.inject({ method: "PUT", url: "/api/mcp", payload: { enabled: true } })).json() as { token: string };
    const call = async (name: string, args: Record<string, unknown>) =>
      (await app.inject({ method: "POST", url: "/mcp", payload: rpc("tools/call", { name, arguments: args }), headers: { authorization: `Bearer ${token}` } })).json() as {
        result: { content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[]; isError?: boolean };
      };

    const rendered = await call("render_template", { template: "spacer", material: "PLA" });
    expect(rendered.result.isError).toBeUndefined();
    const report = JSON.parse((rendered.result.content[0] as { text: string }).text.split("\nAttached")[0]!);
    expect(report.ok).toBe(true);
    expect(report.bounding_box_mm.size).toHaveLength(3);
    expect(rendered.result.content.some((c) => c.type === "image" && c.mimeType === "image/png")).toBe(true);

    const bad = await call("render_code", { code: "cube(;" });
    expect(bad.result.isError).toBe(true);
    const unknown = await call("render_template", { template: "spacer", values: { nope: 1 } });
    expect(unknown.result.isError).toBe(true);

    const saved = await call("save_part", { name: "Spacer from MCP", code: "include <partailor.scad>\nd = 8; // [3:1:20]\ncylinder(d = d, h = 5);\n", values: { d: 10 } });
    const { part_id, version } = JSON.parse((saved.result.content[0] as { text: string }).text);
    expect(version).toBe(1);
    const part = (await app.inject(`/api/parts/${part_id}`)).json() as { name: string; versions: { note: string }[] };
    expect(part.name).toBe("Spacer from MCP");
    const next = await call("save_part", { part_id, code: "include <partailor.scad>\ncube(3);\n", note: "smaller" });
    expect(JSON.parse((next.result.content[0] as { text: string }).text).version).toBe(2);
    await app.close();
  }, 60_000);
});
