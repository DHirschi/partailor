# Partailor Server

Calibrate once, and everything you design fits – in Partailor, OpenSCAD or your AI assistant. Clearances come from
a fit profile you calibrate once per printer and material, and that learns from how your prints fitted.

## Use

After starting the add-on, open **Partailor** in the Home Assistant sidebar. Home Assistant handles the login, so
there is no separate password inside the sidebar. In the Home Assistant app on your phone it works the same way.

First steps:

1. Pick your material in the profile box and print the calibration plate (*Calibrate*), then rate the holes.
2. Start from a template or describe a part in the *AI design* tab.
3. Save parts to the library; record how each print fitted, and Partailor suggests better clearances.

## Filament from the AMS

With the [Bambu Lab integration](https://github.com/greghesp/ha-bambulab) (HACS) installed, Partailor reads which AMS
slot is active and sets the material (PLA, PETG, ABS/ASA, TPU) for you, with a short note. A material you pick by
hand stays until the AMS changes again. An own material with the filament's name, such as *PETG-CF*, is found by itself;
for others, choose it in the profile once and tap *Always*. This also works for filaments Partailor has no profile for,
such as nylon. ⚙︎ → *AMS* shows the slot and switches this off. With several Bambu Lab
printers, the one chosen in the profile counts, found by its model; for two of the same model, or a printer that is
not found, choose it under ⚙︎ → *AMS*. For this, Partailor reads states and device names from Home Assistant (`homeassistant_api`); restart the add-on once after the update that brings it.

When the printer reports a finished print, Partailor asks how it fitted (beta). Without a print status it asks two hours
after the export.

**On the phone (beta):** choose one or more phones with the Home Assistant app under ⚙︎ → *AMS* → *Ask on the phone*,
and they get a notification with *Fits*, *Too tight* and *Too loose* when the print is done. The answer goes into the
part's ratings. If a part has several fits, a second notification leads to Partailor, where you choose the one that was
too tight or too loose. Off until you choose a phone; *Send a test* checks the way there and back. Like all
notifications of the app they pass through its push service, with the part's name in them.

## Dashboard card

The [Partailor card](https://github.com/DHirschi/partailor-card) shows the last print that waits for a rating, with *Fits*,
*Too tight* and *Too loose*, and the state of your profile. In HACS → ⋮ → *Custom repositories* add
`https://github.com/DHirschi/partailor-card` with the type *Dashboard*, download it, reload the page and add the card
**Partailor** to a dashboard. It needs *Show in sidebar* and an administrator account.

## Sensors

⚙︎ → *AMS* → *Sensors in Home Assistant* adds two sensors for dashboards and automations, off at first:

- `sensor.partailor_open_ratings`: how many prints wait for a rating, with their names in the attribute `parts`.
- `sensor.partailor_profile`: `none`, `partial` or `full`, how far the profile is calibrated, with printer, material,
  nozzle and number of ratings as attributes.

They are updated every minute. After a restart of Home Assistant they are back within a minute, and switching them off
removes them. The sensors and the notifications above are all that Partailor sends to Home Assistant.

## AI design

AI design uses Claude or any OpenAI-compatible API. Enter an Anthropic API key in the AI tab (create one in the
Claude Console at platform.claude.com), or set up another service under *Other AI*: OpenAI, Mistral, OpenRouter, or
a model on your own computer with Ollama (use the computer's address, e.g. `http://192.168.1.20:11434/v1`, not
`localhost`). Keys are stored in the add-on's data folder and never sent to the browser. Without a key, the copy
mode works with a chat subscription (Claude, ChatGPT, Gemini, Le Chat).

## AI assistants (MCP)

Claude Code, Claude Desktop, Cursor and other MCP apps can design with your fit profile on your own subscription:
⚙︎ → *AI assistants* switches it on and shows the address, a token and the setup for each app. The assistant reaches
the add-on directly, not through the sidebar: share port `8080` (see *Use in your home network* below) and use
`http://<your Home Assistant>:8080/mcp`. The token is required on every request; the assistant can
read profiles and templates, render and save parts, never delete anything. *May read my parts*, off at first, also lets
it open parts from your library to work on them.

## Use in your home network (optional)

Partailor opens in the Home Assistant sidebar by default. You can also share it in your home network, so that it
opens on any computer, phone or tablet at its own address, for example `http://homeassistant.local:8080`, without
Home Assistant around it. This also lets you add it to the home screen as its own app, and AI assistants (MCP) need
it.

1. **Set a password first (recommended).** Open Partailor in the sidebar, then ⚙︎ → *Password* → *Set password*.
   Direct access does not go through the Home Assistant login: without a password, anyone in your network can
   open Partailor, see your parts and use your AI key. With a password, Partailor asks for it once on every new
   device; the sidebar keeps working without it.
2. **Share the port.** Settings → Add-ons → *Partailor Server* → *Configuration*. Under *Network*, enter `8080`
   (or another free port) and click *Save*.
3. **Restart the add-on** (*Info* → *Restart*).
4. **Open it** at `http://<your Home Assistant>:<port>`, for example `http://homeassistant.local:8080` or
   `http://192.168.1.10:8080` with the IP address of your Home Assistant. On iPhone/iPad: Safari → Share → *Add to
   Home Screen*.

Without a password, Partailor only answers to IP addresses and local names such as `homeassistant.local`, to keep
web pages on other domains away from it; with a password, every name works.

To stop sharing, clear the port under *Network*, save, and restart the add-on. The sidebar is not affected.

Keep this port inside your home network: do not forward it on your router. From outside, open Partailor through
Home Assistant's remote access (it then goes through the Home Assistant login) or a VPN.

## Data and backups

Profiles, the part library and settings are kept in the add-on's data folder and are part of Home Assistant
backups. Home Assistant stops Partailor for the moment of a backup and starts it again, so the copy is complete; an AI
request running at that moment is cut off. Inside Partailor, ⚙︎ → *Download backup* writes everything to one file that any Partailor (also Partailor
Online) can restore.

## Updates

Updates appear in Home Assistant like for any add-on. The update button inside Partailor is not used here.

## Source and license

[github.com/dhirschi/partailor](https://github.com/dhirschi/partailor), GNU AGPL-3.0 or later.
