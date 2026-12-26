import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultProfile } from "@partailor/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "../src/library/store.js";
import { handleRpc, mcpState, updateMcp, type McpContext } from "../src/mcp.js";

const CODE = 'include <partailor.scad>\nd = 8; // [3:1:20]\ncylinder(d = d, h = 5);\n';
const CHAT = { entries: [{ role: "user", text: "SECRET-CHAT" }] };
const P1S = { ...defaultProfile("PETG", "Bambu Lab P1S"), calibratedAt: { printed: "2026-12-01T00:00:00Z" } };

let dir: string;
let store: Store;
let ctx: McpContext;
let part: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-lib-"));
  process.env.PARTAILOR_DATA_DIR = dir;
  store = new Store(":memory:");
  ctx = { store };
  store.putProfile(P1S);
  store.putProfile({ ...defaultProfile("PLA"), calibratedAt: { printed: "2026-12-20T00:00:00Z" } });
  part = store.createPart("Besenhalter", { code: CODE, values: { d: 8 }, profile: P1S, chat: CHAT, note: "first" }).id;
  store.addVersion(part, { code: CODE, values: { d: 12, gone: 3 }, profile: P1S, chat: CHAT });
  store.setTags(part, ["Küche"]);
  store.addFeedback(part, 1, { rating: "tight", mate: "external", fit: "slide", severity: 2, note: "klemmt" });
  store.createPart("Haken", { code: "cube(;", values: {}, profile: P1S });
});
afterEach(() => {
  store.close();
  delete process.env.PARTAILOR_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

type Item = { type: "text"; text: string } | { type: "image"; data: string };
const call = async (name: string, args: Record<string, unknown> = {}) =>
  ((await handleRpc(ctx, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as { result: { content: Item[]; isError?: boolean } }).result;
const text = (r: { content: Item[] }) => r.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
const json = (r: { content: Item[] }) => JSON.parse((r.content[0] as { text: string }).text);

describe("the library for AI assistants", () => {
  it("is closed until the user opens it, also for an assistant that was allowed before", async () => {
    updateMcp({ enabled: true });
    expect(mcpState().library).toBe(false);
    for (const [name, args] of [["list_parts", {}], ["get_part", { part_id: part }]] as const) {
      const r = await call(name, args);
      expect(r.isError).toBe(true);
      expect(text(r)).toMatch(/not allowed.*AI assistants/);
      expect(text(r)).not.toContain("Besenhalter");
    }
    updateMcp({ library: true });
    expect(mcpState()).toMatchObject({ enabled: true, library: true });
    expect((await call("list_parts")).isError).toBeUndefined();
  });

  it("keeps a part's own material for its next version, also once renamed or deleted", async () => {
    updateMcp({ library: true });
    const profile = { ...P1S, id: "p1s::cf", ownMaterial: "PETG-CF" };
    store.putMaterial({ name: "PETG-CF", base: "PETG" });
    const clip = store.createPart("Clip", { code: CODE, values: {}, profile }).id;
    expect(json(await call("list_parts", { query: "Clip" })).parts[0].material).toBe("PETG-CF");
    expect(json(await call("get_part", { part_id: clip }))).toMatchObject({ material: "PETG-CF", behaves_like: "PETG", history: [{ material: "PETG-CF" }] });
    const next = async () => {
      expect((await call("save_part", { part_id: clip, code: CODE })).isError).toBeUndefined();
      return store.getVersion(clip, store.getPart(clip)!.history[0]!.n)!.profile;
    };
    expect(await next()).toMatchObject({ material: "PETG", ownMaterial: "PETG-CF" });
    store.putProfile({ ...profile, ownMaterial: "Carbon" });
    store.deleteMaterial("PETG-CF");
    store.putMaterial({ name: "Carbon", base: "ABS/ASA" });
    expect(await next()).toMatchObject({ id: profile.id, material: "ABS/ASA", ownMaterial: "Carbon" });
    store.deleteMaterial("Carbon");
    expect(await next()).toMatchObject({ ownMaterial: "Carbon" });
  }, 20_000);

  it("lists parts, newest first, and finds them by name or tag", async () => {
    updateMcp({ library: true });
    const all = json(await call("list_parts"));
    expect(all).toMatchObject({ total: 2, parts: [{ name: "Haken" }, { part_id: part, name: "Besenhalter", tags: ["Küche"], versions: 2, material: "PETG", last_rating: "tight" }] });
    expect(json(await call("list_parts", { query: "KÜCHE" })).parts.map((p: { name: string }) => p.name)).toEqual(["Besenhalter"]);
    expect(json(await call("list_parts", { limit: 1 }))).toMatchObject({ total: 2, parts: [{ name: "Haken" }] });
    expect((await call("list_parts", { query: 5 })).isError).toBe(true);
  });

  it("opens the latest version with code, values, ratings and picture, never the chat", async () => {
    updateMcp({ library: true });
    const r = await call("get_part", { part_id: part });
    expect(json(r)).toMatchObject({
      part_id: part,
      name: "Besenhalter",
      version: 2,
      printer: "Bambu Lab P1S",
      material: "PETG",
      values: { d: 12, gone: 3 },
      history: [{ version: 2 }, { version: 1, note: "first", ratings: [{ rating: "tight", mate: "external", fit: "slide", severity: 2, note: "klemmt" }] }],
    });
    expect(text(r)).toContain(CODE);
    expect(text(r)).toContain('"size"');
    expect(r.content.some((c) => c.type === "image")).toBe(true);
    expect(JSON.stringify(r)).not.toContain("SECRET-CHAT");
    expect(json(await call("get_part", { part_id: part, version: 1 }))).toMatchObject({ version: 1, values: { d: 8 } });
  }, 30_000);

  it("opens a part that does not render, and refuses unknown ones", async () => {
    updateMcp({ library: true });
    const broken = await call("get_part", { part_id: json(await call("list_parts", { query: "haken" })).parts[0].part_id });
    expect(broken.isError).toBeUndefined();
    expect(text(broken)).toContain("cube(;");
    expect((await call("get_part", { part_id: "nope" })).isError).toBe(true);
    expect((await call("get_part", { part_id: part, version: 9 })).isError).toBe(true);
    expect((await call("get_part", {})).isError).toBe(true);
  }, 30_000);
});

describe("saving from an assistant", () => {
  it("gives the part a picture", async () => {
    const saved = json(await call("save_part", { name: "Scheibe", code: CODE }));
    expect(saved).toMatchObject({ version: 1, renders: true });
    const png = store.thumbnail(saved.part_id, 1)!;
    expect(Buffer.from(png.subarray(1, 4)).toString()).toBe("PNG");
    const broken = json(await call("save_part", { name: "Kaputt", code: "cube(;" }));
    expect(broken).toMatchObject({ version: 1, renders: false });
    expect(store.thumbnail(broken.part_id, 1)).toBeUndefined();
  }, 30_000);

  it("keeps a part's printer and material for a new version, unless asked for others", async () => {
    await call("save_part", { part_id: part, code: CODE });
    expect(store.getVersion(part, 3)!.profile).toMatchObject({ printer: "Bambu Lab P1S", material: "PETG" });
    await call("save_part", { part_id: part, code: CODE, material: "PLA" });
    expect(store.getVersion(part, 4)!.profile).toMatchObject({ printer: "Bambu Lab P1S", material: "PLA" });
  }, 30_000);

  it("keeps a calibrated profile that is gone, but replaces starting values by today's", async () => {
    store.deleteProfile(P1S.id);
    const own = { ...P1S, printed: { loose: 0.9, slide: 0.7, press: 0.5 } };
    const lost = store.createPart("Alt", { code: CODE, values: {}, profile: own }).id;
    expect(json(await call("save_part", { part_id: lost, code: CODE })).profile_source).toContain("last version");
    expect(store.getVersion(lost, 2)!.profile.printed.slide).toBe(0.7);
    const guess = store.createPart("Neu", { code: CODE, values: {}, profile: { ...own, calibratedAt: {} } }).id;
    await call("save_part", { part_id: guess, code: CODE });
    expect(store.getVersion(guess, 2)!.profile.printed.slide).not.toBe(0.7);
  }, 30_000);

  it("saves even when the render breaks down, and does not render for an unknown part", async () => {
    let renders = 0;
    ctx = { store, render: async () => (renders++, Promise.reject(new Error("gone"))) };
    expect(json(await call("save_part", { name: "Trotzdem", code: CODE }))).toMatchObject({ version: 1, renders: false });
    expect((await call("save_part", { part_id: "nope", code: CODE })).isError).toBe(true);
    expect(renders).toBe(1);
  });
});
