import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { checkPassword, hashPassword } from "../src/auth.js";
import { readSettings, writeSettings } from "../src/settings.js";
import { registryAuthHeader, type ContainerInspect, type Docker, type ImageInspect } from "../src/system/docker.js";
import { successorSpec } from "../src/system/recreate.js";
import { credentialsFor, parseImageRef, remoteDigest } from "../src/system/registry.js";
import { Updater } from "../src/system/update.js";

const IMAGE = "ghcr.io/dhirschi/partailor:latest";

function container(over: Partial<ContainerInspect> = {}): ContainerInspect {
  return {
    Id: "abc123def456aaaa",
    Name: "/partailor",
    Image: "sha256:old",
    Config: {
      Image: IMAGE,
      Hostname: "abc123def456",
      Env: ["PATH=/usr/bin", "PARTAILOR_COMMIT=old", "ANTHROPIC_API_KEY=sk-user"],
      Cmd: ["node", "dist/index.js"],
      Labels: { "org.opencontainers.image.revision": "old", "custom": "mine" },
      Volumes: { "/data": {} },
    },
    HostConfig: { Binds: ["/DATA/AppData/partailor:/data"], NetworkMode: "bridge", RestartPolicy: { Name: "unless-stopped" }, PortBindings: { "8080/tcp": [{ HostPort: "8080" }] } },
    Mounts: [
      { Type: "bind", Source: "/DATA/AppData/partailor", Destination: "/data" },
      { Type: "bind", Source: "/var/run/docker.sock", Destination: "/var/run/docker.sock" },
    ],
    NetworkSettings: { Networks: { bridge: { Aliases: null } } },
    State: { Running: true },
    ...over,
  };
}

const oldImage: ImageInspect = {
  Id: "sha256:old",
  RepoDigests: ["ghcr.io/dhirschi/partailor@sha256:aaa"],
  Config: { Env: ["PATH=/usr/bin", "PARTAILOR_COMMIT=old"], Cmd: ["node", "dist/index.js"], Labels: { "org.opencontainers.image.revision": "old" }, Volumes: { "/data": {} } },
};

describe("password", () => {
  it("hashes and checks", () => {
    const h = hashPassword("geheim-12345");
    expect(h).not.toContain("geheim-12345");
    expect(checkPassword("geheim-12345", h)).toBe(true);
    expect(checkPassword("geheim124", h)).toBe(false);
  });
});

