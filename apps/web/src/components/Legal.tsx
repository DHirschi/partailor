import { ANALYTICS, SOURCE_URL, STATIC, SUPPORT_URL } from "../mode";
/**
 * Legal notice (Impressum, § 5 DDG) and privacy policy for the browser-only build, written for an
 * operator in Germany. The operator's details are not in the repository: they come from build
 * variables (VITE_LEGAL_*), and placeholders show where they are missing. The texts are German,
 * as German law requires; the English UI says so.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";

export type LegalPage = "impressum" | "datenschutz";
const PAGES: LegalPage[] = ["impressum", "datenschutz"];

const env = import.meta.env;
const placeholder = (v: string | undefined, label: string) => v?.trim() || `[${label}]`;
export const OPERATOR = {
  name: placeholder(env.VITE_LEGAL_NAME, "Name"),
  /** Lines separated by "|", e.g. "Musterstraße 1|12345 Musterstadt". */
  address: env.VITE_LEGAL_ADDRESS?.trim() ? env.VITE_LEGAL_ADDRESS.split("|").map((l) => l.trim()) : ["[Straße und Hausnummer]", "[PLZ Ort]"],
  email: placeholder(env.VITE_LEGAL_EMAIL, "E-Mail-Adresse"),
  /** Who serves the site, e.g. "Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA". */
  host: placeholder(env.VITE_LEGAL_HOST, "Hoster mit Anschrift"),
};
/** Date the privacy policy was last revised. */
const REVISED = "Dezember 2026";

/** The legal page named in the address (#impressum, #datenschutz), so the pages can be linked directly. */
function fromHash(): LegalPage | undefined {
  const h = window.location.hash.slice(1);
  return (PAGES as string[]).includes(h) ? (h as LegalPage) : undefined;
}

