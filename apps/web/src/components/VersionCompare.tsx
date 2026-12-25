import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errorText";
import { library, type Part } from "../library/api";
import { fixed } from "../num";
import { compareVersions, type Comparison, type PrintChange } from "../part/compare";
import { useClearanceLabel } from "./holeLabel";
import { RatingText } from "./RatingText";
import { Thumb } from "./Thumb";

/** Two versions of a part side by side: pictures, and only what differs. */
export function VersionCompare({ part }: { part: Part }) {
  const { t, i18n } = useTranslation();
  const clearanceLabel = useClearanceLabel();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<[number, number]>();
  const [result, setResult] = useState<Comparison>();
  const [error, setError] = useState<string>();

  // The last two unless chosen; a choice stays while newer versions come in.
  const [a, b] = picked ?? [part.history[1]!.n, part.history[0]!.n];
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(undefined);
    const fail = (message: string) => {
      setResult(undefined);
      setError(message);
    };
    Promise.all([library.getVersion(part.id, a), library.getVersion(part.id, b)]).then(
      ([x, y]) => {
        if (!live) return;
        if (x && y) setResult(compareVersions(x, y, i18n.language));
        else fail(t("library.missing"));
      },
      (e: unknown) => live && fail(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [open, part.id, a, b, i18n.language, t]);

  const button = (
    <button className="compare-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="compare">
      {t(open ? "compare.close" : "compare.open")}
    </button>
  );
  if (!open) return button;

  const both = [a, b].map((n) => part.history.find((v) => v.n === n)!);
  const printValue = (key: PrintChange["key"], v: PrintChange["from"]) => {
    if (key === "pattern" || key === "support" || key === "brim") return t(`print.${key}s.${v}`);
    if (key === "layer") return `${Number(v).toLocaleString(i18n.language)} mm`;
    return String(v);
  };
  const row = (label: string, from: string, to: string) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>{from}</td>
      <td>{to}</td>
    </tr>
  );
  const group = (title: string, rows: React.ReactNode[]) =>
    rows.length > 0 && (
      <tbody>
        <tr className="compare-group"><th colSpan={3} scope="rowgroup">{title}</th></tr>
        {rows}
      </tbody>
    );
  const profiles = both.map((v) => `${v.profileName}, ${t(`profile.state.${v.calibrated}`)}`);
  const same = result && !result.params.length && !result.print.length && !result.clearances.length && !result.codeChanged && profiles[0] === profiles[1];

  return (
    <section className="compare" aria-label={t("compare.open")} data-testid="compare-panel">
      {button}
      <table className="compare-table">
        <thead>
          <tr>
            <td />
            {both.map((v, side) => (
              <th key={side} scope="col">
                <Thumb id={part.id} n={v.n} has={v.hasThumbnail} />
                <select
                  aria-label={t(side ? "compare.right" : "compare.left")}
                  value={v.n}
                  onChange={(e) => setPicked(side ? [a, Number(e.target.value)] : [Number(e.target.value), b])}
                  data-testid={`compare-${side ? "right" : "left"}`}
                >
                  {part.history.map((h) => (
                    <option key={h.n} value={h.n} disabled={h.n === (side ? a : b)}>
                      v{h.n}
                    </option>
                  ))}
                </select>
                <span className="muted small compare-date">{new Date(v.createdAt).toLocaleDateString(i18n.language)}</span>
              </th>
            ))}
          </tr>
        </thead>
        {result && (
          <>
            {group(t("compare.params"), result.params.map((c) => row(c.label, c.from, c.to)))}
            {group(t("profile.title"), [
              ...(profiles[0] !== profiles[1] ? [row(t("compare.profile"), profiles[0]!, profiles[1]!)] : []),
              ...result.clearances.map((c) => row(clearanceLabel(c.what), `${fixed(c.from, 2)} mm`, `${fixed(c.to, 2)} mm`)),
            ])}
            {group(t("print.title"), result.print.map((c) => row(t(`print.${c.key}`), printValue(c.key, c.from), printValue(c.key, c.to))))}
          </>
        )}
        {both.some((v) => v.feedback.length > 0) && (
          <tbody>
            <tr className="compare-group"><th colSpan={3} scope="rowgroup">{t("compare.ratings")}</th></tr>
            <tr data-testid="compare-ratings">
              <td />
              {both.map((v, side) => (
                <td key={side}>
                  {v.feedback.length ? (
                    <ul>
                      {v.feedback.map((f) => (
                        <li key={f.id} className={`rating rating-${f.rating}`}>
                          <RatingText f={f} />
                          {f.note && <span className="muted"> – {f.note}</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="muted">{t("compare.notRated")}</span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        )}
      </table>
      {result?.codeChanged && <p className="muted small">{t("library.codeChanged")}</p>}
      {same && <p className="muted small" data-testid="compare-same">{t("compare.same")}</p>}
      {error && <p className="chat-note error">{error}</p>}
    </section>
  );
}
