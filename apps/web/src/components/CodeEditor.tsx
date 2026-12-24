import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { indentLines } from "../indent";

/** Replaces the selection as if typed, so the browser's own undo knows about it. */
function type(el: HTMLTextAreaElement, text: string): boolean {
  return document.execCommand(text ? "insertText" : "delete", false, text);
}

/**
 * Plain textarea editor. Edits are applied after a short pause so OpenSCAD
 * doesn't re-render on every keystroke. (A syntax-highlighting editor can
 * replace this later without changing the interface.)
 */
export function CodeEditor({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  /** After Escape, Tab leaves the field as in any other form. */
  const release = useRef(false);

  useEffect(() => setDraft(value), [value]);

  useEffect(() => {
    if (draft === value) return;
    const handle = setTimeout(() => onChange(draft), 600);
    return () => clearTimeout(handle);
  }, [draft, value, onChange]);

  // Leaving the field or the pane doesn't wait for the pause: the last edit would be lost.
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
    <>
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
    <span id="code-keys" className="sr-only">{t("code.keys")}</span>
    </>
  );
}
