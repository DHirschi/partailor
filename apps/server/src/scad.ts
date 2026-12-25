/**
 * OpenSCAD rendering in Node (same WASM build as the browser), used by the
 * design loop so Claude can check its own code. Each render runs in its own
 * worker thread, so a heavy or endless model cannot block the server: after
 * the time limit the worker is stopped.
 */
import { boundingBox, exitError, foldersOf, floatingBodies, floatingReport, LEGACY_LIBRARY, parseCustomizer, parseStl, type BoundingBox, type Param } from "@partailor/core";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { createOpenSCAD } from "openscad-wasm-prebuilt";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Directory holding partailor.scad (env in Docker, the workspace package in development). */
export function scadLibDir(): string {
  if (process.env.PARTAILOR_SCAD_DIR) return process.env.PARTAILOR_SCAD_DIR;
  const require = createRequire(import.meta.url);
  return path.dirname(require.resolve("@partailor/scad-lib/partailor.scad"));
}

function bosl2Path(): string | undefined {
  const candidates = [
    process.env.PARTAILOR_WEB_DIR && path.join(process.env.PARTAILOR_WEB_DIR, "vendor/bosl2.json"),
    path.resolve(here, "../../web/dist/vendor/bosl2.json"),
    path.resolve(here, "../../web/public/vendor/bosl2.json"),
  ].filter((p): p is string => !!p);
  return candidates.find((p) => fs.existsSync(p));
}

let libs: { p2f: string; bosl2: Record<string, string> } | undefined;

function loadLibs() {
  if (!libs) {
    const p2f = fs.readFileSync(path.join(scadLibDir(), "partailor.scad"), "utf8");
    const bp = bosl2Path();
    const bosl2 = bp ? (JSON.parse(fs.readFileSync(bp, "utf8")) as { files: Record<string, string> }).files : {};
    libs = { p2f, bosl2 };
  }
  return libs;
}

export function librarySource(): string {
  return loadLibs().p2f;
}

export interface NodeRenderResult {
  ok: boolean;
  bbox?: BoundingBox;
  params: Param[];
  echoes: string[];
  warnings: string[];
  errors: string[];
  triangles: number;
  ms: number;
  /** Triangle soup of the result (9 floats per triangle). */
  positions?: Float32Array;
}

/** Seconds a render may take before it is stopped (env PARTAILOR_RENDER_TIMEOUT_S). */
export function renderTimeoutMs(env = process.env): number {
  const s = Number(env.PARTAILOR_RENDER_TIMEOUT_S);
  return (Number.isFinite(s) && s > 0 ? s : 120) * 1000;
}

export interface RenderJob {
  code: string;
  profileScad: string;
  defines: string[];
  /** Files of the user's own libraries the code needs, by path next to partailor.scad. */
  libraries: Record<string, string>;
}

/** The worker script next to this module: built JS in production, TypeScript (through tsx) in development and tests. */
function workerFile(): { url: URL; execArgv: string[] } {
  const ts = import.meta.url.endsWith(".ts");
  return { url: new URL(ts ? "./scad-worker.ts" : "./scad-worker.js", import.meta.url), execArgv: ts ? ["--import", "tsx"] : [] };
}

/** Renders at the same time; each takes several hundred MB, so more wait for their turn. */
export const MAX_RENDERS = 2;
let running = 0;
const waiting: (() => void)[] = [];

