/**
 * Parser for OpenSCAD customizer annotations.
 *
 * Supports the syntax of OpenSCAD's built-in Customizer:
 *
 *   /* [Box] *\/                      → group (tab); "Hidden" hides what follows
 *   // Inner width of the box         → description (comment line(s) directly above)
 *   width = 40; // [10:1:100]         → slider min:step:max (or [min:max])
 *   style = "round"; // [round, flat] → dropdown; also [10:Small, 20:Large]
 *   lid = true;                       → checkbox
 *   label = "abc"; // 12              → text, max length
 *   size = [10, 20, 5]; // [0:100]    → number vector
 *
 * Only top-level assignments of literal values before the first module or
 * function definition are parameters; everything else is ignored, which
 * matches OpenSCAD's behaviour.
 */

export type ScadValue = number | string | boolean | number[];

export interface EnumOption {
  value: number | string;
  label: string;
}

interface ParamBase {
  name: string;
  description?: string;
  group: string;
  /** 1-based source line of the assignment. */
  line: number;
  /** `// @show <expr>`: the field is only shown while the expression is true (see evalCondition). */
  showIf?: string;
  /** `// @measure <text>`: a short tip on how to measure this dimension. */
  measure?: string;
}

export interface NumberParam extends ParamBase {
  type: "number";
  default: number;
  min?: number;
  max?: number;
  step?: number;
}
export interface BooleanParam extends ParamBase {
  type: "boolean";
  default: boolean;
}
export interface StringParam extends ParamBase {
  type: "string";
  default: string;
  maxLength?: number;
}
export interface EnumParam extends ParamBase {
  type: "enum";
  default: number | string;
  options: EnumOption[];
}
export interface VectorParam extends ParamBase {
  type: "vector";
  default: number[];
  min?: number;
  max?: number;
  step?: number;
}

export type Param = NumberParam | BooleanParam | StringParam | EnumParam | VectorParam;

export const DEFAULT_GROUP = "Parameters";

const ASSIGNMENT = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(.+?)\s*;\s*(?:\/\/\s*(.*?))?\s*$/;
const GROUP = /^\/\*\s*\[([^\]]+)\]\s*\*\/\s*$/;
const DEFINITION = /^(module|function)\s/;

export function parseCustomizer(source: string): Param[] {
  const lines = source.split(/\r?\n/);
  const params: Param[] = [];
  let group = DEFAULT_GROUP;
  let pendingComment: string[] = [];
  let pendingDirectives: { showIf?: string; measure?: string } = {};
  let inBlockComment = false;
  /** Open braces: an assignment inside { } is local, and setting it from outside would do nothing. */
  let depth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").trim();

    if (inBlockComment) {
      if (line.includes("*/")) inBlockComment = false;
      continue;
    }

    const groupMatch = GROUP.exec(line);
    if (groupMatch) {
      group = groupMatch[1]!.trim();
      pendingComment = [];
      pendingDirectives = {};
      continue;
    }
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) inBlockComment = true;
      pendingComment = [];
      pendingDirectives = {};
      continue;
    }
    if (DEFINITION.test(line)) break;

    if (line.startsWith("//")) {
      const text = line.replace(/^\/\/+\s?/, "").trim();
      const directive = /^@(show|measure)\s+(.+)$/.exec(text);
      if (directive) {
        if (directive[1] === "show") pendingDirectives.showIf = directive[2]!.trim();
        else pendingDirectives.measure = directive[2]!.trim();
      } else if (!text.startsWith("@")) pendingComment.push(text);
      continue;
    }
    if (line === "") {
      pendingComment = [];
      pendingDirectives = {};
      continue;
    }

    const assignment = depth === 0 ? ASSIGNMENT.exec(line) : null;
    depth = Math.max(0, depth + braceBalance(line));
    // Names every JavaScript object already has (`constructor`, `toString`) would be found in any table of values.
    if (assignment && !(assignment[1]! in {}) && group.toLowerCase() !== "hidden") {
      const [, name, rawValue, annotation] = assignment;
      const description = pendingComment.filter(Boolean).join(" ") || undefined;
      const param = buildParam(name!, rawValue!, annotation, {
        name: name!,
        group,
        line: i + 1,
        ...(description ? { description } : {}),
        ...pendingDirectives,
      });
      if (param) params.push(param);
    }
    pendingComment = [];
    pendingDirectives = {};
  }
  return params;
}

