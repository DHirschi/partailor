import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { Docker } from "../src/system/docker.js";
import { Updater } from "../src/system/update.js";
import { fromOutside, isPrivateAddress } from "../src/network.js";

describe("home network", () => {
  it("knows private, loopback, link-local and CGNAT ranges", () => {
    for (const ip of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.178.20", "127.0.0.1", "::1", "::ffff:192.168.1.2", "fd12:3456::1", "fe80::1%eth0", "100.101.102.103", "172.30.32.2"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "2a00:1450::1", "::ffff:8.8.8.8", "100.128.0.1", "", "localhost"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("follows X-Forwarded-For only from a private proxy, from the right", () => {
    expect(fromOutside("192.168.1.5", undefined)).toBe(false);
    expect(fromOutside("8.8.8.8", undefined)).toBe(true);
    // A public peer cannot pretend to be at home.
    expect(fromOutside("8.8.8.8", "192.168.1.5")).toBe(true);
    expect(fromOutside("172.17.0.1", "203.0.113.7")).toBe(true);
    expect(fromOutside("172.17.0.1", "203.0.113.7, 10.0.0.2")).toBe(true);
    expect(fromOutside("172.17.0.1", "192.168.1.5")).toBe(false);
    // Spoofed "at home" entry on the left, real client appended by the proxy on the right.
    expect(fromOutside("172.17.0.1", "192.168.1.5, 203.0.113.7")).toBe(true);
    expect(fromOutside("172.17.0.1", "203.0.113.7:4711")).toBe(true);
    expect(fromOutside("172.17.0.1", "unknown")).toBe(true);
  });
});

describe("outside without a password", () => {
  let dir: string;
  const saved = process.env.PARTAILOR_DATA_DIR;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-outside-"));
    process.env.PARTAILOR_DATA_DIR = dir;
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    process.env.PARTAILOR_DATA_DIR = saved;
  });

  it("may look but not change anything until a password is set", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater({ available: () => false } as unknown as Docker) });
    const outside = { remoteAddress: "203.0.113.7" };
    expect((await app.inject({ url: "/api/auth/status", ...outside })).json()).toEqual({ passwordSet: false, loggedIn: true, outside: true });
    expect((await app.inject({ url: "/api/auth/status" })).json()).toEqual({ passwordSet: false, loggedIn: true });
    expect((await app.inject({ url: "/api/parts", ...outside })).statusCode).toBe(200);
    const write = await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false }, ...outside });
    expect(write.statusCode).toBe(403);
    expect(write.json()).toEqual({ error: "outside_read_only" });
    expect((await app.inject({ method: "POST", url: "/api/design", payload: {}, ...outside })).statusCode).toBe(403);
    // Behind a proxy at home.
    const proxied = { remoteAddress: "172.17.0.1", headers: { "x-forwarded-for": "203.0.113.7" } };
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false }, ...proxied })).statusCode).toBe(403);
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: false } })).statusCode).toBe(200);
    // The token for AI assistants stays at home.
    await app.inject({ method: "PUT", url: "/api/mcp", payload: { enabled: true } });
    expect((await app.inject({ url: "/api/mcp" })).json()).toHaveProperty("token");
    expect((await app.inject({ url: "/api/mcp", ...outside })).json()).toEqual({ enabled: true });

    // Setting a password works from outside, and then the usual login applies.
    const set = await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "geheim-12345" }, ...outside });
    expect(set.statusCode).toBe(200);
    const cookie = String(set.headers["set-cookie"]).split(";")[0]!;
    expect((await app.inject({ url: "/api/auth/status", ...outside })).json()).toMatchObject({ passwordSet: true });
    expect((await app.inject({ url: "/api/parts", headers: { cookie: "p2f_session=%" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "PUT", url: "/api/settings", payload: { previews: true }, headers: { cookie }, ...outside })).statusCode).toBe(200);
    await app.close();
  });
});
