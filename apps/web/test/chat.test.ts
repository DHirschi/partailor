import { describe, expect, it } from "vitest";
import { applyEvent, EMPTY_CHAT, loadChat, saveChat, withoutImages, type ChatState } from "../src/design/chat";

describe("chat state", () => {
  it("marks the conversation as having a part once code arrives", () => {
    const asking: ChatState = {
      ...EMPTY_CHAT,
      hasPart: false,
      job: { id: "j", seen: 0 },
      entries: [{ role: "user", text: "Halter" }, { role: "assistant", text: "", renders: [], pending: true }],
    };
    const replied = applyEvent(asking, {
      type: "done",
      history: [{}, {}],
      reply: "Wie dick ist der Sensor?",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.01 },
      renders: 0,
      model: "claude-sonnet-5-5",
    });
    expect(replied.hasPart).toBe(false);
    expect(applyEvent({ ...replied, job: { id: "k", seen: 0 } }, { type: "code", code: "cube(1);" }).hasPart).toBe(true);
  });
});

describe("errors", () => {
  it("keeps the API's detail with the error", () => {
    const c = { ...EMPTY_CHAT, entries: [{ role: "user" as const, text: "x" }, { role: "assistant" as const, text: "", renders: [], pending: true }] };
    const next = applyEvent(c, { type: "error", code: "overloaded", message: "Overloaded" });
    expect(next.entries[1]).toMatchObject({ error: "overloaded", errorDetail: "Overloaded", pending: false });
  });
});

describe("saving the chat", () => {
  function memory(limit = Infinity) {
    const m = new Map<string, string>();
    const store = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (v.length > limit) throw new DOMException("full", "QuotaExceededError");
        m.set(k, v);
      },
      removeItem: (k: string) => void m.delete(k),
    } as Storage;
    return { m, store };
  }
  const photo = "x".repeat(5000);
  const chat: ChatState = {
    history: [
      { role: "user", content: [{ type: "image", source: { type: "base64", data: photo } }, { type: "text", text: "a hook" }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: [{ type: "image", source: { data: photo } }] }] },
    ],
    entries: [{ role: "user", text: "a hook", photos: [photo] }],
    totalCostUsd: 0,
  };

  it("keeps everything when it fits", () => {
    const { store } = memory();
    saveChat(chat, [store]);
    expect(loadChat([store])).toEqual(chat);
  });

  it("leaves out photos and previews when the quota is hit, and never throws", () => {
    const { store } = memory(3000);
    expect(() => saveChat(chat, [store])).not.toThrow();
    const saved = loadChat([store]);
    expect(JSON.stringify(saved)).not.toContain(photo);
    expect(saved.entries[0]).toEqual({ role: "user", text: "a hook" });
    expect(JSON.stringify(saved.history)).toContain("a hook");
    expect(() => saveChat(chat, [memory(10).store])).not.toThrow();
  });

  it("keeps each tab's own conversation, and a new tab starts from the last one", () => {
    const shared = memory().store;
    const [a, b] = [memory().store, memory().store];
    const other: ChatState = { ...chat, totalCostUsd: 1 };
    saveChat(chat, [a, shared]);
    saveChat(other, [b, shared]);
    expect(loadChat([a, shared])).toEqual(chat);
    expect(loadChat([memory().store, shared])).toEqual(other);
  });

  it("strips nested image blocks only", () => {
    expect(withoutImages([{ content: [{ type: "image" }, { type: "text", text: "t" }] }])).toEqual([
      { content: [{ type: "text", text: "(image left out to save space)" }, { type: "text", text: "t" }] },
    ]);
    expect(withoutImages(undefined)).toEqual([]);
  });
});

describe("model names", () => {
  it("reads like a product name", async () => {
    const { modelName } = await import("../src/components/ChatEntries");
    expect(modelName("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(modelName("claude-opus-5")).toBe("Opus 5");
    expect(modelName("other")).toBe("other");
  });
});