/** Opened minus closed braces of a line, outside texts and comments. */
function braceBalance(line: string): number {
  const code = line.replace(/"(?:[^"\\]|\\.)*"/g, "").replace(/\/\*.*?\*\//g, "").replace(/\/\/.*$/, "");
  return code.split("{").length - code.split("}").length;
}

function buildParam(
  _name: string,
  rawValue: string,
  annotation: string | undefined,
  base: ParamBase,
): Param | undefined {
  const value = parseLiteral(rawValue);
  if (value === undefined) return undefined; // expressions are not parameters
  const ann = annotation?.trim() ?? "";
  const bracket = /^\[(.*)\]$/.exec(ann);

  if (typeof value === "boolean") return { ...base, type: "boolean", default: value };

  if (Array.isArray(value)) {
    const range = bracket ? parseRange(bracket[1]!) : undefined;
    return { ...base, type: "vector", default: value, ...range };
  }

  if (bracket) {
    const inner = bracket[1]!;
    const range = parseRange(inner);
    if (range && typeof value === "number") return { ...base, type: "number", default: value, ...range };
    const options = parseOptions(inner, typeof value === "number");
    if (options) return { ...base, type: "enum", default: value, options };
  }

  if (typeof value === "number") return { ...base, type: "number", default: value };

  const maxLength = /^\d+$/.test(ann) ? Number(ann) : undefined;
  return { ...base, type: "string", default: value, ...(maxLength ? { maxLength } : {}) };
}

/** `[min:max]` or `[min:step:max]` or `[max]` (single number = 0..max). */
function parseRange(inner: string): { min: number; max: number; step?: number } | undefined {
  const parts = inner.split(":").map((p) => p.trim());
  if (!parts.every(isNumeric)) return undefined;
  const n = parts.map(Number);
  if (n.length === 1) return { min: 0, max: n[0]! };
  if (n.length === 2) return { min: n[0]!, max: n[1]! };
  if (n.length === 3) return { min: n[0]!, step: n[1]!, max: n[2]! };
  return undefined;
}

function parseOptions(inner: string, numeric: boolean): EnumOption[] | undefined {
  const items = splitTopLevel(inner).map((s) => s.trim()).filter(Boolean);
  if (items.length === 0) return undefined;
  return items.map((item) => {
    const colon = item.indexOf(":");
    const rawValue = colon >= 0 ? item.slice(0, colon).trim() : item;
    const label = colon >= 0 ? item.slice(colon + 1).trim() : unquote(item);
    const value = numeric && isNumeric(rawValue) ? Number(rawValue) : unquote(rawValue);
    return { value, label };
  });
}