describe("password protection", () => {
  let dir: string;
  const saved = process.env.PARTAILOR_DATA_DIR;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-auth-"));
    process.env.PARTAILOR_DATA_DIR = dir;
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    process.env.PARTAILOR_DATA_DIR = saved;
  });

  it("locks the API once a password is set", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater(fakeDocker({ available: false })) });
    expect((await app.inject("/api/settings")).statusCode).toBe(200);
    expect((await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "neunlang9" } })).json()).toEqual({ error: "password_too_short", min: 10 });

    const set = await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "geheim-12345" } });
    expect(set.statusCode).toBe(200);
    const cookie = String(set.headers["set-cookie"]).split(";")[0]!;
    expect(cookie).toMatch(/^p2f_session=/);

    expect((await app.inject("/api/settings")).statusCode).toBe(401);
    expect((await app.inject("/api/parts")).statusCode).toBe(401);
    expect((await app.inject("/api/health")).statusCode).toBe(200);
    expect((await app.inject("/api/auth/status")).json()).toEqual({ passwordSet: true, loggedIn: false });
    // Encoded paths reach the same routes, so they need the login too.
    for (const url of ["/%61pi/parts", "/%61pi/settings", "/api/%70arts", "/api/parts/", "/x/../api/parts"]) {
      expect((await app.inject(url)).statusCode, url).toBe(401);
    }
    expect((await app.inject({ method: "POST", url: "/%61pi/system/update" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/settings", headers: { cookie } })).statusCode).toBe(200);
    expect((await app.inject({ url: "/api/auth/status", headers: { cookie } })).json()).toEqual({ passwordSet: true, loggedIn: true });

    // Changing the password needs the current one and ends the other sessions.
    expect((await app.inject({ method: "PUT", url: "/api/auth/password", headers: { cookie }, payload: { password: "neues-passwort" } })).statusCode).toBe(403);
    const changed = await app.inject({ method: "PUT", url: "/api/auth/password", headers: { cookie }, payload: { password: "neues-passwort", current: "geheim-12345" } });
    expect(changed.statusCode).toBe(200);
    expect((await app.inject({ url: "/api/settings", headers: { cookie } })).statusCode).toBe(401);

    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "neues-passwort" } });
    expect(login.statusCode).toBe(200);
    const fresh = String(login.headers["set-cookie"]).split(";")[0]!;
    expect((await app.inject({ method: "DELETE", url: "/api/auth/password", headers: { cookie: fresh }, payload: { current: "neues-passwort" } })).statusCode).toBe(200);
    expect((await app.inject("/api/settings")).statusCode).toBe(200);
  });

  it("still takes a shorter password from before the minimum was raised", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater(fakeDocker({ available: false })) });
    writeSettings({ ...readSettings(), passwordHash: hashPassword("alt-6z") });
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "alt-6z" } });
    expect(login.statusCode).toBe(200);
    const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
    expect((await app.inject({ method: "DELETE", url: "/api/auth/password", headers: { cookie }, payload: { current: "alt-6z" } })).statusCode).toBe(200);
  });

  it("slows down guessing", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater(fakeDocker({ available: false })) });
    await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "richtig-12345" } });
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "falsch" } })).statusCode);
    expect(codes).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "richtig-12345" } })).statusCode).toBe(429);
  });

  it("lets Home Assistant's Ingress proxy in without the password, but only as an add-on", async () => {
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater(fakeDocker({ available: false })) });
    await app.inject({ method: "PUT", url: "/api/auth/password", payload: { password: "geheim-12345" } });
    const from = (remoteAddress: string) => app.inject({ url: "/api/parts", remoteAddress }).then((r) => r.statusCode);
    expect(await from("172.30.32.2")).toBe(401);
    process.env.PARTAILOR_HOME_ASSISTANT = "true";
    try {
      expect(await from("172.30.32.2")).toBe(200);
      expect(await from("::ffff:172.30.32.2")).toBe(200);
      expect(await from("172.30.32.1")).toBe(401);
      expect(await from("192.168.1.20")).toBe(401);
      expect((await app.inject({ url: "/api/auth/status", remoteAddress: "172.30.32.2" })).json()).toEqual({ passwordSet: true, loggedIn: true });
    } finally {
      delete process.env.PARTAILOR_HOME_ASSISTANT;
    }
    fs.rmSync(path.join(dir, "settings.json"), { force: true });
  });

  it("offers the update only with a password set", async () => {
    const plain = path.join(dir, "settings.json");
    fs.writeFileSync(plain, "{}");
    const app = await buildApp({ logLevel: "silent", dbFile: ":memory:", updater: new Updater(fakeDocker({ available: false })) });
    expect((await app.inject({ method: "POST", url: "/api/system/update" })).statusCode).toBe(409);
    const sys = (await app.inject("/api/system")).json();
    expect(sys.update).toMatchObject({ supported: false, reason: "no_socket", available: false });
  });
});

describe("container replacement", () => {
  it("keeps what docker run set and drops what the old image set", () => {
    const { body, extraNetworks } = successorSpec(container(), oldImage);
    expect(body.Image).toBe(IMAGE);
    expect(body.Env).toEqual(["ANTHROPIC_API_KEY=sk-user"]);
    expect(body.Cmd).toBeUndefined();
    expect(body.Hostname).toBeUndefined();
    expect(body.Labels).toEqual({ custom: "mine" });
    expect(body.Volumes).toBeUndefined();
    expect(body.HostConfig).toMatchObject({ Binds: ["/DATA/AppData/partailor:/data"], RestartPolicy: { Name: "unless-stopped" }, PortBindings: { "8080/tcp": [{ HostPort: "8080" }] } });
    expect(body.NetworkingConfig).toBeUndefined();
    expect(extraNetworks).toEqual([]);
  });

  it("reattaches anonymous volumes and custom networks", () => {
    const c = container({
      HostConfig: { Binds: [], NetworkMode: "apps" },
      Mounts: [{ Type: "volume", Name: "f00d", Source: "/var/lib/docker/volumes/f00d/_data", Destination: "/data" }],
      NetworkSettings: { Networks: { apps: { Aliases: ["partailor", "abc123def456"] }, other: {} } },
    });
    const { body, extraNetworks } = successorSpec(c, oldImage);
    expect((body.HostConfig as { Binds: string[] }).Binds).toEqual(["f00d:/data"]);
    expect(body.NetworkingConfig).toEqual({ EndpointsConfig: { apps: { Aliases: ["partailor"] } } });
    expect(extraNetworks).toEqual([["other", {}]]);
  });
});

