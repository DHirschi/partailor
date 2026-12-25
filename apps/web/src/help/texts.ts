/** All article texts in both languages, as one chunk of their own that loads when the help opens. */
import { articlesOf, THIS_EDITION, type Edition } from "./articles";
import { parseArticle, type ArticleText } from "./parse";

const files = import.meta.glob<string>("./articles/*.md", { query: "?raw", import: "default", eager: true });

export const RAW: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace(/^.*\/|\.md$/g, ""), text]));

export const articleTexts = (lang: "en" | "de", edition: Edition = THIS_EDITION): Record<string, ArticleText> =>
  Object.fromEntries(articlesOf(edition).map((a) => [a.id, parseArticle(RAW[`${a.id}.${lang}`] ?? "", edition)]));
