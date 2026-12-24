import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { CARD_MM, distance, measuredMm, mmPerPixel, toImage, uncertaintyMm, type Point } from "../design/measure";
import { Icon } from "./Icon";

interface Props {
  /** Data URL of the photo. */
  src: string;
  onAdd: (label: string, mm: number) => void;
  onClose: () => void;
}

type Pair = Point[];
interface Line {
  a: Point;
  b: Point;
  label: string;
  mm: number;
}

const LOUPE = 120; // px, diameter
const ZOOM = 3;
/** How close (screen px) a tap must be to a point to drag it. */
const GRAB = 28;

/**
 * Measuring on a photo without AI: tap both ends of a reference (a bank card or a ruler), then both ends of each
 * length you need. Points can be dragged; a loupe shows where they sit. Lengths go to the chat's measurements.
 */
export function PhotoMeasure({ src, onAdd, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number }>();
  const [refKind, setRefKind] = useState<"card" | "ruler">("card");
  const [rulerMm, setRulerMm] = useState("100");
  const [ref, setRef] = useState<Pair>([]);
  const [step, setStep] = useState<"ref" | "measure">("ref");
  const [current, setCurrent] = useState<Pair>([]);
  const [label, setLabel] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [drag, setDrag] = useState<{ index: number; screen: { x: number; y: number } }>();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = src;
  }, [src]);

  const refMm = refKind === "card" ? CARD_MM : Number(rulerMm.replace(",", "."));
  const scale = ref.length === 2 ? mmPerPixel(ref[0]!, ref[1]!, refMm) : undefined;
  const pair = step === "ref" ? ref : current;
  const setPair = step === "ref" ? setRef : setCurrent;
  const value = step === "measure" && scale && current.length === 2 ? measuredMm(current[0]!, current[1]!, scale) : undefined;
  const plusMinus =
    value !== undefined && scale ? uncertaintyMm(distance(ref[0]!, ref[1]!), distance(current[0]!, current[1]!), scale) : undefined;
  const fmt = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 1 });

  /** Screen px per image px, and where the image sits in the stage. */
  const layout = useMemo(() => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || !natural) return undefined;
    const s = Math.min(box.width / natural.w, box.height / natural.h);
    return { s, offX: (box.width - natural.w * s) / 2, offY: (box.height - natural.h * s) / 2, box };
    // drag changes on every move; recomputing then also follows a rotated phone
  }, [natural, drag, step, ref.length, current.length]);

  const imagePoint = (e: ReactPointerEvent) => toImage(e.clientX, e.clientY, stage.current!.getBoundingClientRect(), natural!);

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!natural || !layout) return;
    const p = imagePoint(e);
    const near = pair.findIndex((q) => distance(q, p) * layout.s < GRAB);
    let index = near;
    if (index < 0) {
      if (pair.length >= 2) return;
      index = pair.length;
      setPair([...pair, p]);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ index, screen: { x: e.clientX - layout.box.left, y: e.clientY - layout.box.top } });
  }

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drag || !layout) return;
    const p = imagePoint(e);
    setPair((ps) => ps.map((q, i) => (i === drag.index ? p : q)));
    setDrag({ ...drag, screen: { x: e.clientX - layout.box.left, y: e.clientY - layout.box.top } });
  }

  function add() {
    if (value === undefined) return;
    const name = label.trim() || t("photoMeasure.defaultLabel", { n: lines.length + 1 });
    onAdd(name, value);
    setLines((ls) => [...ls, { a: current[0]!, b: current[1]!, label: name, mm: value }]);
    setCurrent([]);
    setLabel("");
  }

  // Handle and line sizes in image px, so they look the same at any photo size.
  const u = layout ? 1 / layout.s : 1;
  const dragged = drag ? pair[drag.index] : undefined;

  return (
    <dialog ref={dialog} className="settings photo-measure" onClose={onClose} data-testid="photo-measure">
      <div className="settings-head">
        <h2>{t("photoMeasure.title")}</h2>
        <button className="link" onClick={() => dialog.current?.close()} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      <div className="measure-body">
        {step === "ref" ? (
          <>
            <p className="small">{t("photoMeasure.refHint")}</p>
            <div className="segmented" role="radiogroup">
              {(["card", "ruler"] as const).map((k) => (
                <button key={k} role="radio" aria-checked={refKind === k} className={refKind === k ? "active" : ""} onClick={() => setRefKind(k)}>
                  {t(`photoMeasure.ref.${k}`)}
                </button>
              ))}
            </div>
            {refKind === "ruler" && (
              <label className="field-inline">
                {t("photoMeasure.rulerLength")}
                <input inputMode="decimal" value={rulerMm} onChange={(e) => setRulerMm(e.target.value)} data-testid="ruler-mm" />
                mm
              </label>
            )}
          </>
        ) : (
          <p className="small">{t("photoMeasure.measureHint")}</p>
        )}

        <div
          ref={stage}
          className="measure-stage"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => setDrag(undefined)}
          onPointerCancel={() => setDrag(undefined)}
          data-testid="measure-stage"
        >
          <img src={src} alt="" draggable={false} />
          {natural && (
            <svg viewBox={`0 0 ${natural.w} ${natural.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              {lines.map((l, i) => (
                <g key={i} className="done">
                  <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} strokeWidth={2 * u} />
                  <text x={(l.a.x + l.b.x) / 2} y={(l.a.y + l.b.y) / 2 - 8 * u} fontSize={13 * u} strokeWidth={3 * u}>
                    {l.label}: {fmt(l.mm)} mm
                  </text>
                </g>
              ))}
              {[ref, ...(step === "measure" ? [current] : [])].map((ps, k) => (
                <g key={k} className={k === 0 ? "ref" : "current"}>
                  {ps.length === 2 && <line x1={ps[0]!.x} y1={ps[0]!.y} x2={ps[1]!.x} y2={ps[1]!.y} strokeWidth={2.5 * u} />}
                  {ps.map((p, i) => (
                    <g key={i}>
                      <circle cx={p.x} cy={p.y} r={11 * u} strokeWidth={2 * u} />
                      <circle cx={p.x} cy={p.y} r={1.5 * u} className="dot" />
                    </g>
                  ))}
                </g>
              ))}
            </svg>
          )}
          {drag && dragged && layout && (
            <div
              className="loupe"
              style={{
                left: drag.screen.x - LOUPE / 2,
                top: Math.max(0, drag.screen.y - LOUPE - 40),
                backgroundImage: `url("${src}")`,
                backgroundSize: `${natural!.w * layout.s * ZOOM}px ${natural!.h * layout.s * ZOOM}px`,
                backgroundPosition: `${LOUPE / 2 - dragged.x * layout.s * ZOOM}px ${LOUPE / 2 - dragged.y * layout.s * ZOOM}px`,
              }}
            />
          )}
        </div>

        {step === "ref" ? (
          <div className="measure-actions">
            <button className="link" disabled={ref.length === 0} onClick={() => setRef([])}>{t("photoMeasure.reset")}</button>
            <button className="primary" disabled={!scale} onClick={() => setStep("measure")} data-testid="measure-next">
              {t("photoMeasure.next")}
            </button>
          </div>
        ) : (
          <>
            <div className="measure-row measure-new">
              <input placeholder={t("chat.measureLabel")} value={label} onChange={(e) => setLabel(e.target.value)} data-testid="measure-label" />
              <output data-testid="measure-value">
                {value !== undefined ? `${fmt(value)} mm` : "–"}
                {plusMinus !== undefined && <span className="muted"> ± {fmt(plusMinus)}</span>}
              </output>
            </div>
            <div className="measure-actions">
              <button className="link" onClick={() => { setStep("ref"); setCurrent([]); }}>{t("photoMeasure.backToRef")}</button>
              <button className="link" disabled={current.length === 0} onClick={() => setCurrent([])}>{t("photoMeasure.reset")}</button>
              <button className="primary" disabled={value === undefined} onClick={add} data-testid="measure-add">{t("photoMeasure.add")}</button>
            </div>
            {lines.length > 0 && <p className="small muted">{t("photoMeasure.added", { count: lines.length })}</p>}
          </>
        )}
        <p className="small muted">{t("photoMeasure.accuracy")}</p>
        <button
          onClick={() => {
            add(); // a line drawn but not added yet counts too; closing with ✕ drops it
            dialog.current?.close();
          }}
          data-testid="measure-done"
        >{t("photoMeasure.done")}</button>
      </div>
    </dialog>
  );
}