describe("registry", () => {
  it("parses image references", () => {
    expect(parseImageRef(IMAGE)).toEqual({ registry: "ghcr.io", repo: "dhirschi/partailor", tag: "latest", name: "ghcr.io/dhirschi/partailor" });
    expect(parseImageRef("localhost:5000/p2f")).toMatchObject({ registry: "localhost:5000", repo: "p2f", tag: "latest" });
    expect(parseImageRef("nginx:1.27")).toMatchObject({ registry: "registry-1.docker.io", repo: "library/nginx", tag: "1.27" });
  });

  it("reads the docker login", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "p2f-cfg-")), "config.json");
    fs.writeFileSync(file, JSON.stringify({ auths: { "ghcr.io": { auth: Buffer.from("dh:ghp_token").toString("base64") } } }));
    expect(credentialsFor("ghcr.io", file)).toEqual({ username: "dh", password: "ghp_token", serveraddress: "ghcr.io" });
    expect(credentialsFor("docker.io", file)).toBeUndefined();
  });

  it("gets a token and the digest", async () => {
    const calls: string[] = [];
    const fake = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      calls.push(`${init?.method ?? "GET"} ${u} ${auth.split(" ")[0]}`);
      if (u.startsWith("https://ghcr.io/token")) return Response.json({ token: "T" });
      if (auth !== "Bearer T") return new Response(null, { status: 401, headers: { "www-authenticate": 'Bearer realm="https://ghcr.io/token",service="ghcr.io",scope="repository:dhirschi/partailor:pull"' } });
      return new Response(null, { status: 200, headers: { "docker-content-digest": "sha256:new" } });
    }) as typeof fetch;
    const digest = await remoteDigest(parseImageRef(IMAGE), { username: "dh", password: "x", serveraddress: "ghcr.io" }, fake);
    expect(digest).toBe("sha256:new");
    expect(calls[1]).toBe("GET https://ghcr.io/token?service=ghcr.io&scope=repository%3Adhirschi%2Fpartailor%3Apull Basic");
  });

  it("falls back to no login when a stored login is refused (public image, expired token)", async () => {
    const fake = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      if (u.startsWith("https://ghcr.io/token")) return auth ? new Response(null, { status: 403 }) : Response.json({ token: "anon" });
      if (auth !== "Bearer anon") return new Response(null, { status: 401, headers: { "www-authenticate": 'Bearer realm="https://ghcr.io/token",service="ghcr.io"' } });
      return new Response(null, { status: 200, headers: { "docker-content-digest": "sha256:pub" } });
    }) as typeof fetch;
    expect(await remoteDigest(parseImageRef(IMAGE), { username: "dh", password: "expired", serveraddress: "ghcr.io" }, fake)).toBe("sha256:pub");
  });
});

function fakeDocker(opts: { available?: boolean; container?: ContainerInspect } = {}): Docker {
  return {
    socketPath: "/var/run/docker.sock",
    available: () => opts.available ?? true,
    container: async () => opts.container ?? container(),
    image: async () => oldImage,
    request: async () => undefined,
    pull: async () => {},
  } as unknown as Docker;
}

