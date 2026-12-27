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

// As process 1 of a container nothing stops the server unless it does so itself: Docker would wait ten seconds and
// then kill it. Requests get a moment to finish, then the database is closed.
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    if (stopping) process.exit(1); // asked twice
    stopping = true;
    setTimeout(() => app.server.closeAllConnections(), 1500).unref();
    setTimeout(() => process.exit(1), 5000).unref();
    void app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
