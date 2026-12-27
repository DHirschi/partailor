import { useTranslation } from "react-i18next";
import { STATIC } from "../mode";
import { nextSteps, START_STEPS, type StartStep } from "../welcome";
import { Icon } from "./Icon";

interface Props {
  done: readonly StartStep[];
  /** One of its buttons was used already. */
  begun: boolean;
  /** The open part is saved, as by a download: the last step is then rating it. */
  downloaded: boolean;
  onStep: (step: StartStep) => void;
  onHelp: () => void;
  onClose: () => void;
  className?: string;
}

/** Leads through the first part: ticks off what is done and offers what comes next, until the first rating. */
export function StartCard({ done, begun, downloaded, onStep, onHelp, onClose, className = "" }: Props) {
  const { t } = useTranslation();
  const underWay = begun || done.length > 0;
  const id = `welcome-title-${className}`;
  return (
    <section className={`welcome ${className} ${underWay ? "under-way" : ""}`} aria-labelledby={id} data-testid="welcome">
      <div className="welcome-head">
        <h2 id={id}>{t("help.welcome.title")}</h2>
        <button className="link" onClick={onClose} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      {!underWay && <p className="small">{t(`help.welcome.intro.${STATIC ? "online" : "server"}`)}</p>}
      <ol className="small">
        {START_STEPS.map((step, i) => {
          const ticked = done.includes(step);
          return (
            <li key={step}>
              <button type="button" className={`start-step ${ticked ? "done" : ""}`} onClick={() => onStep(step)} data-testid={`start-${step}`}>
                <span className="start-mark" aria-hidden>{ticked ? <Icon name="check" size={12} /> : i + 1}</span>
                <span>{t(`help.welcome.steps.${step}`)}{ticked && <span className="sr-only"> ({t("help.welcome.done")})</span>}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {!done.includes("calibrate") && !done.includes("part") && <p className="small muted start-hint">{t("help.welcome.meanwhile")}</p>}
      <div className="welcome-actions">
        {nextSteps(done).map((step, i) => (
          <button key={step} className={i === 0 ? "primary" : ""} onClick={() => onStep(step)} data-testid={i === 0 ? "start-next" : "start-also"}>
            {t(`help.welcome.go.${step === "rate" && !downloaded ? "download" : step}`)}
          </button>
        ))}
        {!underWay && <button onClick={onHelp}>{t("help.welcome.more")}</button>}
      </div>
    </section>
  );
}
