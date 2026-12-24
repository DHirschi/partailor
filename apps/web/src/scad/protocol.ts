/** Messages between the UI thread and the OpenSCAD render worker. */

export interface RenderRequest {
  type: "render";
  id: number;
  code: string;
  /** OpenSCAD `-D name=value` arguments. */
  defines: string[];
  /** Library files placed in /libraries, e.g. `partailor.scad` and the active profile. */
  libraries?: Record<string, string>;
}

export interface RenderResult {
  type: "result";
  id: number;
  ok: boolean;
  /** Binary STL, present when ok. */
  stl?: Uint8Array;
  log: string[];
  echoes: string[];
  warnings: string[];
  errors: string[];
  /** Number of separate pieces that do not touch the build plate (also reported in errors). */
  floating?: number;
  ms: number;
}

export type WorkerMessage = RenderResult | { type: "started"; id: number } | { type: "ready" } | { type: "fatal"; message: string };
