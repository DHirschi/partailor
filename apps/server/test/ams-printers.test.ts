import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { amsMaterial, filamentFor, matchPrinter, moveAmsPrinter, readAms, registerAmsRoutes, type HaPrinter, type HaState } from "../src/ams.js";
import type { Store } from "../src/library/store.js";
import { chooseProfile } from "../src/mcp.js";

const ha = (id: string, model: string, name = `${model}_01P00A123456789`): HaPrinter => ({ id, model, name, entities: [] });
const P2S = ha("dev-p2s", "P2S");
const X1C = ha("dev-x1c", "X1C");

describe("which Home Assistant printer belongs to the profile's printer", () => {
  it("goes by the model in the name", () => {
    expect(matchPrinter("Bambu Lab P2S", [X1C, P2S])).toMatchObject({ id: "dev-p2s" });
    expect(matchPrinter("Bambu Lab X1 Carbon", [P2S, X1C])).toMatchObject({ id: "dev-x1c" });
    expect(matchPrinter("P2S Keller", [X1C, P2S])).toMatchObject({ id: "dev-p2s" });
  });

  it("tells an A1 from an A1 mini", () => {
    const both = [ha("a1", "A1"), ha("mini", "A1MINI")];
    expect(matchPrinter("Bambu Lab A1", both).id).toBe("a1");
    expect(matchPrinter("Bambu Lab A1 mini", both).id).toBe("mini");
    expect(matchPrinter("Bambu Lab A1 mini", [both[0]!]).id).toBeUndefined();
  });

  it("matches nothing for another printer", () => {
    expect(matchPrinter("Prusa MK4S", [P2S, X1C])).toEqual({ why: "none" });
    expect(matchPrinter("Prusa MK4S", [P2S])).toEqual({ why: "none" });
    expect(matchPrinter("Bambu Lab P1S", [P2S])).toEqual({ why: "none" });
  });

  it("takes the only printer for a name that says no model", () => {
    expect(matchPrinter("Werkstatt", [P2S]).id).toBe("dev-p2s");
    expect(matchPrinter("Werkstatt", [P2S, X1C])).toEqual({ why: "none" });
  });

  it("asks for a choice between two of the same model, unless the name decides", () => {
    const two = [ha("a", "P2S", "P2S Keller"), ha("b", "P2S", "P2S Büro")];
    expect(matchPrinter("Bambu Lab P2S", two)).toEqual({ why: "several" });
    expect(matchPrinter("p2s büro", two).id).toBe("b");
  });

  it("puts the user's choice first, and forgets one that is gone", () => {
    expect(matchPrinter("Bambu Lab P2S", [P2S, X1C], "dev-x1c").id).toBe("dev-x1c");
    expect(matchPrinter("Bambu Lab P2S", [P2S, X1C], "none")).toEqual({ why: "off" });
    expect(matchPrinter("Bambu Lab P2S", [P2S, X1C], "removed").id).toBe("dev-p2s");
  });
});

const slot = (id: string, active: boolean, type: string): HaState => ({ entity_id: id, state: "ok", attributes: { active, type, name: `Bambu ${type}`, color: "#112233FF", friendly_name: id } });
const STATES = [slot("sensor.a_boiler", true, "heating"), slot("sensor.x1c_tray_1", true, "PETG"), slot("sensor.p2s_tray_1", false, "TPU"), slot("sensor.p2s_tray_2", true, "PLA")];
const row = (entity: string, id: string, model: string, maker = "Bambu Lab") => ({ entity, id, model, name: `${model}_01P00A123456789`, maker });
const DEVICES = [row("sensor.a_boiler", "dev-boiler", "Boiler", "Acme"), row("sensor.x1c_tray_1", "dev-x1c", "X1C"), row("sensor.p2s_tray_1", "dev-p2s", "P2S"), row("sensor.p2s_tray_2", "dev-p2s", "P2S")];
const ENV = { PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t0k" };
const calls: { url: string; body?: { template: string; variables: { ids: string[] } } }[] = [];
const fake = (devices: unknown = DEVICES, status = 200) =>
  (async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    return url.endsWith("/template") ? new Response(typeof devices === "string" ? devices : JSON.stringify(devices), { status }) : new Response(JSON.stringify(STATES));
  }) as typeof fetch;

