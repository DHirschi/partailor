/** Reads an article file and searches the articles. */
import type { Article, Edition } from "./articles";

export const FIGURES = ["fits", "plate", "overhang"] as const;
export type FigureName = (typeof FIGURES)[number];
export type ArticlePart = { type: "text"; text: string } | { type: "tip"; text: string } | { type: "figure"; name: FigureName; caption: string };

export interface ArticleText {
  title: string;
  parts: ArticlePart[];
}

/**
 * "# Title", then Markdown (the subset of design/markdown.ts). A line starting with [server] or [online] is only for
 * that edition, "**Tip:**" starts the tip, and ![caption](name) is one of the drawings.
 */
export function parseArticle(raw: string, edition: Edition): ArticleText {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line) => {
      const m = /^\[(server|online)\]\s*(.*)$/.exec(line);
      return !m ? [line] : m[1] === edition ? [m[2]!] : [];
    });
  const title = /^#\s+(.*)$/.exec(lines[0] ?? "")?.[1]?.trim() ?? "";
  const parts: ArticlePart[] = [];
  let text: string[] = [];
  const flush = () => {
    const joined = text.join("\n").trim();
    if (joined) parts.push({ type: "text", text: joined });
    text = [];
  };
  for (const line of lines.slice(1)) {
    const figure = /^!\[(.*)\]\((\w+)\)$/.exec(line);
    if (figure) {
      flush();
      parts.push({ type: "figure", name: figure[2] as FigureName, caption: figure[1]! });
    } else if (/^\*\*(Tip|Tipp):\*\*/.test(line)) {
      flush();
      parts.push({ type: "tip", text: line });
    } else text.push(line);
  }
  flush();
  return { title, parts };
}

export const plainText = (a: ArticleText) => a.parts.map((p) => (p.type === "figure" ? p.caption : p.text)).join("\n").replace(/[*`]/g, "");

/** Lower case and without accents, so "Höhe" is found as "hohe" too. */
const fold = (s: string) => s.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}/gu, "");

/** Articles that contain every word of the query; matches in the title first, then in the search words, then the text. */
export function searchArticles(query: string, articles: readonly Article[], texts: Readonly<Record<string, ArticleText>>, lang: "en" | "de"): Article[] {
  const words = fold(query).split(/[\s,.;:?!„“”"]+/).filter(Boolean);
  if (words.length === 0) return [...articles];
  return articles
    .map((article) => {
      const text = texts[article.id];
      const fields = text ? [fold(text.title), fold(article.find[lang]), fold(plainText(text))] : [];
      const scores = words.map((w) => {
        const i = fields.findIndex((f) => f.includes(w));
        return i < 0 ? 0 : 3 - i;
      });
      return { article, score: scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.article);
}
