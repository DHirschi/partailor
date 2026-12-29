import { defaultProfile } from "@partailor/core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { backupDir, KEEP_DAILY, listBackups, msUntilNextRun, writeBackup } from "../src/library/backups.js";
import { Store } from "../src/library/store.js";
import { writeSettings } from "../src/settings.js";
import type { ContainerInspect, Docker, ImageInspect } from "../src/system/docker.js";
import { markPrevious, recreate, successorSpec } from "../src/system/recreate.js";
import { KEEP_SNAPSHOTS, listSnapshots, restoreSnapshot, snapshotDir, snapshotFile } from "../src/system/snapshots.js";
import { Updater } from "../src/system/update.js";

const v = () => ({ code: "cube(10);", values: { w: 10 }, profile: defaultProfile("PLA") });

let dir: string;
const saved = process.env.PARTAILOR_DATA_DIR;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-safety-"));
  process.env.PARTAILOR_DATA_DIR = dir;
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  process.env.PARTAILOR_DATA_DIR = saved;
});

describe("database snapshots", () => {
  it("copies the database before a migration, but not a new one", () => {
    const file = path.join(dir, "partailor.db");
    new Store(file).close();
    expect(listSnapshots(snapshotDir(file))).toEqual([]);
    // Pretend the database is one schema step behind.
    const db = new DatabaseSync(file);
    const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
    db.exec(`PRAGMA user_version = ${user_version - 1}`);
    db.close();
    // The last step must be safe to run again for this test: drop what it created first is not possible in general,
    // so only check that a copy appears when the store opens a database that needs steps.
    try {
      new Store(file).close();
    } catch {}
    const list = listSnapshots(snapshotDir(file));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ reason: "migration", schema: user_version - 1 });
  });

  it("keeps the newest three and always the one from the last update", () => {
    const file = path.join(dir, "partailor.db");
    const store = new Store(file);
    store.createPart("Halter", v());
    store.close();
    snapshotFile(file, "update", { image: "sha256:old" });
    for (let i = 0; i < KEEP_SNAPSHOTS + 1; i++) snapshotFile(file, "migration");
    const list = listSnapshots(snapshotDir(file));
    expect(list).toHaveLength(KEEP_SNAPSHOTS + 1);
    expect(list.filter((s) => s.reason === "update")).toHaveLength(1);
    snapshotFile(file, "update", { image: "sha256:newer" });
    const after = listSnapshots(snapshotDir(file));
    expect(after).toHaveLength(KEEP_SNAPSHOTS);
    expect(after.find((s) => s.reason === "update")?.image).toBe("sha256:newer");
  });

  it("puts a copy back in place of the database", () => {
    const file = path.join(dir, "partailor.db");
    let store = new Store(file);
    store.createPart("Vorher", v());
    store.close();
    const snap = snapshotFile(file, "update", { image: "sha256:old" })!;
    store = new Store(file);
    store.createPart("Nachher", v());
    store.close();
    restoreSnapshot(file, snap.name);
    store = new Store(file);
    expect(store.listParts("").map((p) => p.name)).toEqual(["Vorher"]);
    store.close();
    expect(() => restoreSnapshot(file, "../settings.json")).toThrow();
  });
});

describe("backup files on the server", () => {
  it("writes a nightly one only when something changed, and keeps seven", () => {
    const file = path.join(dir, "partailor.db");
    const store = new Store(file);
    const out = backupDir(file);
    let t = Date.UTC(2026, 11, 1, 3);
    const next = () => new Date((t += 864e5));
    expect(writeBackup(store, out, "daily", next())).toBeDefined();
    expect(writeBackup(store, out, "daily", next())).toBeUndefined();
    for (let i = 0; i < KEEP_DAILY + 2; i++) {
      store.createPart(`Teil ${i}`, v());
      expect(writeBackup(store, out, "daily", next())).toBeDefined();
    }
    writeBackup(store, out, "before-rollback", next());
    const list = listBackups(out);
    expect(list.filter((b) => b.kind === "daily")).toHaveLength(KEEP_DAILY);
    expect(list[0]!.kind).toBe("before-rollback");
    expect(list[0]!.at).toMatch(/^2026-12-\d\dT03:00:00.000Z$/);
    const content = JSON.parse(fs.readFileSync(path.join(out, list[1]!.name), "utf8")) as { format: string; parts: unknown[] };
    expect(content.parts).toHaveLength(KEEP_DAILY + 2);
    store.close();
  });

  it("waits until the next 3 o'clock", () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 13, h, m);
    expect(msUntilNextRun(at(2, 30))).toBe(30 * 60_000);
    expect(msUntilNextRun(at(3, 0))).toBe(24 * 3600_000);
    expect(msUntilNextRun(at(4, 0))).toBe(23 * 3600_000);
  });

  it("lists, downloads and restores them, and can be switched off", async () => {
    const file = path.join(dir, "partailor.db");
    const app = await buildApp({ logLevel: "silent", dbFile: file, updater: new Updater({ available: () => false } as unknown as Docker) });
    const created = await app.inject({ method: "POST", url: "/api/parts", payload: { name: "Halter", ...v() } });
    const { id } = created.json() as { id: string };
    const b = writeBackup(new Store(file), backupDir(file), "daily")!;
    expect((await app.inject("/api/backups")).json()).toMatchObject({ available: true, enabled: true, backups: [{ name: b.name, kind: "daily" }] });
    const dl = await app.inject(`/api/backups/${b.name}`);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers["content-disposition"]).toContain(b.name);
    expect((await app.inject("/api/backups/..%2Fsettings.json")).statusCode).toBe(404);

    await app.inject({ method: "DELETE", url: `/api/parts/${id}` });
    const restored = await app.inject({ method: "POST", url: `/api/backups/${b.name}/restore` });
    expect(restored.json()).toMatchObject({ partsAdded: 1 });

    const off = await app.inject({ method: "PUT", url: "/api/backups/settings", payload: { enabled: false } });
    expect(off.json()).toMatchObject({ enabled: false });
    expect((await app.inject({ method: "PUT", url: "/api/backups/settings", payload: { enabled: "no" } })).statusCode).toBe(400);
    await app.close();
  });
});

