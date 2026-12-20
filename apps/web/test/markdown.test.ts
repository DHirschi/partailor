import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "../src/design/markdown";

describe("parseMarkdown", () => {
  it("parses bold, italic and code inline", () => {
    expect(parseInline("a **b** *c* `d`")).toEqual([
      { type: "text", text: "a " },
      { type: "strong", children: [{ type: "text", text: "b" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "c" }] },
      { type: "text", text: " " },
      { type: "code", text: "d" },
    ]);
  });

  it("leaves unmatched markers and snake_case alone", () => {
    expect(parseInline("**open and 2 * 3 wall_thickness")).toEqual([{ type: "text", text: "**open and 2 * 3 wall_thickness" }]);
  });

  it("builds headings, lists and paragraphs", () => {
    const blocks = parseMarkdown("## Ergebnis\n\nDer Halter:\n- **Breite** 30 mm\n  - innen 28 mm\n- Höhe 35 mm\n\n1. Drucken\n2. Testen");
    expect(blocks.map((b) => b.type)).toEqual(["h", "p", "ul", "ol"]);
    const ul = blocks[2] as Extract<(typeof blocks)[number], { type: "ul" }>;
    expect(ul.items.map((i) => i.level)).toEqual([0, 1, 0]);
  });

  it("keeps code blocks verbatim, even unterminated while streaming", () => {
    expect(parseMarkdown("```scad\ncube(**2);")).toEqual([{ type: "pre", text: "cube(**2);" }]);
  });

  it("shows links as their text", () => {
    expect(parseInline("[BOSL2](https://x.y)")).toEqual([{ type: "text", text: "BOSL2" }]);
  });
});
