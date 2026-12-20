import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/updater.ts", "src/cli.ts", "src/scad-worker.ts"],
  format: ["esm"],
  target: "node22",
  outDir: "dist",
  clean: true,
  // node:sqlite only exists with the prefix; tsup would otherwise strip it.
  removeNodeProtocol: false,
});
