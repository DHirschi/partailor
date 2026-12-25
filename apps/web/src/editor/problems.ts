/** Errors and warnings of a render, with the line of the code in the editor they are about. */
import { splitMesh } from "@partailor/core";

export interface Problem {
  severity: "error" | "warning";
  text: string;
  /** Line in the editor, from 1; missing when OpenSCAD names none in the part's own code. */
  line?: number;
}

const PLACE = /\bin file (?:[^,]*\/)?input\.scad, line (\d+)/;

/** From lines of the whole code to lines in the editor, which shows an imported mesh as a single line. */
export function editorLines(code: string): (line: number) => number {
  const shown = splitMesh(code);
  // OpenSCAD counts on past the end of the file for what is never closed.
  const last = Math.max(1, shown.code.trimEnd().split("\n").length);
  if (!shown.mesh) return (line) => Math.min(Math.max(1, line), last);
  const start = code.slice(0, code.indexOf(shown.mesh)).split("\n").length;
  const extra = shown.mesh.split("\n").length - 1;
  return (line) => Math.min(Math.max(1, line <= start ? line : Math.max(start, line - extra)), last);
}

export function problemsOf(errors: readonly string[], warnings: readonly string[], code: string): Problem[] {
  const toEditor = editorLines(code);
  const read = (severity: Problem["severity"], text: string): Problem => {
    const m = PLACE.exec(text);
    if (!m) return { severity, text };
    const line = toEditor(Number(m[1]));
    return { severity, line, text: text.replace(PLACE, `in line ${line}`) };
  };
  const found = errors.map((e) => read("error", e));
  // An error inside the library is followed by where it was called from: the first call in the part's own code counts.
  found.forEach((p, i) => {
    if (p.line !== undefined || !p.text.startsWith("ERROR")) return;
    for (let k = i + 1; found[k]?.text.startsWith("TRACE"); k++) {
      if (found[k]!.line === undefined) continue;
      p.line = found[k]!.line!;
      break;
    }
  });
  return [...found, ...warnings.map((w) => read("warning", w))];
}
