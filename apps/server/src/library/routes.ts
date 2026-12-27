import type { FastifyInstance, FastifyReply } from "fastify";
import { exportBackup, restoreBackup } from "./backup.js";
import { checkName, checkTags, type FitProfile, type ProbeRatingInput } from "@partailor/core";
import type { FeedbackInput, Store, VersionInput } from "./store.js";

interface PartParams {
  id: string;
}
interface VersionParams extends PartParams {
  n: string;
}

/** REST routes for profiles, printers, materials, OpenSCAD libraries, print costs, parts, versions and print feedback. */
export async function registerLibraryRoutes(app: FastifyInstance, store: Store) {
  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: "not_found" });
  const versionNo = (n: string) => (/^\d+$/.test(n) ? Number(n) : NaN);

  app.get("/api/profiles", async () => store.listProfiles());
  app.get("/api/rated-profiles", async () => store.ratedProfiles());
  app.get<{ Params: PartParams }>("/api/profiles/:id/feedback", async (req) => store.profileFeedback(req.params.id));
  app.get<{ Params: PartParams }>("/api/profiles/:id/probe-ratings", async (req) => store.probeRatings(req.params.id));
  app.post<{ Params: PartParams; Body: ProbeRatingInput }>("/api/profiles/:id/probe-ratings", async (req, reply) =>
    reply.code(201).send(store.addProbeRating(req.params.id, req.body)),
  );
  app.delete<{ Params: PartParams }>("/api/probe-ratings/:id", async (req, reply) =>
    store.deleteProbeRating(req.params.id) ? reply.code(204).send() : notFound(reply),
  );
  app.put<{ Params: PartParams; Body: unknown }>("/api/profiles/:id", async (req, reply) => {
    // `seen` beside the profile's own fields: the stored one the change was made to (null: there was none).
    const body = req.body as { id?: string; seen?: FitProfile | null } | undefined;
    if (body?.id !== req.params.id) return reply.code(400).send({ error: "id_mismatch" });
    return store.putProfile(body, body.seen);
  });
  app.delete<{ Params: PartParams }>("/api/profiles/:id", async (req, reply) =>
    store.deleteProfile(req.params.id) ? reply.code(204).send() : notFound(reply),
  );

  app.get("/api/printers", async () => store.listPrinters());
  app.put<{ Params: { name: string }; Body: unknown }>("/api/printers/:name", async (req, reply) => {
    const body = req.body as { name?: string } | undefined;
    if (body?.name !== req.params.name) return reply.code(400).send({ error: "name_mismatch" });
    return store.putPrinter(body);
  });
  app.delete<{ Params: { name: string } }>("/api/printers/:name", async (req, reply) =>
    store.deletePrinter(req.params.name) ? reply.code(204).send() : notFound(reply),
  );

  app.get("/api/materials", async () => store.listMaterials());
  app.put<{ Params: { name: string }; Body: unknown }>("/api/materials/:name", async (req, reply) => {
    const body = req.body as { name?: string } | undefined;
    if (body?.name !== req.params.name) return reply.code(400).send({ error: "name_mismatch" });
    return store.putMaterial(body);
  });
  app.delete<{ Params: { name: string } }>("/api/materials/:name", async (req, reply) =>
    store.deleteMaterial(req.params.name) ? reply.code(204).send() : notFound(reply),
  );

  app.get("/api/scad-libs", async () => store.listScadLibs());
  app.get<{ Params: { name: string } }>("/api/scad-libs/:name", async (req, reply) => store.getScadLib(req.params.name) ?? notFound(reply));
  app.get<{ Params: { name: string } }>("/api/scad-libs/:name/parts", async (req) => store.partsUsingScadLib(req.params.name));
  app.put<{ Params: { name: string }; Body: unknown }>("/api/scad-libs/:name", { bodyLimit: 24 * 1024 * 1024 }, async (req, reply) => {
    const body = req.body as { name?: string } | undefined;
    if (body?.name !== req.params.name) return reply.code(400).send({ error: "name_mismatch" });
    return store.putScadLib(body);
  });
  app.patch<{ Params: { name: string }; Body: { ai?: unknown } }>("/api/scad-libs/:name", async (req, reply) => {
    if (typeof req.body?.ai !== "boolean") return reply.code(400).send({ error: "ai required" });
    return store.setScadLibAi(req.params.name, req.body.ai) ? reply.code(204).send() : notFound(reply);
  });
  app.delete<{ Params: { name: string } }>("/api/scad-libs/:name", async (req, reply) =>
    store.deleteScadLib(req.params.name) ? reply.code(204).send() : notFound(reply),
  );

  app.get("/api/costs", async () => store.getCosts());
  app.put<{ Body: unknown }>("/api/costs", async (req) => store.putCosts(req.body));

  // Versions carry the design conversation, which can grow large.
  const big = { bodyLimit: 16 * 1024 * 1024 };

  app.get<{ Querystring: { q?: unknown } }>("/api/parts", async (req) => store.listParts(typeof req.query.q === "string" ? req.query.q : ""));
  app.post<{ Body: VersionInput & { name: string } }>("/api/parts", big, async (req, reply) => {
    const { name, ...version } = req.body ?? ({} as VersionInput & { name: string });
    const created = store.createPart(name, version);
    return reply.code(201).send(created);
  });
  app.get<{ Params: PartParams }>("/api/parts/:id", async (req, reply) => store.getPart(req.params.id) ?? notFound(reply));
  app.patch<{ Params: PartParams; Body: { name?: string; tags?: unknown } }>("/api/parts/:id", async (req, reply) => {
    const { name, tags } = req.body ?? {};
    if (name === undefined && tags === undefined) return reply.code(400).send({ error: "name or tags required" });
    // Check both first, so a bad value changes nothing.
    const clean = { name: name === undefined ? undefined : checkName(name), tags: tags === undefined ? undefined : checkTags(tags) };
    if (clean.tags !== undefined && !store.setTags(req.params.id, clean.tags)) return notFound(reply);
    if (clean.name !== undefined && !store.renamePart(req.params.id, clean.name)) return notFound(reply);
    return store.getPart(req.params.id) ?? notFound(reply);
  });
  app.delete<{ Params: PartParams }>("/api/parts/:id", async (req, reply) =>
    store.deletePart(req.params.id) ? reply.code(204).send() : notFound(reply),
  );

  app.post<{ Params: PartParams; Body: VersionInput }>("/api/parts/:id/versions", big, async (req, reply) => {
    const n = store.addVersion(req.params.id, req.body ?? ({} as VersionInput));
    return n === undefined ? notFound(reply) : reply.code(201).send({ id: req.params.id, n });
  });
  app.get<{ Params: VersionParams }>("/api/parts/:id/versions/:n", async (req, reply) =>
    store.getVersion(req.params.id, versionNo(req.params.n)) ?? notFound(reply),
  );
  app.get<{ Params: VersionParams }>("/api/parts/:id/versions/:n/thumbnail.png", async (req, reply) => {
    const png = store.thumbnail(req.params.id, versionNo(req.params.n));
    if (!png) return notFound(reply);
    return reply.header("Content-Type", "image/png").header("Cache-Control", "private, max-age=31536000, immutable").send(Buffer.from(png));
  });

  app.post<{ Params: VersionParams; Body: FeedbackInput }>("/api/parts/:id/versions/:n/feedback", async (req, reply) => {
    const fb = store.addFeedback(req.params.id, versionNo(req.params.n), req.body ?? { rating: "" });
    return fb ? reply.code(201).send(fb) : notFound(reply);
  });
  // Whole library as one file, and adding a file's contents back (nothing is overwritten).
  app.get("/api/backup", async (_req, reply) => {
    const day = new Date().toISOString().slice(0, 10);
    return reply.header("Content-Disposition", `attachment; filename="partailor-backup-${day}.json"`).send(exportBackup(store));
  });
  app.post("/api/backup", { bodyLimit: 512 * 1024 * 1024 }, async (req) => restoreBackup(store, req.body));

  app.delete<{ Params: { id: string; fid: string } }>("/api/parts/:id/feedback/:fid", async (req, reply) =>
    store.deleteFeedback(req.params.id, versionNo(req.params.fid)) ? reply.code(204).send() : notFound(reply),
  );
}
