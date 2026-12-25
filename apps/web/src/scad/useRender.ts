/**
 * Renders the part (or a calibration piece) in the OpenSCAD worker whenever its source changes, a little
 * debounced. A render that failed for lack of network is retried when the connection or the page comes back.
 */
import { boundingBox, LEGACY_LIBRARY, parseStl, type BoundingBox } from "@partailor/core";
import p2fLib from "@partailor/scad-lib/partailor.scad?raw";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scadFilesFor } from "../scadLibs";
import type { RenderResult } from "./protocol";
import { ScadRenderer } from "./renderer";

export interface Rendered {
  result: RenderResult;
  positions?: Float32Array;
  bbox?: BoundingBox;
  /** The code this result belongs to. */
  code?: string;
  /** What was rendered: with other code or values in the editor by now, this model is out of date. */
  source?: RenderSource;
  profileScad?: string;
}

export interface RenderSource {
  code: string;
  defines: string[];
  /** Another number when an own library the code uses changed, so it is rendered again. */
  libs?: number;
}

export type RenderStatus = "loading" | "ready" | "error" | "rendering";

/** `source` must be memoized; undefined renders nothing (e.g. a half-typed calibration size). */
export function useRender(source: RenderSource | undefined, profileScad: string) {
  const [engine, setEngine] = useState<"loading" | "ready" | "error">("loading");
  const [engineError, setEngineError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [rendered, setRendered] = useState<Rendered>();
  /** The render under way takes long, so it can be stopped. */
  const [slow, setSlow] = useState(false);
  /** The source whose render was stopped; it is not rendered again until something changes. */
  const [stopped, setStopped] = useState<RenderSource>();
  const rendererRef = useRef<ScadRenderer>(undefined);

  useEffect(() => {
    const r = new ScadRenderer();
    r.onStatus = (s, msg) => {
      setEngine(s);
      setEngineError(msg);
    };
    r.onSlow = setSlow;
    rendererRef.current = r;
    return () => r.dispose();
  }, []);

  const [retry, setRetry] = useState(0);
  const lastFailed = rendered?.result.ok === false;
  useEffect(() => {
    if (!lastFailed) return;
    const again = () => document.visibilityState === "visible" && setRetry((n) => n + 1);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [lastFailed]);

  const job = useMemo(() => source && { ...source, source, retry }, [source, retry]);
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !job) return;
    setStopped(undefined);
    let outdated = false;
    const handle = setTimeout(async () => {
      const own = await scadFilesFor(job.code);
      if (outdated) return;
      setBusy(true);
      const result = await renderer.render({
        code: job.code,
        defines: job.defines,
        libraries: { ...own, "partailor.scad": p2fLib, "partailor_profile.scad": profileScad, ...LEGACY_LIBRARY },
      });
      if (!result) return; // superseded by a newer render
      setBusy(false);
      if (result.ok && result.stl) {
        // A successful render also clears an earlier loading error (e.g. after being offline).
        setEngine("ready");
        setEngineError(undefined);
        const { positions } = parseStl(result.stl);
        setRendered({ result, positions, bbox: boundingBox(positions), code: job.code, source: job.source, profileScad });
      } else {
        // Keep showing the last good model, but surface the errors.
        setRendered((prev) => ({ ...prev, result, code: job.code, source: job.source, profileScad }));
      }
    }, 120);
    return () => {
      outdated = true;
      clearTimeout(handle);
    };
  }, [job, profileScad]);

  const latest = useRef({ rendered, source, profileScad, stopped });
  const waiting = useRef<(() => void)[]>([]);
  latest.current = { rendered, source, profileScad, stopped };
  useEffect(() => {
    for (const go of waiting.current.splice(0)) go();
  }, [rendered, source, profileScad, stopped]);
  /**
   * The model of what is in the editor right now, once it is rendered; undefined when it changed again meanwhile.
   * An export right after an edit must not pair the old shape with the new code.
   */
  const whenRendered = useCallback(async (): Promise<Rendered | undefined> => {
    const want = latest.current;
    for (;;) {
      const now = latest.current;
      if (!want.source || now.source !== want.source || now.profileScad !== want.profileScad) return undefined;
      if (now.rendered?.source === want.source && now.rendered.profileScad === want.profileScad) return now.rendered;
      if (now.stopped === want.source) return undefined;
      await new Promise<void>((go) => waiting.current.push(go));
    }
  }, []);

  const stop = useCallback(() => {
    rendererRef.current?.stop();
    setBusy(false);
    setStopped(latest.current.source);
  }, []);

  /** Renders other code once, with the current profile unless another is given, without replacing the shown model. */
  const renderOnce = useCallback(
    async (code: string, own?: { defines: string[]; profileScad: string }) => {
      const files = await scadFilesFor(code);
      const renderer = rendererRef.current;
      if (!renderer) return undefined;
      return renderer.renderAlways({
        code,
        defines: own?.defines ?? [],
        libraries: { ...files, "partailor.scad": p2fLib, "partailor_profile.scad": own?.profileScad ?? profileScad, ...LEGACY_LIBRARY },
      });
    },
    [profileScad],
  );

  /** Gives up what renderOnce is still working on. */
  const dropOnce = useCallback(() => rendererRef.current?.dropExtras(), []);

  const status: RenderStatus = engine === "error" ? "error" : busy ? "rendering" : engine;
  return { rendered, busy, status, engineError, renderOnce, dropOnce, whenRendered, slow, stopped: !!stopped && stopped === source, stop, again: () => setRetry((n) => n + 1) };
}
