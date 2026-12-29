/**
 * Optional password protection. With a password set, every /api route except
 * the few listed in PUBLIC needs a session cookie (see sessions.ts); the web app
 * shows a login screen until it has one. The password is stored as a scrypt hash.
 */
import crypto from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { viaIngress } from "./homeassistant.js";
import { HOST_REFUSED_PAGE, isAllowedHost } from "./host.js";
import { fromOutside } from "./network.js";
import { viaHttps } from "./security.js";
import { createSession, endAllSessions, endSession, SESSION_DAYS, useSession } from "./sessions.js";
import { readSettings, setDamagedAside, settingsDamaged, writeSettings, type StoredSettings } from "./settings.js";

export const COOKIE = "p2f_session";
/** For new passwords; a shorter one from before still works. The web app checks the same (SettingsDialog.tsx). */
export const MIN_PASSWORD = 10;
const PUBLIC = new Set(["/api/health", "/api/selftest", "/api/auth/status", "/api/auth/login", "/api/auth/logout"]);
/** What a visitor from outside the home network may still change without a password: setting one. */
const OUTSIDE_ALLOWED = new Set(["PUT /api/auth/password"]);
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Without a password, from outside the home network (see network.ts); never through Home Assistant's Ingress. */
export function outsideWithoutPassword(req: FastifyRequest, s: StoredSettings = readSettings()): boolean {
  return !s.passwordHash && !settingsDamaged() && !viaIngress(req.socket.remoteAddress) && fromOutside(req.socket.remoteAddress, req.headers["x-forwarded-for"]);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  return ["scrypt", salt.toString("hex"), crypto.scryptSync(password, salt, 32).toString("hex")].join("$");
}

export function checkPassword(password: string, stored: string): boolean {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const actual = crypto.scryptSync(password, Buffer.from(salt, "hex"), 32);
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function cookieValue(req: FastifyRequest, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k !== name) continue;
    try {
      return decodeURIComponent(v.join("="));
    } catch {
      return undefined; // broken escape: no session
    }
  }
  return undefined;
}

/** Whether this request may use the API. With `reply`, a login in use is extended in the browser too. */
export function isLoggedIn(req: FastifyRequest, s: StoredSettings = readSettings(), reply?: FastifyReply): boolean {
  if (viaIngress(req.socket.remoteAddress)) return true;
  if (!s.passwordHash) return !settingsDamaged();
  const token = cookieValue(req, COOKIE);
  const { valid, renewed } = useSession(token);
  if (renewed && reply) setSessionCookie(req, reply, token!);
  return valid;
}

/** Cookie attributes; Secure when the browser came over HTTPS (on plain http in the home network it would be dropped). */
function cookieFlags(req: FastifyRequest): string {
  return `Path=/; HttpOnly; SameSite=Lax${viaHttps(req.headers, (req.raw.socket as { encrypted?: boolean }).encrypted === true) ? "; Secure" : ""}`;
}

function setSessionCookie(req: FastifyRequest, reply: FastifyReply, token: string) {
  reply.header("Set-Cookie", `${COOKIE}=${token}; ${cookieFlags(req)}; Max-Age=${SESSION_DAYS * 86400}`);
}

/** Removes the password and ends all logins (also for the reset command when it is forgotten). */
export function resetPassword(): void {
  setDamagedAside();
  const { passwordHash: _p, sessionSecret: _s, ...rest } = readSettings();
  writeSettings(rest);
  endAllSessions();
}

// Slows down guessing: after 5 wrong passwords from one address, each further try waits for a cool-down.
const failures = new Map<string, { count: number; last: number }>();
const COOL_DOWN_MS = 30_000;
/** Forgets addresses that stopped trying, so the list cannot grow without end. */
function forgetOldFailures(now = Date.now()) {
  if (failures.size < 1000) return;
  for (const [ip, f] of failures) if (now - f.last > COOL_DOWN_MS) failures.delete(ip);
}

