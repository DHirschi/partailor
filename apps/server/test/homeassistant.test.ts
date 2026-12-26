import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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
    expect(workflow).toContain("addon-version.sh next");
    expect(workflow).toContain("value=${{ steps.addon.outputs.version }}");
    // Offered to Home Assistant only after the image is there.
    expect(workflow).toMatch(/\n {2}offer:\n {4}needs: image\n {4}if: github\.ref == 'refs\/heads\/main'\n[\s\S]*addon-version\.sh offer/);
  });

  it("offers a version from the changelog on the newest main, never an older one", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "addon-version-"));
    const env = { ...process.env, RETRY_SECONDS: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
    const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: "pipe" });
    const script = (cwd: string, ...args: string[]) => spawnSync("bash", [path.join(root, ".github/scripts/addon-version.sh"), ...args], { cwd, env, encoding: "utf8" });
    try {
      const [origin, work, other] = ["origin.git", "work", "other"].map((d) => path.join(dir, d)) as [string, string, string];
      git(dir, "init", "-q", "--bare", "-b", "main", origin);
      git(dir, "clone", "-q", origin, work);
      git(work, "checkout", "-q", "-B", "main");
      const files = path.join(work, "homeassistant/partailor");
      fs.mkdirSync(files, { recursive: true });
      fs.writeFileSync(path.join(files, "config.yaml"), 'name: Partailor\nversion: "2026.12.9"\nslug: partailor\n');
      fs.writeFileSync(path.join(files, "CHANGELOG.md"), "# Changelog\n\n## 2026.12.10\n\n- New\n\n## 2026.12.9\n");
      git(work, "add", "-A");
      git(work, "commit", "-qm", "start");
      git(work, "push", "-q", "origin", "main");
      // main moves on while the image is being built.
      git(dir, "clone", "-q", origin, other);
      fs.writeFileSync(path.join(other, "later.txt"), "later");
      git(other, "add", "-A");
      git(other, "commit", "-qm", "later");
      git(other, "push", "-q", "origin", "main");

      const config = () => git(origin, "show", "main:homeassistant/partailor/config.yaml");
      expect(script(work, "next").stdout.trim()).toBe("2026.12.10");
      expect(script(work, "offer", "2026.12.10").status).toBe(0);
      expect(config()).toBe('name: Partailor\nversion: "2026.12.10"\nslug: partailor\n');
      expect(git(origin, "ls-tree", "--name-only", "main")).toContain("later.txt");
      const commits = git(origin, "rev-list", "--count", "main");
      // The same again, or an older build that ends later, changes nothing.
      expect(script(work, "offer", "2026.12.10").status).toBe(0);
      expect(script(work, "offer", "2026.12.9").status).toBe(0);
      expect(git(origin, "rev-list", "--count", "main")).toBe(commits);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});
