/**
 * The small Markdown subset Claude uses in chat replies, parsed into blocks and
 * inline spans (no HTML, so nothing from a reply is ever injected as markup):
 * paragraphs, headings, bullet and numbered lists (two levels), code blocks,
 * **bold**, *italic*, `code`, and [links](…) shown as their text.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string };

export interface ListItem {
  children: Inline[];
  level: 0 | 1;
}

export type Block =
  | { type: "p"; children: Inline[] }
  | { type: "h"; level: 1 | 2 | 3; children: Inline[] }
  | { type: "ul" | "ol"; items: ListItem[]; start: number }
  | { type: "pre"; text: string };

const BULLET = /^(\s*)[-*•]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", children: parseInline(para.join("\n")) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim().startsWith("```")) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trim().startsWith("```"); i++) body.push(lines[i]!);
      blocks.push({ type: "pre", text: body.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ type: "h", level: Math.min(3, h[1]!.length) as 1 | 2 | 3, children: parseInline(h[2]!.trim()) });
      continue;
    }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBERED.exec(line);
    if (b || n) {
      flush();
      const kind = b ? "ul" : "ol";
      const indent = (b ? b[1] : n![1])!.length;
      const item: ListItem = { children: parseInline((b ? b[2] : n![3])!), level: indent >= 2 ? 1 : 0 };
      const last = blocks.at(-1);
      // Sub-items (indented) join the list above whatever their marker.
      if (last && (last.type === kind || (item.level === 1 && (last.type === "ul" || last.type === "ol")))) {
        (last as Extract<Block, { type: "ul" | "ol" }>).items.push(item);
      } else {
        blocks.push({ type: kind, items: [item], start: n ? Number(n[2]) : 1 });
      }
      continue;
    }
    // A plain line right after a list item continues that item.
    const last = blocks.at(-1);
    if (!para.length && last && (last.type === "ul" || last.type === "ol") && /^\s+\S/.test(line)) {
      const it = last.items.at(-1)!;
      it.children = [...it.children, { type: "text", text: " " }, ...parseInline(line.trim())];
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const push = (node: Inline) => {
    if (text) out.push({ type: "text", text });
    text = "";
    out.push(node);
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^`([^`\n]+)`/.exec(rest))) {
      push({ type: "code", text: m[1]! });
    } else if ((m = /^\*\*(?=\S)([\s\S]*?\S)\*\*/.exec(rest)) || (m = /^__(?=\S)([\s\S]*?\S)__/.exec(rest))) {
      push({ type: "strong", children: parseInline(m[1]!) });
    } else if ((m = /^\*(?=[^\s*])([^*\n]*?[^\s*])\*/.exec(rest)) || (/^_/.test(rest) && !/\w$/.test(src.slice(0, i)) && (m = /^_(?=\S)([^_\n]*?\S)_(?!\w)/.exec(rest)))) {
      push({ type: "em", children: parseInline(m[1]!) });
    } else if ((m = /^\[([^\]\n]+)\]\([^)\s]+\)/.exec(rest))) {
      text += m[1];
    } else {
      text += src[i];
      i++;
      continue;
    }
    i += m[0].length;
  }
  if (text) out.push({ type: "text", text });
  return out;
}
