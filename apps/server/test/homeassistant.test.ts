import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INGRESS_ADDRESS, viaIngress } from "../src/homeassistant.js";

const root = path.resolve(import.meta.dirname, "../../..");
const addon = path.join(root, "homeassistant/partailor");
const read = (file: string) => fs.readFileSync(path.join(addon, file), "utf8");
/** Top-level `key: value` of the add-on's config.yaml (no YAML library needed for these). */
const field = (key: string) => read("config.yaml").match(new RegExp(`^${key}: *"?([^"\\n]*)"?$`, "m"))?.[1];

describe("Home Assistant add-on", () => {
  it("trusts only the Ingress proxy, and only in the add-on", () => {
    const env = { PARTAILOR_HOME_ASSISTANT: "true" };
    expect(viaIngress(INGRESS_ADDRESS, env)).toBe(true);
    expect(viaIngress(`::ffff:${INGRESS_ADDRESS}`, env)).toBe(true);
    expect(viaIngress("172.30.32.20", env)).toBe(false);
    expect(viaIngress(undefined, env)).toBe(false);
    expect(viaIngress(INGRESS_ADDRESS, {})).toBe(false);
  });

  it("has a config that matches the image", () => {
    expect(field("slug")).toBe("partailor");
    expect(field("version")).toMatch(/^20\d\d\.\d{1,2}\.\d+$/);
    expect(field("image")).toBe("ghcr.io/dhirschi/partailor");
    expect(field("ingress")).toBe("true");
    const port = fs.readFileSync(path.join(root, "Dockerfile"), "utf8").match(/PORT=(\d+)/)?.[1];
    expect(field("ingress_port")).toBe(port);
    expect(read("config.yaml")).toMatch(/^environment:\n {2}PARTAILOR_HOME_ASSISTANT: "true"$/m);
  });

  it("is stopped while Home Assistant backs it up, or the copy of the running database can be broken", () => {
    expect(field("backup")).toBe("cold");
  });

  it("documents the current version and ships icon, logo and translations", () => {
    expect(read("CHANGELOG.md")).toContain(`## ${field("version")}`);
    for (const file of ["icon.png", "logo.png", "DOCS.md", "README.md", "translations/en.yaml", "translations/de.yaml"])
      expect(fs.existsSync(path.join(addon, file)), file).toBe(true);
    expect(fs.readFileSync(path.join(root, "repository.yaml"), "utf8")).toMatch(/^url: https:\/\/github\.com\/dhirschi\/partailor$/m);
  });

  it("is published under its version by the image workflow", () => {
    const workflow = fs.readFileSync(path.join(root, ".github/workflows/image.yml"), "utf8");
    expect(workflow).toContain("homeassistant/partailor/config.yaml");
    expect(workflow).toContain("value=${{ steps.addon.outputs.version }}");
  });
});
