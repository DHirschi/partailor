import http from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

/** As Home Assistant's Ingress passes requests on: always as a stream (chunked), and no type if the browser sent none. */
describe("requests through Home Assistant's Ingress", () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
    await app.listen({ port: 0, host: "127.0.0.1" });
  });
  afterAll(() => app.close());

  const send = (method: string, path: string, body = "", type?: string) =>
    new Promise<number>((resolve, reject) => {
      const req = http.request(
        { port: (app.server.address() as AddressInfo).port, host: "127.0.0.1", path, method, headers: { "transfer-encoding": "chunked", ...(type ? { "content-type": type } : {}) } },
        (res) => res.resume().on("end", () => resolve(res.statusCode!)),
      );
      req.on("error", reject);
      req.end(body);
    });

  it("takes requests without content", async () => {
    expect(await send("POST", "/api/auth/logout")).toBe(200);
    // Reaches the route, which answers that this is not the add-on.
    expect(await send("POST", "/api/print-ask/test")).toBe(409);
    expect(await send("DELETE", "/api/parts/none")).toBe(404);
  });

  it("still refuses content of an unknown type", async () => {
    expect(await send("POST", "/api/auth/logout", "<a/>", "application/xml")).toBe(415);
    expect(await send("POST", "/api/auth/logout", "x")).toBe(415);
  });
});
