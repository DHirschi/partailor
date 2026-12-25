/** What the code editor knows about OpenSCAD code: names to suggest, where the cursor is, blocks to fold. */
import { scadDefinitions, scadIncludes } from "@partailor/core";

export interface ScadSymbol {
  kind: "module" | "function" | "variable";
  name: string;
  /** As written in the definition. */
  params?: string;
  /** Defined in the part itself, not in a library. */
  own?: boolean;
}

interface Token {
  kind: "comment" | "string" | "file" | "number" | "word" | "sign";
  text: string;
  from: number;
  /** A comment, string or file name that the code ends in. */
  open: boolean;
}

/** Words that take parentheses but are no call with named parameters. */
const NO_CALL = new Set(["if", "for", "intersection_for", "let", "each", "assert", "echo", "module", "function"]);

function* tokens(code: string): Generator<Token> {
  const token = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\]|\\[\s\S])*(?:"|$)|(?:\d|\.\d)[\w.]*|[A-Za-z_$][\w$]*|\S/g;
  let file = false;
  for (let m = token.exec(code); m; m = token.exec(code)) {
    let text = m[0];
    const from = m.index;
    if (file && text === "<") {
      text = /^<[^>\n]*>?/.exec(code.slice(from, from + 500))![0];
      token.lastIndex = from + text.length;
      const open = from + text.length === code.length && !text.endsWith(">");
      yield { kind: "file", text, from, open };
      file = false;
      continue;
    }
    const end = from + text.length === code.length;
    if (text.startsWith("//")) yield { kind: "comment", text, from, open: end };
    else if (text.startsWith("/*")) yield { kind: "comment", text, from, open: end && !/^\/\*[\s\S]*\*\/$/.test(text) };
    else if (text[0] === '"') yield { kind: "string", text, from, open: end && !/^"(?:[^"\\]|\\[\s\S])*"$/.test(text) };
    else {
      const kind = /^\.?\d/.test(text) ? "number" : /^[A-Za-z_$]/.test(text) ? "word" : "sign";
      file = text === "include" || text === "use";
      yield { kind, text, from, open: false };
    }
  }
}

export interface Context {
  /** The part of the name before the cursor. */
  word: string;
  /** The word is a file in include <…> or use <…>. */
  file?: true;
  /** The call the cursor is in the parentheses of. */
  call?: {
    name: string;
    /** Parameters given by name already. */
    used: string[];
    /** At the start of an argument, where a parameter's name can stand. */
    start: boolean;
  };
}

interface Open {
  sign: string;
  name?: string | undefined;
  used: string[];
  /** Tokens since the last comma. */
  since: number;
}

/** Where the cursor is, or undefined where nothing is to be suggested. `after` is the code behind it. */
export function contextAt(before: string, after = ""): Context | undefined {
  const all = [...tokens(before)];
  const last = all.at(-1);
  const atEnd = last && last.from + last.text.length === before.length;
  if (last?.open) return last.kind === "file" ? { word: last.text.slice(1), file: true } : undefined;
  if (atEnd && last.kind === "number") return undefined;
  const typing = atEnd && last.kind === "word";
  const word = typing ? last.text : "";
  if (typing) all.pop();
  const code = all.filter((t) => t.kind !== "comment");
  const previous = code.at(-1);
  if (previous && (previous.text === "module" || previous.text === "function")) return undefined;
  if (previous?.text === "." && previous.from + 1 === before.length - word.length) return undefined;

  const open: Open[] = [];
  let defining = false;
  code.forEach((t, i) => {
    if (t.kind === "sign" && "([{".includes(t.text)) {
      const top = open.at(-1);
      if (top) top.since++;
      const callee = t.text === "(" && code[i - 1]?.kind === "word" ? code[i - 1]!.text : undefined;
      const defined = callee !== undefined && ["module", "function"].includes(code[i - 2]?.text ?? "");
      open.push({ sign: defined ? "define" : t.text, name: callee && !NO_CALL.has(callee) ? callee : undefined, used: [], since: 0 });
    } else if (t.kind === "sign" && ")]}".includes(t.text)) open.pop();
    else {
      const top = open.at(-1);
      if (!top) return;
      if (t.text === ",") top.since = 0;
      else {
        if (t.text === "=" && top.since === 1 && code[i - 1]!.kind === "word" && code[i + 1]?.text !== "=") top.used.push(code[i - 1]!.text);
        top.since++;
      }
    }
  });
  const top = open.at(-1);
  // Parameters are being named here; their default values can be anything.
  defining = top?.sign === "define" && top.since === 0;
  if (defining) return undefined;
  if (top?.sign !== "(" || !top.name) return { word };
  return { word, call: { name: top.name, used: [...top.used, ...namedAfter(after)], start: top.since === 0 } };
}

/** Parameters given by name behind the cursor, up to the end of the call. */
function namedAfter(code: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let word = "";
  for (const t of tokens(code.slice(0, 2000))) {
    if (t.kind === "sign" && "([{".includes(t.text)) depth++;
    else if (t.kind === "sign" && ")]};".includes(t.text) && depth-- === 0) break;
    else if (t.text === "=" && word && depth === 0) out.push(word);
    word = t.kind === "word" ? t.text : "";
  }
  return out;
}

