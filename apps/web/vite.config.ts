import react from "@vitejs/plugin-react";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { collectLicenses, writeLicenses } from "./build/licenses";
import { analyticsToken, beaconTag, headersFile, pageTitle, previewTags, ROBOTS_TXT, securityTxt, siteUrl } from "./build/online";

/** "Partailor Server" or "Partailor Online" in the page title, the home-screen name and the web app manifest. */
const APP_NAME = `Partailor ${process.env.VITE_STATIC === "true" ? "Online" : "Server"}`;
function edition(): Plugin {
  let outDir = "dist";
  return {
    name: "partailor-edition",
    configResolved: (c) => void (outDir = path.resolve(c.root, c.build.outDir)),
    transformIndexHtml: (html) => {
      const boot = JSON.stringify({ static: STATIC_BUILD, source: SOURCE_URL, commit: BUILD_INFO.commit, built: BUILD_INFO.built }).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
      const named = html.replace("<title>Partailor</title>", `<title>${pageTitle(APP_NAME, STATIC_BUILD)}</title>\n    <meta name="partailor-boot" content="${boot}" />\n${previewTags(APP_NAME, STATIC_BUILD ? SITE_URL : undefined)}`).replace('name="apple-mobile-web-app-title" content="Partailor"', `name="apple-mobile-web-app-title" content="${APP_NAME}"`);
      return ANALYTICS_TOKEN ? named.replace("</body>", `  ${beaconTag(ANALYTICS_TOKEN)}\n  </body>`) : named;
    },
    closeBundle() {
      const file = path.join(outDir, "manifest.webmanifest");
      if (!fs.existsSync(file)) return;
      const m = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(file, JSON.stringify({ ...m, name: APP_NAME, short_name: APP_NAME }, null, 2) + "\n");
      // What was built, so a published site can be traced to its commit and checked (scripts/check-online.mjs).
      const info = { app: APP_NAME, commit: process.env.PARTAILOR_COMMIT || process.env.GITHUB_SHA || null, built: new Date().toISOString(), legalMissing: missingLegal, analytics: !!ANALYTICS_TOKEN };
      fs.writeFileSync(path.join(outDir, "build.json"), JSON.stringify(info, null, 2) + "\n");
      // Security headers for the static host (Cloudflare reads _headers); the server edition sets none of these.
      if (STATIC_BUILD) {
        fs.writeFileSync(path.join(outDir, "_headers"), headersFile(!!ANALYTICS_TOKEN));
        fs.mkdirSync(path.join(outDir, ".well-known"), { recursive: true });
        fs.writeFileSync(path.join(outDir, ".well-known", "security.txt"), securityTxt(SOURCE_URL, SITE_URL));
        fs.writeFileSync(path.join(outDir, "robots.txt"), ROBOTS_TXT);
      }
    },
  };
}

/**
 * openscad-wasm-prebuilt carries its WebAssembly as one 11 MB base64 string inside the JS, decoded and compiled
 * again for every render. This takes it out as a real .wasm file (about a quarter smaller over the wire, compiled
 * while it downloads, cached on its own) and compiles it once per worker.
 */
function openscadWasm(): Plugin {
  const start = "function wasm(imports) {\n  return _loadWasmModule(0, null, '";
  const end = "', imports);\n}";
  let root = process.cwd();
  return {
    name: "partailor-openscad-wasm",
    apply: "build",
    configResolved: (c) => void (root = c.root),
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("openscad-wasm-prebuilt/dist/openscad.js")) return null;
      const i = code.indexOf(start);
      const j = i < 0 ? -1 : code.indexOf(end, i + start.length);
      if (i < 0 || j < 0) throw new Error("openscad-wasm-prebuilt changed: embedded wasm not found, update the partailor-openscad-wasm plugin");
      const dir = path.join(root, "node_modules", ".cache", "partailor");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, "openscad.wasm");
      fs.writeFileSync(file, Buffer.from(code.slice(i + start.length, j), "base64"));
      const replacement = `let __wasmModule;
function wasm() {
  // Compiled once per worker; streaming where the server sends application/wasm.
  return (__wasmModule ??= WebAssembly.compileStreaming(fetch(__openscadWasmUrl)).catch(() =>
    fetch(__openscadWasmUrl).then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b))));
}`;
      return { code: `import __openscadWasmUrl from ${JSON.stringify(file.replace(/\\/g, "/") + "?url")};\n` + code.slice(0, i) + replacement + code.slice(j + end.length), map: null };
    },
  };
}

/**
 * Partailor Online only: writes sw.js with every built file, so the app works offline. The server edition has
 * none: it needs its server anyway, and its update button must always get the new page.
 */
