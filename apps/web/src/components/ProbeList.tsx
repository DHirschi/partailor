import { HelpLink } from "../help/HelpLink";
import { fitKey, hasProbe, mateFits, type Fit, type FitProfile, type FitUse, type Mate } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { probesToPrint } from "../part/probes";
import type { PrintReminder } from "../part/reminders";
import { useFitSize } from "./fitLabel";
import { HeldNote, type HeldRating } from "./HoldCard";
import { RateProbe } from "./RateProbe";

/**
 * The fits the shown part uses, as a report before printing: each with its clearance from the profile, whether that
 * clearance is calibrated and how many prints rated it, and a test piece (small ring or frame) to print first. An
 * exported test piece can be rated right here.
 */
export function ProbeList({ fits, profile, counts, holds = [], printed, onRated, onError, onDownload, onDownloadAll, onPlate, disabled }: {
  fits: FitUse[];
  profile?: FitProfile;
  counts?: Record<Mate, Record<Fit, number>>;
  /** Whether press fits lasted, shown at the fit. */
  holds?: readonly HeldRating[];
  /** The exported test piece of a fit that waits for its rating. */
  printed: (u: FitUse) => PrintReminder | undefined;
  onRated: (print: PrintReminder) => void;
  onError: (e: Error) => void;
  onDownload: (u: FitUse) => Promise<void>;
  /** Several as one file. */
  onDownloadAll: (uses: FitUse[]) => Promise<void>;
  onPlate?: (u: FitUse) => Promise<void>;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const sizeOf = useFitSize();
  const [busy, setBusy] = useState<string>();
  if (fits.length === 0) return null;
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } finally {
      setBusy(undefined);
    }
  };
  const num = (n: number) => String(n).replace(".", t("probe.decimal"));
  const uncalibrated = (u: FitUse) => !!profile && !profile.calibratedAt[u.mate];
  const open = fits.filter(uncalibrated).length;
  const together = probesToPrint(fits, profile, counts);
  return (
    <div className="with-help">
      <details className="probe" data-testid="probe">
        <summary>
          {t("probe.title", { count: fits.length })}
          {open > 0 && <span className="probe-warn" data-testid="probe-uncalibrated"> · {t("probe.uncalibratedCount", { count: open })}</span>}
        </summary>
        <p className="muted">{t("probe.hint")}</p>
        <ul>
          {fits.map((u) => {
            const key = fitKey(u);
            const waiting = printed(u);
            const rated = counts?.[u.mate][u.fit] ?? 0;
            const what = t(u.kind === "gap" ? `probe.gapPiece.${u.mate}` : u.kind === "peg" ? "probe.peg" : u.kind === "round" ? (u.mate === "printed" ? "probe.ringPeg" : "probe.ring") : "probe.frame");
            return (
              <li key={key}>
                <span>
                  <strong>{sizeOf(u)}</strong> · {t(`fit.${u.fit}`)} · {t(`feedback.mateShort.${u.mate}`)}
                  {profile && (
                    <small data-testid="probe-clearance">
                      {t("probe.clearance", { mm: num(Number(mateFits(profile, u.mate)[u.fit].toFixed(2))) })}
                      {" · "}
                      {uncalibrated(u) ? <span className="probe-warn">{t(hasProbe(u) && !rated ? "probe.uncalibrated" : "probe.uncalibratedGap")}</span> : t("profile.src.calibrated")}
                      {rated ? ` · ${t("profile.prints", { count: rated })}` : ""}
                    </small>
                  )}
                  {profile && <HeldNote holds={holds} mate={u.mate} fit={u.fit} clearance={mateFits(profile, u.mate)[u.fit]} />}
                  <small>{what}</small>
                </span>
                {hasProbe(u) && <span className="probe-actions">
                  {onPlate && (
                    <button disabled={disabled || busy !== undefined} onClick={() => run(`plate:${key}`, () => onPlate(u))} data-testid={`probe-plate-${key}`}>
                      {busy === `plate:${key}` ? "…" : t("plate.add")}
                    </button>
                  )}
                  <button disabled={disabled || busy !== undefined} onClick={() => run(key, () => onDownload(u))} data-testid={`probe-${key}`}>
                    {busy === key ? "…" : "3MF"}
                  </button>
                </span>}
                {waiting?.probe && (
                  <div className="probe-rate" data-testid={`probe-rate-${key}`}>
                    <RateProbe key={waiting.partId} probe={waiting.probe} name={waiting.partId} label={t("probe.printed")} onSaved={() => onRated(waiting)} onError={onError} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {together.uses.length > 1 && (
          <button className="probe-all" disabled={disabled || busy !== undefined} onClick={() => run("all", () => onDownloadAll(together.uses))} data-testid="probe-all">
            {busy === "all" ? "…" : t(together.all ? "probe.all" : "probe.allUnsure", { count: together.uses.length })}
          </button>
        )}
      </details>
      <HelpLink id="test-pieces" about={t("help.places.probe")} />
    </div>
  );
}
