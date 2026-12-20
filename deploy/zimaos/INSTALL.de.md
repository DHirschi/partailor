# Partailor auf ZimaOS installieren (per Terminal)

Die Installation über den App Store scheitert, weil ZimaOS Image-Downloads über chinesische Spiegelserver
(`ghcr.1panel.live`) umleitet, die in Europa nicht erreichbar sind. Über das Terminal lädt Docker direkt von `ghcr.io`.

## Vorbereitung (einmalig)

1. **GitHub-Token:** github.com → Settings → Developer settings → Personal access tokens → *Tokens (classic)* →
   *Generate new token (classic)*. Nur `read:packages` anhaken, Token kopieren.
2. **SSH einschalten:** ZimaOS → Einstellungen → Entwicklermodus → SSH-Zugriff aktivieren.
3. **Fehlgeschlagene App entfernen:** In „Meine Apps“ Partailor deinstallieren (falls noch vorhanden).

## Installation

Auf dem Laptop ein Terminal öffnen (Mac: *Terminal*, Windows: *PowerShell*) und anmelden:

```bash
ssh <zima-benutzer>@<zima-ip>
```

Dann auf dem Zima:

```bash
sudo docker login ghcr.io -u DHirschi
# Passwort = der GitHub-Token (beim Einfügen wird nichts angezeigt, einfach Enter drücken)

sudo docker run -d --name partailor --restart unless-stopped -p 8080:8080 -v /DATA/AppData/partailor:/data -v /var/run/docker.sock:/var/run/docker.sock -v /DATA/.docker:/run/docker-config:ro ghcr.io/dhirschi/partailor:latest
```

Den `docker run`-Befehl als **eine Zeile** einfügen. Die beiden hinteren `-v` sind für den Update-Knopf in der App:
Zugriff auf Docker und auf deinen `docker login`, damit Partailor das private Image selbst laden kann. Auf ZimaOS
speichert `sudo docker login` den Login in `/DATA/.docker` (das Systemlaufwerk mit `/root` ist schreibgeschützt).
Prüfen: `sudo ls /DATA/.docker` zeigt `config.json`.

> **Was der Docker-Zugriff bedeutet:** Wer Docker steuern kann, hat praktisch volle Kontrolle über das ganze NAS
> (OWASP: „gleichbedeutend mit Root-Zugriff“). Partailor nutzt ihn nur für den Update-Knopf, und der ist nur mit
> gesetztem Passwort freigegeben; Anfragen von fremden Webseiten weist der Server ab. Setz darum immer ein Passwort
> (siehe unten). Wer das nicht möchte, lässt die beiden hinteren `-v` weg: Partailor läuft dann genauso, nur ohne
> Update-Knopf. Aktualisiert wird dann mit den drei Befehlen unter „Update“ (neues Image laden, Container neu
> anlegen; die Daten bleiben).

Ist Port 8080 schon belegt (Fehlermeldung „port is already allocated“), statt `-p 8080:8080` z. B. `-p 8380:8080`
verwenden und unten 8380 statt 8080 öffnen.

## Prüfen

- `http://<zima-ip>:8080/api/selftest` im Browser → `"ok":true`
- `http://<zima-ip>:8080` öffnen, im Bereich „KI-Entwurf“ den Anthropic-API-Key eintragen – oder ohne Key
  „Stattdessen claude.ai nutzen“ wählen: Partailor erstellt dann den Prompt, du fügst ihn in claude.ai ein
  (läuft über dein Pro-Abo) und kopierst die Antwort zurück
- Handy: dieselbe Adresse im WLAN, dann „Zum Home-Bildschirm“

## Passwort

In der App oben rechts auf ⚙︎ → *Passwort festlegen*. Danach fragt Partailor auf jedem neuen Gerät danach
(einmal pro Gerät, die Anmeldung hält ein Jahr). Ohne Passwort kann jeder in deinem WLAN die App und deinen
API-Key nutzen.

Passwort vergessen:

```bash
sudo docker exec partailor node dist/cli.js reset-password
```

## Update

> **Installiert, als die App noch Print2Fit hieß?** Dein Container heißt weiter `print2fit` und deine Daten liegen
> weiter in `/DATA/AppData/print2fit`. Setze in allen Befehlen hier diese beiden Namen ein, nur das Image heißt jetzt
> `ghcr.io/dhirschi/partailor`. Der Update-Knopf stellt das Image von selbst um: Nach dem ersten Update bietet er
> gleich ein zweites an, danach läuft die App unter dem neuen Image.

In der App oben rechts auf ⚙︎ (bei einer neuen Version steht dort „Update“) → *Jetzt aktualisieren*. Partailor lädt
die neue Version, ersetzt seinen Container mit denselben Einstellungen und lädt die Seite neu. Startet die neue
Version nicht, läuft automatisch die bisherige weiter. Der Knopf erscheint erst, wenn ein Passwort gesetzt ist,
weil er Docker auf dem Zima steuert.

Ohne Knopf (oder wenn der Container ohne die beiden Docker-`-v` gestartet wurde), je eine Zeile:

```bash
sudo docker pull ghcr.io/dhirschi/partailor:latest
sudo docker rm -f partailor
# danach den docker-run-Befehl von oben erneut ausführen; die Daten in /DATA/AppData/partailor bleiben erhalten
```

## Fehlersuche

- Logs: `sudo docker logs --tail 50 partailor`
- Läuft er? `sudo docker ps --filter name=partailor`
- `denied` beim Herunterladen: `docker login` wiederholen und prüfen, dass der Token `read:packages` hat
- Update-Knopf meldet einen Fehler beim Laden: der GitHub-Token ist abgelaufen → `sudo docker login ghcr.io -u DHirschi`
  mit neuem Token wiederholen, danach klappt der Knopf wieder (kein Neustart nötig)
