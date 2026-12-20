import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { allowedHostsFromEnv, hostName, isAllowedHost } from "../src/host.js";
import { writeSettings } from "../src/settings.js";

describe("allowed host names without a password", () => {
  it("accepts addresses and local names", () => {
    for (const h of ["192.168.1.20:8080", "10.0.0.5", "[fe80::1]:8080", "[::1]", "localhost:8080", "zimaos", "zimaos.local", "nas.lan:8080", "pi.home.arpa", "box.fritz.box", "server.internal.", undefined]) {
      expect(isAllowedHost(h, []), String(h)).toBe(true);
    }
  });

  it("refuses names a foreign web page could point at the machine", () => {
    for (const h of ["evil.example.com", "evil.example.com:8080", "192.168.1.20.nip.io", "localhost.evil.com", "attacker.box"]) {
      expect(isAllowedHost(h, []), h).toBe(false);
    }
  });

  it("accepts the names from PARTAILOR_ALLOWED_HOSTS", () => {
    const extra = allowedHostsFromEnv({ PARTAILOR_ALLOWED_HOSTS: " partailor.example.com, .home.example.org ,," });
    expect(extra).toEqual(["partailor.example.com", ".home.example.org"]);
    expect(isAllowedHost("partailor.example.com:443", extra)).toBe(true);
    expect(isAllowedHost("PARTAILOR.example.com", extra)).toBe(true);
    expect(isAllowedHost("print.home.example.org", extra)).toBe(true);
    expect(isAllowedHost("other.example.com", extra)).toBe(false);
    expect(isAllowedHost("evilhome.example.org", extra)).toBe(false);
  });

  it("reads the name from the header", () => {
    expect(hostName("Example.COM:8080")).toBe("example.com");
    expect(hostName("[fe80::1]:80")).toBe("[fe80::1]");
    expect(hostName("example.com.")).toBe("example.com");
  });
});

describe("server", () => {
  let dir: string;
  let app: FastifyInstance;
  const previous = process.env.PARTAILOR_DATA_DIR;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "partailor-host-"));
    process.env.PARTAILOR_DATA_DIR = dir;
    app = await buildApp({ dbFile: ":memory:", logLevel: "silent" });
  });
  afterAll(async () => {
    await app.close();
    if (previous === undefined) delete process.env.PARTAILOR_DATA_DIR;
    else process.env.PARTAILOR_DATA_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a foreign name while no password is set", async () => {
    writeSettings({});
    const api = await app.inject({ url: "/api/parts", headers: { host: "evil.example.com:8080" } });
    expect(api.statusCode).toBe(403);
    expect(api.json()).toEqual({ error: "host_not_allowed" });
    const page = await app.inject({ url: "/", headers: { host: "evil.example.com" } });
    expect(page.statusCode).toBe(403);
    expect(page.body).toContain("PARTAILOR_ALLOWED_HOSTS");
    expect((await app.inject({ url: "/api/parts", headers: { host: "192.168.1.20:8080" } })).statusCode).toBe(200);
  });

  it("lets the password protect every name", async () => {
    writeSettings({ passwordHash: hashPassword("secret1"), sessionSecret: "s" });
    expect((await app.inject({ url: "/api/parts", headers: { host: "partailor.example.com" } })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/health", headers: { host: "partailor.example.com" } })).statusCode).toBe(200);
  });

  it("sends headers against framing and type guessing", async () => {
    const r = await app.inject({ url: "/api/health" });
    expect(r.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(r.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(r.headers["content-security-policy"]).toContain("script-src 'self' 'wasm-unsafe-eval';");
    expect(r.headers["content-security-policy"]).toContain("connect-src 'self';");
    expect(r.headers["permissions-policy"]).toContain("camera=()");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
  });
});
