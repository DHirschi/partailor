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
hand stays until the AMS changes again; ⚙︎ → *AMS* shows the slot and switches this off. Partailor only reads states
from Home Assistant for this (`homeassistant_api`); restart the add-on once after the update that brings it.

## AI design

AI design uses Claude or any OpenAI-compatible API. Enter an Anthropic API key in the AI tab (create one in the
Claude Console at platform.claude.com), or set up another service under *Other AI*: OpenAI, Mistral, OpenRouter, or
a model on your own computer with Ollama (use the computer's address, e.g. `http://192.168.1.20:11434/v1`, not
`localhost`). Keys are stored in the add-on's data folder and never sent to the browser. Without a key, the copy
mode works with a chat subscription (Claude, ChatGPT, Gemini, Le Chat).

## AI assistants (MCP)

Claude Code, Claude Desktop, Cursor and other MCP apps can design with your fit profile on your own subscription:
⚙︎ → *AI assistants* switches it on and shows the address, a token and the setup for each app. The assistant reaches
the add-on directly, not through the sidebar: set port `8080` under *Network* in the add-on's configuration (see
below) and use `http://<your Home Assistant>:8080/mcp`. The token is required on every request; the assistant can
read profiles and templates, render and save parts, never delete anything.

## Direct access (optional)

To open Partailor without Home Assistant (for example as its own app on the home screen), set a port under
*Network* in the add-on's configuration, e.g. `8080`, and **set a password in Partailor first** (⚙︎ → Password):
direct access does not go through the Home Assistant login.
Keep this port inside your home network: do not forward it on your router. From outside, open Partailor
through Home Assistant's remote access (it then goes through the Home Assistant login) or a VPN.

## Data and backups

Profiles, the part library and settings are kept in the add-on's data folder and are part of Home Assistant
backups. Inside Partailor, ⚙︎ → *Download backup* writes everything to one file that any Partailor (also Partailor
Online) can restore.

## Updates

Updates appear in Home Assistant like for any add-on. The update button inside Partailor is not used here.

## Source and license

[github.com/dhirschi/partailor](https://github.com/dhirschi/partailor), GNU AGPL-3.0 or later.
