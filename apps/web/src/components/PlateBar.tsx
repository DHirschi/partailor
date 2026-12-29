import { HelpLink } from "../help/HelpLink";
import { useTranslation } from "react-i18next";
import { downloadBlob } from "../download";
import { useCosts } from "../costs";
import { useOwnMaterials } from "../materials";
import { useMemo } from "react";
import { formatDuration, materialName, nozzleOf, oversize, SPEED_FACTOR, type PrinterSpec } from "@partailor/core";
import { buildPlate3mf, pieceSize, plateCost, plateCount, plateGrams, plateLayout, plateSeconds } from "../plate/export";
import { clearPlate, platePrints, type PlatePrint, removeFromPlate, setPlateCount, setPlateView, usePlate, usePlateView } from "../plate/store";
import { fixed } from "../num";
import { toast } from "../toast";
import { Icon } from "./Icon";

/** The collected print plate: pieces with their count, total filament and cost, one 3MF for all, for the chosen printer. */
export function PlateBar({ printer, onDownloaded }: { printer: PrinterSpec; onDownloaded: (prints: PlatePrint[]) => void }) {
  const { t, i18n } = useTranslation();
  const items = usePlate();
  const costs = useCosts();
  const ownMaterials = useOwnMaterials();
  const view = usePlateView();
  const plates = useMemo(() => plateLayout(items, printer.volume, printer.name).plates, [items, printer.volume, printer.name]);
  const seconds = useMemo(() => plateSeconds(items, plates, SPEED_FACTOR[printer.speed]), [items, plates, printer.speed]);
  const tooBig = useMemo(() => new Set(items.filter((i) => oversize(pieceSize(i.positions), printer.volume).length > 0).map((i) => i.id)), [items, printer.volume]);
  if (items.length === 0) return null;
  const materials = [...new Set(items.map(materialName))];
  const nozzles = [...new Set(items.map(nozzleOf))].sort();
  const count = plateCount(items);
  const grams = plateGrams(items);
  const num = (n: number, digits: number) => n.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (n: number) => `${num(n, 2)} ${costs.currency}`.trim();
  const cost = plateCost(items, seconds, costs, printer, ownMaterials);
  const summary = [
    plates > 1 ? t("plate.piecesOnPlates", { count, plates }) : t("plate.pieces", { count }),
    `≈ ${num(grams, grams < 10 ? 1 : 0)} g`,
    ...(cost?.total === undefined ? [] : [cost.missing.length ? `${money(cost.total)} + ${t("print.cost.filament")}` : money(cost.total)]),
    formatDuration(seconds),
  ].join(" · ");
  const parts = (["filament", "power", "wear"] as const).flatMap((k) => (cost[k] === undefined ? [] : [`${t(`print.cost.${k}`)} ${money(cost[k])}`]));

  const download = () => {
    const date = new Date().toISOString().slice(0, 10);
    const name = `${t("plate.file")}_${count}_${date}`;
    const { blob, plates } = buildPlate3mf(items, name, printer.volume, printer.name);
    downloadBlob(blob, `${name}.3mf`);
    onDownloaded(platePrints(items));
    toast(plates > 1 ? t("plate.downloadPlates", { count: plates }) : t("toast.download", { kind: "3MF" }));
  };

  return (
    <div className="with-help">
      <details className="plate-bar" data-testid="plate-bar" open={view.open} onToggle={(e) => setPlateView({ open: (e.target as HTMLDetailsElement).open })}>
        <summary>
          <strong>{t("plate.title")}</strong> <span className="plate-summary">{summary}</span>
        </summary>
        {plates > 1 && (
          <div className="plate-tabs" role="group" aria-label={t("plate.which")}>
            {Array.from({ length: plates }, (_, i) => (
              <button key={i} type="button" className={Math.min(view.plate, plates - 1) === i ? "active" : ""} aria-pressed={Math.min(view.plate, plates - 1) === i} onClick={() => setPlateView({ plate: i })} data-testid={`plate-tab-${i + 1}`}>
                {i + 1}
              </button>
            ))}
          </div>
        )}
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <span className="plate-name">
                <span className="plate-title">{i.name}</span>
                <span className="muted small">{materialName(i)}{i.nozzle ? ` · ${fixed(i.nozzle, 1)} mm` : ""}</span>
                {tooBig.has(i.id) && <span className="plate-warn" data-testid="plate-too-big">⚠ {t("plate.tooBig")}</span>}
              </span>
              <span className="plate-count">
                <button type="button" onClick={() => setPlateCount(i.id, i.count - 1)} aria-label={t("plate.less")}>−</button>
                <span data-testid="plate-count">{i.count}</span>
                <button type="button" onClick={() => setPlateCount(i.id, i.count + 1)} aria-label={t("plate.more")}>+</button>
              </span>
              <button type="button" className="link" onClick={() => removeFromPlate(i.id)} aria-label={t("plate.remove")}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
        {materials.length > 1 && <p className="chat-note" data-testid="plate-mixed">{t("plate.mixed", { materials: materials.join(", ") })}</p>}
        {nozzles.length > 1 && <p className="chat-note" data-testid="plate-nozzles">{t("plate.nozzles", { nozzles: nozzles.map((n) => fixed(n, 1)).join(" / ") })}</p>}
        <div className="plate-actions">
          <button className="primary" onClick={download} aria-label={t("plate.downloadLabel")} data-testid="plate-download"><span className="label-long">{t("plate.download")}</span><span className="label-short">{t("plate.downloadShort")}</span></button>
          <button onClick={() => clearPlate()} data-testid="plate-clear">{t("plate.clear")}</button>
        </div>
        {parts.length > 0 && (
          <p className="small" data-testid="plate-cost-parts">
            {parts.join(" · ")}
            {cost.missing.length > 0 && <span className="muted"> · {t("plate.noPrice", { materials: cost.missing.join(", ") })}</span>}
          </p>
        )}
        <p className="muted small">{t("plate.hint", { printer: printer.name, w: printer.volume[0], d: printer.volume[1] })}</p>
      </details>
      <HelpLink id="plate" about={t("plate.title")} />
    </div>
  );
}
