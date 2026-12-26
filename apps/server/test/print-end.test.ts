import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filamentFor, printState, readAms, type HaState } from "../src/ams.js";

const SINCE = "2026-12-26T10:00:00+00:00";
const OPTIONS = ["failed", "finish", "idle", "pause", "prepare", "running"];
const status = (id: string, state: string, options: unknown = OPTIONS): HaState => ({ entity_id: id, state, last_changed: SINCE, attributes: { options } });
const slot = (id: string): HaState => ({ entity_id: id, state: "ok", attributes: { active: true, type: "PLA", friendly_name: id } });
const ENV = { PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t0k" };
const row = (entity: string, id: string, model: string) => ({ entity, id, model, name: model, maker: "Bambu Lab" });
const ha = (states: HaState[], rows: unknown[] = []) =>
  (async (url: string) => (url.endsWith("/template") ? new Response(JSON.stringify(rows)) : new Response(JSON.stringify(states)))) as unknown as typeof fetch;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "print-end-"));
  process.env.PARTAILOR_DATA_DIR = dir;
});
afterEach(() => {
  delete process.env.PARTAILOR_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("end of a print from Home Assistant", () => {
  it("tells printing and finished, and nothing else", () => {
    expect(printState([status("sensor.a", "finish")])).toEqual({ state: "finished", since: SINCE });
    expect(printState([status("sensor.a", "Finish")])?.state).toBe("finished");
    for (const s of ["running", "pause", "prepare"]) expect(printState([status("sensor.a", s)])?.state).toBe("printing");
    for (const s of ["idle", "failed", "unavailable", "unknown"]) expect(printState([status("sensor.a", s)])).toBeUndefined();
    expect(printState([])).toBeUndefined();
    expect(printState([{ ...status("sensor.a", "finish"), last_changed: "soon" }])).toBeUndefined();
  });

  it("finds the status by its options, whatever the entity is called", async () => {
    const states = [status("sensor.washer", "running", ["running", "done"]), status("select.x", "finish"), status("sensor.p2s_druckstatus", "finish"), slot("sensor.p2s_tray_1")];
    const answer = filamentFor(await readAms(ENV, ha(states)), "Bambu Lab P2S");
    expect(answer).toMatchObject({ slots: 1, active: { material: "PLA" }, print: { state: "finished", since: SINCE } });
  });

  it("takes it from the profile's printer, and does not count it as a slot", async () => {
    const states = [slot("sensor.p2s_tray"), slot("sensor.x1c_tray"), status("sensor.p2s_status", "running"), status("sensor.x1c_status", "finish")];
    const rows = [row("sensor.p2s_tray", "p", "P2S"), row("sensor.x1c_tray", "x", "X1C"), row("sensor.p2s_status", "p", "P2S"), row("sensor.x1c_status", "x", "X1C")];
    const ams = await readAms(ENV, ha(states, rows));
    expect(filamentFor(ams, "Bambu Lab P2S")).toMatchObject({ slots: 2, match: "p", print: { state: "printing" } });
    expect(filamentFor(ams, "Bambu Lab X1 Carbon")).toMatchObject({ match: "x", print: { state: "finished" } });
    expect(filamentFor(ams, "Prusa MK4S")).not.toHaveProperty("print");
  });

  it("says nothing when several printers cannot be told apart", async () => {
    const states = [slot("sensor.a_tray"), status("sensor.a", "finish"), status("sensor.b", "running")];
    expect(filamentFor(await readAms(ENV, ha(states)), "Bambu Lab P2S")).not.toHaveProperty("print");
  });
});
