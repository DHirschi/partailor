import { describe, expect, it } from "vitest";
import { versionChanges } from "./changes";

const code = `pipe_d = 20; // [4:0.1:80]
pipe_fit = "slide"; // [loose:Loose, slide:Slides]
// @i18n de
//   pipe_d => Rohrdurchmesser
//   Slides => Gleitend
//   Loose => Locker
`;

describe("versionChanges", () => {
  it("lists changed values with translated names and labels", () => {
    const r = versionChanges({ code, values: {} }, { code, values: { pipe_d: 24.2, pipe_fit: "loose" } }, "de");
    expect(r.changes).toEqual([
      { label: "Rohrdurchmesser", from: "20", to: "24,2" },
      { label: "Pipe fit", from: "Gleitend", to: "Locker" },
    ]);
    expect(r.codeChanged).toBe(false);
  });
  it("notices code changes", () => {
    const r = versionChanges({ code, values: {} }, { code: code + "cube(1);\n", values: {} }, "en");
    expect(r).toEqual({ changes: [], codeChanged: true });
  });
});
