import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultProfile, parseCustomizer } from "@partailor/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { chooseProfile, cleanValues, defaultPrinter, handleRpc, loadTemplates, resolvePrinter, tokenMatches } from "../src/mcp.js";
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

  it("understands shortened printer names and never guesses", () => {
    const store = new Store(":memory:");
    store.putProfile(defaultProfile("PLA", "Werkstatt Drucker"));
    expect(resolvePrinter(store, "bambu lab  p2s")).toBe("Bambu Lab P2S");
    expect(resolvePrinter(store, "P2S")).toBe("Bambu Lab P2S");
    expect(resolvePrinter(store, "Bambu P2S")).toBe("Bambu Lab P2S");
    expect(resolvePrinter(store, "werkstatt")).toBe("Werkstatt Drucker");
    expect(() => resolvePrinter(store, "A1")).toThrow(/A1 mini/); // A1 or A1 mini
    for (const name of ["Drucker Ä", "Drucker Ö"]) store.putPrinter({ name, volume: [200, 200, 200], speed: "slow" });
    expect(resolvePrinter(store, "drucker ö")).toBe("Drucker Ö");
    expect(resolvePrinter(store, "Drucker Ä")).toBe("Drucker Ä");
    expect(() => resolvePrinter(store, "Ultimaker S5")).toThrow(/unknown printer.*Bambu Lab P2S/);
  });

  it("chooses the profile of the nozzle asked for, else the printer's usual one", async () => {
    const store = new Store(":memory:");
    const none = async () => undefined;
    const nozzle = async (args: Record<string, unknown>) => (await chooseProfile(store, args, none)).profile.nozzle ?? 0.4;
    expect(await nozzle({})).toBe(0.4);
    store.putProfile({ ...defaultProfile("PLA", "Bambu Lab P2S", 0.6), calibratedAt: { printed: "2026-12-01T00:00:00Z" } });
    expect(await nozzle({})).toBe(0.6);
    expect(await nozzle({ nozzle: "0.8" })).toBe(0.8);
    expect(await nozzle({ printer: "A1 mini" })).toBe(0.4);
    const four = await chooseProfile(store, { nozzle: 0.4 }, none);
    expect(four.source).toBe("estimated from the calibrated 0.6 mm nozzle profile of this printer");
    await expect(nozzle({ nozzle: 0.5 })).rejects.toThrow("nozzle must be one of 0.2, 0.4, 0.6, 0.8");
  });

  it("knows the user's own materials by name", async () => {
    const store = new Store(":memory:");
    const none = async () => undefined;
    store.putMaterial({ name: "PETG-CF", base: "PETG", density: 1.3 });
    const petg = { ...defaultProfile("PETG"), calibratedAt: { printed: "2026-12-01T00:00:00Z" } };
    store.putProfile(petg);
    const cf = await chooseProfile(store, { material: "petg-cf" }, none);
    expect(cf.profile).toMatchObject({ material: "PETG", ownMaterial: "PETG-CF" });
    expect(cf.source).toBe("estimated from the calibrated PETG profile of this printer");
    store.putProfile({ ...cf.profile, calibratedAt: petg.calibratedAt });
    expect(await chooseProfile(store, { material: "PETG-CF" }, none)).toMatchObject({ source: "calibrated", profile: { ownMaterial: "PETG-CF" } });
    expect((await chooseProfile(store, { material: "PETG" }, none)).profile).toEqual(petg);
    await expect(chooseProfile(store, { material: "Nylon" }, none)).rejects.toThrow("material must be one of PLA, PETG, ABS/ASA, TPU, PETG-CF");
    const answer = (await handleRpc({ store, amsMaterial: none }, rpc("tools/call", { name: "get_fit_profile", arguments: { material: "PETG-CF" } }))) as { result: { content: { text: string }[] } };
    expect(JSON.parse(answer.result.content[0]!.text)).toMatchObject({ material: "PETG-CF", behaves_like: "PETG", own_materials: [{ name: "PETG-CF", behaves_like: "PETG" }] });
  });

  it("checks values against the parameters", () => {
    const params = parseCustomizer('d = 5; // [1:1:10]\nm = "a"; // [a:Round, b:Square]\non = true;\nsize = [1, 2];\nlabel = "x";\n');
    expect(cleanValues(params, { d: "8", m: "b", on: "false", size: [3, "4"], label: 7 })).toEqual({ values: { d: 8, m: "b", on: false, size: [3, 4], label: "7" }, notes: [] });
    expect(cleanValues(params, { d: 99 })).toEqual({ values: { d: 99 }, notes: [expect.stringContaining("from 1 to 10")] });
    expect(() => cleanValues(params, { m: "zzz" })).toThrow('m must be one of "a", "b"');
    expect(() => cleanValues(params, { d: "abc" })).toThrow("d must be a number");
    expect(() => cleanValues(params, { size: [1] })).toThrow("list of 2 numbers");
  });

  it("tells choices and ranges, names only its own tools, and survives an odd batch", async () => {
    const ctx = { store: new Store(":memory:") };
    const text = async (name: string, args: object = {}) => ((await handleRpc(ctx, rpc("tools/call", { name, arguments: args }))) as { result: { content: { text: string }[] } }).result.content[0]!.text;
    // The list is short, for the assistant's context; one template has the details.
    const short = await text("list_templates");
    expect(short.length).toBeLessThan(12_000);
    const ids = (JSON.parse(short) as { id: string; parameters: string[] }[]).map((t) => t.id);
    expect((JSON.parse(short) as { parameters: string[] }[]).every((t) => t.parameters.every((p) => typeof p === "string"))).toBe(true);
    type Detail = { id: string; parameters: { type: string; options?: unknown[]; min?: number }[] };
    const details = await Promise.all(ids.map(async (template) => JSON.parse(await text("list_templates", { template })) as Detail));
    expect(details.map((d) => d.id)).toEqual(ids);
    expect(await text("list_templates", { template: "nope" })).toContain("unknown template nope");
    const all = details.flatMap((t) => t.parameters);
    expect(all.filter((p) => p.type === "enum").every((p) => p.options!.length > 0)).toBe(true);
    expect(all.some((p) => p.min !== undefined)).toBe(true);
    expect(await text("design_guide")).not.toContain("render_part");
    expect(await handleRpc(ctx, null as never)).toMatchObject({ error: { code: -32600 } });
  });

  it("finds the templates with a title and parameters", () => {
    const list = loadTemplates();
    expect(list.length).toBeGreaterThanOrEqual(25);
    const clamp = list.find((t) => t.id === "pipe-clamp")!;
    expect(clamp.title).toBe("pipe clamp for wall mounting");
    expect(list.find((t) => t.id === "hose-adapter")!.title).toMatch(/power tool$/);
    expect(list.every((t) => t.title && !t.description.includes("@"))).toBe(true);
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
    expect(tools.result.tools.map((t) => t.name)).toEqual(["get_fit_profile", "design_guide", "list_templates", "render_template", "render_code", "list_parts", "get_part", "save_part"]);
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
    expect((await app.inject("/api/mcp")).json()).toEqual({ enabled: false, library: false });
    expect((await app.inject({ method: "PUT", url: "/api/mcp", payload: { library: "yes" } })).statusCode).toBe(400);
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
    expect(JSON.parse((saved.result.content[0] as { text: string }).text)).toMatchObject({ renders: true, open_in: "http://localhost:80/" });
    const broken = await call("save_part", { name: "Broken", code: "cube(;" });
    expect(JSON.parse((broken.result.content[0] as { text: string }).text)).toMatchObject({ version: 1, renders: false, errors: [expect.any(String)] });
    const part = (await app.inject(`/api/parts/${part_id}`)).json() as { name: string; versions: { note: string }[] };
    expect(part.name).toBe("Spacer from MCP");
    const next = await call("save_part", { part_id, code: "include <partailor.scad>\ncube(3);\n", note: "smaller" });
    expect(JSON.parse((next.result.content[0] as { text: string }).text).version).toBe(2);
    await app.close();
  }, 60_000);
});
