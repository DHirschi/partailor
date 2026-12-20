/**
 * A minimal client for the Docker Engine API over its unix socket, enough to
 * inspect this container, pull an image and replace a container.
 */
import fs from "node:fs";
import http from "node:http";

export const DEFAULT_SOCKET = "/var/run/docker.sock";

export class DockerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ContainerInspect {
  Id: string;
  Name: string;
  Image: string;
  Config: {
    Image: string;
    Hostname?: string;
    Env?: string[] | null;
    Cmd?: string[] | null;
    Entrypoint?: string[] | null;
    WorkingDir?: string;
    User?: string;
    Labels?: Record<string, string> | null;
    Volumes?: Record<string, object> | null;
    [key: string]: unknown;
  };
  HostConfig: { Binds?: string[] | null; NetworkMode?: string; [key: string]: unknown };
  Mounts: { Type: string; Name?: string; Source: string; Destination: string; RW?: boolean }[];
  NetworkSettings: { Networks?: Record<string, { Aliases?: string[] | null; IPAMConfig?: unknown; Links?: string[] | null }> };
  State: { Running: boolean; Restarting?: boolean; ExitCode?: number; Status?: string };
}

export interface ImageInspect {
  Id: string;
  Created?: string;
  RepoTags?: string[] | null;
  RepoDigests?: string[] | null;
  Config?: Pick<ContainerInspect["Config"], "Env" | "Cmd" | "Entrypoint" | "WorkingDir" | "User" | "Labels" | "Volumes">;
}

/**
 * The X-Registry-Auth header: URL-safe base64 *with* padding. Docker ignores a header it cannot decode
 * (without the padding, for one) and pulls without the login, which a private registry answers with "unauthorized".
 */
export function registryAuthHeader(auth: { username: string; password: string; serveraddress: string }): string {
  return Buffer.from(JSON.stringify(auth)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

export class Docker {
  constructor(readonly socketPath = process.env.DOCKER_SOCKET ?? DEFAULT_SOCKET) {}

  available(): boolean {
    try {
      return fs.statSync(this.socketPath).isSocket();
    } catch {
      return false;
    }
  }

  private raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<http.IncomingMessage> {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = http.request(
        {
          socketPath: this.socketPath,
          path,
          method,
          headers: { ...headers, ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}) },
        },
        resolve,
      );
      req.on("error", reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  /** JSON request; throws DockerError for status >= 400 (except those in `allow`). */
  async request<T = unknown>(method: string, path: string, body?: unknown, opts: { headers?: Record<string, string>; allow?: number[] } = {}): Promise<T> {
    const res = await this.raw(method, path, body, opts.headers);
    let text = "";
    for await (const chunk of res) text += chunk;
    const status = res.statusCode ?? 0;
    if (status >= 400 && !opts.allow?.includes(status)) {
      let message = text;
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? text;
      } catch {}
      throw new DockerError(status, `${method} ${path}: ${status} ${message}`.trim());
    }
    return (text ? JSON.parse(text) : undefined) as T;
  }

  container = (id: string) => this.request<ContainerInspect>("GET", `/containers/${encodeURIComponent(id)}/json`);
  image = (ref: string) => this.request<ImageInspect>("GET", `/images/${encodeURIComponent(ref)}/json`);

  /** Pulls an image; `auth` is the decoded registry login, if any. Rejects on an error in the progress stream. */
  async pull(image: string, tag: string, auth?: { username: string; password: string; serveraddress: string }): Promise<void> {
    const headers: Record<string, string> = auth ? { "X-Registry-Auth": registryAuthHeader(auth) } : {};
    const res = await this.raw("POST", `/images/create?fromImage=${encodeURIComponent(image)}&tag=${encodeURIComponent(tag)}`, undefined, headers);
    let text = "";
    for await (const chunk of res) text += chunk;
    if ((res.statusCode ?? 0) >= 400) throw new DockerError(res.statusCode ?? 0, `pull ${image}:${tag}: ${text.trim()}`);
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line) as { error?: string };
        if (msg.error) throw new DockerError(500, `pull ${image}:${tag}: ${msg.error}`);
      } catch (e) {
        if (e instanceof DockerError) throw e;
      }
    }
  }
}
