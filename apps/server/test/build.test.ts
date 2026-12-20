import fs from "node:fs";
import { describe, expect, it } from "vitest";

// Guards the production bundle: node:sqlite has no unprefixed alias.
describe("production bundle", () => {
  it.skipIf(!fs.existsSync(new URL("../dist/index.js", import.meta.url)))("keeps the node: prefix for sqlite", () => {
    const js = fs.readFileSync(new URL("../dist/index.js", import.meta.url), "utf8");
    expect(js).toContain('from "node:sqlite"');
    expect(js).not.toMatch(/from "sqlite"/);
  });
});
