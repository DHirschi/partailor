/**
 * The web app's HTTP library client against the real routes: together they must behave like
 * any other LibraryStore.
 */
import { libraryContract } from "@partailor/core/library-contract";
import type { FastifyInstance } from "fastify";
import { afterAll, vi } from "vitest";
import { serverLibrary } from "../../web/src/library/api.js";
import { buildApp } from "../src/app.js";

const apps: FastifyInstance[] = [];
afterAll(async () => {
  vi.unstubAllGlobals();
  await Promise.all(apps.map((a) => a.close()));
});

libraryContract("HTTP client + server routes", async () => {
  const app = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
  apps.push(app);
  // Each store gets its own server; route this store's requests to it.
  const fetchToApp = async (url: string, init?: RequestInit) => {
    const res = await app.inject({
      method: (init?.method ?? "GET") as "GET",
      url: url.startsWith("/") ? url : `/${url}`,
      ...(init?.body ? { payload: init.body as string, headers: init.headers as Record<string, string> } : {}),
    });
    return new Response(res.statusCode === 204 ? null : res.rawPayload, { status: res.statusCode, headers: res.headers as Record<string, string> });
  };
  return new Proxy(serverLibrary, {
    get: (target, key) => {
      const value = target[key as keyof typeof target];
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        vi.stubGlobal("fetch", fetchToApp);
        return (value as (...a: unknown[]) => unknown)(...args);
      };
    },
  });
});
