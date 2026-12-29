import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { hashPassword, resetPassword } from "../src/auth.js";
import { createSession, endAllSessions, endSession, SESSION_DAYS, useSession } from "../src/sessions.js";
import { readSettings, settingsDamaged, writeSettings } from "../src/settings.js";

const DAY = 864e5;
let dir: string;
const saved = process.env.PARTAILOR_DATA_DIR;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-sessions-"));
  process.env.PARTAILOR_DATA_DIR = dir;
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  if (saved === undefined) delete process.env.PARTAILOR_DATA_DIR;
  else process.env.PARTAILOR_DATA_DIR = saved;
});
const settingsFile = () => path.join(dir, "settings.json");
const makeApp = () => buildApp({ logLevel: "silent", dbFile: ":memory:" });
const cookieOf = (res: { headers: Record<string, unknown> }) => String(res.headers["set-cookie"]).split(";")[0]!;

describe("sessions", () => {
  it("stay valid while they are used and end after 90 days without use", () => {
    const t = createSession(0);
    expect(useSession(t, 80 * DAY)).toEqual({ valid: true, renewed: true });
    expect(useSession(t, 160 * DAY).valid).toBe(true);
    expect(useSession(t, (160 + SESSION_DAYS) * DAY + 1).valid).toBe(false);
  });

  it("write the time of use at most once a day", () => {
    const t = createSession(0);
    expect(useSession(t, DAY / 2)).toEqual({ valid: true, renewed: false });
  });

  it("end one by one or all at once", () => {
    const [a, b, c] = [createSession(), createSession(), createSession()];
    endSession(a);
    expect([a, b, c].map((t) => useSession(t).valid)).toEqual([false, true, true]);
    endAllSessions();
    expect([a, b, c].map((t) => useSession(t).valid)).toEqual([false, false, false]);
  });

  it("refuse unknown tokens and keep no usable token in the file", () => {
    const t = createSession();
    for (const bad of [undefined, "", "__proto__", "constructor", `${t}x`]) expect(useSession(bad).valid).toBe(false);
    const file = path.join(dir, "sessions.json");
    expect(fs.readFileSync(file, "utf8")).not.toContain(t);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it("a damaged session file only means logging in again", () => {
    const t = createSession();
    fs.writeFileSync(path.join(dir, "sessions.json"), "{");
    expect(useSession(t).valid).toBe(false);
    expect(useSession(createSession()).valid).toBe(true);
  });
});

describe("logging out", () => {
  const login = async (app: Awaited<ReturnType<typeof makeApp>>) => cookieOf(await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "geheim-12345" } }));
  const works = async (app: Awaited<ReturnType<typeof makeApp>>, cookie: string) => (await app.inject({ url: "/api/parts", headers: { cookie } })).statusCode === 200;

  it("ends this login on the server too, others stay", async () => {
    writeSettings({ passwordHash: hashPassword("geheim-12345") });
    const app = await makeApp();
    const [phone, desktop] = [await login(app), await login(app)];
    await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: phone } });
    expect([await works(app, phone), await works(app, desktop)]).toEqual([false, true]);
  });

  it("everywhere ends all of them, and needs a login", async () => {
    writeSettings({ passwordHash: hashPassword("geheim-12345") });
    const app = await makeApp();
    const [phone, desktop] = [await login(app), await login(app)];
    expect((await app.inject({ method: "POST", url: "/api/auth/logout-all" })).statusCode).toBe(401);
    expect(await works(app, phone)).toBe(true);
    expect((await app.inject({ method: "POST", url: "/api/auth/logout-all", headers: { cookie: phone } })).statusCode).toBe(200);
    expect([await works(app, phone), await works(app, desktop)]).toEqual([false, false]);
  });

  it("removing the password ends the logins, so an old one does not open a later password", async () => {
    writeSettings({ passwordHash: hashPassword("geheim-12345") });
    const app = await makeApp();
    const cookie = await login(app);
    resetPassword();
    writeSettings({ passwordHash: hashPassword("anderes1") });
    expect(await works(app, cookie)).toBe(false);
  });
});

describe("damaged settings", () => {
  const damage = (text = '{"passwordHash": "scr') => fs.writeFileSync(settingsFile(), text);

  it("counts only a missing file as new", () => {
    expect(settingsDamaged()).toBe(false);
    for (const text of ["", '{"a":', "null", "[]", "3"]) {
      damage(text);
      expect(settingsDamaged(), JSON.stringify(text)).toBe(true);
      expect(readSettings()).toEqual({});
    }
    writeSettingsFresh();
    expect(settingsDamaged()).toBe(false);
  });
  const writeSettingsFresh = () => fs.writeFileSync(settingsFile(), "{}");

  it("locks the API instead of lifting the password, and says why", async () => {
    damage();
    const app = await makeApp();
    expect((await app.inject("/api/parts")).statusCode).toBe(401);
    expect((await app.inject("/api/auth/status")).json()).toEqual({ passwordSet: false, loggedIn: false, damaged: true });
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "geheim-12345" } });
    expect([login.statusCode, login.json().error]).toEqual([503, "settings_damaged"]);
    expect((await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "neues-passwort" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: "/api/auth/password", payload: {} })).statusCode).toBe(401);
    expect(fs.readFileSync(settingsFile(), "utf8")).toBe('{"passwordHash": "scr');
  });

  it("the reset command starts new settings and keeps the damaged file", () => {
    damage();
    expect(() => writeSettings({ dailyBackups: false })).toThrow();
    resetPassword();
    expect(settingsDamaged()).toBe(false);
    const copy = fs.readdirSync(dir).find((f) => f.startsWith("settings.damaged-"))!;
    expect(fs.readFileSync(path.join(dir, copy), "utf8")).toBe('{"passwordHash": "scr');
  });

  it("through Home Assistant the app opens, but only setting or removing the password replaces the file", async () => {
    damage();
    process.env.PARTAILOR_HOME_ASSISTANT = "true";
    try {
      const app = await makeApp();
      const ha = { remoteAddress: "172.30.32.2" };
      expect((await app.inject({ url: "/api/parts", ...ha })).statusCode).toBe(200);
      const other = await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false }, ...ha });
      expect([other.statusCode, other.json().error]).toEqual([503, "settings_damaged"]);
      expect((await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "neues-passwort" }, ...ha })).statusCode).toBe(200);
      expect((await app.inject("/api/parts")).statusCode).toBe(401);
      expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false }, ...ha })).statusCode).toBe(200);
    } finally {
      delete process.env.PARTAILOR_HOME_ASSISTANT;
    }
  });
});