let dir: string;
beforeEach(() => {
  calls.length = 0;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ams-"));
  process.env.PARTAILOR_DATA_DIR = dir;
});
afterEach(() => {
  delete process.env.PARTAILOR_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("filament of the profile's printer", () => {
  it("reads the slot of that printer, not the first active one", async () => {
    const ams = await readAms(ENV, fake());
    expect(filamentFor(ams, "Bambu Lab P2S")).toMatchObject({ available: true, slots: 3, match: "dev-p2s", active: { material: "PLA" } });
    expect(filamentFor(ams, "Bambu Lab X1 Carbon")).toMatchObject({ match: "dev-x1c", active: { material: "PETG" } });
    expect(calls[1]).toMatchObject({ url: "http://supervisor/core/api/template", body: { variables: { ids: STATES.map((s) => s.entity_id) } } });
  });

  it("leaves the material alone for a printer that is not in Home Assistant", async () => {
    expect(filamentFor(await readAms(ENV, fake()), "Prusa MK4S")).toMatchObject({ match: null, why: "none", active: null });
  });

  it("lists the printers without other devices, and shortens serial numbers", async () => {
    expect(filamentFor(await readAms(ENV, fake()), "Bambu Lab P2S")).toMatchObject({
      printers: [{ id: "dev-x1c", name: "X1C (…6789)" }, { id: "dev-p2s", name: "P2S (…6789)" }],
    });
  });

  it("works as before when Home Assistant does not tell the printers", async () => {
    for (const broken of [fake("oops"), fake([], 400), fake([]), fake([null, 5, {}])]) {
      expect(filamentFor(await readAms(ENV, broken), "Bambu Lab P2S")).toMatchObject({ available: true, printers: [], active: { material: "PETG" } });
    }
  });

  it("does not ask for printers without a slot", async () => {
    const none = (async (url: string) => (calls.push({ url }), new Response("[]"))) as unknown as typeof fetch;
    expect(filamentFor(await readAms(ENV, none), "Bambu Lab P2S")).toMatchObject({ slots: 0, active: null });
    expect(calls).toHaveLength(1);
  });
});

it("gives assistants the material of the printer they ask for", async () => {
  const store = { listProfiles: () => [], listPrinters: () => [], listMaterials: () => [] } as unknown as Store;
  const ams = await readAms(ENV, fake());
  const material = async (printer: string) => amsMaterial(ams, printer, []);
  expect((await chooseProfile(store, { printer: "X1 Carbon" }, material)).profile.material).toBe("PETG");
  expect((await chooseProfile(store, { printer: "Prusa MK4S" }, material)).profile.material).toBe("PLA");
});

describe("choosing the printer", () => {
  const app = async () => {
    const a = Fastify();
    await registerAmsRoutes(a, { env: ENV, fetch: fake() });
    return a;
  };
  const get = async (a: Awaited<ReturnType<typeof app>>, printer: string) => (await a.inject(`/api/filament?printer=${encodeURIComponent(printer)}`)).json();

  it("keeps a choice per printer and goes back to automatic", async () => {
    const a = await app();
    const put = (payload: object) => a.inject({ method: "PUT", url: "/api/filament", payload });
    expect((await put({ printer: "Bambu Lab P2S", device: "dev-x1c" })).json()).toMatchObject({ match: "dev-x1c", choice: "dev-x1c" });
    expect(await get(a, "bambu lab p2s")).toMatchObject({ match: "dev-x1c", active: { material: "PETG" } });
    expect(await get(a, "Bambu Lab X1 Carbon")).toMatchObject({ match: "dev-x1c" });
    await put({ printer: "Bambu Lab P2S", device: "none" });
    expect(await get(a, "Bambu Lab P2S")).toMatchObject({ match: null, why: "off", active: null });
    await put({ printer: "Bambu Lab P2S", device: null });
    expect(await get(a, "Bambu Lab P2S")).toMatchObject({ match: "dev-p2s", choice: null });
  });

  it("refuses a broken choice", async () => {
    const a = await app();
    for (const payload of [{}, { printer: "", device: "x" }, { printer: "P2S", device: 5 }, { printer: "P2S", device: "x".repeat(200) }, { printer: "__proto__", device: 5 }]) {
      expect((await a.inject({ method: "PUT", url: "/api/filament", payload })).statusCode).toBe(400);
    }
  });

  it("moves with a renamed printer", async () => {
    const a = await app();
    await a.inject({ method: "PUT", url: "/api/filament", payload: { printer: "Alt", device: "dev-x1c" } });
    moveAmsPrinter("Alt", "Neu");
    expect(await get(a, "Neu")).toMatchObject({ choice: "dev-x1c" });
    expect(await get(a, "Alt")).toMatchObject({ choice: null });
  });
});

describe("own materials", () => {
  const PRINTER = "Bambu Lab P2S";
  it("remembers the material for a filament, for the card and assistants too", async () => {
    const own = [{ name: "Holz-PLA", base: "PLA" as const }];
    const a = Fastify();
    await registerAmsRoutes(a, { env: ENV, fetch: fake(), ownMaterials: () => own });
    const put = async (payload: object) => a.inject({ method: "PUT", url: "/api/filament", payload: { printer: PRINTER, ...payload } });
    expect((await put({ filament: "Bambu PLA", material: "Holz-PLA" })).json()).toMatchObject({
      active: { material: "PLA", ownMaterial: "Holz-PLA", remembered: true },
      filaments: [{ filament: "Bambu PLA", material: "Holz-PLA" }],
    });
    expect(amsMaterial(await readAms(ENV, fake()), PRINTER, own)).toEqual({ material: "PLA", ownMaterial: "Holz-PLA" });

    own[0]!.name = "Holz";
    expect((await put({ previousMaterial: "Holz-PLA", material: "Holz" })).json()).toMatchObject({ active: { ownMaterial: "Holz" } });
    // Deleted: back to the filament's type.
    own.pop();
    const gone = (await a.inject(`/api/filament?printer=${encodeURIComponent(PRINTER)}`)).json();
    expect(gone.active.material).toBe("PLA");
    expect(gone.active).not.toHaveProperty("ownMaterial");
    expect(gone.active).not.toHaveProperty("remembered");
    expect((await put({ filament: "bambu pla", material: null })).json().filaments).toEqual([]);
  });

  it("refuses what it cannot remember", async () => {
    const a = Fastify();
    await registerAmsRoutes(a, { env: ENV, fetch: fake() });
    for (const payload of [{ filament: "Bambu PLA", material: "Unknown" }, { filament: " ", material: "PLA" }, { filament: 5, material: "PLA" }, { filament: "x".repeat(101), material: "PLA" }, { previousMaterial: "a", material: null }]) {
      expect((await a.inject({ method: "PUT", url: "/api/filament", payload: { printer: PRINTER, ...payload } })).statusCode).toBe(400);
    }
  });
});
