import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useTranslation } from "react-i18next";
import type { CodeMirror } from "../editor/codemirror";
import type { Problem } from "../editor/problems";
import { indentLines } from "../indent";
import { isPhone, onPhoneChange } from "../phone";

export interface CodeEditorHandle {
  toggleSearch: () => void;
}

interface Props {
  ref?: Ref<CodeEditorHandle>;
  value: string;
  onChange: (code: string) => void;
  /** Changes with the part: undo must not bring back the code of the one before. */
  partKey: number;
  /** Lines to mark; undefined while the code shown is not rendered yet, so the marks stay with their lines. */
  problems: readonly Problem[] | undefined;
  /** A line to show, taken once the editor is there; then `onWent` is called. */
  goTo: { line: number } | undefined;
  onWent: () => void;
}

/** Code is applied after a short pause, so OpenSCAD does not render on every keystroke. */
const PAUSE_MS = 600;

/**
 * The code editor. CodeMirror is loaded the first time; until then, and where that fails (offline, or a server
 * updated meanwhile), a plain text field takes its place.
 */
export function CodeEditor(props: Props) {
  const { t, i18n } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<CodeMirror>();
  const [plain, setPlain] = useState(true);
  const latest = useRef(props);
  latest.current = props;
  /** What the user typed that the app does not know yet. */
  const pending = useRef<string>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The text the app has: it comes back as `value` after every change. */
  const known = useRef(props.value);
  const part = useRef(props.partKey);

  const flush = () => {
    clearTimeout(timer.current);
    const code = pending.current;
    pending.current = undefined;
    if (code === undefined || code === known.current) return;
    known.current = code;
    latest.current.onChange(code);
  };

  useEffect(() => {
    let gone = false;
    let created: CodeMirror | undefined;
    Promise.all([import("../editor/codemirror"), import("../editor/sources")]).then(
      ([{ createEditor }, { editorSources }]) => {
        if (gone || !host.current) return;
        known.current = latest.current.value;
        part.current = latest.current.partKey;
        created = createEditor({
          parent: host.current,
          doc: latest.current.value,
          wrap: isPhone(),
          label: t("code.title"),
          describedBy: "code-keys",
          sources: editorSources,
          phrases: t("code.phrases", { returnObjects: true }) as Record<string, string>,
          onChange: (code) => {
            pending.current = code;
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, PAUSE_MS);
          },
          onBlur: flush,
        });
        setEditor(created);
        setPlain(false);
      },
      () => {},
    );
    return () => {
      gone = true;
      // Leaving the pane doesn't wait for the pause: the last edit would be lost.
      flush();
      created?.destroy();
      setEditor(undefined);
      setPlain(true);
    };
    // A new language brings new texts.
  }, [i18n.language]);

  useEffect(() => (editor ? onPhoneChange((phone) => editor.setWrap(phone)) : undefined), [editor]);

  // Changed outside: by another part, the AI, a print setting.
  useEffect(() => {
    if (!editor) return;
    const fresh = part.current !== props.partKey;
    if (!fresh && props.value === known.current) return;
    clearTimeout(timer.current);
    pending.current = undefined;
    known.current = props.value;
    part.current = props.partKey;
    editor.setText(props.value, fresh);
  }, [editor, props.value, props.partKey]);

  useEffect(() => {
    if (editor && props.problems) editor.setProblems(props.problems);
  }, [editor, props.problems]);

  useEffect(() => {
    if (!editor || !props.goTo) return;
    // On a phone the keyboard would cover the line.
    editor.goTo(props.goTo.line, !isPhone());
    latest.current.onWent();
  }, [editor, props.goTo]);

  useImperativeHandle(props.ref, () => ({ toggleSearch: () => editor?.toggleSearch() }), [editor]);

  return (
    <>
      <div ref={host} className="code-editor" hidden={plain} data-testid="code-editor" />
      {plain && <PlainEditor value={props.value} onChange={props.onChange} />}
      <span id="code-keys" className="sr-only">{t("code.keys")}</span>
    </>
  );
}

/** Replaces the selection as if typed, so the browser's own undo knows about it. */
function type(el: HTMLTextAreaElement, text: string): boolean {
  return document.execCommand(text ? "insertText" : "delete", false, text);
}

function PlainEditor({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  /** After Escape, Tab leaves the field as in any other form. */
  const release = useRef(false);

  useEffect(() => setDraft(value), [value]);

  useEffect(() => {
    if (draft === value) return;
    const handle = setTimeout(() => onChange(draft), PAUSE_MS);
    return () => clearTimeout(handle);
  }, [draft, value, onChange]);

  const latest = useRef({ draft, value, onChange });
  latest.current = { draft, value, onChange };
  const flush = () => {
    const { draft, value, onChange } = latest.current;
    if (draft !== value) onChange(draft);
  };
  useEffect(() => flush, []);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") release.current = true;
    else if (e.key !== "Tab" && e.key !== "Shift") release.current = false; // typing on
    if (e.key !== "Tab" || release.current) return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart, selectionEnd } = el;
    if (!e.shiftKey && !el.value.slice(selectionStart, selectionEnd).includes("\n")) {
      if (!type(el, "  ")) {
        el.setRangeText("  ", selectionStart, selectionEnd, "end");
        setDraft(el.value);
      }
      return;
    }
    const r = indentLines(el.value, selectionStart, selectionEnd, e.shiftKey);
    if (r.text === el.value.slice(r.from, r.to)) return;
    el.setSelectionRange(r.from, r.to);
    if (!type(el, r.text)) {
      el.setRangeText(r.text, r.from, r.to);
      setDraft(el.value);
    }
    el.setSelectionRange(r.start, r.end);
  }

  return (
    <textarea
      className="code"
      aria-label={t("code.title")}
      aria-describedby="code-keys"
      spellCheck={false}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={() => (release.current = false)}
      onBlur={flush}
      onKeyDown={onKeyDown}
    />
  );
}