function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote = false;
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (ch === "," && !quote) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function unquote(s: string): string {
  const t = s.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

function isNumeric(s: string): boolean {
  return /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(s.trim());
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r" };

/** OpenSCAD's string escapes: \\n, \\t, \\r, \\x41, \\u00e4, \\U01f600; any other escaped character stands for itself. */
function unescapeScad(s: string): string {
  return s.replace(/\\(?:x([0-7][0-9a-fA-F])|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{6})|(.))/g, (all, x, u, U, c: string | undefined) => {
    if (c !== undefined) return ESCAPES[c] ?? c;
    const code = parseInt(x ?? u ?? U, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** Parses a literal number, string, boolean or flat number vector; undefined for expressions. */
export function parseLiteral(raw: string): ScadValue | undefined {
  const s = raw.trim();
  if (s === "true") return true;
  if (s === "false") return false;
  if (isNumeric(s)) return Number(s);
  const str = /^"((?:[^"\\]|\\.)*)"$/.exec(s);
  if (str) return unescapeScad(str[1]!);
  const vec = /^\[(.*)\]$/.exec(s);
  if (vec) {
    const parts = vec[1]!.split(",").map((p) => p.trim());
    if (parts.length > 0 && parts.every(isNumeric)) return parts.map(Number);
  }
  return undefined;
}

/** Serialises a value as an OpenSCAD literal, e.g. for `-D name=<literal>`. */
export function toScadLiteral(value: ScadValue): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return formatNumber(value);
  if (Array.isArray(value)) return `[${value.map(formatNumber).join(", ")}]`;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r")}"`;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`Not a finite number: ${n}`);
  // Avoid float noise like 0.30000000000000004 from slider arithmetic.
  return String(Number(n.toPrecision(12)));
}

/** Builds OpenSCAD `-D` command-line arguments for values that differ from the defaults. */
export function toDefineArgs(params: Param[], values: Record<string, ScadValue>): string[] {
  const args: string[] = [];
  for (const p of params) {
    const v = values[p.name];
    if (v === undefined || sameValue(v, p.default)) continue;
    args.push("-D", `${p.name}=${toScadLiteral(v)}`);
  }
  return args;
}

function sameValue(a: ScadValue, b: ScadValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

export function groupParams(params: Param[]): Map<string, Param[]> {
  const groups = new Map<string, Param[]>();
  for (const p of params) {
    const list = groups.get(p.group) ?? [];
    list.push(p);
    groups.set(p.group, list);
  }
  return groups;
}

/** File-level `// @filename a b`: parameters whose values go into download file names. */
export function parseFileNameParams(source: string): string[] {
  const m = /^\s*\/\/\s*@filename\s+(.+)$/m.exec(source);
  return m ? m[1]!.trim().split(/[\s,]+/).filter(Boolean) : [];
}

/**
 * Evaluates a `@show` condition against the current values. Supports names, number, string and
 * boolean literals, == != < > <= >=, !, && and || and parentheses. Unknown names and syntax errors
 * count as true, so a broken condition never hides a field.
 */
export function evalCondition(expr: string, values: Record<string, ScadValue | undefined>): boolean {
  try {
    const tokens = tokenize(expr);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const expect = (t: string) => {
      if (next() !== t) throw new Error(`expected ${t}`);
    };
    const truthy = (v: unknown) =>
      Array.isArray(v) ? v.length > 0 : v !== undefined && v !== false && v !== 0 && v !== "";
    const primary = (): unknown => {
      const t = next();
      if (t === undefined) throw new Error("unexpected end");
      if (t === "(") {
        const v = or();
        expect(")");
        return v;
      }
      if (t === "!") return !truthy(primary());
      if (t === "-") return -Number(primary());
      if (t === "true") return true;
      if (t === "false") return false;
      if (t.startsWith('"')) return t.slice(1, -1);
      if (isNumeric(t)) return Number(t);
      if (/^[A-Za-z_$]/.test(t)) {
        if (!(t in values)) throw new Error(`unknown ${t}`);
        return values[t];
      }
      throw new Error(`unexpected ${t}`);
    };
    const compare = (): unknown => {
      const a = primary();
      const op = peek();
      if (op && ["==", "!=", "<", ">", "<=", ">="].includes(op)) {
        next();
        const b = primary();
        switch (op) {
          case "==": return equal(a, b);
          case "!=": return !equal(a, b);
          case "<": return Number(a) < Number(b);
          case ">": return Number(a) > Number(b);
          case "<=": return Number(a) <= Number(b);
          default: return Number(a) >= Number(b);
        }
      }
      return a;
    };
    const and = (): unknown => {
      let v = compare();
      while (peek() === "&&") {
        next();
        const r = compare();
        v = truthy(v) && truthy(r);
      }
      return v;
    };
    function or(): unknown {
      let v = and();
      while (peek() === "||") {
        next();
        const r = and();
        v = truthy(v) || truthy(r);
      }
      return v;
    }
    const result = or();
    if (pos !== tokens.length) throw new Error("trailing input");
    return truthy(result);
  } catch {
    return true;
  }
}

function equal(a: unknown, b: unknown): boolean {
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  return a === b;
}

function tokenize(expr: string): string[] {
  const re = /\s*("(?:[^"\\]|\\.)*"|==|!=|<=|>=|&&|\|\||[()!<>-]|[0-9.]+(?:e-?\d+)?|[A-Za-z_$][A-Za-z0-9_$]*)/gy;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(expr))) {
    out.push(m[1]!);
    last = re.lastIndex;
  }
  if (expr.slice(last).trim()) throw new Error("bad token");
  return out;
}
