import { describe, expect, it } from "vitest";
import { isInAppBrowser } from "./inAppBrowser";
import { ownKeys } from "./clearData";

describe("in-app browsers", () => {
  it("recognises the apps' own browsers", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_0)")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0 Mobile Safari/537.36")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 musical_ly_2024")).toBe(true);
  });

  it("leaves real browsers alone", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe(false);
    expect(isInAppBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0")).toBe(false);
  });
});

describe("own storage keys", () => {
  it("only lists this edition's entries", () => {
    const m = new Map<string, string>([["partailor.draft", "1"], ["partailor-online.draft", "2"], ["other", "3"]]);
    const store = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null } as Storage;
    // Tests run as the server edition, whose prefix is "partailor.".
    expect(ownKeys(store)).toEqual(["partailor.draft"]);
  });
});
