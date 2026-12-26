import type { RoundHole } from "@partailor/core";
import { useEffect, useState } from "react";

/** The last model looked through: adding or removing a feature leaves the imported mesh as it is. */
let last: { mesh: string; holes: RoundHole[] } | undefined;

/** The round holes of an adapted STL's mesh block; undefined while looking, or without a mesh. */
export function useHoles(mesh: string | undefined): RoundHole[] | undefined {
  const [found, setFound] = useState(last);
  useEffect(() => {
    if (mesh === undefined || last?.mesh === mesh) {
      setFound(last);
      return;
    }
    const worker = new Worker(new URL("./holes.worker.ts", import.meta.url), { type: "module" });
    const done = (holes: RoundHole[]) => {
      last = { mesh, holes };
      setFound(last);
      worker.terminate();
    };
    worker.onmessage = (e: MessageEvent<RoundHole[]>) => done(e.data);
    // Without them, features can still be put on the surface.
    worker.onerror = () => done([]);
    worker.postMessage({ mesh });
    return () => worker.terminate();
  }, [mesh]);
  return found && found.mesh === mesh ? found.holes : undefined;
}
