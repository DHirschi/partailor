/// <reference lib="webworker" />
/**
 * Runs OpenSCAD (WASM) off the UI thread. Emscripten's callMain may only run
 * once per instance, so every render gets a fresh instance; the libraries are
 * fetched once and written into each instance's in-memory filesystem.
 */
import { exitError, floatingBodies, floatingReport, foldersOf, parseStl } from "@partailor/core";
import { createOpenSCAD } from "openscad-wasm-prebuilt";
import type { RenderRequest, RenderResult, WorkerMessage } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

interface LibraryBundle {
  version: string;
  files: Record<string, string>;
}

let bosl2: Promise<LibraryBundle> | undefined;

/**
 * The app's public folder as seen from this worker. With the default relative base ("./") the built worker sits
 * in assets/, one level below; an absolute base ("/", "/folder/") is used as it is.
 */
const publicUrl = (file: string) => {
  const base = import.meta.env.BASE_URL;
  return new URL(`${base.startsWith(".") ? "../" : base}${file}`, import.meta.url).href;
};

function loadBosl2(): Promise<LibraryBundle> {
  bosl2 ??= fetch(publicUrl("vendor/bosl2.json")).then((r) => {
    if (!r.ok) throw new Error(`BOSL2 bundle missing (HTTP ${r.status}); run npm install`);
    return r.json() as Promise<LibraryBundle>;
  });
  // Don't remember a failure (e.g. offline for a moment): the next render tries again.
  bosl2.catch(() => {
    bosl2 = undefined;
  });
  return bosl2;
}

function post(msg: WorkerMessage, transfer: Transferable[] = []) {
  self.postMessage(msg, transfer);
}

async function render(req: RenderRequest): Promise<RenderResult> {
  const started = performance.now();
  const log: string[] = [];
  const lib = await loadBosl2();
  const openscad = await createOpenSCAD({
    noInitialRun: true,
    print: (s) => log.push(s),
    printErr: (s) => log.push(s),
  });
  const instance = openscad.getInstance();
  const fs = instance.FS;

  // OpenSCAD searches /libraries by default in this build.
  fs.mkdir("/libraries");
  fs.mkdir("/libraries/BOSL2");
  for (const [name, content] of Object.entries(lib.files)) fs.writeFile(`/libraries/BOSL2/${name}`, content);
  for (const dir of foldersOf(Object.keys(req.libraries ?? {}))) fs.mkdir(`/libraries/${dir}`);
  for (const [name, content] of Object.entries(req.libraries ?? {})) fs.writeFile(`/libraries/${name}`, content);
  fs.mkdir("/work");
  fs.writeFile("/work/input.scad", req.code);

  post({ type: "started", id: req.id });
  let exitCode: number;
  try {
    exitCode = instance.callMain([
      "/work/input.scad",
      "--backend=manifold",
      "--export-format=binstl",
      ...req.defines,
      "-o",
      "/work/output.stl",
    ]);
  } catch (e) {
    // Emscripten throws on exit() or on a crash; the log usually says why.
    exitCode = typeof (e as { status?: unknown }).status === "number" ? (e as { status: number }).status : -1;
    if (exitCode === -1) log.push(`ERROR: OpenSCAD crashed: ${(e as Error).message ?? e}`);
  }

  const errors = log.filter((l) => /^(ERROR|TRACE)\b/.test(l));
  const warnings = log.filter((l) => /^WARNING\b/.test(l));
  const echoes = log.filter((l) => l.startsWith("ECHO:")).map((l) => l.slice(5).trim());

  let stl: Uint8Array | undefined;
  let floating = 0;
  if (exitCode === 0) {
    try {
      stl = fs.readFile("/work/output.stl", { encoding: "binary" });
    } catch {
      errors.push("ERROR: OpenSCAD produced no output. Is there any 3D geometry at the top level?");
    }
  } else if (errors.length === 0) {
    errors.push(exitError(log, exitCode));
  }
  if (stl) {
    // Pieces in mid-air are an error for printing, but the model still shows and exports.
    const pieces = floatingBodies(parseStl(stl));
    floating = pieces.length;
    errors.push(...floatingReport(pieces));
  }

  return {
    type: "result",
    id: req.id,
    ok: !!stl,
    ...(stl ? { stl } : {}),
    log,
    echoes,
    warnings,
    errors,
    ...(floating ? { floating } : {}),
    ms: Math.round(performance.now() - started),
  };
}

self.onmessage = async (event: MessageEvent<RenderRequest>) => {
  const req = event.data;
  if (req.type !== "render") return;
  try {
    const result = await render(req);
    post(result, result.stl ? [result.stl.buffer] : []);
  } catch (e) {
    post({ type: "result", id: req.id, ok: false, log: [], echoes: [], warnings: [], errors: [`ERROR: ${(e as Error).message}`], ms: 0 });
  }
};

// Warm the library cache so the first render is faster.
loadBosl2().then(
  () => post({ type: "ready" }),
  (e: Error) => post({ type: "fatal", message: e.message }),
);
