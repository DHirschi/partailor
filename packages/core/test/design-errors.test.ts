import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { classifyError } from "../src/design/errors.js";

describe("errors of the AI provider", () => {
  it("does not show the web page of a proxy in between", async () => {
    const page = "<html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>";
    for (const body of [page, `\n<!DOCTYPE html>${page}`]) {
      const client = new Anthropic({ apiKey: "k", maxRetries: 0, fetch: async () => new Response(body, { status: 502, headers: { "content-type": "text/html" } }) });
      const e = await client.messages.create({ model: "m", max_tokens: 1, messages: [] }).catch((x: unknown) => x);
      expect(classifyError(e)).toEqual({ code: "server", detail: "HTTP 502" });
    }
  });

  it("keeps what the provider says", () => {
    expect(classifyError(Anthropic.APIError.generate(500, { error: { type: "api_error", message: "Try <b> later" } }, undefined, new Headers()))).toEqual({ code: "server", detail: "Try <b> later" });
  });
});
