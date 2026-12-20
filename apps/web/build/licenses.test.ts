import path from "node:path";
import { describe, expect, it } from "vitest";
import { licensesText, packageDir, readNotice } from "./licenses";

describe("open-source licenses", () => {
  it("finds the package of a module", () => {
    expect(packageDir("/app/node_modules/three/build/three.module.js")).toBe("/app/node_modules/three");
    expect(packageDir("/app/node_modules/@react-three/fiber/dist/index.js?v=1")).toBe("/app/node_modules/@react-three/fiber");
    expect(packageDir("/app/node_modules/a/node_modules/b/x.js")).toBe("/app/node_modules/a/node_modules/b");
    expect(packageDir("/app/apps/web/src/App.tsx")).toBeUndefined();
  });

  it("reads name, licence and its text", () => {
    const n = readNotice(path.resolve(import.meta.dirname, "../../../node_modules/three"))!;
    expect(n.name).toBe("three");
    expect(n.license).toBe("MIT");
    expect(n.text).toMatch(/Permission is hereby granted/);
  });

  it("lists everything with its text", () => {
    const txt = licensesText([{ name: "b", version: "1", license: "MIT", text: "MIT text" }], [{ name: "a", version: "2", license: "BSD-2-Clause" }], "https://example.org/src");
    expect(txt).toContain("GNU Affero General Public License");
    expect(txt.indexOf("- a 2")).toBeLessThan(txt.indexOf("- b 1"));
    expect(txt).toContain("MIT text");
    expect(txt).toContain("Licensed under BSD-2-Clause.");
  });
});
