/**
 * Replaces a container with one from a newer image, keeping its name, ports,
 * mounts, restart policy, networks and the settings it was started with.
 * Runs in a short-lived helper container (dist/updater.js), because a
 * container cannot stop itself and then start its successor.
 */
import { Docker, type ContainerInspect, type ImageInspect } from "./docker.js";
import { parseImageRef } from "./registry.js";

/** Local tag of the image an update left behind: "back to the previous version" starts it again. */
export const PREVIOUS_TAG = "previous";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The create body for the successor: what `docker run` set for the old
 * container, without what the old image itself contributed (so the new image's
 * defaults apply), and with anonymous volumes reattached by name.
 */
export interface SuccessorSpec {
  body: Record<string, unknown>;
  extraNetworks: [string, object][];
  /** Going back: this image id gets the tag in body.Image and is started; the image left becomes "previous". */
  rollback?: string;
  /** Going back with the data: the snapshot to put in place of the database while the app is stopped. */
  restore?: string;
}

export function successorSpec(old: ContainerInspect, oldImage?: ImageInspect): SuccessorSpec {
  const img = oldImage?.Config ?? {};
  const config: Record<string, unknown> = { ...old.Config };
  if (old.Config.Hostname && old.Id.startsWith(old.Config.Hostname)) delete config.Hostname;
  for (const key of ["Cmd", "Entrypoint", "WorkingDir", "User"] as const) {
    if (same(old.Config[key], img[key])) delete config[key];
  }
  config.Env = (old.Config.Env ?? []).filter((e) => !(img.Env ?? []).includes(e));
  const labels = Object.fromEntries(Object.entries(old.Config.Labels ?? {}).filter(([k, v]) => img.Labels?.[k] !== v));
  config.Labels = labels;
  const volumes = Object.fromEntries(Object.entries(old.Config.Volumes ?? {}).filter(([k]) => !(k in (img.Volumes ?? {}))));
  if (Object.keys(volumes).length) config.Volumes = volumes;
  else delete config.Volumes;

  // An anonymous volume would be replaced by a new, empty one: keep the data by binding the old volume by name.
  const binds = [...(old.HostConfig.Binds ?? [])];
  const bound = new Set(binds.map((b) => b.split(":")[1]));
  for (const m of old.Mounts) {
    if (m.Type === "volume" && m.Name && !bound.has(m.Destination)) binds.push(`${m.Name}:${m.Destination}${m.RW === false ? ":ro" : ""}`);
  }
  const hostConfig = { ...old.HostConfig, Binds: binds };

  const networks = Object.entries(old.NetworkSettings.Networks ?? {}).map(([name, n]) => {
    const aliases = (n.Aliases ?? []).filter((a) => !old.Id.startsWith(a));
    return [name, { ...(aliases.length ? { Aliases: aliases } : {}), ...(n.IPAMConfig ? { IPAMConfig: n.IPAMConfig } : {}), ...(n.Links?.length ? { Links: n.Links } : {}) }] as [string, object];
  });
  const mode = old.HostConfig.NetworkMode ?? "default";
  const custom = !["default", "bridge", "host", "none"].includes(mode) && !mode.startsWith("container:");
  const first = custom ? (networks.find(([name]) => name === mode) ?? networks[0]) : undefined;
  return {
    body: { ...config, HostConfig: hostConfig, ...(first ? { NetworkingConfig: { EndpointsConfig: { [first[0]]: first[1] } } } : {}) },
    extraNetworks: custom ? networks.filter((n) => n !== first) : [],
  };
}

