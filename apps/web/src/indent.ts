/**
 * Indents (or with `out` outdents) the lines a selection touches by two spaces: the range to replace, its new text
 * and where the selection goes.
 */
export function indentLines(source: string, start: number, end: number, out: boolean): { from: number; to: number; text: string; start: number; end: number } {
  const from = source.lastIndexOf("\n", start - 1) + 1;
  // A selection that ends at the start of a line does not include that line.
  const last = end > start && source[end - 1] === "\n" ? end - 1 : end;
  const next = source.indexOf("\n", last);
  const to = next < 0 ? source.length : next;
  const lines = source.slice(from, to).split("\n");
  const changed = lines.map((l) => (out ? l.replace(/^(\t| {1,2})/, "") : l && `  ${l}`));
  const text = changed.join("\n");
  const first = changed[0]!.length - lines[0]!.length;
  const newStart = Math.max(from, start + first);
  return { from, to, text, start: newStart, end: Math.max(newStart, end + text.length - (to - from)) };
}
