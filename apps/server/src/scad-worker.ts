/** Worker thread for one OpenSCAD render (see renderScad in scad.ts). */
import { parentPort, workerData } from "node:worker_threads";
import { renderInThread, type RenderJob } from "./scad.js";

const result = await renderInThread(workerData as RenderJob);
parentPort!.postMessage(result, result.positions ? [result.positions.buffer as ArrayBuffer] : []);
