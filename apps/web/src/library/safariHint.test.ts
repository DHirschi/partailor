import { describe, expect, it } from "vitest";
import { AGAIN_DAYS, dismissSafariHint, dismissedAt, moveAsked, moveOfferDue, noteMoveAsked, safariHintDue } from "./safariHint";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("Safari 7-day hint", () => {
  it("shows only in an iPhone or iPad tab once a part is saved", () => {
    expect(safariHintDue({ iosTab: true, hasParts: true })).toBe(true);
    expect(safariHintDue({ iosTab: true, hasParts: false })).toBe(false);
    expect(safariHintDue({ iosTab: false, hasParts: true })).toBe(false);
  });

  it("comes back 30 days after 'Got it'", () => {
    const s = memory();
    expect(dismissedAt(s)).toBeUndefined();
    dismissSafariHint(s, 1000);
    const at = dismissedAt(s);
    expect(at).toBe(1000);
    const day = 24 * 60 * 60 * 1000;
    expect(safariHintDue({ iosTab: true, hasParts: true, dismissedAt: at!, now: 1000 + (AGAIN_DAYS - 1) * day })).toBe(false);
    expect(safariHintDue({ iosTab: true, hasParts: true, dismissedAt: at!, now: 1000 + AGAIN_DAYS * day })).toBe(true);
  });

  it("offers the move once in an empty Home Screen app", () => {
    const s = memory();
    expect(moveOfferDue({ iosApp: true, hasParts: false, asked: moveAsked(s) })).toBe(true);
    expect(moveOfferDue({ iosApp: true, hasParts: true, asked: false })).toBe(false);
    expect(moveOfferDue({ iosApp: false, hasParts: false, asked: false })).toBe(false);
    noteMoveAsked(s);
    expect(moveOfferDue({ iosApp: true, hasParts: false, asked: moveAsked(s) })).toBe(false);
  });
});
