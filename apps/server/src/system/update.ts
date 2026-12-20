/**
 * In-app updates for the Docker install. Needs the Docker socket mounted into
 * the container (and, for a private image, the host's docker login):
 *   -v /var/run/docker.sock:/var/run/docker.sock -v /root/.docker:/run/docker-config:ro  (ZimaOS: /DATA/.docker)
 * Checking compares the digest of the running image with the one the tag
 * points to in the registry. Updating pulls the image, then starts a helper
 * container from it that replaces this container (see recreate.ts).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { homeAssistant } from "../homeassistant.js";
import { dataDir } from "../settings.js";
import { Docker, type ContainerInspect, type ImageInspect } from "./docker.js";
import { credentialsFor, parseImageRef, remoteDigest, type ImageRef } from "./registry.js";
import { PREVIOUS_TAG, successorSpec, type RecreateResult, type SuccessorSpec } from "./recreate.js";

export type Unsupported = "no_socket" | "not_in_container" | "pinned_digest" | "home_assistant";

export interface UpdateStatus {
  supported: boolean;
  reason?: Unsupported;
  image?: string;
  currentDigest?: string;
  latestDigest?: string;
  available: boolean;
  checkedAt?: string;
  checkError?: string;
  state: "idle" | "pulling" | "restarting" | "failed";
  error?: string;
  /** Outcome of the last update, written by the helper. */
  lastResult?: RecreateResult;
  /** The older version an update left behind, which "back to the previous version" starts again. */
  previous?: PreviousVersion;
}

export interface PreviousVersion {
  image: string;
  commit?: string;
  built?: string;
}

export interface VersionInfo {
  version: string;
  commit?: string;
  built?: string;
}

const envValue = (env: string[] | null | undefined, key: string) => env?.find((e) => e.startsWith(`${key}=`))?.slice(key.length + 1) || undefined;

export function versionInfo(): VersionInfo {
  return {
    version: process.env.npm_package_version ?? "0.1.0",
    ...(process.env.PARTAILOR_COMMIT ? { commit: process.env.PARTAILOR_COMMIT } : {}),
    ...(process.env.PARTAILOR_BUILT ? { built: process.env.PARTAILOR_BUILT } : {}),
  };
}

const CHECK_TTL_MS = 30 * 60_000;

/** This container's id: Docker bind-mounts /etc/hostname from .../containers/<id>/, also with host networking. */
export function ownContainerId(mountinfo = readMountinfo()): string {
  const m = /\/containers\/([0-9a-f]{64})\/(?:hostname|hosts|resolv\.conf)/.exec(mountinfo);
  return m?.[1] ?? os.hostname();
}

function readMountinfo(): string {
  try {
    return fs.readFileSync("/proc/self/mountinfo", "utf8");
  } catch {
    return "";
  }
}

/** Images published under the app's old name, and where the app lives now. */
const RENAMED: Record<string, string> = { "ghcr.io/dhirschi/print2fit": "ghcr.io/dhirschi/partailor" };

export class Updater {
  private state: UpdateStatus["state"] = "idle";
  private error?: string;
  private check?: { at: number; latest?: string; error?: string };
  /** The running image, inspected while it still has its tag (once the tag moves it may no longer be inspectable). */
  private ownImage?: ImageInspect;

  constructor(
    private readonly docker = new Docker(),
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly selfId = process.env.PARTAILOR_CONTAINER ?? ownContainerId(),
  ) {}

  private async self(): Promise<{ c: ContainerInspect; ref: ImageRef; moved: boolean } | { reason: Unsupported }> {
    if (homeAssistant()) return { reason: "home_assistant" };
    if (!this.docker.available()) return { reason: "no_socket" };
    let c: ContainerInspect;
    try {
      c = await this.docker.container(this.selfId);
    } catch {
      return { reason: "not_in_container" };
    }
    if (c.Config.Image.includes("@")) return { reason: "pinned_digest" };
    const ref = parseImageRef(c.Config.Image);
    const renamed = RENAMED[ref.name];
    return renamed ? { c, ref: { ...parseImageRef(renamed), tag: ref.tag }, moved: true } : { c, ref, moved: false };
  }

  private async runningImage(c: ContainerInspect): Promise<ImageInspect | undefined> {
    if (this.ownImage?.Id !== c.Image) this.ownImage = (await this.docker.image(c.Image).catch(() => undefined)) ?? this.ownImage;
    return this.ownImage?.Id === c.Image ? this.ownImage : undefined;
  }

  /** Remembers the running image at startup. */
  async warmUp(): Promise<void> {
    const self = await this.self().catch(() => undefined);
    if (self && "c" in self) await this.runningImage(self.c);
  }

  private lastResult(): RecreateResult | undefined {
    try {
      return JSON.parse(fs.readFileSync(path.join(dataDir(), "update-result.json"), "utf8")) as RecreateResult;
    } catch {
      return undefined;
    }
  }

