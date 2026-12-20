import { describe, expect, it } from "vitest";
import { AFTER, noteDownload, supportDone, supportDue } from "./support";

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

const URL = "https://ko-fi.com/example";

describe("support card", () => {
  it("is due once after the tenth download and never again once closed", () => {
    const s = memory();
    for (let i = 0; i < AFTER - 1; i++) noteDownload(s);
    expect(supportDue(URL, s)).toBe(false);
    noteDownload(s);
    expect(supportDue(URL, s)).toBe(true);
    supportDone(s);
    expect(supportDue(URL, s)).toBe(false);
    for (let i = 0; i < 30; i++) noteDownload(s);
    expect(supportDue(URL, s)).toBe(false);
  });

  it("never shows without a support link", () => {
    const s = memory();
    for (let i = 0; i < 20; i++) noteDownload(s);
    expect(supportDue("", s)).toBe(false);
  });
});
