import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CHANGES, shownItems } from "../changes";
import i18n from "../i18n";
import { ARTICLES, articlesOf, findArticle, GROUPS, type Edition } from "./articles";
import { FIGURES, parseArticle, plainText, searchArticles } from "./parse";
import { articleTexts, RAW } from "./texts";

// i18n sets the language of the page.
vi.hoisted(() => void Object.assign(globalThis, { document: { documentElement: {} } }));

const LANGS = ["en", "de"] as const;
const EDITIONS: Edition[] = ["server", "online"];
const cases = EDITIONS.flatMap((edition) => LANGS.flatMap((lang) => articlesOf(edition).map((a) => ({ a, id: a.id, lang, edition, text: articleTexts(lang, edition)[a.id]! }))));
const source = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? source(path.join(dir, e.name)) : /(?<!\.test)\.tsx?$/.test(e.name) ? [fs.readFileSync(path.join(dir, e.name), "utf8")] : []));
const CODE = source(path.join(import.meta.dirname, "..")).join("\n");

const TEMPLATE_DIR = path.join(import.meta.dirname, "../../../../packages/scad-lib/templates");
const TEMPLATE_CODE = fs.readdirSync(TEMPLATE_DIR).map((f) => fs.readFileSync(path.join(TEMPLATE_DIR, f), "utf8")).join("\n");

/** All texts of the interface in one language, with {{…}} as they are. */
const strings = (o: unknown): string[] => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(strings) : []);

describe("help articles", () => {
  it("has a text for every article in both languages, and no others", () => {
    expect(Object.keys(RAW).sort()).toEqual(ARTICLES.flatMap((a) => LANGS.map((l) => `${a.id}.${l}`)).sort());
    expect(new Set(ARTICLES.map((a) => a.id)).size).toBe(ARTICLES.length);
    for (const g of GROUPS) expect(ARTICLES.some((a) => a.group === g)).toBe(true);
  });

  it.each(cases)("$id ($lang, $edition) is short and complete", ({ text }) => {
    expect(text.title).not.toBe("");
    expect(text.parts[0]?.type).toBe("text");
    expect(text.parts.filter((p) => p.type === "tip")).toHaveLength(1);
    const all = plainText(text);
    expect(all).not.toMatch(/\[(server|online)\]/);
    expect(all.split(/\s+/).length).toBeLessThanOrEqual(170);
    for (const p of text.parts) if (p.type === "figure") expect(FIGURES).toContain(p.name);
  });

  it("says the same in both languages: as many steps and pictures", () => {
    const shape = (id: string, lang: "en" | "de", edition: Edition) => articleTexts(lang, edition)[id]!.parts.map((p) => (p.type === "text" ? (p.text.match(/^(\d+\.|-) /gm) ?? []).join("") : p.type === "figure" ? p.name : p.type));
    for (const e of EDITIONS) for (const a of articlesOf(e)) expect(shape(a.id, "de", e), a.id).toEqual(shape(a.id, "en", e));
  });

  // Bold words name buttons and headings: when one is renamed, its article has to follow. Words before a colon are leads.
  it.each(cases)("$id ($lang, $edition) names things as the app does", ({ text, lang }) => {
    const known = strings(i18n.getResourceBundle(lang, "translation")).join("\n");
    const names = text.parts.flatMap((p) => (p.type === "figure" ? [] : [...p.text.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]!))).filter((n) => !n.endsWith(":"));
    for (const n of names) expect(known.includes(n) || TEMPLATE_CODE.includes(n) || CODE.includes(`>${n}<`) || /^Partailor (Server|Online)$/.test(n), n).toBe(true);
  });

  it("links to articles and places that exist", () => {
    for (const e of EDITIONS)
      for (const a of articlesOf(e)) {
        expect(a.see).not.toContain(a.id);
        expect(a.see.filter((id) => findArticle(id, e)).length, a.id).toBeGreaterThan(0);
      }
    for (const a of ARTICLES) {
      for (const id of a.see) expect(ARTICLES.some((x) => x.id === id), id).toBe(true);
      const [kind, what] = (a.show ?? "").split(":");
      if (kind === "at") expect(CODE).toContain(`data-testid="${what}"`);
      if (kind === "settings") expect(CODE).toContain(`id="settings-${what}"`);
    }
    const links = [...CODE.matchAll(/<HelpLink id="([^"]+)"/g)].map((m) => m[1]!);
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const id of links) for (const e of EDITIONS) expect(findArticle(id, e), id).toBeDefined();
  });

  it("“Read more” in What's new leads to an article, the same in both languages", () => {
    for (const c of CHANGES) {
      const ids = (items: typeof c.en) => items.map((x) => (typeof x === "string" ? undefined : x.article));
      expect(ids(c.de)).toEqual(ids(c.en));
      for (const id of ids(c.en)) if (id) expect(ARTICLES.some((a) => a.id === id), id).toBe(true);
    }
    const items = ["a", { text: "b", article: "assistants" }];
    expect(shownItems(items, "server").map((x) => x.text)).toEqual(["a", "b"]);
    expect(shownItems(items, "online").map((x) => x.text)).toEqual(["a"]);
  });
});

describe("help search", () => {
  const find = (q: string, lang: "en" | "de" = "de", edition: Edition = "server") => searchArticles(q, articlesOf(edition), articleTexts(lang, edition), lang).map((a) => a.id);

  it("finds articles by title, search word and text, the title first", () => {
    expect(find("kalibrieren")[0]).toBe("calibrate");
    expect(find("backup")).toContain("backup");
    expect(find("Knopfzelle")).toContain("stock");
    expect(find("overhang", "en")).toContain("check");
    expect(find("KUGELLAGER magnete")[0]).toBe("stock");
  });

  it("needs every word, ignores capitals and dots, and shows all without a query", () => {
    expect(find("magnet xyzzy")).toEqual([]);
    expect(find("uberhang")).toContain("check");
    expect(find("  ")).toHaveLength(articlesOf("server").length);
  });

  it("leaves out articles of the other edition", () => {
    expect(find("mcp", "en", "server")).toContain("assistants");
    expect(find("mcp", "en", "online")).toEqual([]);
  });
});

describe("article files", () => {
  it("keep lines of their edition and split off drawings and the tip", () => {
    const raw = "# T\nA\n![C](fits)\n[server]- s\n[online]- o\n\n**Tip:** x\n";
    expect(parseArticle(raw, "online")).toEqual({ title: "T", parts: [{ type: "text", text: "A" }, { type: "figure", name: "fits", caption: "C" }, { type: "text", text: "- o" }, { type: "tip", text: "**Tip:** x" }] });
  });
});
