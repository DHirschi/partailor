/** What OpenSCAD brings itself, with its parameters. */
import type { ScadSymbol } from "./symbols";

const MODULES: Record<string, string> = {
  cube: "size, center = false",
  sphere: "r, d",
  cylinder: "h, r, r1, r2, d, d1, d2, center = false",
  polyhedron: "points, faces, convexity",
  square: "size, center = false",
  circle: "r, d",
  polygon: "points, paths, convexity",
  text: 'text, size = 10, font, halign = "left", valign = "baseline", spacing = 1, direction = "ltr", language, script',
  linear_extrude: "height, center = false, convexity, twist, slices, scale",
  rotate_extrude: "angle = 360, start, convexity",
  translate: "v",
  rotate: "a, v",
  scale: "v",
  resize: "newsize, auto",
  mirror: "v",
  multmatrix: "m",
  color: "c, alpha",
  offset: "r, delta, chamfer = false",
  minkowski: "convexity",
  hull: "",
  union: "",
  difference: "",
  intersection: "",
  render: "convexity",
  projection: "cut = false",
  surface: "file, center = false, invert = false, convexity",
  import: "file, convexity, layer",
  children: "index",
};

const FUNCTIONS: Record<string, string> = {
  abs: "x", sign: "x", sin: "x", cos: "x", tan: "x", asin: "x", acos: "x", atan: "x", atan2: "y, x",
  floor: "x", ceil: "x", round: "x", ln: "x", log: "x", exp: "x", pow: "base, exponent", sqrt: "x",
  min: "values", max: "values", norm: "v", cross: "a, b", rands: "min_value, max_value, value_count, seed_value",
  len: "x", concat: "a, b", str: "values", chr: "x", ord: "x", lookup: "key, table",
  search: "match_value, string_or_vector, num_returns_per_match, index_col_num",
  is_undef: "x", is_bool: "x", is_num: "x", is_string: "x", is_list: "x", is_function: "x",
  version: "", version_num: "", parent_module: "index",
};

/** Functions take their values in order: these names only explain, they are not offered as parameters. */
export const BY_POSITION = new Set(Object.keys(FUNCTIONS));

const list = (kind: ScadSymbol["kind"], from: Record<string, string>) => Object.entries(from).map(([name, params]) => ({ kind, name, params }));
export const BUILT_IN: readonly ScadSymbol[] = [
  ...list("module", MODULES),
  ...list("function", FUNCTIONS),
  ...["$fn", "$fa", "$fs", "$t", "$children", "$preview", "PI"].map((name) => ({ kind: "variable" as const, name })),
];

/** Built-in modules with round shapes also take these. */
export const ROUND = new Set(["sphere", "cylinder", "circle", "text", "rotate_extrude", "linear_extrude", "offset", "minkowski"]);
export const KEYWORDS = ["module", "function", "if", "else", "for", "intersection_for", "let", "each", "include", "use", "assert", "echo", "true", "false", "undef"];
