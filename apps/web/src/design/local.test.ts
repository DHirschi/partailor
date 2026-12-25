import { afterEach, describe, expect, it, vi } from "vitest";
import { aiView, localDeleteKey, localSaveConfig, localSaveKey, localSaveOpenAI, LocalSettingsError, onlineBaseUrl, readAi } from "./local";

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const KEY = "sk-ant-api03-" + "k".repeat(40);

describe("Partailor Online AI settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts without AI and never shows the key", () => {
    const store = memoryStore();
    expect(aiView(readAi(store))).toMatchObject({ apiKeyConfigured: false, apiKeySource: null, model: "claude-opus-5-6", effort: "high", previews: true });
    expect(() => localSaveKey("nope", store)).toThrow(LocalSettingsError);
    const view = localSaveKey(` ${KEY} `, store);
    expect(view).toMatchObject({ apiKeyConfigured: true, apiKeySource: "browser", provider: "anthropic" });
    expect(JSON.stringify(view)).not.toContain(KEY);
    expect(readAi(store).anthropicKey).toBe(KEY);
    expect(localDeleteKey(store)).toMatchObject({ apiKeyConfigured: false });
  });

  it("stores model, effort and the previews switch, ignoring unknown values", () => {
    const store = memoryStore();
    localSaveConfig({ model: "claude-sonnet-5-6", effort: "low", previews: false }, store);
    expect(localSaveConfig({ model: "gpt-9", effort: "max" }, store)).toMatchObject({ model: "claude-sonnet-5-6", effort: "low", previews: false });
    // OpenAI cannot be chosen before it is set up
    expect(localSaveConfig({ provider: "openai" }, store).provider).toBe("anthropic");
  });

  it("moves a stored model to the current one of its family", () => {
    const store = memoryStore();
    expect(aiView({ ...readAi(store), model: "claude-sonnet-5-5" as never }).model).toBe("claude-sonnet-5-6");
    expect(aiView({ ...readAi(store), model: "claude-opus-5-5" as never }).model).toBe("claude-opus-5-6");
  });

  it("allows only services that accept calls from a web page", () => {
    expect(onlineBaseUrl("https://api.openai.com/v1/")).toBe("https://api.openai.com/v1");
    expect(onlineBaseUrl("https://openrouter.ai/api/v1")).toBe("https://openrouter.ai/api/v1");
    expect(onlineBaseUrl("http://localhost:11434/v1")).toBeUndefined();
    expect(onlineBaseUrl("https://evil.example/v1")).toBeUndefined();
  });

  it("checks an OpenAI connection before storing it", async () => {
    const store = memoryStore();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "gpt-5" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(localSaveOpenAI({ baseUrl: "https://mistral.example/v1", apiKey: "x", model: "m", vision: true }, store)).rejects.toThrow("invalid_base_url");
    const view = await localSaveOpenAI({ baseUrl: "https://api.openai.com/v1", apiKey: "sk-openai", model: "gpt-5", vision: false }, store);
    expect(view).toMatchObject({ apiKeyConfigured: true, provider: "openai", openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-5", vision: false, hasKey: true } });
    expect(JSON.stringify(view)).not.toContain("sk-openai");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/models");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-openai");
  });
});
