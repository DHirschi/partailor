import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { isCrossSiteWrite, serverCsp, viaHttps } from "../src/security.js";
import { writeSettings } from "../src/settings.js";

const host = "nas.lan:8080";

describe("cross-site check", () => {
  it("lets reading requests through", () => {
    expect(isCrossSiteWrite({ method: "GET", headers: { host, "sec-fetch-site": "cross-site" } })).toBe(false);
  });

  it("follows Sec-Fetch-Site", () => {
    expect(isCrossSiteWrite({ method: "POST", headers: { host, "sec-fetch-site": "same-origin" } })).toBe(false);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, "sec-fetch-site": "none" } })).toBe(false);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, "sec-fetch-site": "cross-site" } })).toBe(true);
    // Another app on the same machine (other port) counts as the same site, but not as the same origin.
    expect(isCrossSiteWrite({ method: "DELETE", headers: { host, "sec-fetch-site": "same-site" } })).toBe(true);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, "sec-fetch-site": "cross-site" }, viaIngress: true })).toBe(true);
  });

  it("falls back to Origin for older browsers", () => {
    expect(isCrossSiteWrite({ method: "POST", headers: { host, origin: "http://nas.lan:8080" } })).toBe(false);
    expect(isCrossSiteWrite({ method: "POST", headers: { host: "NAS.lan:8080", origin: "http://nas.lan:8080" } })).toBe(false);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, origin: "http://nas.lan:9000" } })).toBe(true);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, origin: "https://evil.example" } })).toBe(true);
    expect(isCrossSiteWrite({ method: "POST", headers: { host, origin: "null" } })).toBe(true);
    expect(isCrossSiteWrite({ method: "POST", headers: { host: "[::1]:8080", origin: "http://[::1]:8080" } })).toBe(false);
    // Behind a reverse proxy
    expect(isCrossSiteWrite({ method: "POST", headers: { host: "partailor:8080", "x-forwarded-host": "print.example.com", origin: "https://print.example.com" } })).toBe(false);
    // Home Assistant's proxy may show another Host; it is trusted without Origin comparison.
    expect(isCrossSiteWrite({ method: "POST", headers: { host: "172.30.33.1:8099", origin: "http://ha.local:8123" }, viaIngress: true })).toBe(false);
  });

  it("lets programs without browser headers through", () => {
    expect(isCrossSiteWrite({ method: "POST", headers: { host } })).toBe(false);
  });
});

describe("HTTPS detection", () => {
  it("sees direct TLS and a proxy in front", () => {
    expect(viaHttps({}, true)).toBe(true);
    expect(viaHttps({ "x-forwarded-proto": "https" }, false)).toBe(true);
    expect(viaHttps({ "x-forwarded-proto": "https, http" }, false)).toBe(true);
    expect(viaHttps({ "x-forwarded-proto": "http" }, false)).toBe(false);
    expect(viaHttps({}, false)).toBe(false);
  });
});

describe("content security policy", () => {
  it("lets only the online copy call the AI providers", () => {
    expect(serverCsp("/")).toContain("connect-src 'self';");
    expect(serverCsp("/assets/index.js")).not.toContain("anthropic");
    expect(serverCsp("/online/")).toContain("connect-src 'self' https://api.anthropic.com https://api.openai.com https://openrouter.ai;");
    expect(serverCsp("/online")).toContain("api.anthropic.com");
    expect(serverCsp("/onlinefoo")).not.toContain("anthropic");
    // Plain http in the home network must keep working.
    expect(serverCsp("/")).not.toContain("upgrade-insecure-requests");
  });
});

describe("server", () => {
  let dir: string;
  let app: FastifyInstance;
  const previous = process.env.PARTAILOR_DATA_DIR;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "partailor-sec-"));
    process.env.PARTAILOR_DATA_DIR = dir;
    app = await buildApp({ dbFile: ":memory:", logLevel: "silent" });
  });
  afterAll(async () => {
    await app.close();
    if (previous === undefined) delete process.env.PARTAILOR_DATA_DIR;
    else process.env.PARTAILOR_DATA_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses changing requests from other pages", async () => {
    writeSettings({});
    const body = { password: "geheim-12345" };
    const foreign = await app.inject({ method: "PUT", url: "/api/auth/password", headers: { host, "sec-fetch-site": "cross-site" }, payload: body });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json()).toEqual({ error: "cross_site_request" });
    const neighbour = await app.inject({ method: "PUT", url: "/api/auth/password", headers: { host, origin: "http://nas.lan:9000" }, payload: body });
    expect(neighbour.statusCode).toBe(403);
    const own = await app.inject({ method: "PUT", url: "/api/auth/password", headers: { host, "sec-fetch-site": "same-origin" }, payload: body });
    expect(own.statusCode).toBe(200);
  });

  it("marks the session cookie Secure only over HTTPS", async () => {
    writeSettings({ passwordHash: hashPassword("secret1"), sessionSecret: "s" });
    const plain = await app.inject({ method: "POST", url: "/api/auth/login", headers: { host }, payload: { password: "secret1" } });
    expect(String(plain.headers["set-cookie"])).not.toContain("Secure");
    const tls = await app.inject({ method: "POST", url: "/api/auth/login", headers: { host, "x-forwarded-proto": "https" }, payload: { password: "secret1" } });
    expect(String(tls.headers["set-cookie"])).toContain("; Secure");
    expect(String(tls.headers["set-cookie"])).toContain("HttpOnly; SameSite=Lax");
  });
});