// --- Going back -------------------------------------------------------------------------------------------------

const IMAGE = "ghcr.io/dhirschi/partailor:latest";
const current: ImageInspect = { Id: "sha256:new", Created: "2026-12-13T00:00:00Z", RepoDigests: ["ghcr.io/dhirschi/partailor@sha256:bbb"], Config: { Env: ["PARTAILOR_COMMIT=new"] } };
const previous: ImageInspect = { Id: "sha256:old", Created: "2026-12-01T00:00:00Z", Config: { Env: ["PARTAILOR_COMMIT=old", "PARTAILOR_BUILT=2026-12-01T00:00:00Z"] } };

function container(over: Partial<ContainerInspect> = {}): ContainerInspect {
  return {
    Id: "abc123def456aaaa",
    Name: "/partailor",
    Image: "sha256:new",
    Config: { Image: IMAGE, Env: [], Labels: {} },
    HostConfig: { Binds: ["/DATA/AppData/partailor:/data"], NetworkMode: "bridge" },
    Mounts: [
      { Type: "bind", Source: "/DATA/AppData/partailor", Destination: "/data" },
      { Type: "bind", Source: "/var/run/docker.sock", Destination: "/var/run/docker.sock" },
    ],
    NetworkSettings: { Networks: { bridge: { Aliases: null } } },
    State: { Running: true },
    ...over,
  };
}

function docker(images: Record<string, ImageInspect>, calls: string[], containers: Record<string, ContainerInspect> = {}) {
  return {
    socketPath: "/var/run/docker.sock",
    available: () => true,
    container: async (id: string) => containers[id] ?? container(),
    image: async (ref: string) => {
      const img = images[ref];
      if (!img) throw new Error(`no image ${ref}`);
      return img;
    },
    pull: async () => {},
    request: async (method: string, url: string, body?: { Cmd?: string[] }) => {
      calls.push(`${method} ${decodeURIComponent(url)}`);
      if (method === "POST" && url.startsWith("/containers/create")) return { Id: url.includes("updater") ? "helper" : "fresh", body };
      return undefined;
    },
  } as unknown as Docker;
}

describe("keeping the previous image", () => {
  it("tags the image an update left and removes the one kept before", async () => {
    const calls: string[] = [];
    await markPrevious(docker({ "ghcr.io/dhirschi/partailor:previous": { Id: "sha256:older" } }, calls), "ghcr.io/dhirschi/partailor", "sha256:old");
    expect(calls).toEqual(["POST /images/sha256:old/tag?repo=ghcr.io/dhirschi/partailor&tag=previous", "DELETE /images/sha256:older"]);
  });

  it("no longer deletes the old image after an update", async () => {
    process.env.PARTAILOR_UPDATE_SETTLE_MS = "0";
    const calls: string[] = [];
    const old = container({ Image: "sha256:old" });
    const fresh = container({ Id: "fresh", Image: "sha256:new" });
    const d = docker({}, calls, { [old.Id]: old, fresh });
    const stopped: string[] = [];
    const r = await recreate(d, old.Id, successorSpec(old), () => {}, { stopped: (c) => void stopped.push(c.Image) });
    expect(r.ok).toBe(true);
    expect(stopped).toEqual(["sha256:old"]);
    expect(calls).toContain("POST /images/sha256:old/tag?repo=ghcr.io/dhirschi/partailor&tag=previous");
    expect(calls).not.toContain("DELETE /images/sha256:old");
  });

  it("going back gives the old image the tag again and keeps the newer one as previous", async () => {
    process.env.PARTAILOR_UPDATE_SETTLE_MS = "0";
    const calls: string[] = [];
    const running = container();
    const fresh = container({ Id: "fresh", Image: "sha256:old" });
    const d = docker({}, calls, { [running.Id]: running, fresh });
    const spec = { ...successorSpec(running), rollback: "sha256:old" };
    expect((await recreate(d, running.Id, spec)).ok).toBe(true);
    expect(calls).toContain("POST /images/sha256:old/tag?repo=ghcr.io/dhirschi/partailor&tag=latest");
    expect(calls).toContain("POST /images/sha256:new/tag?repo=ghcr.io/dhirschi/partailor&tag=previous");
  });

  it("puts the data back when the swap fails", async () => {
    process.env.PARTAILOR_UPDATE_SETTLE_MS = "0";
    const calls: string[] = [];
    const running = container();
    const d = docker({}, calls, { [running.Id]: running, fresh: container({ Id: "fresh", State: { Running: false, Status: "exited" } }) });
    const failed: string[] = [];
    const r = await recreate(d, running.Id, { ...successorSpec(running), rollback: "sha256:old" }, () => {}, { failed: () => void failed.push("x") });
    expect(r.ok).toBe(false);
    expect(failed).toEqual(["x"]);
    expect(calls).toContain("POST /images/sha256:new/tag?repo=ghcr.io/dhirschi/partailor&tag=latest");
  });
});