describe("update check", () => {
  const registry = (digest: string) => (async () => new Response(null, { status: 200, headers: { "docker-content-digest": digest } })) as unknown as typeof fetch;

  it("compares the running digest with the registry", async () => {
    expect(await new Updater(fakeDocker(), registry("sha256:aaa")).status()).toMatchObject({ supported: true, available: false, currentDigest: "sha256:aaa" });
    expect(await new Updater(fakeDocker(), registry("sha256:bbb")).status()).toMatchObject({ supported: true, available: true, latestDigest: "sha256:bbb" });
  });

  it("is unavailable without the socket or for a pinned digest", async () => {
    expect(await new Updater(fakeDocker({ available: false }), registry("x")).status()).toMatchObject({ supported: false, reason: "no_socket" });
    const pinned = container({ Config: { ...container().Config, Image: "ghcr.io/dhirschi/partailor@sha256:aaa" } });
    expect(await new Updater(fakeDocker({ container: pinned }), registry("x")).status()).toMatchObject({ supported: false, reason: "pinned_digest" });
  });

  it("leaves updates to Home Assistant in the add-on", async () => {
    process.env.PARTAILOR_HOME_ASSISTANT = "true";
    try {
      expect(await new Updater(fakeDocker(), registry("sha256:bbb")).status()).toMatchObject({ supported: false, reason: "home_assistant", available: false });
    } finally {
      delete process.env.PARTAILOR_HOME_ASSISTANT;
    }
  });

  it("moves an install from the old image name to the new one", async () => {
    const legacy = container({ Config: { ...container().Config, Image: "ghcr.io/dhirschi/print2fit:latest" } });
    const calls: string[] = [];
    let helper: { Cmd: string[] } | undefined;
    const docker = {
      ...fakeDocker({ container: legacy }),
      image: async () => ({ ...oldImage, RepoDigests: ["ghcr.io/dhirschi/print2fit@sha256:aaa"] }),
      pull: async (name: string, tag: string) => void calls.push(`pull ${name}:${tag}`),
      request: async (method: string, url: string, body?: { Cmd: string[] }) => {
        if (url.startsWith("/containers/create")) helper = body;
        return method === "POST" && url.startsWith("/containers/create") ? { Id: "helper" } : undefined;
      },
    } as unknown as Docker;
    // Same code under both names: still offered, so the container ends up on the new name.
    const updater = new Updater(docker, registry("sha256:aaa"));
    expect(await updater.status()).toMatchObject({ available: true });
    await updater.update();
    expect(calls).toEqual(["pull ghcr.io/dhirschi/partailor:latest"]);
    const spec = JSON.parse(Buffer.from(helper!.Cmd[3]!, "base64").toString()) as { body: { Image: string } };
    expect(spec.body.Image).toBe("ghcr.io/dhirschi/partailor:latest");
  });

  it("pulls again without the stored login when it is refused", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-cfg-"));
    fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify({ auths: { "ghcr.io": { auth: Buffer.from("dh:expired").toString("base64") } } }));
    const before = process.env.PARTAILOR_DOCKER_CONFIG;
    process.env.PARTAILOR_DOCKER_CONFIG = path.join(dir, "config.json");
    try {
      const calls: string[] = [];
      const docker = {
        ...fakeDocker(),
        image: async () => ({ ...oldImage, Id: "sha256:fresh" }),
        pull: async (_name: string, _tag: string, auth?: { password: string }) => {
          calls.push(auth ? `login ${auth.password}` : "anonymous");
          if (auth) throw new Error("denied");
        },
        request: async (method: string, url: string) => (method === "POST" && url.startsWith("/containers/create") ? { Id: "helper" } : undefined),
      } as unknown as Docker;
      await new Updater(docker, registry("sha256:bbb")).update();
      expect(calls).toEqual(["login expired", "anonymous"]);
    } finally {
      if (before === undefined) delete process.env.PARTAILOR_DOCKER_CONFIG;
      else process.env.PARTAILOR_DOCKER_CONFIG = before;
    }
  });
});

describe("own container id", () => {
  it("comes from the hostname mount", async () => {
    const { ownContainerId } = await import("../src/system/update.js");
    const id = "a".repeat(64);
    expect(ownContainerId(`812 790 8:1 /var/lib/docker/containers/${id}/hostname /etc/hostname rw,relatime - ext4 /dev/sda1 rw`)).toBe(id);
  });
});

describe("registry login for docker pull", () => {
  it("is URL-safe base64 with padding", () => {
    const h = registryAuthHeader({ username: "dh", password: "ghp_x?>", serveraddress: "ghcr.io" });
    expect(h.length % 4).toBe(0);
    expect(h).not.toMatch(/[+/]/);
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ username: "dh", password: "ghp_x?>", serveraddress: "ghcr.io" });
  });
});
