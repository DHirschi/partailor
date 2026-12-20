import { describe, expect, it } from "vitest";
import { bambuObjectSettings, DEFAULT_PRINT, parsePrintSettings, printLine, setPrintSettings } from "../src/print.js";

describe("print settings", () => {
  it("reads the @print line and keeps defaults for the rest", () => {
    const { settings, found } = parsePrintSettings("include <partailor.scad>\n// @print layer=0.16 walls=4 infill=35% support=tree\ncube(1);");
    expect(found).toBe(true);
    expect(settings).toEqual({ ...DEFAULT_PRINT, layer: 0.16, walls: 4, infill: 35, support: "tree" });
  });

  it("ignores nonsense and snaps the layer height", () => {
    const { settings } = parsePrintSettings("// @print layer=0.19 walls=99 infill=-5 pattern=stars brim=outer");
    expect(settings).toMatchObject({ layer: 0.2, walls: 10, infill: 0, pattern: "gyroid", brim: "outer" });
    expect(parsePrintSettings("cube(1);")).toEqual({ settings: DEFAULT_PRINT, found: false });
  });

  it("writes the line in place or after the includes", () => {
    const s = { ...DEFAULT_PRINT, walls: 5 };
    expect(setPrintSettings("include <partailor.scad>\ninclude <BOSL2/std.scad>\ncube(1);", s)).toBe(
      `include <partailor.scad>\ninclude <BOSL2/std.scad>\n${printLine(s)}\ncube(1);`,
    );
    const once = setPrintSettings("// @print walls=2\ncube(1);", s);
    expect(once).toBe(`${printLine(s)}\ncube(1);`);
    expect(parsePrintSettings(once).settings).toEqual(s);
  });

  it("maps to Bambu Studio keys", () => {
    expect(bambuObjectSettings(DEFAULT_PRINT)).toEqual({
      xy_hole_compensation: "0",
      layer_height: "0.2",
      wall_loops: "3",
      sparse_infill_density: "20%",
      sparse_infill_pattern: "gyroid",
      enable_support: "0",
      brim_type: "auto_brim",
    });
    expect(bambuObjectSettings({ ...DEFAULT_PRINT, support: "normal", brim: "off" })).toMatchObject({ enable_support: "1", support_type: "normal(auto)", brim_type: "no_brim" });
  });
});
