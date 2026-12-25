/** The libraries the code editor looks names up in: partailor.scad, BOSL2 and the user's own. */
import partailorLib from "@partailor/scad-lib/partailor.scad?raw";
import { scadFilesFor, scadLibFiles } from "../scadLibs";
import type { Sources } from "./complete";

let bosl2: Promise<Record<string, string>> | undefined;
/** Fetched when code includes it; the renderer has the file in the browser's cache already. */
function loadBosl2(): Promise<Record<string, string>> {
  bosl2 ??= fetch(`${import.meta.env.BASE_URL}vendor/bosl2.json`).then(async (r) => {
    if (!r.ok) throw new Error(`BOSL2: HTTP ${r.status}`);
    return ((await r.json()) as { files: Record<string, string> }).files;
  });
  return bosl2.catch(() => {
    bosl2 = undefined;
    return {};
  });
}

export const editorSources: Sources = {
  async load(path) {
    if (path === "partailor.scad" || path === "print2fit.scad") return partailorLib;
    if (path.startsWith("BOSL2/")) return (await loadBosl2())[path.slice(6)];
    return (await scadFilesFor(`include <${path}>`))[path];
  },
  async files(typed) {
    const bosl = typed.startsWith("BOSL2/") ? Object.keys(await loadBosl2()).filter((f) => f.endsWith(".scad") && f !== "std.scad").map((f) => `BOSL2/${f}`) : [];
    return ["partailor.scad", ...(await scadLibFiles()), "BOSL2/std.scad", ...bosl];
  },
};
