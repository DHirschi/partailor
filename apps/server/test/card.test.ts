import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultProfile } from "@partailor/core";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerCardRoutes, type HaCard } from "../src/card.js";
import { Store } from "../src/library/store.js";
import { registerPrintAskRoutes, type PrintAsker } from "../src/printask.js";
import { changePrints } from "../src/prints.js";

const ENV = { PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t0k" };
const PRINTER = "Bambu Lab P2S";
const HOUR = 3_600_000;
const profile = defaultProfile("PLA");
const FIT = (name: string, value = "slide") => `// Fit\n${name} = "${value}"; // [loose:Loose, slide:Slides, press:Press fit]\n`;

let dir: string, store: Store, app: FastifyInstance, asker: PrintAsker, card: HaCard;
let status: { state: string; last_changed: string };
let told: { method: string; id: string; body?: { state: string; attributes: Record<string, unknown> } }[];
let answers: number;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

async function build(env: NodeJS.ProcessEnv = ENV) {
  const opts = {
    env,
    fetch: (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/states")) return Response.json([{ entity_id: "sensor.p2s_status", ...status, attributes: { options: ["running", "finish", "failed"] } }]);
      const id = /\/api\/states\/(.+)$/.exec(url)?.[1];
      if (id) return told.push({ method: init!.method!, id, ...(init!.body ? { body: JSON.parse(String(init!.body)) } : {}) }), new Response("{}", { status: answers });
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch,
  };
  app = Fastify();
  asker = await registerPrintAskRoutes(app, store, opts);
  card = await registerCardRoutes(app, store, asker, opts);
}
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-"));
  process.env.PARTAILOR_DATA_DIR = dir;
  store = new Store(":memory:");
  told = [];
  answers = 200;
  status = { state: "idle", last_changed: ago(9) };
  await build();
});
afterEach(async () => {
  await app.close();
  store.close();
  delete process.env.PARTAILOR_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

const part = (name: string, code: string) => (store.createPart(name, { code, values: {}, profile } as never) as unknown as { id: string }).id;
const exported = (partId: string, name: string, hours: number, more = {}) => changePrints((f) => void f.prints.push({ partId, n: 1, name, at: Date.now() - hours * HOUR, from: Date.now() - hours * HOUR, printer: PRINTER, ...more }));
const get = async (query = "") => (await app.inject(`/api/card${query}`)).json();
const rate = (payload: object) => app.inject({ method: "POST", url: "/api/card/rate", payload });

describe("the card on a Home Assistant dashboard", () => {
  it("shows what waits for a rating, the latest first, once it can be printed", async () => {
    const [a, b, c] = [part("Old", FIT("rod_fit")), part("Done", FIT("rod_fit")), part("Fresh", FIT("rod_fit"))];
    exported(a, "Old", 5);
    exported(b, "Done", 3, { asked: { at: ago(1), key: "0123456789abcdef" } });
    exported(c, "Fresh", 1);
    exported("gone", "Deleted part", 6);
    const { prints } = await get();
    expect(prints.map((p: { name: string }) => p.name)).toEqual(["Done", "Old"]);
    expect(prints[0]).toMatchObject({ partId: b, n: 1, finished: expect.any(String), fits: [{ fit: "slide", mate: "external" }] });
    expect(prints[1].finished).toBeUndefined();
    expect((await get("?printer=Prusa")).prints).toEqual([]);
  });

  it("waits while the printer is still printing", async () => {
    exported(part("Big", FIT("rod_fit")), "Big", 5);
    status = { state: "running", last_changed: ago(4) };
    expect((await get()).prints).toEqual([]);
  });

  it("sees the end of a print although no phone is chosen", async () => {
    exported(part("Clip", FIT("rod_fit")), "Clip", 1);
    status = { state: "running", last_changed: ago(0.8) };
    await asker.tick();
    status = { state: "finish", last_changed: ago(0.1) };
    await asker.tick();
    expect((await get()).prints).toMatchObject([{ name: "Clip", finished: status.last_changed }]);
  });

  it("saves a rating and takes the print off the list", async () => {
    const id = part("Clip", FIT("rod_fit"));
    exported(id, "Clip", 3);
    expect((await rate({ partId: id, n: 1, rating: "tight" })).statusCode).toBe(200);
    expect(store.profileFeedback(profile.id)).toMatchObject([{ rating: "tight", fit: "slide", mate: "external" }]);
    expect((await get()).prints).toEqual([]);
    // A second tap, or one on another device, counts once.
    expect((await rate({ partId: id, n: 1, rating: "tight" })).statusCode).toBe(404);
    expect(store.profileFeedback(profile.id)).toHaveLength(1);
  });

  it("asks which of several fits it was, with their translated names, equal ones once", async () => {
    const code = `${FIT("rod_fit")}${FIT("peg_fit")}${FIT("lid_fit", "press")}// @i18n de\n// rod_fit => Stange\n// lid_fit => Deckel\n`;
    const id = part("Box", code);
    exported(id, "Box", 3);
    expect((await get("?lang=de")).prints[0].fits).toEqual([
      { fit: "slide", mate: "external", names: ["Stange", "peg fit"] },
      { fit: "press", mate: "external", names: ["Deckel"] },
    ]);
    expect((await rate({ partId: id, n: 1, rating: "loose" })).statusCode).toBe(422);
    expect((await get()).prints).toHaveLength(1);
    expect((await rate({ partId: id, n: 1, rating: "loose", fit: "press", mate: "external" })).statusCode).toBe(200);
    expect(store.profileFeedback(profile.id)).toMatchObject([{ rating: "loose", fit: "press" }]);
  });

  it("takes a rating of the part as a whole", async () => {
    const id = part("Box", FIT("a") + FIT("b", "press"));
    exported(id, "Box", 3);
    expect((await rate({ partId: id, n: 1, rating: "tight", fit: null })).statusCode).toBe(200);
    expect(store.profileFeedback(profile.id)).toEqual([]);
    expect(store.getPart(id)!.history[0]!.feedback).toMatchObject([{ rating: "tight", fit: null }]);
  });

  it("rates a test piece", async () => {
    const probe = { profileId: profile.id, use: { kind: "round", size: [8], fit: "slide", mate: "external" }, clearance: 0.25 };
    exported("probe:x", "", 3, { probe });
    expect((await get()).prints).toMatchObject([{ probe: { size: [8], fit: "slide" }, fits: [] }]);
    expect((await rate({ partId: "probe:x", n: 1, rating: "loose" })).statusCode).toBe(200);
    expect(store.probeRatings(profile.id)).toMatchObject([{ rating: "loose", clearance: 0.25 }]);
  });

  it("refuses what is no rating", async () => {
    for (const bad of [{}, { partId: "x", n: 1, rating: "great" }, { partId: "x", n: 1, rating: "tight", fit: "snug", mate: "external" }, { partId: "x", n: 1, rating: "tight", fit: "slide" }]) expect((await rate(bad)).statusCode).toBe(400);
  });

  it("tells the state of the profile", async () => {
    expect(await get()).toEqual({ prints: [], profile: null, printers: [] });
    store.putProfile({ ...profile, calibratedAt: { printed: ago(48) } });
    expect(await get()).toMatchObject({ profile: { printer: PRINTER, material: "PLA", nozzle: 0.4, calibration: "partial", ratings: 0 }, printers: [PRINTER] });
    expect((await get("?printer=Prusa")).profile).toBeNull();
  });

  it("answers only in the add-on", async () => {
    await app.close();
    await build({});
    expect((await app.inject("/api/card")).statusCode).toBe(409);
    expect((await app.inject("/api/card/sensors")).json()).toEqual({ available: false, enabled: false });
  });
});

describe("sensors in Home Assistant", () => {
  const set = (enabled: boolean) => app.inject({ method: "PUT", url: "/api/card/sensors", payload: { enabled, lang: "de" } });

  it("tells nothing before they are switched on, and removes them when switched off", async () => {
    await card.publish();
    expect(told).toEqual([]);
    exported(part("Clip", FIT("rod_fit")), "Clip", 3);
    expect((await set(true)).json()).toEqual({ available: true, enabled: true });
    expect(told).toMatchObject([
      { method: "POST", id: "sensor.partailor_open_ratings", body: { state: "1", attributes: { friendly_name: "Partailor offene Bewertungen", parts: ["Clip"] } } },
      { method: "POST", id: "sensor.partailor_profile", body: { state: "none" } },
    ]);
    // Told again, as Home Assistant forgets them when it restarts.
    await card.publish();
    expect(told).toHaveLength(4);
    told = [];
    answers = 404;
    expect((await set(false)).json()).toEqual({ available: true, enabled: false });
    expect(told.map((x) => `${x.method} ${x.id}`)).toEqual(["DELETE sensor.partailor_open_ratings", "DELETE sensor.partailor_profile"]);
    await card.publish();
    expect(told).toHaveLength(2);
  });

  it("goes on when Home Assistant does not take them", async () => {
    answers = 500;
    expect((await set(true)).json()).toEqual({ available: true, enabled: true });
    expect((await set(false)).json()).toEqual({ available: true, enabled: false });
  });
});
