import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });

// In Docker the server is process 1, which ignores a signal it does not handle: it was killed after ten seconds.
it("stops by itself when asked to, with the database closed, even while a page still loads", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "partailor-stop-"));
  const port = await freePort();
  const server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", PARTAILOR_DATA_DIR: dir, LOG_LEVEL: "silent" },
    stdio: "ignore",
  });
  const exited = new Promise<number | null>((resolve) => server.once("exit", resolve));
  try {
    await expect.poll(() => fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
    // A request that never ends.
    const open = net.connect(port, "127.0.0.1");
    open.on("error", () => {});
    await new Promise<void>((go) => open.write("PUT /api/profiles/x HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 99\r\n\r\n{", () => go()));
    const at = Date.now();
    server.kill("SIGTERM");
    expect(await exited).toBe(0);
    expect(Date.now() - at).toBeLessThan(5000);
    // SQLite removes its log when the database is closed properly.
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("partailor.db"))).toEqual(["partailor.db"]);
  } finally {
    server.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
