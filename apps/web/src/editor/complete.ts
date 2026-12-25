/** Suggestions while typing: what they are, and how one is taken over. */
import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionKeymap,
  completionStatus,
  moveCompletionSelection,
  selectedCompletionIndex,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, tooltips } from "@codemirror/view";
import { BUILT_IN, BY_POSITION, KEYWORDS, ROUND } from "./builtins";
import { contextAt, paramNames, visibleSymbols, type LoadFile, type ScadSymbol } from "./symbols";

export interface Sources {
  load: LoadFile;
  /** Files to include, by path; `typed` is the start of one. */
  files: (typed: string) => Promise<string[]>;
}

// --- Taking one over ------------------------------------------------------------

/** Closing parentheses put there with a name: typing one moves past it instead of adding another. */
const addClosing = StateEffect.define<number>();
const closing = StateField.define<readonly number[]>({
  create: () => [],
  update(value, tr) {
    const kept = tr.docChanged ? value.filter((p) => tr.changes.touchesRange(p, p + 1) !== "cover").map((p) => tr.changes.mapPos(p, 1)) : value;
    const added = tr.effects.filter((e) => e.is(addClosing)).map((e) => e.value as number);
    return added.length || tr.docChanged ? [...kept, ...added] : value;
  },
});
const passClosing = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ")" || from !== to || !view.state.field(closing).includes(from) || view.state.sliceDoc(from, from + 1) !== ")") return false;
  view.dispatch({ selection: { anchor: from + 1 }, scrollIntoView: true, userEvent: "input.type" });
  return true;
});

function call(params: string | undefined): Completion["apply"] {
  return (view, option, from, to) => {
    const there = view.state.sliceDoc(to, to + 1) === "(";
    const end = from + option.label.length;
    const inside = !!params?.trim();
    view.dispatch({
      changes: { from, to, insert: there ? option.label : `${option.label}()` },
      selection: { anchor: there || inside ? end + 1 : end + 2 },
      effects: there ? [] : [addClosing.of(end + 1)],
      userEvent: "input.complete",
      scrollIntoView: true,
    });
    if (inside) startCompletion(view);
  };
}

const file: Completion["apply"] = (view, option, from, to) => {
  const there = view.state.sliceDoc(to, to + 1) === ">";
  view.dispatch({ changes: { from, to, insert: there ? option.label : `${option.label}>` }, selection: { anchor: from + option.label.length + 1 }, userEvent: "input.complete" });
};

// --- What to offer --------------------------------------------------------------

const TYPE = { module: "function", function: "method", variable: "variable" } as const;
const oneLine = (params: string) => (params.length > 120 ? `${params.slice(0, 120)}…` : params);

function toOption(s: ScadSymbol): Completion {
  // The helpers of partailor.scad (p2f_…) come after what they help with.
  const boost = s.own ? { boost: 2 } : s.name.startsWith("p2f_") ? { boost: -2 } : {};
  return s.kind === "variable" ? { label: s.name, type: TYPE.variable, ...boost } : { label: s.name, ...boost, type: TYPE[s.kind], detail: `(${oneLine(s.params ?? "")})`, apply: call(s.params) };
}
const builtIn = BUILT_IN.map((s) => ({ ...toOption(s), boost: s.name.startsWith("$") ? -3 : -1 }));
const keywords = KEYWORDS.map((label): Completion => ({ label, type: "keyword", boost: -2 }));

export function completions({ load, files }: Sources) {
  return async (cx: CompletionContext): Promise<CompletionResult | null> => {
    const code = cx.state.doc.toString();
    const at = contextAt(code.slice(0, cx.pos), code.slice(cx.pos));
    if (!at) return null;
    const from = cx.pos - at.word.length;
    if (at.file) {
      const options = (await files(at.word)).map((label): Completion => ({ label, type: "text", apply: file }));
      return options.length ? { from, options } : null;
    }
    const wantsParams = at.call?.start;
    const wantsNames = cx.explicit ? at.word !== "" || !wantsParams : at.word.length >= 2;
    if (!wantsNames && !wantsParams) return null;

    const symbols = await visibleSymbols(code, load);
    const params: Completion[] = [];
    if (at.call && wantsParams) {
      const { name, used } = at.call;
      const own = symbols.find((s) => s.name === name && s.params !== undefined);
      const known = own ?? (BY_POSITION.has(name) ? undefined : BUILT_IN.find((s) => s.name === name));
      const list = known ? paramNames(known.params!) : [];
      if (known && !own && ROUND.has(name)) list.push({ name: "$fn" });
      // In the order of the definition, before everything else.
      list.forEach((p, i) => {
        if (!used.includes(p.name)) params.push({ label: p.name, type: "property", apply: `${p.name} = `, boost: 99 - Math.min(i, 90), ...(p.value ? { detail: `= ${oneLine(p.value)}` } : {}) });
      });
    }
    const taken = new Set([...params.map((p) => p.label), ...symbols.map((s) => s.name)]);
    const names = wantsNames ? [...symbols.filter((s) => !params.some((p) => p.label === s.name)).map(toOption), ...[...builtIn, ...keywords].filter((o) => !taken.has(o.label))] : [];
    const options = [...params, ...names];
    // A complete name leaves nothing to take over: then Enter starts a new line.
    const complete = new Set(options.filter((o) => !o.apply).map((o) => o.label));
    if (!options.length || (!cx.explicit && complete.has(at.word))) return null;
    return { from, options, validFor: (text) => /^[\w$]*$/.test(text) && (!!wantsNames || text.length < 2) && !complete.has(text) };
  };
}

// --- The list ---------------------------------------------------------------------

/** Whether a name was begun: only then Enter takes the first suggestion, else it starts a new line. */
const begun = (state: EditorState) => /[\w$/.]$/.test(state.sliceDoc(Math.max(0, state.selection.main.head - 1), state.selection.main.head));
const chosen = (state: EditorState) => (selectedCompletionIndex(state) ?? -1) >= 0;

function accept(view: EditorView): boolean {
  if (completionStatus(view.state) !== "active") return false;
  if (chosen(view.state)) return acceptCompletion(view);
  if (begun(view.state)) return moveCompletionSelection(true)(view) && acceptCompletion(view);
  closeCompletion(view);
  return false;
}

export const suggestions = (sources: Sources): Extension => [
  autocompletion({
    override: [completions(sources)],
    selectOnOpen: false,
    defaultKeymap: false,
    icons: false,
    tooltipClass: (state) => (begun(state) ? "cm-first" : ""),
  }),
  closing,
  passClosing,
  Prec.highest(keymap.of([{ key: "Enter", run: accept }, { key: "Tab", run: accept }, ...completionKeymap.filter((k) => k.key !== "Enter")])),
  // The part of the page that is really visible: on phones the keyboard covers the rest.
  tooltips({
    tooltipSpace: () => {
      const v = window.visualViewport;
      return v ? { left: v.offsetLeft + 8, top: v.offsetTop, right: v.offsetLeft + v.width - 8, bottom: v.offsetTop + v.height } : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    },
  }),
];
