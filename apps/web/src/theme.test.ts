import { describe, expect, it } from "vitest";
import { readThemeSetting, resolveTheme } from "./theme";

const store = (entries: Record<string, string>) =>
  ({ getItem: (k: string) => entries[k] ?? null, setItem() {}, removeItem() {} }) as unknown as Storage;

describe("theme", () => {
  it("follows the device for System", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("keeps a fixed choice whatever the device says", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("reads System when nothing or something unknown is stored", () => {
    expect(readThemeSetting(store({}))).toBe("system");
    expect(readThemeSetting(store({ "partailor.theme": "sepia" }))).toBe("system");
    expect(readThemeSetting(store({ "partailor.theme": "dark" }))).toBe("dark");
  });
});