function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "partailor-service-worker",
    apply: "build",
    configResolved: (c) => void (outDir = path.resolve(c.root, c.build.outDir)),
    closeBundle() {
      if (process.env.VITE_STATIC !== "true") return;
      const files: string[] = [];
      // _headers is read by the host, og.png by link previews and robots.txt, security.txt by crawlers, never by the page.
      const walk = (dir: string) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full);
          else files.push(path.relative(outDir, full).split(path.sep).join("/"));
        }
      };
      walk(outDir);
      const cached = files.filter((f) => !["sw.js", "build.json", "index.html", "_headers", "og.png", "robots.txt", ".well-known/security.txt"].includes(f)).sort();
      const hash = crypto.createHash("sha256");
      for (const f of cached) hash.update(f).update(fs.readFileSync(path.join(outDir, f)));
      hash.update(fs.readFileSync(path.join(outDir, "index.html")));
      const sw = fs
        .readFileSync(path.join(import.meta.dirname, "sw", "sw.js"), "utf8")
        .replace('"__VERSION__"', JSON.stringify(hash.digest("hex").slice(0, 12)))
        .replace("__FILES__", JSON.stringify(cached));
      fs.writeFileSync(path.join(outDir, "sw.js"), sw);
    },
  };
}

const STATIC_BUILD = process.env.VITE_STATIC === "true";
/** Cloudflare Web Analytics for the public Partailor Online; off unless the site token is set. */
const ANALYTICS_TOKEN = STATIC_BUILD ? analyticsToken(process.env.VITE_CF_ANALYTICS_TOKEN) : undefined;

// The browser-only build is meant for the public web: warn when the operator details for the legal pages are missing.
const LEGAL = ["VITE_LEGAL_NAME", "VITE_LEGAL_ADDRESS", "VITE_LEGAL_EMAIL", "VITE_LEGAL_HOST"];
const missingLegal = process.env.VITE_STATIC === "true" ? LEGAL.filter((k) => !process.env[k]?.trim()) : [];
if (missingLegal.length) console.warn(`\n⚠ Legal notice and privacy policy show placeholders; set ${missingLegal.join(", ")} before publishing.\n`);

/** Address of the published Partailor Online (repository variable ONLINE_URL), for link previews. */
const SITE_URL = siteUrl(process.env.VITE_SITE_URL);

const SOURCE_URL = process.env.VITE_SOURCE_URL?.trim() || "https://github.com/dhirschi/partailor";

/** The OpenSCAD build shipped in the web app; its source is kept as a release (workflow openscad-source). */
const OPENSCAD_WASM_VERSION = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "..", "node_modules", "openscad-wasm-prebuilt", "package.json"), "utf8")) as { version: string }).version;

/** Bundled software that is not an npm import: BOSL2 (fetched by scripts/fetch-bosl2.mjs) and OpenSCAD itself. */
function extraNotices() {
  const bosl2 = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "public", "vendor", "bosl2.json"), "utf8")) as { version: string; license: string };
  return [
    { name: "BOSL2", version: bosl2.version, license: "BSD-2-Clause", url: "https://github.com/BelfrySCAD/BOSL2", text: bosl2.license.trim() },
    {
      name: "OpenSCAD",
      version: `(inside openscad-wasm-prebuilt ${OPENSCAD_WASM_VERSION})`,
      license: "GPL-2.0-or-later",
      url: "https://github.com/openscad/openscad",
      text:
        "OpenSCAD runs here compiled to WebAssembly by the package openscad-wasm-prebuilt, whose entry above holds the full GPL text.\n" +
        `Source code of exactly this build (OpenSCAD, the build scripts and the package): ${SOURCE_URL}/releases/tag/openscad-source-${OPENSCAD_WASM_VERSION}\n` +
        "Upstream: https://github.com/openscad/openscad and https://github.com/lorenzowritescode/openscad-wasm",
    },
  ];
}

/** Commit and time of this build, for the version shown in the app and in problem reports. */
const BUILD_INFO = { commit: process.env.PARTAILOR_COMMIT || process.env.GITHUB_SHA || "", built: new Date().toISOString() };

export default defineConfig({
  // writeLicenses before serviceWorker, so licenses.txt is cached for offline use too.
  plugins: [react(), edition(), collectLicenses(), writeLicenses(extraNotices, SOURCE_URL), serviceWorker()],
  define: { __APP_BUILD__: JSON.stringify(BUILD_INFO), __SHARE_BASE__: JSON.stringify(SITE_URL ?? "") },
  // Relative by default, so the app works in any sub-folder (e.g. behind the Home Assistant sidebar, or /online/);
  // VITE_BASE=/folder/ pins an absolute one.
  base: process.env.VITE_BASE ?? "./",
  worker: { format: "es", plugins: () => [openscadWasm(), collectLicenses()] },
  optimizeDeps: { exclude: ["openscad-wasm-prebuilt"] },
  build: { target: "es2022", chunkSizeWarningLimit: 20000 },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8080" },
  },
});
