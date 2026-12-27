import { describe, expect, it } from "vitest";
// @ts-expect-error the card is a plain script without types
import { ago, Connection, findAddon, langOf, TEXT } from "../../../homeassistant/card/partailor-card.js";

const SLUG = "a1b2c3d4_partailor";
const URL_ = "/api/hassio_ingress/abc/";
type Command = { type: string; endpoint?: string };

/** Home Assistant, as the card sees it; `old`: before it had commands of its own for add-ons. */
function home({ old = false, admin = true, state = "started", panels = { lovelace: {}, [SLUG]: {} } as object } = {}) {
  const asked: Command[] = [];
  return {
    asked,
    hass: {
      language: "de",
      user: { is_admin: admin },
      panels,
      callWS: async (c: Command) => {
        asked.push(c);
        if (c.type.startsWith("supervisor/ingress/") && old) throw { code: "unknown_command" };
        const what = c.endpoint ?? c.type;
        return what.endsWith("info") ? { state, ingress_url: URL_ } : { session: `s${asked.length}` };
      },
    },
  };
}
const setup = (answers: Response[]) => {
  const cookies: string[] = [];
  const calls: { url: string; init: RequestInit }[] = [];
  const connection = new Connection(async (url: string, init: RequestInit) => (calls.push({ url, init }), answers.shift()!), (c: string) => cookies.push(c));
  return { connection, cookies, calls };
};
const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("the card's connection to the add-on", () => {
  it.each([false, true])("opens an Ingress session once and uses it for all calls (old Home Assistant: %s)", async (old) => {
    const { hass, asked } = home({ old });
    const { connection, cookies, calls } = setup([json({ a: 1 }), json({ ok: true })]);
    expect(await connection.call(hass, "api/card?lang=de")).toEqual({ base: URL_, data: { a: 1 } });
    await connection.call(hass, "api/card/rate", { rating: "fits" });
    expect(calls.map((c) => c.url)).toEqual([`${URL_}api/card?lang=de`, `${URL_}api/card/rate`]);
    expect(calls[1]!.init).toMatchObject({ method: "POST", body: '{"rating":"fits"}' });
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatch(/^ingress_session=s\d;path=\/api\/hassio_ingress\/;SameSite=Strict$/);
    if (old) expect(asked.filter((c) => c.type === "supervisor/api").map((c) => c.endpoint)).toEqual([`/addons/${SLUG}/info`, "/ingress/session"]);
  });

  it("opens a new session when the old one has ended, but only once", async () => {
    const { hass } = home();
    const { connection, cookies } = setup([json({}, 401), json({ a: 1 }), json({}, 401), json({}, 401)]);
    expect((await connection.call(hass, "api/card")).data).toEqual({ a: 1 });
    expect(cookies).toHaveLength(2);
    await expect(connection.call(hass, "api/card")).rejects.toMatchObject({ kind: "failed" });
  });

  it("says why it cannot connect, and tries again the next time", async () => {
    const { connection } = setup([json({ a: 1 })]);
    await expect(connection.call(home({ admin: false }).hass, "api/card")).rejects.toMatchObject({ kind: "notAdmin" });
    await expect(connection.call(home({ panels: { lovelace: {} } }).hass, "api/card")).rejects.toMatchObject({ kind: "noAddon" });
    await expect(connection.call(home({ state: "stopped" }).hass, "api/card")).rejects.toMatchObject({ kind: "stopped" });
    expect((await connection.call(home().hass, "api/card")).data).toEqual({ a: 1 });
  });

  it("tells an add-on that is too old from a print that was rated elsewhere", async () => {
    const { connection } = setup([json({ error: "Not found" }, 404), json({ error: "not_open" }, 404)]);
    await expect(connection.call(home().hass, "api/card")).rejects.toMatchObject({ kind: "old" });
    expect((await connection.call(home().hass, "api/card/rate", {})).data).toEqual({ gone: true });
  });
});

describe("the card's texts", () => {
  it("has the same ones in both languages", () => {
    const keys = (o: object): unknown[] => Object.entries(o).map(([k, v]) => (v && typeof v === "object" ? [k, keys(v)] : [k, typeof v]));
    expect(keys(TEXT.de)).toEqual(keys(TEXT.en));
  });
  it("says how long ago something was", () => {
    const now = Date.parse("2026-12-27T12:00:00Z");
    expect(ago(now - 5 * 60_000, "de", now)).toBe("vor 5 Minuten");
    expect(ago(now - 3 * 3_600_000, "en", now)).toBe("3 hours ago");
    expect(ago(now - 24 * 3_600_000, "de", now)).toBe("gestern");
    expect(ago(now + 60_000, "en", now)).toBe("this minute");
  });
  it("finds the add-on and the language", () => {
    expect(findAddon({ panels: { "my-partailor": {}, local_partailor: {} } })).toBe("local_partailor");
    expect(findAddon({})).toBeUndefined();
    expect([langOf({ language: "de-CH" }), langOf({ language: "fr" }), langOf(undefined)]).toEqual(["de", "en", "en"]);
  });
});