/** Names and default values in the parentheses of a definition. */
export function paramNames(params: string): { name: string; value?: string }[] {
  const out: { name: string; value?: string }[] = [];
  let depth = 0;
  let from = 0;
  const add = (to: number) => {
    const m = /^\s*([A-Za-z_$][\w$]*)\s*(?:=([\s\S]*))?$/.exec(params.slice(from, to));
    if (m) out.push({ name: m[1]!, ...(m[2] === undefined ? {} : { value: m[2].trim() }) });
    from = to + 1;
  };
  for (const t of tokens(params)) {
    if (t.kind !== "sign") continue;
    if ("([{".includes(t.text)) depth++;
    else if (")]}".includes(t.text)) depth--;
    else if (t.text === "," && depth === 0) add(t.from);
  }
  add(params.length);
  return out;
}

/** Names that get a value in a statement of their own. */
export function variables(code: string): string[] {
  const list = [...tokens(code)].filter((t) => t.kind !== "comment");
  const starts = (t: Token | undefined) => !t || t.kind === "file" || (t.kind === "sign" && ";{}".includes(t.text));
  return [...new Set(list.filter((t, i) => t.kind === "word" && starts(list[i - 1]) && list[i + 1]?.text === "=" && list[i + 2]?.text !== "=").map((t) => t.text))];
}

/** Looks up a file by its path beside partailor.scad. */
export type LoadFile = (path: string) => Promise<string | undefined>;

/** Definitions and includes of files, kept while their text is the same. */
const parsed = new Map<string, { text: string; symbols: ScadSymbol[]; includes: ReturnType<typeof scadIncludes> }>();
function parse(path: string, text: string) {
  let p = parsed.get(path);
  if (p?.text !== text) {
    p = { text, symbols: scadDefinitions(text).filter((d) => !d.name.startsWith("_")), includes: scadIncludes(text) };
    parsed.set(path, p);
  }
  return p!;
}

/** Everything code can name: its own definitions first, then those of the files it includes; each name once. */
export async function visibleSymbols(code: string, load: LoadFile): Promise<ScadSymbol[]> {
  const own: ScadSymbol[] = [...scadDefinitions(code).map((d) => ({ ...d, own: true })), ...variables(code).map((name) => ({ kind: "variable" as const, name, own: true }))];
  const out = new Map<string, ScadSymbol>();
  const add = (list: ScadSymbol[]) => list.forEach((s) => out.has(s.name) || out.set(s.name, s));
  add(own);
  const seen = new Set<string>();
  const visit = async (includes: ReturnType<typeof scadIncludes>, folder: string, used: boolean) => {
    for (const { use, path } of includes) {
      if (use && used) continue; // what a used file uses stays inside it
      let at = folder + path;
      let text = seen.has(at) ? undefined : await load(at);
      if (text === undefined && folder && !seen.has(at)) text = await load((at = path));
      if (text === undefined || seen.has(at)) continue;
      seen.add(at);
      const file = parse(at, text);
      add(file.symbols);
      await visit(file.includes, at.slice(0, at.lastIndexOf("/") + 1), used || use);
    }
  };
  await visit(scadIncludes(code), "", false);
  return [...out.values()];
}

export interface Fold {
  /** Line the arrow stands at, from 1. */
  line: number;
  from: number;
  to: number;
}

/** Fewer comment lines in a row than this are not worth folding. */
const MIN_COMMENT_LINES = 3;

/** Blocks over several lines: brackets, long comments, runs of comment lines. At most one per line, the outermost. */
export function foldRanges(code: string): Fold[] {
  const starts = [0];
  for (let i = code.indexOf("\n"); i >= 0; i = code.indexOf("\n", i + 1)) starts.push(i + 1);
  let current = 0;
  const lineAt = (pos: number) => {
    while (current + 1 < starts.length && starts[current + 1]! <= pos) current++;
    while (starts[current]! > pos) current--;
    return current + 1;
  };
  const folds = new Map<number, Fold>();
  const add = (line: number, from: number, to: number) => {
    const known = folds.get(line);
    if (!known || to > known.to) folds.set(line, { line, from, to });
  };
  const open: { line: number; at: number }[] = [];
  let run: { first: number; last: number; from: number; to: number } | undefined;
  const endRun = () => {
    if (run && run.last - run.first + 1 >= MIN_COMMENT_LINES) add(run.first, run.from, run.to);
    run = undefined;
  };
  for (const t of tokens(code)) {
    const line = lineAt(t.from);
    const end = t.from + t.text.length;
    if (t.kind === "comment" && t.text.startsWith("//")) {
      const alone = !code.slice(starts[line - 1], t.from).trim();
      if (alone && run?.last === line - 1) Object.assign(run, { last: line, to: end });
      else {
        endRun();
        if (alone) run = { first: line, last: line, from: end, to: end };
      }
      continue;
    }
    if (t.kind === "comment" && !t.open && t.text.includes("\n")) {
      const lineEnd = code.indexOf("\n", t.from);
      add(line, lineEnd, end - 2);
    }
    if (t.kind !== "sign") continue;
    if ("([{".includes(t.text)) open.push({ line, at: end });
    else if (")]}".includes(t.text)) {
      const o = open.pop();
      if (o && o.line < line) add(o.line, o.at, t.from);
    }
  }
  endRun();
  return [...folds.values()].sort((a, b) => a.line - b.line);
}
