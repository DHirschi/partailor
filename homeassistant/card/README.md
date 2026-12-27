# Partailor card for Home Assistant

A dashboard card for the add-on [Partailor Server](https://github.com/dhirschi/partailor): rate how your last print
fitted, right where you see it, and see the state of your fit profile.

- Shows the latest print that waits for a rating, with its picture: *Fits*, *Too tight*, *Too loose*. If a part has several
  fits, the card asks which one it was.
- Shows printer, material, nozzle, calibration and number of ratings, and opens Partailor.
- English and German, in the colours of your theme.

## Requirements

- The add-on Partailor Server 2026.12.58 or newer, with *Show in sidebar* switched on.
- An administrator account: Home Assistant shows Partailor only to administrators, so for other accounts the card says so.

## Installation

Through HACS, from [partailor-card](https://github.com/DHirschi/partailor-card), which holds the released copy of this file.
By hand:

1. Copy `partailor-card.js` to the folder `config/www` of Home Assistant.
2. Settings → Dashboards → ⋮ → *Resources* → add `/local/partailor-card.js` as a JavaScript module.
3. Reload the page, edit a dashboard, *Add card* → **Partailor**.

As YAML; `printer` is only needed to show a single one of several printers:

```yaml
type: custom:partailor-card
printer: Bambu Lab P2S
```

The card is one plain JavaScript file without a build step or dependencies. It talks only to the add-on, over the same
connection as the sidebar (Ingress). Its tests are in `apps/server/test/ha-card.test.ts`. License: AGPL-3.0.

To release a change: raise `VERSION`, copy the file to `dist/` in partailor-card and publish a release with the same number.
