import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error a plain script without types
import { compressDir } from "../../../scripts/compress.mjs";
import { buildApp } from "../src/app.js";

describe("compressed web files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "partailor-web-"));
  const script = "console.log('partailor');\n".repeat(400);
  let app: FastifyInstance;
  let made: string[];
  beforeAll(async () => {
    fs.mkdirSync(path.join(dir, "assets"));
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Partailor</title>");
    fs.writeFileSync(path.join(dir, "assets/app.js"), script);
    fs.writeFileSync(path.join(dir, "assets/engine.wasm"), Buffer.alloc(5000));
    fs.writeFileSync(path.join(dir, "assets/tiny.js"), "1;");
    made = (await compressDir(dir)) as string[];
    app = await buildApp({ logLevel: "silent", dbFile: ":memory:", webDist: dir });
  });
  afterAll(async () => {
    await app.close();
    fs.rmSync(dir, { recursive: true });
  });
  const get = (url: string, accept?: string) => app.inject({ url, headers: accept ? { "accept-encoding": accept } : {} });

  it("leaves small files alone", () => {
    expect(made.sort()).toEqual([path.join("assets", "app.js"), path.join("assets", "engine.wasm")]);
  });

  it.each([["gzip", "gzip, deflate", zlib.gunzipSync], ["br", "gzip, deflate, br", zlib.brotliDecompressSync]] as const)("sends %s, with type and caching of the file itself", async (encoding, accept, unpack) => {
    const res = await get("/assets/app.js", accept);
    expect(res.headers["content-encoding"]).toBe(encoding);
    expect(res.headers["content-type"]).toMatch(/javascript/);
    expect(res.headers["cache-control"]).toContain("immutable");
    expect(res.headers.vary).toMatch(/accept-encoding/i);
    expect(unpack(res.rawPayload).toString()).toBe(script);
    expect((await get("/assets/engine.wasm", accept)).headers["content-type"]).toBe("application/wasm");
  });

  it("sends the plain file to who asks for no compression, and for files without a copy", async () => {
    for (const res of [await get("/assets/app.js"), await get("/assets/tiny.js", "gzip, br"), await get("/", "gzip, br")]) {
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-encoding"]).toBeUndefined();
    }
    expect((await get("/assets/app.js")).body).toBe(script);
    expect((await get("/", "gzip, br")).headers["cache-control"]).toBe("no-cache");
  });
});
