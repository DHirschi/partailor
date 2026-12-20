import { describe, expect, it } from "vitest";
import { extractScad } from "../src/design/chat";

describe("extractScad", () => {
  it("takes the openscad block and keeps the text around it", () => {
    const r = extractScad("Hier ist der Halter:\n\n```openscad\ninclude <partailor.scad>\ncube(10);\n```\n\nPrüf den Durchmesser.");
    expect(r.code).toBe("include <partailor.scad>\ncube(10);\n");
    expect(r.text).toBe("Hier ist der Halter:\n\nPrüf den Durchmesser.");
  });

  it("prefers the last scad block over other code", () => {
    const r = extractScad("```bash\nls\n```\n```scad\ncube(1);\n```\n```openscad\ncube(2);\n```");
    expect(r.code).toBe("cube(2);\n");
  });

  it("accepts an unlabelled block that looks like OpenSCAD", () => {
    expect(extractScad("x\n```\ndifference() { cube(3); }\n```").code).toBe("difference() { cube(3); }\n");
    expect(extractScad("x\n```\nnpm install\n```").code).toBeUndefined();
  });

  it("accepts OpenSCAD in a block other chats mislabel", () => {
    expect(extractScad("Hier:\n```c\ninclude <partailor.scad>\ncube(4);\n```").code).toBe("include <partailor.scad>\ncube(4);\n");
    expect(extractScad("```bash\nnpm install\n```").code).toBeUndefined();
  });

  it("treats a bare code paste as code and a question as text", () => {
    expect(extractScad("include <partailor.scad>\nrod_d = 12; // [3:40]\ncube(rod_d);").code).toContain("rod_d = 12;");
    const q = extractScad("Wie dick ist das Glas? Miss es bitte mit dem Messschieber an der Oberkante.");
    expect(q.code).toBeUndefined();
    expect(q.text).toContain("Glas");
  });
});
