import { describe, expect, it } from "vitest";
import { issueUrl } from "./report";
import { CHANGES, markChangesSeen, unseenChanges } from "./changes";

describe("problem report link", () => {
  it("opens a new issue with version and device", () => {
    const url = new URL(issueUrl({ commit: "69626e2d267a3e06", built: "2026-12-13T10:00:00Z", userAgent: "TestAgent/1.0", source: "https://github.com/dhirschi/partailor/" }));
    expect(url.origin + url.pathname).toBe("https://github.com/dhirschi/partailor/issues/new");
    const body = url.searchParams.get("body")!;
    expect(body).toContain("Version: 69626e2 · 2026-12-13");
    expect(body).toContain("Device: TestAgent/1.0");
    expect(body).toContain("Edition: Partailor Server");
  });
});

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

describe("what's new", () => {
  const list = [
    { id: "2026-12-20", en: ["c"], de: ["c"] },
    { id: "2026-12-13", en: ["b"], de: ["b"] },
    { id: "2026-12-01", en: ["a"], de: ["a"] },
  ];

  it("shows nothing on the first visit, then only what is newer than seen", () => {
    const s = memory();
    expect(unseenChanges(s, list.slice(1))).toEqual([]);
    expect(unseenChanges(s, list).map((c) => c.id)).toEqual(["2026-12-20"]);
    markChangesSeen(s, list);
    expect(unseenChanges(s, list)).toEqual([]);
  });

  it("keeps the real list newest first, with both languages", () => {
    for (let i = 1; i < CHANGES.length; i++) expect(CHANGES[i - 1]!.id > CHANGES[i]!.id).toBe(true);
    for (const c of CHANGES) {
      expect(c.id).toMatch(/^\d{4}-\d{2}-\d{2}(-\d+)?$/);
      expect(c.de.length).toBe(c.en.length);
    }
  });
});
