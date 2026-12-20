import { defineConfig } from "vitest/config";

// Every test renders real geometry with OpenSCAD (WASM); slow CI runners need more than the default 5 s.
export default defineConfig({ test: { testTimeout: 60_000 } });
