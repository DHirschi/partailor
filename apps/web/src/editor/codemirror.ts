/**
 * The code editor itself (CodeMirror), in a file of its own: it is loaded only once the code is opened.
 * components/CodeEditor.tsx holds the React side.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, codeFolding, foldGutter, foldKeymap, foldService, HighlightStyle, indentOnInput, indentService, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { closeSearchPanel, highlightSelectionMatches, openSearchPanel, search, searchKeymap, searchPanelOpen } from "@codemirror/search";
import { Compartment, EditorSelection, EditorState, RangeSet, StateEffect, StateField, type Extension, type Text } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, gutterLineClass, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { completionStatus } from "@codemirror/autocomplete";
import { suggestions, type Sources } from "./complete";
import { openscad } from "./openscad";
import type { Problem } from "./problems";
import { foldRanges, type Fold } from "./symbols";
import { changeBetween, newLineIndent } from "./text";

const colours = HighlightStyle.define([
  { tag: tags.comment, color: "var(--muted)" },
  { tag: tags.docComment, color: "var(--accent-text)", fontWeight: "600" },
  { tag: tags.string, color: "var(--ok-strong)" },
  { tag: [tags.number, tags.atom], color: "var(--measure)" },
  { tag: tags.keyword, color: "var(--accent-text)" },
  { tag: tags.function(tags.variableName), color: "var(--info)" },
  { tag: tags.special(tags.variableName), color: "var(--dim)" },
]);

const indent = indentService.of((cx, pos) => {
  const { from, text } = cx.lineAt(pos, 1);
  // The line above that is not empty.
  let above = "";
  for (let at = from; at > 0 && !above.trim(); ) {
    const line = cx.lineAt(at - 1, -1);
    above = line.text;
    at = line.from;
  }
  return newLineIndent(above, text);
});

/** Blocks to fold, found once per text: the gutter asks line by line. */
const foldsOf = new WeakMap<Text, Map<number, Fold>>();
const folding = foldService.of((state, from) => {
  let folds = foldsOf.get(state.doc);
  if (!folds) foldsOf.set(state.doc, (folds = new Map(foldRanges(state.doc.toString()).map((f) => [f.line, f]))));
  return folds.get(state.doc.lineAt(from).number) ?? null;
});

// --- Lines with a problem -----------------------------------------------------

class ProblemMarker extends GutterMarker {
  constructor(override readonly elementClass: string) {
    super();
  }
}
const marker = { error: new ProblemMarker("cm-error-number"), warning: new ProblemMarker("cm-warning-number") };

const setProblems = StateEffect.define<readonly Problem[]>();
const problemLines = StateField.define<{ lines: DecorationSet; numbers: RangeSet<GutterMarker> }>({
  create: () => ({ lines: Decoration.none, numbers: RangeSet.empty }),
  update(value, tr) {
    const effect = tr.effects.find((e) => e.is(setProblems));
    if (!effect) return tr.docChanged ? { lines: value.lines.map(tr.changes), numbers: value.numbers.map(tr.changes) } : value;
    const byLine = new Map<number, { severity: Problem["severity"]; texts: string[] }>();
    for (const p of effect.value as readonly Problem[]) {
      if (p.line === undefined || p.line > tr.state.doc.lines) continue;
      const known = byLine.get(p.line) ?? { severity: p.severity, texts: [] };
      if (p.severity === "error") known.severity = "error";
      known.texts.push(p.text);
      byLine.set(p.line, known);
    }
    const sorted = [...byLine].sort(([a], [b]) => a - b).map(([n, p]) => ({ from: tr.state.doc.line(n).from, ...p }));
    return {
      lines: Decoration.set(sorted.map((p) => Decoration.line({ class: `cm-${p.severity}-line`, attributes: { title: p.texts.join("\n") } }).range(p.from))),
      numbers: RangeSet.of(sorted.map((p) => marker[p.severity].range(p.from))),
    };
  },
  provide: (f) => [EditorView.decorations.from(f, (v) => v.lines), gutterLineClass.from(f, (v) => v.numbers)],
});

// --- The editor -----------------------------------------------------------------

export interface EditorOptions {
  parent: HTMLElement;
  doc: string;
  wrap: boolean;
  label: string;
  describedBy: string;
  /** German texts of the search panel, by their English ones. */
  phrases: Record<string, string>;
  /** Where names of included files come from. */
  sources: Sources;
  /** The user changed the text. */
  onChange: (doc: string) => void;
  onBlur: () => void;
}

export interface CodeMirror {
  /** Takes over text changed outside; `fresh` for another part, which starts without the old one's undo steps. */
  setText: (doc: string, fresh: boolean) => void;
  setProblems: (problems: readonly Problem[]) => void;
  setWrap: (on: boolean) => void;
  /** Shows a line in the middle and puts the cursor there. */
  goTo: (line: number, focus: boolean) => void;
  toggleSearch: () => void;
  destroy: () => void;
}

export function createEditor(o: EditorOptions): CodeMirror {
  const wrapping = new Compartment();
  let wrap = o.wrap;
  let silent = false;
  const extensions = (): Extension => [
    lineNumbers(),
    folding,
    codeFolding(),
    foldGutter({ openText: "▾", closedText: "▸" }),
    suggestions(o.sources),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    highlightSpecialChars(),
    highlightSelectionMatches(),
    history(),
    bracketMatching(),
    indentUnit.of("  "),
    EditorState.tabSize.of(2),
    indent,
    indentOnInput(),
    openscad,
    syntaxHighlighting(colours),
    search({ top: true }),
    problemLines,
    keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
    wrapping.of(wrap ? EditorView.lineWrapping : []),
    EditorState.phrases.of(o.phrases),
    EditorView.contentAttributes.of({ "aria-label": o.label, "aria-describedby": o.describedBy, spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
    EditorView.updateListener.of((u) => void (u.docChanged && !silent && o.onChange(u.state.doc.toString()))),
    EditorView.domEventObservers({
      // After Escape, Tab leaves the editor as any other field, until something is typed.
      keydown: (e, view) => {
        if (e.key === "Escape" && completionStatus(view.state)) return; // closes the suggestions
        if (e.key === "Escape") view.setTabFocusMode(!searchPanelOpen(view.state));
        else if (e.key !== "Tab" && e.key !== "Shift") view.setTabFocusMode(false);
      },
      focus: (_, view) => view.setTabFocusMode(false),
      blur: () => o.onBlur(),
    }),
  ];
  const view = new EditorView({ parent: o.parent, state: EditorState.create({ doc: o.doc, extensions: extensions() }) });
  return {
    setText(text, fresh) {
      const doc = text.replace(/\r\n?/g, "\n"); // as the editor keeps it
      silent = true;
      try {
        if (fresh) {
          view.setState(EditorState.create({ doc, extensions: extensions() }));
          view.scrollDOM.scrollTop = 0;
          return;
        }
        const changes = changeBetween(view.state.doc.toString(), doc);
        if (changes) view.dispatch({ changes });
      } finally {
        silent = false;
      }
    },
    setProblems: (problems) => view.dispatch({ effects: setProblems.of(problems) }),
    setWrap(on) {
      if (on === wrap) return;
      wrap = on;
      view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) });
    },
    goTo(line, focus) {
      const { from } = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
      view.dispatch({ selection: EditorSelection.cursor(from), effects: EditorView.scrollIntoView(from, { y: "center" }) });
      if (focus) view.focus();
    },
    toggleSearch: () => void (searchPanelOpen(view.state) ? closeSearchPanel(view) : openSearchPanel(view)),
    destroy: () => view.destroy(),
  };
}