export async function registerAuth(app: FastifyInstance) {
  app.addHook("onRequest", async (req, reply) => {
    // Without a password, foreign names are refused (DNS rebinding, see host.ts).
    if (!isAllowedHost(req.headers.host) && !viaIngress(req.socket.remoteAddress) && !readSettings().passwordHash && !settingsDamaged()) {
      if (req.url.startsWith("/api/")) return reply.code(403).send({ error: "host_not_allowed" });
      return reply.code(403).type("text/html; charset=utf-8").send(HOST_REFUSED_PAGE);
    }
    // The route that matched, not the raw URL: the router decodes "/%61pi/..." to "/api/...".
    const route = req.routeOptions.url;
    // From outside without a password: look, but change nothing (and use no API key) until a password is set.
    if (route?.startsWith("/api/") && !SAFE.has(req.method) && !OUTSIDE_ALLOWED.has(`${req.method} ${route}`) && outsideWithoutPassword(req)) {
      return reply.code(403).send({ error: "outside_read_only" });
    }
    if (!route?.startsWith("/api/") || PUBLIC.has(route)) return;
    if (!isLoggedIn(req, undefined, reply)) return reply.code(401).send({ error: "auth_required" });
  });

  app.get("/api/auth/status", async (req, reply) => {
    const s = readSettings();
    return { passwordSet: !!s.passwordHash, loggedIn: isLoggedIn(req, s, reply), ...(settingsDamaged() ? { damaged: true } : {}), ...(outsideWithoutPassword(req, s) ? { outside: true } : {}) };
  });

  app.post<{ Body: { password?: string } }>("/api/auth/login", async (req, reply) => {
    const s = readSettings();
    if (settingsDamaged()) return reply.code(503).send({ error: "settings_damaged" });
    if (!s.passwordHash) return { passwordSet: false, loggedIn: true };
    forgetOldFailures();
    const f = failures.get(req.ip);
    if (f && f.count >= 5 && Date.now() - f.last < COOL_DOWN_MS) {
      return reply.code(429).send({ error: "too_many_attempts", retryInSeconds: Math.ceil((COOL_DOWN_MS - (Date.now() - f.last)) / 1000) });
    }
    if (typeof req.body?.password !== "string" || !checkPassword(req.body.password, s.passwordHash)) {
      failures.set(req.ip, { count: (f?.count ?? 0) + 1, last: Date.now() });
      return reply.code(401).send({ error: "wrong_password" });
    }
    failures.delete(req.ip);
    setSessionCookie(req, reply, createSession());
    return { passwordSet: true, loggedIn: true };
  });

  const dropCookie = (req: FastifyRequest, reply: FastifyReply) => reply.header("Set-Cookie", `${COOKIE}=; ${cookieFlags(req)}; Max-Age=0`);
  app.post("/api/auth/logout", async (req, reply) => {
    endSession(cookieValue(req, COOKIE));
    dropCookie(req, reply);
    return { ok: true };
  });

  app.post("/api/auth/logout-all", async (req, reply) => {
    endAllSessions();
    dropCookie(req, reply);
    return { ok: true };
  });

  // Sets or changes the password. Changing it needs the current one too; all other sessions end.
  app.put<{ Body: { password?: string; current?: string } }>("/api/auth/password", async (req, reply) => {
    const s = readSettings();
    const { password, current } = req.body ?? {};
    if (s.passwordHash && (typeof current !== "string" || !checkPassword(current, s.passwordHash))) {
      return reply.code(403).send({ error: "wrong_password" });
    }
    if (typeof password !== "string" || password.length < MIN_PASSWORD) {
      return reply.code(400).send({ error: "password_too_short", min: MIN_PASSWORD });
    }
    const sessionSecret = crypto.randomBytes(32).toString("hex");
    setDamagedAside();
    writeSettings({ ...s, passwordHash: hashPassword(password), sessionSecret });
    endAllSessions();
    setSessionCookie(req, reply, createSession());
    return { passwordSet: true, loggedIn: true };
  });

  app.delete<{ Body: { current?: string } }>("/api/auth/password", async (req, reply) => {
    const s = readSettings();
    if (s.passwordHash && (typeof req.body?.current !== "string" || !checkPassword(req.body.current, s.passwordHash))) {
      return reply.code(403).send({ error: "wrong_password" });
    }
    resetPassword();
    return { passwordSet: false, loggedIn: true };
  });
}
