import { describe, expect, it } from "vitest";
import { activeFilament, filamentFor, readAms, type HaState } from "../src/ams.js";

const slot = (id: string, attrs: Record<string, unknown>): HaState => ({ entity_id: id, state: "ok", attributes: attrs });
const STATES: HaState[] = [
  { entity_id: "light.kitchen", state: "on", attributes: { friendly_name: "Kitchen" } },
  slot("sensor.p2s_ams_1_tray_1", { active: false, type: "PLA", name: "Bambu PLA Basic", color: "#FFFFFFFF", friendly_name: "P2S AMS 1 Tray 1" }),
  slot("sensor.p2s_ams_1_slot_2", { active: true, type: "PETG", name: "Bambu PETG HF", color: "#1F79E5FF", friendly_name: "P2S AMS 1 Slot 2" }),
  slot("sensor.p2s_externalspool_external_spool", { active: false, type: "TPU", name: "", color: "" }),
];

const readFilament = async (env: NodeJS.ProcessEnv, fetchFn: typeof fetch) => filamentFor(await readAms(env, fetchFn));

describe("AMS filament from Home Assistant", () => {
  it("finds the active slot by its attributes, whatever its entity is called", () => {
    expect(activeFilament(STATES)).toEqual({
      entity: "sensor.p2s_ams_1_slot_2",
      label: "P2S AMS 1 Slot 2",
      type: "PETG",
      name: "Bambu PETG HF",
      color: "#1F79E5",
      material: "PETG",
    });
  });

  it("has no material for a type without a profile, and nothing without an active slot", () => {
    expect(activeFilament([slot("sensor.x1_ams_1_tray_1", { active: true, type: "PA-CF" })])?.material).toBeUndefined();
    expect(activeFilament(STATES.map((s) => ({ ...s, attributes: { ...s.attributes, active: false } })))).toBeUndefined();
  });

  it("is not misled by other sensors with the same attributes", () => {
    const other = slot("sensor.a_boiler", { active: true, type: "heating" });
    expect(activeFilament([other, ...STATES])).toMatchObject({ type: "PETG", material: "PETG" });
  });

  it("asks Home Assistant only in the add-on, with the Supervisor token", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify(STATES), { status: 200 });
    }) as typeof fetch;
    expect(await readFilament({}, fake)).toEqual({ available: false, reason: "not_addon" });
    expect(await readFilament({ PARTAILOR_HOME_ASSISTANT: "true" }, fake)).toEqual({ available: false, reason: "no_api" });
    expect(calls).toEqual([]);
    const answer = await readFilament({ PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t0k" }, fake);
    expect(answer).toMatchObject({ available: true, slots: 3, active: { material: "PETG" } });
    expect(calls[0]![0]).toBe("http://supervisor/core/api/states");
    expect((calls[0]![1]!.headers as Record<string, string>).Authorization).toBe("Bearer t0k");
  });

  it("reports an error instead of failing", async () => {
    const down = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    expect(await readFilament({ PARTAILOR_HOME_ASSISTANT: "true", SUPERVISOR_TOKEN: "t" }, down)).toEqual({ available: false, reason: "error" });
  });
});