export function useLegalPage(): [LegalPage | undefined, (p: LegalPage | undefined) => void] {
  const [page, setPage] = useState(fromHash);
  useEffect(() => {
    const onHash = () => setPage(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const open = (p: LegalPage | undefined) => {
    if (p) window.location.hash = p;
    else history.replaceState(null, "", window.location.pathname + window.location.search);
    setPage(p);
  };
  return [page, open];
}

export function LegalLinks({ onOpen }: { onOpen: (p: LegalPage) => void }) {
  const { t } = useTranslation();
  return (
    <nav className="legal-links" data-testid="legal-links">
      {/* Legal notice and privacy policy only for the public Partailor Online. */}
      {STATIC &&
        PAGES.map((p) => (
          <a key={p} href={`#${p}`} onClick={(e) => { e.preventDefault(); onOpen(p); }}>
            {t(`legal.${p}`)}
          </a>
        ))}
      <a href={SOURCE_URL} target="_blank" rel="noreferrer" data-testid="source-link">
        {t("legal.source")}
      </a>
      <a href="licenses.txt" target="_blank" rel="noreferrer" data-testid="licenses-link">
        {t("legal.licenses")}
      </a>
    </nav>
  );
}

export function LegalDialog({ page, onClose }: { page: LegalPage; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="settings legal" onClose={onClose} data-testid="legal-dialog">
      <div className="settings-head">
        <h2>{t(`legal.${page}`)}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      <section>
        {!i18n.language.startsWith("de") && <p className="muted">{t("legal.germanOnly")}</p>}
        <div lang="de">{page === "impressum" ? <Impressum /> : <Datenschutz />}</div>
      </section>
    </dialog>
  );
}

function Operator() {
  return (
    <p>
      {OPERATOR.name}
      {OPERATOR.address.map((line) => (
        <span key={line}>
          <br />
          {line}
        </span>
      ))}
    </p>
  );
}

function Mail() {
  return OPERATOR.email.startsWith("[") ? <>{OPERATOR.email}</> : <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
}

function Impressum() {
  return (
    <>
      <h3>Angaben gemäß § 5 DDG</h3>
      <Operator />
      <h3>Kontakt</h3>
      <p>
        E-Mail: <Mail />
      </p>
      <h3>Hinweis</h3>
      <p>
        Partailor ist ein privat betriebenes, kostenloses Werkzeug ohne Werbung. Für die Passgenauigkeit und Belastbarkeit gedruckter Teile
        wird keine Gewähr übernommen; prüfe Maße und Passungen vor dem Einsatz. Teile, die Lasten tragen oder für die Sicherheit wichtig
        sind (Wandhalterungen, Halter, alles über Personen), musst du selbst prüfen und testen.
      </p>
    </>
  );
}

function Datenschutz() {
  return (
    <>
      <h3>Kurz gesagt</h3>
      <p>
        Partailor läuft vollständig in deinem Browser. Deine Teile, Profile, Gespräche und Fotos werden nicht an uns übertragen. Es gibt keine
        Cookies und kein Tracking.{" "}
        {ANALYTICS
          ? "Wie oft die Seite aufgerufen wird, zählen wir mit Cloudflare Web Analytics, ohne Cookies und ohne Profile (siehe unten)."
          : "Es gibt keine Besucheranalyse und keine eingebundenen Inhalte anderer Anbieter."}{" "}
        Nur wenn du für den KI-Entwurf selbst einen API-Key einträgst, sendet dein Browser deine Anfragen direkt an den gewählten KI-Anbieter.
      </p>

      <h3>Verantwortlicher</h3>
      <Operator />
      <p>
        E-Mail: <Mail />
      </p>

      <h3>Hosting und Server-Protokolle</h3>
      <p>Diese Website wird ausgeliefert von: {OPERATOR.host}.</p>
      <p>
        Beim Aufruf verarbeitet der Hoster technisch notwendige Daten, die dein Browser automatisch sendet: IP-Adresse, Datum und Uhrzeit,
        abgerufene Datei, übertragene Datenmenge, Browser und Betriebssystem. Das ist nötig, um die Seite auszuliefern und vor Angriffen zu
        schützen (Art. 6 Abs. 1 lit. f DSGVO). Wir werten diese Daten nicht aus. Der Hoster löscht sie nach seinen Fristen. Werden dabei Daten
        in ein Land außerhalb der EU übertragen, geschieht das auf Grundlage eines Angemessenheitsbeschlusses oder der
        EU-Standardvertragsklauseln.
      </p>

      <h3>Speicherung in deinem Browser</h3>
      <p>
        Was du in Partailor anlegst (Teile mit Versionen, Code, Vorschaubildern, Gesprächen und Druck-Rückmeldungen, Passungsprofile,
        Spracheinstellung), speichert die App im Speicher deines Browsers auf deinem Gerät (IndexedDB und localStorage). Diese Speicherung ist
        für die von dir gewünschte Funktion unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG); die Daten verlassen dein Gerät nicht. Du kannst
        sie jederzeit löschen, indem du die Website-Daten in deinem Browser entfernst. Sicherungsdateien lädst du selbst herunter und
        verwaltest sie selbst.
      </p>

      <h3>Fotos</h3>
      <p>
        Fotos, die du im Chat auswählst, werden in deinem Browser verkleinert und nur dort verarbeitet. Sie gehen nirgendwohin, solange du sie
        nicht selbst in einen KI-Chat hochlädst oder mit eigenem API-Key an einen KI-Anbieter sendest (siehe unten).
      </p>

      <h3>KI-Chats (claude.ai, ChatGPT, Gemini, Le Chat)</h3>
      <p>
        Für den KI-Entwurf kopierst du einen Text und fügst ihn selbst in einen KI-Chat deiner Wahl ein; der Link öffnet die Seite des
        jeweiligen Anbieters (Anthropic, OpenAI, Google oder Mistral AI). Partailor überträgt dabei nichts. Für die Nutzung des Chats gelten
        die Datenschutzhinweise seines Anbieters.
      </p>

      <h3>KI-Entwurf mit eigenem API-Key (Anthropic, OpenAI, OpenRouter)</h3>
      <p>
        Statt des Kopier-Modus kannst du einen eigenen API-Key eines KI-Anbieters eintragen: Anthropic PBC (Claude, USA), OpenAI OpCo, LLC
        (USA) oder OpenRouter, Inc. (USA). Der Key wird nur im Speicher deines Browsers abgelegt (localStorage) und nie an uns übertragen. Wenn
        du eine Nachricht sendest, schickt dein Browser sie direkt an den gewählten Anbieter, zusammen mit dem, was der Entwurf braucht: deine
        Nachricht und Maße, angehängte Fotos, den Code des aktuellen Teils, die Werte deines Passungsprofils sowie, wenn eingeschaltet, Vorschaubilder
        der gerenderten Teile. Das geschieht auf deine Anforderung (Art. 6 Abs. 1 lit. b DSGVO); die Abrechnung läuft über dein Konto beim
        Anbieter. Wir erhalten davon nichts. Für die Verarbeitung beim Anbieter gelten dessen Datenschutzhinweise und Nutzungsbedingungen; die
        Übermittlung in die USA stützt sich auf das EU-US Data Privacy Framework oder die EU-Standardvertragsklauseln des Anbieters. Du
        entfernst den Key in den Chat-Einstellungen („Key entfernen“) oder indem du die Website-Daten löschst.
      </p>

      {ANALYTICS && (
        <>
          <h3>Besucherstatistik (Cloudflare Web Analytics)</h3>
          <p>
            Um zu sehen, wie oft Partailor genutzt wird, verwenden wir Cloudflare Web Analytics von Cloudflare, Inc., 101 Townsend St, San
            Francisco, CA 94107, USA. Ein kleines Skript meldet beim Aufruf der Seite die aufgerufene Adresse, die verweisende Seite, Browser,
            Betriebssystem und Gerätetyp, das ungefähre Land sowie Ladezeiten. Es setzt keine Cookies, speichert nichts auf deinem Gerät, und
            Cloudflare bildet daraus keine Profile und verwendet die IP-Adresse nicht für die Statistik. Wir sehen nur zusammengefasste Zahlen.
            Rechtsgrundlage ist unser berechtigtes Interesse, die Nutzung der Seite zu verstehen und sie zu verbessern (Art. 6 Abs. 1 lit. f DSGVO).
            Cloudflare ist unter dem EU-US Data Privacy Framework zertifiziert. Wenn du das nicht möchtest, blockiert ein Werbe- oder
            Tracking-Blocker das Skript; Partailor funktioniert ohne es genauso.
          </p>
        </>
      )}

      <h3>Toleranz-Atlas (GitHub)</h3>
      <p>
        Nach einer Kalibrierung kannst du deine Passungswerte im Toleranz-Atlas teilen. Der Link öffnet ein vorausgefülltes Formular auf
        GitHub (GitHub, Inc., USA). Partailor überträgt dabei nichts; erst wenn du das Formular selbst abschickst, ist es öffentlich unter
        deinem GitHub-Konto sichtbar. Übernommen werden nur Drucker, Material, Düse, Spielmaße und der Monat der Kalibrierung, frei von
        Rechten (CC0). Für GitHub gelten dessen Datenschutzhinweise.
      </p>

      <h3>Teile per Link oder QR-Code teilen</h3>
      <p>
        Wenn du ein Teil teilst, steckt es im Link selbst, im Teil der Adresse nach dem „#“: Vorlage oder Code, geänderte Maße und der Name
        des Teils. Dieser Teil der Adresse wird beim Öffnen nicht an uns oder den Hoster übertragen, und wir speichern geteilte Teile nicht.
        Dein Passungsprofil ist nicht enthalten. Wer den Link hat, kann das Teil öffnen; für den Weg, auf dem du ihn verschickst (zum Beispiel
        einen Messenger), gelten die Datenschutzhinweise des jeweiligen Anbieters.
      </p>

      <h3>Problem melden (GitHub)</h3>
      <p>
        „Problem melden“ öffnet ein vorausgefülltes Formular auf GitHub (GitHub, Inc., USA) mit der Version von Partailor und der Kennung
        deines Browsers. Diese Angaben gehen beim Öffnen des Links an GitHub. Öffentlich wird die Meldung erst, wenn du sie selbst abschickst.
        Für GitHub gelten dessen Datenschutzhinweise.
      </p>

      {SUPPORT_URL && (
        <>
          <h3>Freiwillige Unterstützung (Ko-fi)</h3>
          <p>
            Der Link zum Unterstützen führt zu Ko-fi, einem externen Anbieter. Partailor bindet nichts von Ko-fi ein; erst wenn du den Link
            öffnest, verarbeitet Ko-fi deine Daten nach seinen eigenen Datenschutzhinweisen. Unterstützt du Partailor dort, sehen wir, was
            Ko-fi uns dazu mitteilt, etwa den angegebenen Namen, deine Nachricht und den Betrag. Die Zahlung wickelt Ko-fi mit seinen
            Zahlungsdienstleistern ab.
          </p>
        </>
      )}

      <h3>Deine Rechte</h3>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–21
        DSGVO) sowie das Recht, dich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Da wir keine personenbezogenen Daten
        von dir speichern, betrifft das vor allem die Server-Protokolle beim Hoster.
      </p>
      <p className="muted">Stand: {REVISED}</p>
    </>
  );
}
