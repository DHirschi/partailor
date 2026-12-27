import { filamentLabel, materialKey, MATERIALS, materialName } from "@partailor/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errorText";
import { chooseAmsPrinter, followAms, lastFilament, loadedMaterial, rememberFilament, setFollowAms } from "../ams";
import { useOwnMaterials } from "../materials";
import { filament, haSensors, printAsk, setHaSensors, setPrintAsk, testPrintAsk, type FilamentAnswer, type HaSensors, type PrintAsk } from "../system/api";

/** Home Assistant add-on: which filament the AMS of the profile's printer has loaded, and whether the material follows it. */
export function AmsSection({ printer }: { printer: string }) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<FilamentAnswer | undefined>(() => lastFilament());
  const [follow, setFollow] = useState(() => followAms());
  const [error, setError] = useState<string>();
  const own = useOwnMaterials();
  useEffect(() => {
    let current = true;
    filament(printer).then((a) => current && setAnswer(a), () => undefined);
    return () => {
      current = false;
    };
  }, [printer]);
  if (!answer || (!answer.available && answer.reason === "not_addon")) return null;
  const active = answer.available ? answer.active : null;
  const loaded = loadedMaterial(active);
  const filaments = answer.available ? answer.filaments : [];
  const label = active && filamentLabel(active);
  const status = !answer.available
    ? t(answer.reason === "no_api" ? "ams.noApi" : "ams.error")
    : answer.slots === 0
      ? t("ams.noSlots")
      : answer.why
        ? t(`ams.${answer.why}`, { printer })
        : !active
        ? t("ams.noneActive")
        : loaded
          ? t("ams.active", { slot: active.label, filament: label, material: materialName(loaded) })
          : t("ams.unknown", { slot: active.label, type: active.type });
  /** What was chosen for filaments that are not loaded now. */
  const others = filaments.filter((f) => materialKey(f.filament) !== materialKey(label ?? ""));
  const matched = answer.available ? answer.printers.find((p) => p.id === answer.match) : undefined;
  // One printer that belongs to the profile's needs no choice.
  const choosing = answer.available && answer.printers.length > 0 && (answer.printers.length > 1 || answer.choice !== null || !answer.match);
  async function change(what: Promise<FilamentAnswer>) {
    setError(undefined);
    try {
      setAnswer(await what);
    } catch (e) {
      setError(errorText(e));
    }
  }
  const choose = (device: string) => change(chooseAmsPrinter(printer, device || null));
  const remember = (filament: string, material: string | null) => change(rememberFilament(printer, filament, material));
  return (
    <section id="settings-ams" data-testid="ams">
      <h3>{t("ams.title")} <span className="beta-chip" title={t("beta.untested")}>Beta</span></h3>
      <p className="small" data-testid="ams-status">
        {active?.color && <span className="ams-swatch" style={{ background: active.color }} aria-hidden="true" />}
        {status}
      </p>
      {answer.available && choosing && (
        <label className="field">
          <span>{t("ams.printer", { printer })}</span>
          <select data-testid="ams-printer" value={answer.choice ?? ""} onChange={(e) => void choose(e.target.value)}>
            <option value="">{answer.choice === null && matched ? t("ams.autoIs", { name: matched.name }) : t("ams.auto")}</option>
            {answer.printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            {answer.choice && answer.choice !== "none" && !answer.printers.some((p) => p.id === answer.choice) && <option value={answer.choice}>{t("ams.gone")}</option>}
            <option value="none">{t("ams.noAms")}</option>
          </select>
        </label>
      )}
      {active && label && (
        <label className="field">
          <span>{t("ams.material", { filament: label })}</span>
          <select data-testid="ams-material" value={active.remembered && loaded ? materialName(loaded) : ""} onChange={(e) => void remember(label, e.target.value || null)}>
            <option value="">{t("ams.auto")}</option>
            {MATERIALS.map((m) => <option key={m} value={m}>{m}</option>)}
            {own.length > 0 && (
              <optgroup label={t("materials.own")}>
                {own.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {others.length > 0 && (
        <details className="small" data-testid="ams-filaments">
          <summary>{t("ams.filaments", { count: others.length })}</summary>
          <ul className="ams-filaments">
            {others.map((f) => (
              <li key={f.filament}>
                <span>{f.filament} → {f.material}</span>
                <button type="button" className="link" aria-label={t("ams.forgetName", { filament: f.filament })} onClick={() => void remember(f.filament, null)}>{t("ams.forget")}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="error small">{error}</p>}
      {answer.available && answer.slots > 0 && (
        <label className="choice">
          <input
            type="checkbox"
            checked={follow}
            data-testid="ams-follow"
            onChange={(e) => {
              setFollow(e.target.checked);
              setFollowAms(e.target.checked);
            }}
          />
          {t("ams.follow")}
        </label>
      )}
      <PhoneQuestion />
      <Sensors />
    </section>
  );
}

/** "mobile_app_annas_iphone" as "annas iphone". */
const phoneName = (service: string) => service.replace(/^mobile_app_/, "").replaceAll("_", " ");

/** Which phones Home Assistant asks how a print fitted, when the printer is done. Nothing is sent before one is chosen. */
function PhoneQuestion() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<PrintAsk>();
  const [error, setError] = useState<string>();
  /** The time of the test, while its answer is awaited. */
  const [testing, setTesting] = useState<number>();
  useEffect(() => {
    let current = true;
    printAsk().then((s) => current && setState(s), () => undefined);
    return () => {
      current = false;
    };
  }, []);
  const answer = state?.available ? state.testAnswer : undefined;
  useEffect(() => {
    if (testing === undefined || answer) return;
    const timer = setInterval(() => {
      if (Date.now() - testing > 5 * 60_000) setTesting(undefined);
      else printAsk().then(setState, () => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [testing, answer]);
  if (!state?.available) return null;
  const act = async (what: () => Promise<void>) => {
    setError(undefined);
    try {
      await what();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const { chosen, phones } = state;
  return (
    <div data-testid="print-ask">
      <h4>{t("ams.ask.title")}</h4>
      <p className="muted small">{t("ams.ask.text")}</p>
      {phones.length === 0 && <p className="small">{t(state.reachable ? "ams.ask.noPhones" : "ams.error")}</p>}
      {phones.map((p) => (
        <label key={p} className="choice">
          <input
            type="checkbox"
            checked={chosen.includes(p)}
            data-testid={`print-ask-${p}`}
            onChange={(e) => {
              const next = e.target.checked ? [...chosen, p] : chosen.filter((x) => x !== p);
              void act(async () => {
                setTesting(undefined);
                setState({ ...state, chosen: next });
                try {
                  setState(await setPrintAsk(next, i18n.language));
                } catch (err) {
                  setState(state);
                  throw err;
                }
              });
            }}
          />
          {phoneName(p)}
        </label>
      ))}
      {chosen.length > 0 && (
        <button
          data-testid="print-ask-test"
          onClick={() => void act(async () => {
            await testPrintAsk().catch(() => {
              throw new Error(t("ams.ask.notSent"));
            });
            setState(await printAsk());
            setTesting(Date.now());
          })}
        >
          {t("ams.ask.test")}
        </button>
      )}
      {/* The server keeps the answer: also shown when the settings were closed meanwhile. */}
      {(testing !== undefined || answer) && <p className="small" role="status" data-testid="print-ask-status">{answer ? t("ams.ask.answered", { answer: t(`feedback.${answer}`) }) : t("ams.ask.sent")}</p>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

/** The dashboard card has a repository of its own, for HACS; its source is in homeassistant/card. */
const CARD_URL = "https://github.com/DHirschi/partailor-card";

/** Where to get the dashboard card, and switches the sensors on that Partailor keeps up to date in Home Assistant. */
function Sensors() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<HaSensors>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let current = true;
    haSensors().then((s) => current && setState(s), () => undefined);
    return () => {
      current = false;
    };
  }, []);
  if (!state?.available) return null;
  return (
    <div data-testid="ha-sensors">
      <h4>{t("ams.sensors.title")}</h4>
      <p className="muted small">{t("ams.sensors.card")} <a href={CARD_URL} target="_blank" rel="noreferrer" data-testid="ha-card-link">{t("ams.sensors.cardLink")}</a></p>
      <p className="muted small">{t("ams.sensors.text")}</p>
      <label className="choice">
        <input
          type="checkbox"
          checked={state.enabled}
          data-testid="ha-sensors-on"
          onChange={(e) => {
            const enabled = e.target.checked;
            setError(undefined);
            setState({ ...state, enabled });
            setHaSensors(enabled, i18n.language).then(setState, (err: unknown) => {
              setState(state);
              setError(errorText(err));
            });
          }}
        />
        {t("ams.sensors.on")}
      </label>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
