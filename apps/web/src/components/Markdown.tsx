import { Fragment, useMemo } from "react";
import { parseMarkdown, type Inline } from "../design/markdown";

/** Renders Claude's replies: the Markdown subset from parseMarkdown, as React elements (never raw HTML). */
export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="md">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "p":
            return <p key={i}><Spans nodes={b.children} /></p>;
          case "h": {
            const H = (["h3", "h4", "h5"] as const)[b.level - 1]!;
            return <H key={i}><Spans nodes={b.children} /></H>;
          }
          case "pre":
            return <pre key={i}>{b.text}</pre>;
          case "ul":
          case "ol": {
            const L = b.type;
            return (
              <L key={i} {...(b.type === "ol" && b.start !== 1 ? { start: b.start } : {})}>
                {b.items.map((it, j) => (
                  <li key={j} className={it.level ? "sub" : undefined}><Spans nodes={it.children} /></li>
                ))}
              </L>
            );
          }
        }
      })}
    </div>
  );
}

function Spans({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.type) {
          case "text":
            return <Fragment key={i}>{n.text}</Fragment>;
          case "code":
            return <code key={i}>{n.text}</code>;
          case "strong":
            return <strong key={i}><Spans nodes={n.children} /></strong>;
          case "em":
            return <em key={i}><Spans nodes={n.children} /></em>;
        }
      })}
    </>
  );
}
