import { fitKey, hasProbe, mateFits, type Fit, type FitProfile, type FitUse, type Mate } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * The fits the shown part uses, as a report before printing: each with its clearance from the profile, whether that
 * clearance is calibrated and how many prints rated it, and a test piece (small ring or frame) to print first.
 */
export function ProbeList({ fits, profile, counts, onDownload, onPlate, disabled }: {
  fits: FitUse[];
  profile?: FitProfile;
  counts?: Record<Mate, Record<Fit, number>>;
  onDownload: (u: FitUse) => Promise<void>;
  onPlate?: (u: FitUse) => Promise<void>;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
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
  return (
    <details className="probe" data-testid="probe">
      <summary>
        {t("probe.title", { count: fits.length })}
        {open > 0 && <span className="probe-warn" data-testid="probe-uncalibrated"> · {t("probe.uncalibratedCount", { count: open })}</span>}
      </summary>
      <p className="muted">{t("probe.hint")}</p>
      <ul>
        {fits.map((u) => {
          const key = fitKey(u);
          const size = u.kind === "gap" ? t(`probe.gap.${u.mate}`) : u.kind === "pocket" ? `${u.size.map(num).join(" × ")} mm` : `Ø ${num(u.size[0]!)} mm`;
          const what = t(u.kind === "gap" ? `probe.gapPiece.${u.mate}` : u.kind === "peg" ? "probe.peg" : u.kind === "round" ? (u.mate === "printed" ? "probe.ringPeg" : "probe.ring") : "probe.frame");
          return (
            <li key={key}>
              <span>
                <strong>{size}</strong> · {t(`fit.${u.fit}`)} · {t(`feedback.mateShort.${u.mate}`)}
                {profile && (
                  <small data-testid="probe-clearance">
                    {t("probe.clearance", { mm: num(Number(mateFits(profile, u.mate)[u.fit].toFixed(2))) })}
                    {" · "}
                    {uncalibrated(u) ? <span className="probe-warn">{t(hasProbe(u) ? "probe.uncalibrated" : "probe.uncalibratedGap")}</span> : t("profile.src.calibrated")}
                    {counts?.[u.mate][u.fit] ? ` · ${t("profile.prints", { count: counts[u.mate][u.fit] })}` : ""}
                  </small>
                )}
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
            </li>
          );
        })}
      </ul>
    </details>
  );
}
