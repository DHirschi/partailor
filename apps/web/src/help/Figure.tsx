import type { ReactNode } from "react";
import type { FigureName } from "./parse";

/** The drawings of the help: simple cross-sections in the colours of the app, without words, so both languages share them. */
export function Figure({ name, caption }: { name: FigureName; caption: string }) {
  const { box, art } = DRAWINGS[name];
  return (
    <figure className="help-figure">
      <svg viewBox={box} role="img" aria-label={caption}>{art}</svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** A block with a slot, cut open, and a peg in it with `gap` to each side. */
const slot = (x: number, gap: number) => (
  <g key={x} transform={`translate(${x} 0)`}>
    <path className="fig-solid" d={`M0 40H${30 - gap}V96H${70 + gap}V40H100V112H0Z`} />
    <rect className="fig-peg" x={30} y={12} width={40} height={82 - (gap ? 0 : 2)} rx={2} />
  </g>
);

const holes = Array.from({ length: 12 }, (_, i) => {
  const x = 32 + (i % 6) * 51;
  const y = 34 + Math.floor(i / 6) * 56;
  return (
    <g key={i}>
      <circle className="fig-hole" cx={x} cy={y} r={13 + i * 0.75} />
      <circle className="fig-peg" cx={x} cy={y} r={12} />
      <text x={x} y={y + 4} textAnchor="middle">{i + 1}</text>
    </g>
  );
});

const DRAWINGS: Record<FigureName, { box: string; art: ReactNode }> = {
  fits: { box: "0 0 340 118", art: [slot(2, 0), slot(120, 4), slot(238, 11)] },
  plate: { box: "0 0 320 124", art: <><rect className="fig-solid" x={2} y={2} width={316} height={120} rx={10} />{holes}</> },
  overhang: {
    box: "0 0 320 124",
    art: (
      <>
        <path className="fig-solid" d="M60 112V12H250V30L128 78V112Z" />
        <path className="fig-warn" d="M250 30L128 78" />
        <path className="fig-support" d="M152 72V112M176 63V112M200 54V112M224 44V112M246 35V112" />
        <path className="fig-line" d="M20 113H300" />
      </>
    ),
  },
};
