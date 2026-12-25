/** Colours for OpenSCAD code: a tokenizer for CodeMirror, line by line. */
import { StreamLanguage, type StringStream } from "@codemirror/language";

const KEYWORDS = new Set(["module", "function", "if", "else", "for", "intersection_for", "let", "each", "include", "use", "assert", "echo"]);
const ATOMS = new Set(["true", "false", "undef", "PI"]);

interface State {
  /** Inside a comment or string that goes on in the next line. */
  open?: "comment" | "string" | undefined;
  /** After include or use: a file name in <> follows. */
  file: boolean;
}

function finish(stream: StringStream, state: State): string {
  const string = state.open === "string";
  let escaped = false;
  for (let c = stream.next(); c; c = stream.next()) {
    if (string ? c === '"' && !escaped : c === "*" && stream.eat("/")) {
      state.open = undefined;
      break;
    }
    escaped = string && !escaped && c === "\\";
  }
  return string ? "string" : "comment";
}

export const openscad = StreamLanguage.define<State>({
  name: "openscad",
  startState: () => ({ file: false }),
  token(stream, state) {
    if (state.open) return finish(stream, state);
    if (stream.eatSpace()) return null;
    if (state.file) {
      state.file = false;
      if (stream.match(/^<[^>]*>?/)) return "string";
    }
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    // A group of parameters, such as /* [Size] */.
    if (stream.match(/^\/\*\s*\[[^\]]*\]\s*\*\//)) return "docComment";
    if (stream.match("/*")) {
      state.open = "comment";
      return finish(stream, state);
    }
    if (stream.eat('"')) {
      state.open = "string";
      return finish(stream, state);
    }
    if (stream.match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i)) return "number";
    if (stream.match(/^\$\w+/)) return "variableName.special";
    const word = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
    if (word) {
      if (word[0] === "include" || word[0] === "use") state.file = true;
      if (KEYWORDS.has(word[0])) return "keyword";
      if (ATOMS.has(word[0])) return "atom";
      return stream.match(/^\s*\(/, false) ? "variableName.function" : "variableName";
    }
    if (stream.match(/^([<>=!]=|&&|\|\||[-+*/%^<>=!?:#])/)) return "operator";
    stream.next();
    return null;
  },
  languageData: { indentOnInput: /^\s*[)\]}]$/, commentTokens: { line: "//", block: { open: "/*", close: "*/" } } },
});
