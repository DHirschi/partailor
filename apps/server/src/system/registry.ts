/**
 * Looks up the digest a tag currently points to in a container registry (the
 * Docker Registry HTTP API with token auth, as ghcr.io uses), using the login
 * that `docker login` stored on the host, when that file is mounted.
 */
import fs from "node:fs";

export interface ImageRef {
  /** Registry host, e.g. ghcr.io */
  registry: string;
  /** Repository path, e.g. dhirschi/partailor */
  repo: string;
  tag: string;
  /** The image name as Docker pulls it (without tag), e.g. ghcr.io/dhirschi/partailor */
  name: string;
}

export function parseImageRef(ref: string): ImageRef {
  const at = ref.indexOf("@");
  const noDigest = at >= 0 ? ref.slice(0, at) : ref;
  const slash = noDigest.lastIndexOf("/");
  const colon = noDigest.lastIndexOf(":");
  const hasTag = colon > slash;
  const name = hasTag ? noDigest.slice(0, colon) : noDigest;
  const tag = hasTag ? noDigest.slice(colon + 1) : "latest";
  const first = name.split("/")[0]!;
  const isHost = name.includes("/") && (first.includes(".") || first.includes(":") || first === "localhost");
  if (isHost) return { registry: first, repo: name.slice(first.length + 1), tag, name };
  return { registry: "registry-1.docker.io", repo: name.includes("/") ? name : `library/${name}`, tag, name };
}

export interface Credentials {
  username: string;
  password: string;
  serveraddress: string;
}

/** The login for `registry` from a docker config.json (only plain "auths" entries, not credential helpers). */
export function credentialsFor(registry: string, configFile?: string): Credentials | undefined {
  const files = configFile ? [configFile] : [process.env.PARTAILOR_DOCKER_CONFIG ?? "/run/docker-config/config.json", "/root/.docker/config.json"];
  for (const file of files) {
    let config: { auths?: Record<string, { auth?: string; username?: string; password?: string }> };
    try {
      config = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    const keys = registry === "registry-1.docker.io" ? ["https://index.docker.io/v1/", "docker.io", "index.docker.io"] : [registry, `https://${registry}`];
    for (const key of keys) {
      const entry = config.auths?.[key];
      if (!entry) continue;
      if (entry.username && entry.password) return { username: entry.username, password: entry.password, serveraddress: registry };
      if (entry.auth) {
        const decoded = Buffer.from(entry.auth, "base64").toString("utf8");
        const i = decoded.indexOf(":");
        if (i > 0) return { username: decoded.slice(0, i), password: decoded.slice(i + 1), serveraddress: registry };
      }
    }
  }
  return undefined;
}

const MANIFEST_TYPES = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(", ");

const isLocal = (host: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);

function parseChallenge(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of header.replace(/^Bearer\s+/i, "").matchAll(/(\w+)="([^"]*)"/g)) out[m[1]!] = m[2]!;
  return out;
}

/** The digest the tag points to now, as Docker records it in RepoDigests after a pull. */
export async function remoteDigest(ref: ImageRef, creds?: Credentials, fetchImpl: typeof fetch = fetch): Promise<string> {
  const base = `${isLocal(ref.registry) ? "http" : "https"}://${ref.registry}`;
  const url = `${base}/v2/${ref.repo}/manifests/${ref.tag}`;
  const basic = creds ? `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString("base64")}` : undefined;
  let res = await fetchImpl(url, { method: "HEAD", headers: { Accept: MANIFEST_TYPES } });
  if (res.status === 401) {
    const challenge = res.headers.get("www-authenticate") ?? "";
    let authorization = basic;
    if (/^bearer/i.test(challenge)) {
      const { realm, service, scope } = parseChallenge(challenge);
      if (!realm) throw new Error("registry asked for a token without a realm");
      const tokenUrl = new URL(realm);
      if (service) tokenUrl.searchParams.set("service", service);
      tokenUrl.searchParams.set("scope", scope ?? `repository:${ref.repo}:pull`);
      let tokenRes = await fetchImpl(tokenUrl, basic ? { headers: { Authorization: basic } } : {});
      // An expired login must not block a public image: try again without it.
      if (!tokenRes.ok && basic) tokenRes = await fetchImpl(tokenUrl, {});
      if (!tokenRes.ok) throw new Error(`registry login failed (${tokenRes.status})`);
      const body = (await tokenRes.json()) as { token?: string; access_token?: string };
      authorization = `Bearer ${body.token ?? body.access_token}`;
    }
    if (!authorization) throw new Error("registry needs a login");
    res = await fetchImpl(url, { method: "HEAD", headers: { Accept: MANIFEST_TYPES, Authorization: authorization } });
  }
  if (!res.ok) throw new Error(`registry answered ${res.status} for ${ref.name}:${ref.tag}`);
  const digest = res.headers.get("docker-content-digest");
  if (!digest) throw new Error("registry sent no digest");
  return digest;
}
