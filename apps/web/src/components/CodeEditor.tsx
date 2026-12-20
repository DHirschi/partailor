import { useEffect, useState } from "react";

/**
 * Plain textarea editor. Edits are applied after a short pause so OpenSCAD
 * doesn't re-render on every keystroke. (A syntax-highlighting editor can
 * replace this later without changing the interface.)
 */
export function CodeEditor({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  useEffect(() => {
    if (draft === value) return;
    const handle = setTimeout(() => onChange(draft), 600);
    return () => clearTimeout(handle);
  }, [draft, value, onChange]);

  return (
    <textarea
      className="code"
      spellCheck={false}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        e.preventDefault();
        const el = e.currentTarget;
        const { selectionStart: s, selectionEnd: end } = el;
        const next = draft.slice(0, s) + "  " + draft.slice(end);
        setDraft(next);
        requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
      }}
    />
  );
}
