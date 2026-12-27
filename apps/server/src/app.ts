import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { ConflictError, defaultProfile, InputError, toProfileScad } from "@partailor/core";
import { registerAmsRoutes } from "./ams.js";
import { registerCardRoutes } from "./card.js";
import { registerPrintAskRoutes } from "./printask.js";
import { registerMcpRoutes } from "./mcp.js";
import { registerAuth } from "./auth.js";
import { viaIngress } from "./homeassistant.js";
import { renderPreview } from "@partailor/core/design";
import { registerLibraryRoutes } from "./library/routes.js";
import { libraryFile } from "./library/file.js";
import { Store } from "./library/store.js";
import { registerRoutes, type RouteOptions } from "./routes.js";
import { registerSafetyRoutes, rollbackInfo } from "./safety.js";
import { renderScad, type NodeRenderResult } from "./scad.js";
import { isCrossSiteWrite, PERMISSIONS_POLICY, serverCsp } from "./security.js";
import { dataDir, readSettings, SettingsDamagedError } from "./settings.js";
import { Updater, versionInfo } from "./system/update.js";

export interface AppOptions extends RouteOptions {
  webDist?: string;
  logLevel?: string;
  /** SQLite file for the library; ":memory:" in tests. Defaults to partailor.db in the data directory. */
  dbFile?: string;
  /** In-app updates; tests pass one with a fake Docker. */
  updater?: Updater;
}

export async function buildApp(opts: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: opts.logLevel ?? "info" } });
  // Validation problems become 400s; everything else stays a 500 without details.
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof InputError) return reply.code(400).send({ error: "invalid", message: err.message });
    if (err instanceof ConflictError) return reply.code(409).send({ error: "changed_elsewhere", message: err.message });
    if (err instanceof SettingsDamagedError) return reply.code(503).send({ error: "settings_damaged" });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: "bad_request", message: (err as Error).message });
    req.log.error(err);
    return reply.code(500).send({ error: "internal" });
  });
  // Home Assistant's Ingress passes a request without content on as a stream of unknown length, without a type. Fastify
  // answers that with 415, so an empty one is let through here; anything with content still needs a known type.
  app.addContentTypeParser("*", { parseAs: "string" }, (_req, body, done) => {
    if (body.length === 0) done(null, undefined);
    else done(Object.assign(new Error("Unsupported Media Type"), { statusCode: 415 }), undefined);
  });
  // The app may only be framed by itself (Home Assistant shows it through Ingress, on its own origin).
  app.addHook("onSend", async (req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "SAMEORIGIN");
    reply.header("Content-Security-Policy", serverCsp(req.url));
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Permissions-Policy", PERMISSIONS_POLICY);
  });
  // Changing requests only from Partailor's own pages (see security.ts).
  app.addHook("onRequest", async (req, reply) => {
    if (isCrossSiteWrite({ method: req.method, headers: req.headers, viaIngress: viaIngress(req.socket.remoteAddress) })) {
      return reply.code(403).send({ error: "cross_site_request" });
    }
  });
  await registerAuth(app);

  app.get("/api/health", async () => ({ ok: true, name: "partailor", ...versionInfo() }));

  const updater = opts.updater ?? new Updater();
  void updater.warmUp();
  const store = new Store(opts.dbFile ?? libraryFile());
  app.addHook("onClose", async () => store.close());
  app.get<{ Querystring: { refresh?: string } }>("/api/system", async (req) => {
    const update = await updater.status(req.query.refresh === "1");
    const rollback = rollbackInfo(store, update);
    return { ...versionInfo(), update, ...(rollback ? { rollback } : {}) };
  });
  // The update gives control over Docker on the host, so it is only offered with a password set.
  app.post("/api/system/update", async (_req, reply) => {
    if (!readSettings().passwordHash) return reply.code(409).send({ error: "password_required" });
    try {
      await updater.update();
    } catch (e) {
      return reply.code(500).send({ error: "update_failed", message: (e as Error).message });
    }
    return reply.code(202).send({ ok: true });
  });
  // Renders a small part with the fit library and BOSL2: checks OpenSCAD, libraries and the preview in one go.
  // Reachable without a login, so requests at the same time share one render.
  let selftest: Promise<NodeRenderResult> | undefined;
  app.get("/api/selftest", async (_req, reply) => {
    const code = 'include <partailor.scad>\ninclude <BOSL2/std.scad>\ndifference() { cuboid([20, 20, 6], rounding = 1, edges = "Z", anchor = BOTTOM); fit_hole(8, 6); }';
    selftest ??= renderScad(code, toProfileScad(defaultProfile("PLA"))).finally(() => (selftest = undefined));
    const r = await selftest;
    const preview = r.ok && r.positions && r.bbox ? renderPreview(r.positions, r.bbox, 64).length : 0;
    return reply.code(r.ok ? 200 : 500).send({ ok: r.ok && preview > 0, renderMs: r.ms, size: r.bbox?.size, errors: r.errors, previewBytes: preview });
  });
  await registerLibraryRoutes(app, store);
  await registerSafetyRoutes(app, store, updater);
  await registerRoutes(app, store, opts);
  await registerAmsRoutes(app, { ownMaterials: () => store.listMaterials() });
  await registerCardRoutes(app, store, await registerPrintAskRoutes(app, store));
  await registerMcpRoutes(app, store);

  const webDist = opts.webDist;
  if (webDist && fs.existsSync(path.join(webDist, "index.html"))) {
    await app.register(fastifyStatic, {
      root: webDist,
      // The build puts .br and .gz next to large files (scripts/compress.mjs); others are sent as they are.
      preCompressed: true,
      // Hashed assets can be cached forever; index.html must stay fresh.
      setHeaders: (res, file) => {
        if (file.includes(`${path.sep}assets${path.sep}`)) res.header("Cache-Control", "public, max-age=31536000, immutable");
        else res.header("Cache-Control", "no-cache");
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.code(404).send({ error: "Not found" });
      return reply.sendFile("index.html");
    });
  } else if (webDist) {
    app.log.warn(`Web build not found at ${webDist}; run "npm run build" (API only).`);
  }
  return app;
}
