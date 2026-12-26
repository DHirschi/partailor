/// <reference lib="webworker" />
/** Looks for the round holes of an imported model off the UI thread: a large one takes seconds on a phone. */
import { findRoundHoles, stlPartMesh } from "@partailor/core";

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (e: MessageEvent<{ mesh: string }>) => {
  // The wall's triangles are not needed here, and there can be many.
  self.postMessage(findRoundHoles(stlPartMesh(e.data)).map((h) => ({ ...h, triangles: [] })));
};
