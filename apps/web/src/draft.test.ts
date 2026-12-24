import { defaultProfile } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { loadDraft, saveDraft, type Draft } from "./draft";

function fakeStore(limit = Infinity): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error("quota");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  } as unknown as Storage;
}
const hook: Draft = { code: "depth = 25;", values: { depth: 33 }, openPart: { id: "a", name: "Hook", n: 1, saved: "x" } };
const clip: Draft = { code: "d = 6;", values: {}, openPart: null };

describe("draft", () => {
  it("brings back code, values and open part after a reload", () => {
    const stores = [fakeStore(), fakeStore()];
    saveDraft(hook, stores);
    expect(loadDraft(stores)).toEqual(hook);
  });

  it("keeps the drafts of two tabs apart; a new tab gets the last one, complete", () => {
    const shared = fakeStore();
    const [a, b] = [fakeStore(), fakeStore()];
    saveDraft(hook, [a, shared]);
    saveDraft(clip, [b, shared]);
    expect(loadDraft([a, shared])).toEqual(hook);
    expect(loadDraft([fakeStore(), shared])).toEqual(clip);
  });

  it("reads drafts from before values were kept", () => {
    const old = fakeStore();
    old.setItem("partailor.code.v2", "a = 1;");
    old.setItem("partailor.part", JSON.stringify(hook.openPart));
    expect(loadDraft([undefined, old])).toEqual({ code: "a = 1;", values: {}, openPart: hook.openPart });
    expect(loadDraft([undefined, fakeStore()])).toBeUndefined();
  });

  it("leaves no mixed draft when the storage is full", () => {
    const small = fakeStore(200);
    saveDraft(hook, [small]);
    saveDraft({ ...clip, code: "x".repeat(300) }, [small]);
    expect(loadDraft([small])).toBeUndefined();
  });
});

it("drops a broken profile from the draft instead of failing on it", () => {
  const store = fakeStore();
  const openPart = { id: "a", name: "Hook", n: 1, saved: "x" };
  saveDraft({ ...hook, openPart: { ...openPart, madeWith: { id: "x" } as never, asMade: true } }, [store]);
  expect(loadDraft([store])!.openPart).toEqual(openPart);
  const madeWith = defaultProfile("PLA");
  saveDraft({ ...hook, openPart: { ...openPart, madeWith, asMade: true } }, [store]);
  expect(loadDraft([store])!.openPart).toEqual({ ...openPart, madeWith, asMade: true });
});
