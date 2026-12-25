import { describe, expect, it } from "vitest";
import { currentValues, MAX_QR, readShareHash, sharedPart, shareUrl } from "./link";

const tpl = `pipe_d = 20; // [4:0.1:80]\nfit = "slide"; // [loose, slide]\ncube(pipe_d);\n`;
const loc = { origin: "https://example.org", pathname: "/partailor/" };

describe("share links", () => {
  it("shares a template by id with only the changed values", () => {
    const part = sharedPart(tpl, { pipe_d: 24.2, fit: "slide" }, [{ id: "pipeClamp", code: tpl }]);
    expect(part).toEqual({ template: "pipeClamp", values: { pipe_d: 24.2 } });
    const url = shareUrl(loc, part);
    expect(url.startsWith("https://example.org/partailor/#p=")).toBe(true);
    expect(url.length).toBeLessThan(MAX_QR);
    expect(readShareHash(new URL(url).hash)).toEqual(part);
  });
  it("shares other code with its name", () => {
    const code = tpl + "// my change\n";
    const part = sharedPart(code, {}, [{ id: "pipeClamp", code: tpl }], "Halter für ü");
    expect(part.code).toBe(code);
    expect(readShareHash(new URL(shareUrl(loc, part)).hash)).toEqual({ code, name: "Halter für ü", values: {} });
  });
  it("ignores broken or foreign hashes", () => {
    expect(readShareHash("#p=garbage")).toBeUndefined();
    expect(readShareHash("#other")).toBeUndefined();
  });

  it("points to the public site when a base is given", () => {
    const part = { template: "pipeClamp", values: { d: 22 } };
    const url = shareUrl({ origin: "http://192.168.1.5:8080", pathname: "/", search: "" }, part, "https://partailor.example.workers.dev");
    expect(url.startsWith("https://partailor.example.workers.dev/#p=")).toBe(true);
    expect(readShareHash(new URL(url).hash)).toEqual(part);
  });
});

describe("links from before a template changed", () => {
  it("keep a magnet's own size", () => {
    expect(currentValues("magnetHolder", { magnet_d: 12, count: 3 })).toEqual({ magnet: "custom", custom_d: 12, count: 3 });
    expect(currentValues("magnetHolder", { magnet_h: 5 })).toEqual({ magnet: "custom", custom_h: 5 });
  });
  it("leaves everything else alone", () => {
    expect(currentValues("magnetHolder", { count: 3 })).toEqual({ count: 3 });
    expect(currentValues("magnetHolder", { magnet: "magnet8x3" })).toEqual({ magnet: "magnet8x3" });
    expect(currentValues("pipeClamp", { magnet_d: 12 })).toEqual({ magnet_d: 12 });
  });
});
