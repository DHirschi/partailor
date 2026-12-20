/**
 * Starts the real server with a scripted fake model, for browser tests without
 * an API key: run with `npx tsx test/e2e-server.ts`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { buildApp } from "../src/app.js";
import { fakeModel, message, renderCall, text } from "./fake-model.js";

const BRACKET = `include <partailor.scad>

/* [Rod] */
// Measured rod diameter (mm)
rod_d = 24.2; // [5:0.1:60]
// How the rod sits in the clamp
rod_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]

/* [Bracket] */
// Bracket thickness (mm)
thickness = 18; // [8:1:40]
// Wall around the rod (mm)
wall = 4; // [2:0.2:8]

/* [Hidden] */
$fn = 96;
hole_d = fit_hole_d(rod_d, rod_fit);
plate_w = hole_d + 2 * wall + 30;

difference() {
  union() {
    translate([-plate_w / 2, 0, 0]) cube([plate_w, 5, thickness]);
    translate([0, 5 + hole_d / 2, 0]) cylinder(d = hole_d + 2 * wall, h = thickness);
  }
  translate([0, 5 + hole_d / 2, 0]) fit_hole(rod_d, thickness, rod_fit);
  // open the front so the rod clicks in
  translate([-hole_d * 0.35, 5 + hole_d * 0.75, -1]) cube([hole_d * 0.7, hole_d, thickness + 2]);
  // screws go through the 5 mm back plate into the wall (y = 0); heads sink in from the front
  for (x = [-1, 1]) translate([x * (plate_w / 2 - 7), 0, thickness / 2]) rotate([-90, 0, 0]) screw_hole("wood4", 5, head = "countersunk");
}`;

const { factory: instant } = fakeModel([
  message([text("Ich entwerfe einen Klemmhalter."), renderCall(BRACKET.replace("cube([plate_w, 5, thickness]);", "cube([plate_w, 5, thickness]"))], "tool_use"),
  message([renderCall(BRACKET)], "tool_use"),
  message([text("## Fertig: Klemmhalter\n\nFür den **24,2-mm-Stiel** mit *Gleitpassung*:\n\n- Dicke `thickness` = 18 mm\n- zwei Senkkopflöcher für 4-mm-Holzschrauben\n  - Abstand 46 mm\n\n1. Mit der Rückplatte aufs Bett legen\n2. Drucken und **Passung prüfen**")]),
]);

// Fresh data directory (settings, library) unless one is given.
process.env.PARTAILOR_DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), "p2f-e2e-"));
console.log(`data: ${process.env.PARTAILOR_DATA_DIR}`);

// E2E_DELAY_MS slows every model call down (to test reloads and cancelling mid-turn); aborting rejects it.
const delay = Number(process.env.E2E_DELAY_MS ?? 0);
// E2E_FAIL_FIRST=1 makes the first model call fail like an overloaded API (to test error display and retry).
let failNext = process.env.E2E_FAIL_FIRST === "1";
const factory: typeof instant = (params, signal) => {
  if (failNext) {
    failNext = false;
    const err = Anthropic.APIError.generate(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, undefined, new Headers());
    return { on: () => {}, finalMessage: () => Promise.reject(err) } as unknown as ReturnType<typeof instant>;
  }
  const last = params.messages[params.messages.length - 1];
  if (Array.isArray(last?.content)) {
    const images = last.content.filter((b) => b.type === "image").length;
    if (images) console.log(`e2e: request with ${images} image(s)`);
  }
  const inner = instant(params, signal);
  return {
    on: (event, cb) => inner.on(event, cb),
    finalMessage: () =>
      new Promise((resolve, reject) => {
        // Answer as the requested model, like the API does.
        const timer = setTimeout(() => inner.finalMessage().then((m) => resolve({ ...m, model: params.model }), reject), delay);
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      }),
  };
};

const here = path.dirname(fileURLToPath(import.meta.url));
const app = await buildApp({ webDist: path.resolve(here, "../../web/dist"), logLevel: "warn", streamFactory: () => factory });
await app.listen({ port: 8080, host: "127.0.0.1" });
