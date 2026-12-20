import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { DesignError } from "@partailor/core/design";
import { classifyError } from "@partailor/core/design";

const api = (status: number, type: string, message: string) =>
  Anthropic.APIError.generate(status, { type: "error", error: { type, message } }, undefined, new Headers());

describe("classifyError", () => {
  it("tells the user's problems apart", () => {
    expect(classifyError(api(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."))).toEqual({
      code: "credit",
      detail: "Your credit balance is too low to access the Anthropic API.",
    });
    expect(classifyError(api(401, "authentication_error", "invalid x-api-key")).code).toBe("auth");
    expect(classifyError(api(403, "permission_error", "nope")).code).toBe("permission");
    expect(classifyError(api(429, "rate_limit_error", "slow down")).code).toBe("rate_limit");
    expect(classifyError(api(529, "overloaded_error", "Overloaded")).code).toBe("overloaded");
    expect(classifyError(api(500, "api_error", "boom")).code).toBe("server");
    expect(classifyError(api(400, "invalid_request_error", "messages: bad"))).toEqual({ code: "bad_request", detail: "messages: bad" });
    expect(classifyError(api(404, "not_found_error", "model: claude-old-1"))).toEqual({ code: "model_gone", detail: "model: claude-old-1" });
    expect(classifyError(api(400, "invalid_request_error", "The model claude-old-1 is deprecated")).code).toBe("model_gone");
    expect(classifyError(api(404, "not_found_error", "Not found")).code).toBe("api");
    expect(classifyError(new Anthropic.APIConnectionError({ message: "Connection error." })).code).toBe("connection");
    expect(classifyError(new DesignError("refusal", "no")).code).toBe("refusal");
    expect(classifyError(new TypeError("x is undefined")).code).toBe("internal");
  });
});
