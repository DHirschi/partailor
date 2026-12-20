/**
 * Partailor server: serves the web app, keeps the API key, and runs the Claude
 * design loop (rendering in Node). Profiles and the part library live in SQLite (data directory).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = await buildApp({
  webDist: process.env.PARTAILOR_WEB_DIR ?? path.resolve(here, "../../web/dist"),
  logLevel: process.env.LOG_LEVEL ?? "info",
});
await app.listen({ port: Number(process.env.PORT ?? 8080), host: process.env.HOST ?? "0.0.0.0" });