  async status(refresh = false): Promise<UpdateStatus> {
    const lastResult = this.lastResult();
    const base = { state: this.state, ...(this.error ? { error: this.error } : {}), ...(lastResult ? { lastResult } : {}) };
    const self = await this.self();
    if ("reason" in self) return { supported: false, reason: self.reason, available: false, ...base };
    const { c, ref, moved } = self;
    const image = await this.runningImage(c);
    const currentDigest = image?.RepoDigests?.find((d) => d.startsWith(`${ref.name}@`))?.split("@")[1];
    if (refresh || !this.check || Date.now() - this.check.at > CHECK_TTL_MS) {
      try {
        this.check = { at: Date.now(), latest: await remoteDigest(ref, credentialsFor(ref.registry), this.fetchImpl) };
      } catch (e) {
        this.check = { at: Date.now(), error: (e as Error).message };
      }
    }
    const latestDigest = this.check.latest;
    const previous = await this.previous(ref.name, image);
    return {
      supported: true,
      image: c.Config.Image,
      ...(currentDigest ? { currentDigest } : {}),
      ...(latestDigest ? { latestDigest } : {}),
      // Still on the image's old name: updating moves to the new one, even if the code is the same.
      available: !!latestDigest && (moved || latestDigest !== currentDigest),
      checkedAt: new Date(this.check.at).toISOString(),
      ...(this.check.error ? { checkError: this.check.error } : {}),
      ...(previous ? { previous: { image: previous.Id, ...(envValue(previous.Config?.Env, "PARTAILOR_COMMIT") ? { commit: envValue(previous.Config?.Env, "PARTAILOR_COMMIT") } : {}), ...(envValue(previous.Config?.Env, "PARTAILOR_BUILT") ? { built: envValue(previous.Config?.Env, "PARTAILOR_BUILT") } : {}) } } : {}),
      ...base,
    };
  }

  /** The image kept by the last update, if it is older than the running one. */
  private async previous(repo: string, running?: ImageInspect): Promise<ImageInspect | undefined> {
    const prev = await this.docker.image(`${repo}:${PREVIOUS_TAG}`).catch(() => undefined);
    if (!prev?.Id || prev.Id === running?.Id) return undefined;
    if (prev.Created && running?.Created && prev.Created >= running.Created) return undefined;
    return prev;
  }

  /**
   * Starts the image the last update left behind again. With `restore`, the helper also puts that database copy
   * back while the app is stopped. Resolves once the helper has started.
   */
  async rollback(restore?: string): Promise<void> {
    if (this.state === "pulling" || this.state === "restarting") return;
    const self = await this.self();
    if ("reason" in self) throw new Error(self.reason);
    const { c, ref } = self;
    const running = await this.runningImage(c);
    const prev = await this.previous(ref.name, running);
    if (!prev) throw new Error("no_previous_version");
    this.error = undefined;
    try {
      const spec = successorSpec(c, running);
      spec.body.Image = c.Config.Image;
      spec.rollback = prev.Id;
      if (restore) spec.restore = restore;
      await this.startHelper(c, spec, c.Image);
    } catch (e) {
      this.state = "failed";
      this.error = (e as Error).message;
      throw e;
    }
  }

  /** Starts the helper container (from `image`) that replaces this container as `spec` says. */
  private async startHelper(c: ContainerInspect, spec: SuccessorSpec, image: string): Promise<void> {
    const socket = c.Mounts.find((m) => m.Destination === this.docker.socketPath)?.Source ?? "/var/run/docker.sock";
    const data = c.Mounts.find((m) => m.Destination === dataDir());
    const name = `${c.Name.replace(/^\//, "")}-updater`;
    await this.docker.request("DELETE", `/containers/${encodeURIComponent(name)}?force=true`, undefined, { allow: [404] });
    try {
      fs.rmSync(path.join(dataDir(), "update-result.json"), { force: true });
    } catch {}
    const helper = await this.docker.request<{ Id: string }>("POST", `/containers/create?name=${encodeURIComponent(name)}`, {
      Image: image,
      Cmd: ["node", "dist/updater.js", c.Id, Buffer.from(JSON.stringify(spec)).toString("base64")],
      Env: [`PARTAILOR_DATA_DIR=${dataDir()}`],
      Labels: { "partailor.role": "updater" },
      HostConfig: {
        AutoRemove: true,
        Binds: [`${socket}:${this.docker.socketPath}`, ...(data ? [`${data.Type === "volume" && data.Name ? data.Name : data.Source}:${dataDir()}`] : [])],
      },
    });
    this.state = "restarting";
    await this.docker.request("POST", `/containers/${helper.Id}/start`);
  }

  /** Pulls the new image and hands over to the helper; resolves once the helper has started. */
  async update(): Promise<void> {
    if (this.state === "pulling" || this.state === "restarting") return;
    const self = await this.self();
    if ("reason" in self) throw new Error(self.reason);
    const { c, ref, moved } = self;
    this.state = "pulling";
    this.error = undefined;
    try {
      // Before the pull, while the running image can still be inspected.
      const spec = successorSpec(c, await this.runningImage(c));
      spec.body.Image = `${ref.name}:${ref.tag}`;
      const creds = credentialsFor(ref.registry);
      try {
        await this.docker.pull(ref.name, ref.tag, creds);
      } catch (e) {
        // An expired login must not block a public image: try again without it.
        if (!creds) throw e;
        await this.docker.pull(ref.name, ref.tag);
      }
      const fresh = await this.docker.image(`${ref.name}:${ref.tag}`);
      if (fresh.Id === c.Image && !moved) {
        this.state = "idle";
        this.check = undefined;
        return;
      }
      await this.startHelper(c, spec, fresh.Id);
    } catch (e) {
      this.state = "failed";
      this.error = (e as Error).message;
      throw e;
    }
  }
}
