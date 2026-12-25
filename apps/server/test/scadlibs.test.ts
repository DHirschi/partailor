import { defaultProfile } from "@partailor/core";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { callTool } from "../src/mcp.js";
import { Store } from "../src/library/store.js";
import { fakeModel, message, renderCall, text } from "./fake-model.js";

const PART = "include <Nop/core.scad>\nnut_block(12);\n";
const NOP = { name: "Nop", ai: true, files: { "core.scad": "include <utils/size.scad>\nuse <deep.scad>\nmodule nut_block(w) { cube([w, side, deep()]); }", "utils/size.scad": "side = 7;" } };
const DEEP = { name: "deep.scad", files: { "deep.scad": "function deep() = 3;" } };

let app: Awaited<ReturnType<typeof buildApp>>;
const { factory, requests } = fakeModel([message([renderCall(PART)], "tool_use"), message([text("Fertig.")])]);
beforeAll(async () => {
  app = await buildApp({ logLevel: "silent", streamFactory: () => factory, dbFile: ":memory:" });
  for (const lib of [NOP, DEEP]) expect((await app.inject({ method: "PUT", url: `/api/scad-libs/${lib.name}`, payload: lib })).statusCode).toBe(200);
  await app.inject({ method: "PUT", url: "/api/settings", payload: { apiKey: "sk-ant-api03-" + "y".repeat(40) } });
});
afterAll(() => app.close());

it("tells the AI about the libraries it may use and renders with them", async () => {
  const start = await app.inject({ method: "POST", url: "/api/design", payload: { message: "x", history: [], profile: defaultProfile("PLA") } });
  const events = await app.inject({ method: "GET", url: `/api/design/jobs/${start.json().jobId}/events` });
  expect(events.payload).toContain('"type":"done"');
  expect(JSON.stringify(requests[0]!.system)).toContain("module nut_block(w)");
  expect(JSON.stringify(requests[0]!.system)).not.toContain("function deep()");
  expect(JSON.stringify(requests[1]!.messages)).toContain("[12,7,3]");

  const prompt = await app.inject({ method: "POST", url: "/api/design/manual-prompt", payload: { first: true, message: "x", profile: defaultProfile("PLA") } });
  expect(prompt.json().text).toContain("module nut_block(w)");
}, 60_000);

it("renders with them for AI assistants", async () => {
  const store = new Store(":memory:");
  store.putScadLib(NOP);
  store.putScadLib(DEEP);
  const r = await callTool({ store }, "render_code", { code: PART });
  expect((r.content[0] as { text: string }).text.replace(/\s/g, "")).toContain("[12,7,3]");
  expect(JSON.stringify((await callTool({ store }, "design_guide", {})).content)).toContain("module nut_block(w)");
  store.close();
}, 60_000);