/** Runs a task as soon as one of the MAX_RENDERS places is free, in order of arrival. */
export async function withRenderSlot<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (running >= MAX_RENDERS) {
    await new Promise<void>((go, giveUp) => {
      const leave = () => {
        waiting.splice(waiting.indexOf(start), 1);
        giveUp(signal!.reason);
      };
      const start = () => {
        signal?.removeEventListener("abort", leave);
        go();
      };
      waiting.push(start);
      signal?.addEventListener("abort", leave, { once: true });
    });
  } else running++;
  try {
    return await task();
  } finally {
    // The place goes straight to the next one waiting.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** With a signal, a render nobody waits for any more is stopped (or never started) and rejects: it would block others. */
export async function renderScad(code: string, profileScad: string, defines: string[] = [], timeoutMs = renderTimeoutMs(), signal?: AbortSignal, libraries: Record<string, string> = {}): Promise<NodeRenderResult> {
  signal?.throwIfAborted();
  return withRenderSlot(() => renderInWorker({ code, profileScad, defines, libraries }, timeoutMs, signal), signal);
}

function renderInWorker(job: RenderJob, timeoutMs: number, signal?: AbortSignal): Promise<NodeRenderResult> {
  const started = performance.now();
  const failed = (error: string): NodeRenderResult => ({
    ok: false,
    params: parseCustomizer(job.code),
    echoes: [],
    warnings: [],
    errors: [error],
    triangles: 0,
    ms: Math.round(performance.now() - started),
  });
  return new Promise((resolve, reject) => {
    const { url, execArgv } = workerFile();
    const worker = new Worker(url, { workerData: job, execArgv });
    let done = false;
    const cancel = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void worker.terminate();
      reject(signal!.reason);
    };
    const finish = (r: NodeRenderResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      void worker.terminate();
      resolve(r);
    };
    const timer = setTimeout(
      () => finish(failed(`ERROR: Rendering took longer than ${Math.round(timeoutMs / 1000)} s and was stopped. Simplify the model (fewer segments, smaller $fn, fewer minkowski/hull calls).`)),
      timeoutMs,
    );
    signal?.addEventListener("abort", cancel, { once: true });
    worker.once("message", (r: NodeRenderResult) => finish(r));
    worker.once("error", (e) => finish(failed(`ERROR: OpenSCAD crashed: ${e.message}`)));
    worker.once("exit", (rc) => finish(failed(`ERROR: OpenSCAD stopped unexpectedly (exit code ${rc})`)));
  });
}

/** Renders in the calling thread; only the worker calls this. */
export async function renderInThread({ code, profileScad, defines, libraries }: RenderJob): Promise<NodeRenderResult> {
  const started = performance.now();
  const { p2f, bosl2 } = loadLibs();
  const log: string[] = [];
  const openscad = await createOpenSCAD({ noInitialRun: true, print: (s) => log.push(s), printErr: (s) => log.push(s) });
  const inst = openscad.getInstance();
  inst.FS.mkdir("/libraries");
  inst.FS.mkdir("/libraries/BOSL2");
  for (const [name, content] of Object.entries(bosl2)) inst.FS.writeFile(`/libraries/BOSL2/${name}`, content);
  for (const dir of foldersOf(Object.keys(libraries))) inst.FS.mkdir(`/libraries/${dir}`);
  for (const [name, content] of Object.entries(libraries)) inst.FS.writeFile(`/libraries/${name}`, content);
  inst.FS.writeFile("/libraries/partailor.scad", p2f);
  inst.FS.writeFile("/libraries/partailor_profile.scad", profileScad);
  for (const [name, content] of Object.entries(LEGACY_LIBRARY)) inst.FS.writeFile(`/libraries/${name}`, content);
  inst.FS.writeFile("/input.scad", code);

  let rc: number;
  try {
    rc = inst.callMain(["/input.scad", "--backend=manifold", "--export-format=binstl", ...defines, "-o", "/out.stl"]);
  } catch (e) {
    rc = typeof (e as { status?: unknown }).status === "number" ? (e as { status: number }).status : -1;
    if (rc === -1) log.push(`ERROR: OpenSCAD crashed: ${(e as Error).message}`);
  }

  const errors = log.filter((l) => /^(ERROR|TRACE)\b/.test(l));
  const warnings = log.filter((l) => /^WARNING\b/.test(l));
  const echoes = log.filter((l) => l.startsWith("ECHO:")).map((l) => l.slice(5).trim());
  let bbox: BoundingBox | undefined;
  let triangles = 0;
  let mesh: Float32Array | undefined;
  if (rc === 0) {
    try {
      const { positions } = parseStl(inst.FS.readFile("/out.stl", { encoding: "binary" }));
      triangles = positions.length / 9;
      if (triangles > 0) {
        bbox = boundingBox(positions);
        mesh = positions;
      }
    } catch {
      /* no output file */
    }
    if (!bbox) errors.push("ERROR: The model produced no 3D geometry.");
    // Pieces in mid-air would fail to print, so the design loop treats them as an error to fix.
    if (mesh) errors.push(...floatingReport(floatingBodies({ positions: mesh })));
  } else if (errors.length === 0) {
    errors.push(exitError(log, rc));
  }

  return {
    ok: !!bbox && errors.length === 0,
    ...(bbox ? { bbox } : {}),
    params: parseCustomizer(code),
    echoes,
    warnings,
    errors,
    triangles,
    ms: Math.round(performance.now() - started),
    ...(mesh ? { positions: mesh } : {}),
  };
}
