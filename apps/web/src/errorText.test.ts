import i18n from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import { errorText } from "./errorText";
import { HttpError } from "./library/api";

describe("errorText", () => {
  // Without texts, `t` answers with the key.
  beforeAll(() => i18n.init({ lng: "en", resources: {} }));

  it("has words for the common cases and is never empty", () => {
    expect(errorText(new DOMException("", "QuotaExceededError"))).toBe("error.storageFull");
    expect(errorText(new TypeError("Failed to fetch"))).toBe("error.offline");
    expect(errorText(new TypeError("Load failed"))).toBe("error.offline");
    expect(errorText(new HttpError(500, "internal"))).toBe("error.server");
    expect(errorText(new Error("name must be 1–120 characters"))).toBe("name must be 1–120 characters");
    expect(errorText(new DOMException("", "AbortError"))).toBe("AbortError");
    expect(errorText(new DOMException("denied", "SecurityError"))).toBe("error.storageBlocked");
    expect(errorText(new DOMException("The database connection is closing.", "InvalidStateError"))).toBe("error.reload");
    expect(errorText(Object.assign(new Error("invalid"), { body: { message: "not a Partailor backup file" } }))).toBe("error.notBackup");
    expect(errorText(undefined)).toBe("error.unknown");
  });
});
