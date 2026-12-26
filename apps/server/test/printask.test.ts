import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultProfile } from "@partailor/core";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "../src/library/store.js";
import { registerPrintAskRoutes, type PrintAsker } from "../src/printask.js";
import { finishedPrints, readPrints } from "../src/prints.js";

const ENV = { PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t0k" };
const PRINTER = "Bambu Lab P2S";
const PHONE = "mobile_app_iphone";
const profile = defaultProfile("PLA");
const FIT = (name: string) => `// Fit\n${name} = "slide"; // [loose:Loose, slide:Slides, press:Press fit]\n`;

class FakeSocket extends EventTarget {
  sent: Record<string, unknown>[] = [];
  closed = false;
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.closed = true;
  }
  get(data: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) }));
  }
}

let dir: string, store: Store, app: FastifyInstance, asker: PrintAsker, sockets: FakeSocket[];
let status: { state: string; last_changed: string };
let sent: { phone: string; title?: string; message: string; data: { tag: string; url?: string | { _: string }; clickAction?: string; actions?: { action: string; title: string }[] } }[];
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

async function build(env: NodeJS.ProcessEnv = ENV) {
  sockets = [];
  app = Fastify();
  asker = await registerPrintAskRoutes(app, store, {
    env,
    socket: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s as unknown as WebSocket;
    },
    fetch: (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/states")) return Response.json([{ entity_id: "sensor.p2s_status", ...status, attributes: { options: ["running", "finish", "failed"] } }]);
      if (url.endsWith("/api/services")) return Response.json([{ domain: "light", services: { turn_on: {} } }, { domain: "notify", services: { notify: {}, [PHONE]: {}, mobile_app_tablet: {} } }]);
      if (url.endsWith("/addons/self/info")) return Response.json({ data: { slug: "a1b2c3d4_partailor" } });
      const phone = /\/services\/notify\/(\w+)$/.exec(url)?.[1];
      if (phone) return sent.push({ phone, ...JSON.parse(String(init!.body)) }), Response.json([]);
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch,
  });
}
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "printask-"));
  process.env.PARTAILOR_DATA_DIR = dir;
  store = new Store(":memory:");
  sent = [];
  status = { state: "idle", last_changed: at(-60) };
  await build();
});
afterEach(async () => {
  await app.close();
  store.close();
  delete process.env.PARTAILOR_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

const choose = (phones = [PHONE], lang = "de") => app.inject({ method: "PUT", url: "/api/print-ask", payload: { phones, lang } });
const part = (name: string, code: string) => store.createPart(name, { code, values: {}, profile } as never) as unknown as { id: string };
const tell = (prints: unknown[]) => app.inject({ method: "POST", url: "/api/prints", payload: { printer: PRINTER, prints } });
const open = async () => (await app.inject("/api/prints")).json();
/** The printer runs from ten minutes from now on, and is done later. */
async function print() {
  status = { state: "running", last_changed: at(10) };
  await asker.tick();
  status = { state: "finish", last_changed: at(90) };
  await asker.tick();
}
const button = (rating: string) => sent.at(-1)!.data.actions!.find((a) => a.action.endsWith(rating))!.action;
async function tap(action: string) {
  sockets.at(-1)!.get({ id: 1, type: "event", event: { event_type: "mobile_app_notification_action", data: { action } } });
  await new Promise((r) => setTimeout(r, 10));
}

describe("asking on the phone how a print fitted", () => {
  it("sends nothing and connects nowhere before a phone is chosen", async () => {
    const p = part("Clip", FIT("rod_fit"));
    await tell([{ partId: p.id, n: 1, name: "Clip", at: Date.now() }]);
    await print();
    expect(sent).toEqual([]);
    expect(sockets).toEqual([]);
    expect((await app.inject("/api/print-ask")).json()).toMatchObject({ available: true, chosen: [], phones: [PHONE, "mobile_app_tablet"] });
  });

  it("asks when the print is done and saves the answer for the part's only fit", async () => {
    await choose();
    const p = part("Clip", FIT("rod_fit"));
    await tell([{ partId: p.id, n: 1, name: "Clip", at: Date.now() }]);
    await print();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ phone: PHONE, title: "Wie hat es gepasst?", message: "„Clip“ ist fertig gedruckt.", data: { url: { _: "/a1b2c3d4_partailor" }, clickAction: "/a1b2c3d4_partailor" } });
    expect(sent[0]!.data.actions!.map((a) => a.title)).toEqual(["Passt", "Zu eng", "Zu locker"]);
    // Once, not every minute; and the web app sees it as done.
    await asker.tick();
    expect(sent).toHaveLength(1);
    expect((await open()).prints[0]).toMatchObject({ partId: p.id, finished: status.last_changed });

    const action = button("TIGHT");
    await tap(action);
    expect(store.profileFeedback(profile.id)).toMatchObject([{ partId: p.id, rating: "tight", fit: "slide", mate: "external", severity: 1 }]);
    expect(sent.at(-1)).toMatchObject({ message: "clear_notification", data: { tag: sent[0]!.data.tag } });
    expect(await open()).toMatchObject({ prints: [], closed: [{ partId: p.id, n: 1 }] });
    // The same tap again, or on a second phone, changes nothing.
    await tap(action);
    expect(store.profileFeedback(profile.id)).toHaveLength(1);
  });

  it("asks in Partailor which of several fits it was", async () => {
    await choose([PHONE], "en");
    const p = part("Box", FIT("lid_fit") + FIT("rod_fit").replace('"slide"', '"press"'));
    await tell([{ partId: p.id, n: 1, name: "Box", at: Date.now() }]);
    await print();
    await tap(button("LOOSE"));
    expect(store.profileFeedback(profile.id)).toEqual([]);
    expect(sent.at(-1)).toMatchObject({ message: "“Box”: Too loose. Tap to say in Partailor which fit it was.", data: { tag: sent[0]!.data.tag, url: "/a1b2c3d4_partailor" } });
    expect(sent.at(-1)!.data.actions).toBeUndefined();
    expect((await open()).prints[0]).toMatchObject({ rating: "loose" });
    // Answered there: the notification goes.
    await app.inject({ method: "POST", url: "/api/prints/close", payload: { partId: p.id, n: 1 } });
    expect(sent.at(-1)).toMatchObject({ message: "clear_notification" });
  });

  it("rates a test piece, and leaves a plate of several parts to Partailor", async () => {
    await choose();
    const probe = { profileId: profile.id, use: { kind: "round", size: [8], fit: "slide", mate: "external" }, clearance: 0.25 };
    await tell([{ partId: "probe:x", n: 1, name: "", probe, at: Date.now() }]);
    await print();
    expect(sent[0]!.message).toContain("Probestück (8 mm)");
    await tap(button("FITS"));
    expect(store.probeRatings(profile.id)).toMatchObject([{ rating: "fits", clearance: 0.25, size: [8] }]);

    const both = Date.now();
    status = { state: "idle", last_changed: at(100) };
    await tell([part("A", FIT("a")), part("B", FIT("b"))].map((p, i) => ({ partId: p.id, n: 1, name: "AB"[i], at: both })));
    await print();
    expect(sent.at(-1)!.message).toMatch(/^2 Teile/);
    expect(sent.at(-1)!.data.actions).toBeUndefined();
  });

  it("asks neither about a failed print nor about an end it has not seen begin", async () => {
    await choose();
    const p = part("Clip", FIT("rod_fit"));
    await tell([{ partId: p.id, n: 1, name: "Clip", at: Date.now() }]);
    status = { state: "finish", last_changed: at(20) };
    await asker.tick();
    status = { state: "running", last_changed: at(30) };
    await asker.tick();
    status = { state: "failed", last_changed: at(40) };
    await asker.tick();
    status = { state: "finish", last_changed: at(50) };
    await asker.tick();
    expect(sent).toEqual([]);
  });

  it("takes the latest export from before the print began", () => {
    const p = (partId: string, from: number, more = {}) => ({ partId, n: 1, name: partId, at: from, from, printer: PRINTER, ...more });
    const list = [p("old", 10), p("plate1", 20), p("plate2", 20), p("next", 40), p("other", 25, { printer: "X1C" })];
    expect(finishedPrints(list, PRINTER, 30).map((x) => x.partId)).toEqual(["plate1", "plate2"]);
    expect(finishedPrints(list, PRINTER, 5)).toEqual([]);
  });

  it("logs in to the websocket, listens for answers and connects again when it is cut off", async () => {
    await choose();
    const s = sockets[0]!;
    s.get({ type: "auth_required" });
    expect(s.sent).toEqual([{ type: "auth", access_token: "t0k" }]);
    s.get({ type: "auth_ok" });
    expect(s.sent[1]).toMatchObject({ type: "subscribe_events", event_type: "mobile_app_notification_action" });
    s.get({ id: 1, type: "result", success: true });
    expect((await app.inject("/api/print-ask")).json().listening).toBe(true);
    s.dispatchEvent(new Event("close"));
    expect((await app.inject("/api/print-ask")).json().listening).toBe(false);
    await asker.tick();
    expect(sockets).toHaveLength(2);
    // No phone any more: no connection either.
    await choose([]);
    expect(sockets[1]!.closed).toBe(true);
  });

  it("tests the way there and back", async () => {
    await choose();
    expect((await app.inject({ method: "POST", url: "/api/print-ask/test" })).statusCode).toBe(202);
    await tap(button("FITS"));
    expect((await app.inject("/api/print-ask")).json().testAnswer).toBe("fits");
    expect(store.profileFeedback(profile.id)).toEqual([]);
  });

  it("takes only phones and proper prints, and ignores other apps' answers", async () => {
    expect((await choose(["persistent_notification"])).statusCode).toBe(400);
    expect((await choose(["mobile_app_x/../../light"])).statusCode).toBe(400);
    await expect(tell([{ partId: "", n: 1, name: "x", at: 1 }]).then((r) => r.statusCode)).resolves.not.toBe(200);
    await choose();
    await tap("PARTAILOR_0000000000000000_TIGHT");
    await tap("SOMETHING_ELSE");
    expect(readPrints()).toMatchObject({ prints: [], closed: [] });
  });

  it("is not there outside Home Assistant", async () => {
    await app.close();
    await build({});
    expect((await app.inject("/api/print-ask")).json()).toEqual({ available: false });
    expect((await tell([{ partId: "p", n: 1, name: "x", at: Date.now() }])).json()).toEqual({ available: false });
    expect(fs.existsSync(path.join(dir, "prints.json"))).toBe(false);
    expect((await choose()).statusCode).toBe(409);
  });
});
