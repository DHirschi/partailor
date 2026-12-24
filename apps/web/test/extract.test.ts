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

  const FULL = "// Partailor template: spacer, e.g. for a shelf\ninclude <partailor.scad>\nd = 10; // [3:40]\ncylinder(d = d, h = 5);";

  it("accepts fences that do not stand on their own line", () => {
    const code = FULL + "\n";
    expect(extractScad(`Hier: \`\`\`openscad\n${FULL}\n\`\`\`\nFertig.`).code).toBe(code);
    expect(extractScad(`\`\`\`openscad\n${FULL}\`\`\`\nFertig.`)).toEqual({ code, text: "Fertig." });
    expect(extractScad(`\`\`\`openscad\n${FULL}\n\`\`\` Fertig.`).code).toBe(code);
  });

  it("does not take a snippet for the whole part", () => {
    expect(extractScad(`Ganz:\n\`\`\`openscad\n${FULL}\n\`\`\`\nNur diese Zeile:\n\`\`\`openscad\nd = 30;\n\`\`\``).code).toBe(FULL + "\n");
  });

  it("accepts other fences, extra info and a missing end", () => {
    expect(extractScad(`Hier:\n\`\`\`openscad\n${FULL}\n`)).toEqual({ code: FULL + "\n", text: "Hier:" });
    expect(extractScad(`~~~openscad\n${FULL}\n~~~\nFertig.`)).toEqual({ code: FULL + "\n", text: "Fertig." });
    expect(extractScad(`\`\`\`openscad title="a.scad"\r\n${FULL}\r\n\`\`\`\r\nFertig.`).text).toBe("Fertig.");
    expect(extractScad(`openscad\n${FULL}`).code).toBe(FULL + "\n");
  });
});
