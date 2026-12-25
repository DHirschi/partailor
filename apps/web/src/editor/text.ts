/** The one stretch of text that turns `a` into `b`; undefined when they are the same. */
export function changeBetween(a: string, b: string): { from: number; to: number; insert: string } | undefined {
  if (a === b) return undefined;
  const short = Math.min(a.length, b.length);
  let from = 0;
  while (from < short && a[from] === b[from]) from++;
  let end = 0;
  while (end < short - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}

/** Spaces a line starts with, given the line with code above it and what the line itself holds so far. */
export function newLineIndent(above: string, rest: string): number {
  const margin = /^[ \t]*/.exec(above)![0].replace(/\t/g, "  ").length;
  const opens = /[([{]\s*(\/\/.*)?$/.test(above);
  const closes = /^\s*[)\]}]/.test(rest);
  return Math.max(0, margin + (opens ? 2 : 0) - (closes ? 2 : 0));
}