describe("back to the previous version", () => {
  const images = { "sha256:new": current, "ghcr.io/dhirschi/partailor:previous": previous };
  const registry = (async () => new Response(null, { status: 200, headers: { "docker-content-digest": "sha256:bbb" } })) as unknown as typeof fetch;

  it("offers the older image, not a newer one left by going back", async () => {
    expect((await new Updater(docker(images, []), registry).status()).previous).toEqual({ image: "sha256:old", commit: "old", built: "2026-12-01T00:00:00Z" });
    const newer = { ...images, "ghcr.io/dhirschi/partailor:previous": { ...previous, Created: "2026-12-20T00:00:00Z" } };
    expect((await new Updater(docker(newer, []), registry).status()).previous).toBeUndefined();
  });

  it("asks for a password, saves a backup and starts the helper from the running image", async () => {
    const file = path.join(dir, "partailor.db");
    const store = new Store(file);
    store.createPart("Halter", v());
    store.close();
    const snap = snapshotFile(file, "update", { image: "sha256:old" })!;
    const calls: string[] = [];
    let helper: { Image: string; Cmd: string[] } | undefined;
    const d = docker(images, calls);
    const request = d.request.bind(d);
    (d as unknown as { request: typeof request }).request = (async (method: string, url: string, body?: unknown) => {
      if (url.includes("updater") && method === "POST") helper = body as typeof helper;
      return request(method, url, body);
    }) as typeof request;
    const app = await buildApp({ logLevel: "silent", dbFile: file, updater: new Updater(d, registry, "self") });

    const sys = (await app.inject("/api/system")).json() as { rollback: { commit: string; snapshotAt: string; migrated: boolean } };
    expect(sys.rollback).toEqual({ commit: "old", built: "2026-12-01T00:00:00Z", snapshotAt: snap.at, migrated: false });
    expect((await app.inject({ method: "POST", url: "/api/system/rollback", payload: { restoreData: true } })).statusCode).toBe(409);

    writeSettings({ passwordHash: hashPassword("geheim-12345"), sessionSecret: "s" });
    const { createSession } = await import("../src/sessions.js");
    const cookie = `p2f_session=${createSession()}`;
    const r = await app.inject({ method: "POST", url: "/api/system/rollback", payload: { restoreData: true }, headers: { cookie } });
    expect(r.statusCode).toBe(202);
    expect(listBackups(backupDir(file))[0]?.kind).toBe("before-rollback");
    expect(helper?.Image).toBe("sha256:new");
    const spec = JSON.parse(Buffer.from(helper!.Cmd[3]!, "base64").toString()) as { rollback: string; restore: string; body: { Image: string } };
    expect(spec).toMatchObject({ rollback: "sha256:old", restore: snap.name, body: { Image: IMAGE } });
    await app.close();
  });

  it("insists on the data going back after the database changed", async () => {
    const file = path.join(dir, "partailor.db");
    new Store(file).close();
    const db = new DatabaseSync(file);
    db.exec("PRAGMA user_version = 1");
    snapshotFile(file, "update", { image: "sha256:old" });
    db.exec("PRAGMA user_version = 99");
    db.close();
    writeSettings({ passwordHash: hashPassword("geheim-12345"), sessionSecret: "s" });
    const { createSession } = await import("../src/sessions.js");
    const app = await buildApp({ logLevel: "silent", dbFile: file, updater: new Updater(docker(images, []), registry, "self") });
    const headers = { cookie: `p2f_session=${createSession()}` };
    expect(((await app.inject({ url: "/api/system", headers })).json() as { rollback: { migrated: boolean } }).rollback.migrated).toBe(true);
    const r = await app.inject({ method: "POST", url: "/api/system/rollback", payload: { restoreData: false }, headers });
    expect(r.json()).toMatchObject({ error: "data_must_go_back" });
    await app.close();
  });
});