export interface RecreateResult {
  ok: boolean;
  at: string;
  message: string;
  image?: string;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Stops `oldId`, starts its successor from the (already pulled) image tag, and rolls back if that fails.
 * `spec` should be worked out before the pull: afterwards the old image may no longer be inspectable,
 * and without it the old image's settings (its version, for one) would be carried over.
 */
/** Steps around the swap, for the data: run while no container uses the database. */
export interface RecreateHooks {
  /** The old container has stopped; throwing cancels the swap. */
  stopped?: (old: ContainerInspect) => void | Promise<void>;
  /** The swap failed and the old container is about to start again. */
  failed?: () => void | Promise<void>;
}

/** Tags `image` as "<repo>:previous" and removes the image that had that tag before, unless something uses it. */
export async function markPrevious(docker: Docker, repo: string, image: string): Promise<void> {
  const before = await docker.image(`${repo}:${PREVIOUS_TAG}`).catch(() => undefined);
  await docker.request("POST", `/images/${encodeURIComponent(image)}/tag?repo=${encodeURIComponent(repo)}&tag=${PREVIOUS_TAG}`);
  if (before?.Id && before.Id !== image) await docker.request("DELETE", `/images/${encodeURIComponent(before.Id)}`, undefined, { allow: [404, 409] }).catch(() => {});
}

async function tagAs(docker: Docker, image: string, ref: string) {
  const { name, tag } = parseImageRef(ref);
  await docker.request("POST", `/images/${encodeURIComponent(image)}/tag?repo=${encodeURIComponent(name)}&tag=${encodeURIComponent(tag)}`);
}

export async function recreate(docker: Docker, oldId: string, spec?: SuccessorSpec, log: (s: string) => void = () => {}, hooks: RecreateHooks = {}): Promise<RecreateResult> {
  const old = await docker.container(oldId);
  const name = old.Name.replace(/^\//, "");
  const { body, extraNetworks } = spec ?? successorSpec(old, await docker.image(old.Image).catch(() => undefined));
  const backup = `${name}-previous`;
  const at = () => new Date().toISOString();

  await docker.request("DELETE", `/containers/${encodeURIComponent(backup)}?force=true`, undefined, { allow: [404] });
  log(`stopping ${name}`);
  await docker.request("POST", `/containers/${old.Id}/stop?t=20`, undefined, { allow: [304] });
  await docker.request("POST", `/containers/${old.Id}/rename?name=${encodeURIComponent(backup)}`);
  let newId: string | undefined;
  const image = String(body.Image);
  try {
    await hooks.stopped?.(old);
    if (spec?.rollback) {
      log(`going back to ${spec.rollback}`);
      await tagAs(docker, spec.rollback, image);
    }
    log(`creating ${name} from ${old.Config.Image} (own settings: ${((body.Env as string[]) ?? []).map((e) => e.split("=")[0]).join(", ") || "none"})`);
    newId = (await docker.request<{ Id: string }>("POST", `/containers/create?name=${encodeURIComponent(name)}`, body)).Id;
    for (const [net, endpoint] of extraNetworks) {
      await docker.request("POST", `/networks/${encodeURIComponent(net)}/connect`, { Container: newId, EndpointConfig: endpoint });
    }
    await docker.request("POST", `/containers/${newId}/start`);
    // A server that crashes on start shows up as not running (or restarting) within a few seconds.
    await wait(Number(process.env.PARTAILOR_UPDATE_SETTLE_MS ?? 8000));
    const started = await docker.container(newId);
    if (!started.State.Running || started.State.Restarting) throw new Error(`new container did not keep running (${started.State.Status ?? "?"})`);
  } catch (e) {
    log(`failed: ${(e as Error).message}; rolling back`);
    if (newId) await docker.request("DELETE", `/containers/${newId}?force=true`, undefined, { allow: [404] }).catch(() => {});
    if (spec?.rollback) await tagAs(docker, old.Image, image).catch(() => {});
    await Promise.resolve(hooks.failed?.()).catch(() => {});
    await docker.request("POST", `/containers/${old.Id}/rename?name=${encodeURIComponent(name)}`).catch(() => {});
    await docker.request("POST", `/containers/${old.Id}/start`, undefined, { allow: [304] }).catch(() => {});
    return { ok: false, at: at(), message: (e as Error).message };
  }
  await docker.request("DELETE", `/containers/${old.Id}`, undefined, { allow: [404] }).catch(() => {});
  // Keep the image left behind for "back to the previous version"; the one kept before it goes.
  const fresh = await docker.container(newId);
  if (fresh.Image !== old.Image) await markPrevious(docker, parseImageRef(image).name, old.Image).catch((e: Error) => log(`could not keep the previous image: ${e.message}`));
  log("done");
  return { ok: true, at: at(), message: "updated", image: fresh.Image };
}
