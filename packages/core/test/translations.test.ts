import { describe, expect, it } from "vitest";
import { parseTranslations } from "../src/translations.js";

const src = `include <partailor.scad>
// Rod diameter (mm)
rod_d = 12; // [3:0.1:40]
cube(rod_d);

// @i18n de
//   rod_d => Stangen-Ø
//   Rod diameter (mm; 0 = none) => Durchmesser der Stange (mm; 0 = keine)
// @i18n fr
//   rod_d => Diamètre
`;

describe("parseTranslations", () => {
  it("reads the block for the language, including region variants", () => {
    expect(parseTranslations(src, "de-CH")).toEqual({
      rod_d: "Stangen-Ø",
      "Rod diameter (mm; 0 = none)": "Durchmesser der Stange (mm; 0 = keine)",
    });
    expect(parseTranslations(src, "fr")).toEqual({ rod_d: "Diamètre" });
  });
  it("returns nothing for a missing language", () => {
    expect(parseTranslations(src, "en")).toEqual({});
  });
  it("ends the block at the first other line", () => {
    const t = parseTranslations("// @i18n de\n//   a => b\n\n//   c => d\n", "de");
    expect(t).toEqual({ a: "b" });
  });
});
