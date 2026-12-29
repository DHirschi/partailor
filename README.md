# Partailor

**Calibrate once, and everything you design fits – in Partailor, OpenSCAD or your AI assistant.**

<p align="center">
  <img src="docs/images/screenshot-desktop.jpg" width="74%" alt="Partailor on the desktop: a box with a snap-on lid, its sliders, the profile and the template gallery">
  <img src="docs/images/screenshot-iphone.jpg" width="21%" alt="Partailor on an iPhone: a pipe clamp with its sliders">
</p>

Partailor keeps your printer's **fit profile**: how much clearance a press, slide or loose fit really needs on your
printer and material. You calibrate it once with a printed plate, and it learns from how your prints fitted. Every
part uses it instead of a guessed number, through fits such as `fit_hole(8, "slide")`, wherever you design:

- **in Partailor**: pick one of 26 templates and move the sliders, or describe a part to the AI;
- **in OpenSCAD**, with the MIT-licensed fit library [`partailor.scad`](packages/scad-lib/README.md);
- **with your AI assistant**: Claude Code, Claude Desktop or Cursor design with your profile over MCP, on your own
  subscription;
- **with any other AI or CAD chat** (Claude, ChatGPT, Open Maker, …): *Copy for AI* in the profile gives it your
  clearances as text, and parts made there can be rated too, so the profile keeps learning;
- **on MakerWorld**: *Code → MakerWorld* turns a part into one file for MakerWorld's customizer, and your **fit
  code** (a short text shown in the profile) makes any such model use your clearances when pasted there;
- **for models from elsewhere**, the profile gives the hole compensation to set in Bambu Studio or OrcaSlicer.

Free software, with no account and no credits.

<p align="center">
  <img src="docs/images/demo.gif" width="72%" alt="A pipe clamp adjusted to pipes of 22 to 32 mm, its fit changed, dimensions shown and downloaded as 3MF">
  <br><sub>Adjusting a template: pipe diameter, fit, dimensions, download (<a href="docs/images/demo.mp4">MP4</a>)</sub>
</p>

**Try it:** open **[Partailor Online](https://partailor.partailor-app.workers.dev)**, the app in your browser with nothing to install, or run
**Partailor Server** on your own machine (Docker or Home Assistant add-on, [below](#install-partailor-server));
see [two editions](#two-editions).

## The fit loop

1. **Calibrate** once per printer, nozzle and material: print the hole plate, rate the holes, and the profile gets your
   printer's real clearances (printed into printed, around real objects, hole compensation). Further plates
   calibrate printed threads, heat-set inserts and screw holes.
2. **Design** from a template or with the AI; every fit uses the profile instead of a guessed number. Measure
   the object with calipers, or on a photo next to a bank card or ruler.
3. **Print** the 3MF. A few hours after the download Partailor asks: *Did you print it? How did it fit?*
4. **Rate** it (fits, too tight, too loose; which fit, against what). Ratings become a suggested clearance change;
   applying it moves the profile, and each clearance shows whether it is calibrated and from how many prints. When a
   fit that used to fit goes wrong three prints in a row, Partailor asks whether the nozzle or filament changed.

Other AI CAD tools pick fixed clearances, and the few that calibrate stop after the test print. Partailor keeps
learning from your real prints, on your own server, without credits.

## For everyone, not just Partailor users

- **The fit library on its own.** [`packages/scad-lib`](packages/scad-lib/README.md) is a small MIT-licensed
  OpenSCAD library (`fit_hole`, `fit_peg`, …) with a calibration plate. Print the plate, enter four numbers in
  `partailor_profile.scad`, and your own OpenSCAD models fit, no app needed. The
  [scad-lib workflow](.github/workflows/scad-lib.yml) packages it with the plates as STL;
  [docs/publish](docs/publish/calibration-plate.md) has texts for Printables and MakerWorld; started by hand, the
  workflow publishes a `scad-lib-*` release.
- **A skill for AI agents.** [`skills/partailor-fit`](skills/partailor-fit/SKILL.md) (MIT) teaches Claude Code, Codex,
  Cursor and other agents that read `SKILL.md` files to use your fit card in any CAD (OpenSCAD, build123d, CadQuery).
  Copy the folder into your agent's skills folder, for Claude Code `~/.claude/skills/`.
- **The tolerance atlas.** [`atlas/`](atlas/README.md) collects calibrated clearances per printer and material,
  free of rights (CC0). After calibrating, Partailor offers a prefilled GitHub form to share yours; once three prints
  of the same printer and material are in, their medians become the starting values for everyone, shown with their
  spread. They are only a start: every printer, spool and slicer profile differs a little, and your own calibration
  replaces them. A material you have not calibrated yet starts from your calibrated one on the same printer.
- **For designers.** Models built on `partailor.scad` and exported with *Code → MakerWorld* get a `fit_code`
  field: buyers who calibrated with Partailor paste their code and the model fits their printer; everyone else gets
  starting values with a tighter/looser choice. See [docs/publish/designers.md](docs/publish/designers.md).

> **Public beta.** The app works, and details still change. It is designed for a Bambu Lab P2S, but **not print-tested
> yet**: the starting clearances are only a start. So calibrate first, and print a small test piece before a big part.
> The parts marked *Beta* in the app are the least certain: the heat-set insert and screw calibration plates, the box
> with snap-on lid, the key tag, and the AMS material (Home Assistant add-on). Tell us what fits and what does not:
> [give feedback](https://github.com/dhirschi/partailor/issues/new/choose).

## Two editions

| | **Partailor Server** | **Partailor Online** |
|---|---|---|
| Runs | in Docker on your own machine (NAS, Raspberry Pi, PC, Home Assistant) | in the browser, no installation |
| Your data | on your server (SQLite), shared by every device in your network | only in this browser (IndexedDB); move it with a backup file |
| AI design | Claude or any OpenAI-compatible API (OpenAI, Mistral, OpenRouter, local Ollama) with your key: designs, renders and checks the result itself; or the copy mode with any AI chat (Claude, ChatGPT, Gemini, Le Chat) | Claude, OpenAI or OpenRouter with your own key, straight from the browser (the key stays there): designs, renders and checks the result itself; or the copy mode |
| Login, update button | yes | no |

Both come from this repository. Partailor Online runs at **https://partailor.partailor-app.workers.dev**; every server install also has a
copy under ⚙︎ → *Open Partailor Online*. To host your own copy, see
[Development](#development).

## Install Partailor Server

You need Docker. The image is built for amd64 and arm64.

```bash
curl -O https://raw.githubusercontent.com/dhirschi/partailor/main/docker-compose.yml
docker compose up -d
```

Then open `http://<host>:8080`. Or with plain Docker:

```bash
docker run -d --name partailor --restart unless-stopped -p 8080:8080 \
  -v partailor-data:/data ghcr.io/dhirschi/partailor:latest
```

| Setting | Default | |
|---|---|---|
| Port | `8080` | change the published port, e.g. `-p 8380:8080` |
| `/data` | volume | profiles, part library (`partailor.db`), settings; back it up or use ⚙︎ → *Download backup* |
| `ANTHROPIC_API_KEY` | – | optional; you can also enter the key in the app (stored in `/data/settings.json`, never sent to the browser) |
| `PARTAILOR_ALLOWED_HOSTS` | – | only needed without a password and with your own domain name (e.g. behind a reverse proxy): comma-separated names, `.example.com` for all below it. Without a password Partailor only answers to IP addresses and local names (`zimaos`, `*.local`, `*.lan`, …), so web pages on other domains cannot reach it (DNS rebinding) |
| `LOG_LEVEL` | `info` | server log level |

**First steps:** set a password (⚙︎) if others can reach your network, pick your material, print the calibration
plate (*Calibrate*) and rate the holes. For AI design, create an API key in the Claude Console at
platform.claude.com, or connect any OpenAI-compatible API (OpenAI, Mistral, OpenRouter, or a local model with
Ollama or LM Studio); a chat subscription does not include API access, but the copy mode works with it.

**Update:** with the Docker socket mounted (`-v /var/run/docker.sock:/var/run/docker.sock`, see the comments in
`docker-compose.yml`) and a password set, ⚙︎ → *Check again* → *Update now* replaces the container itself.
Otherwise `docker compose pull && docker compose up -d`. Access to the Docker socket amounts to root on the host;
leave the socket out if you would rather update by hand (the app works the same, without the button).

**Check:** `http://<host>:8080/api/selftest` tests OpenSCAD, the libraries and the preview renderer.

- **ZimaOS / CasaOS:** [`deploy/zimaos/INSTALL.de.md`](deploy/zimaos/INSTALL.de.md) (German) and an importable
  [`deploy/zimaos/docker-compose.yml`](deploy/zimaos/docker-compose.yml).
- **Home Assistant** (amd64, aarch64): Settings → Add-ons → Add-on Store → ⋮ → *Repositories* → add
  `https://github.com/dhirschi/partailor`, then install **Partailor Server**. It opens in the sidebar (Ingress,
  Home Assistant handles the login) and updates like any add-on. With the Bambu Lab integration (HACS) it sets the
  material from the active AMS slot and asks how a print fitted when the printer is done; the
  [Partailor card](https://github.com/DHirschi/partailor-card) (HACS) asks it on your dashboard. See
  [`homeassistant/partailor/DOCS.md`](homeassistant/partailor/DOCS.md).

The app works on phones and tablets too and can be installed as an app: iPhone/iPad Safari → Share → *Add to Home Screen*;
Mac Safari → File → *Add to Dock*; Chrome/Edge: install icon in the address bar.

## Features

- OpenSCAD (WASM, Manifold backend) runs in a Web Worker, with BOSL2 bundled
- Customizer parameters (`width = 40; // [10:1:100]`, dropdowns, checkboxes, groups) appear as sliders and fields
- 3D preview with part dimensions
- **Templates** (templates pane): pipe clamp, rod holder, cable clip, device holder, wall hook, shelf bracket, tool
  rack, leg cap, spacer, pipe connector (straight, elbow, tee, cross), hinge, cable grommet, drawer divider,
  sliding-lid box, press-lid box, snap-lid box, screw-top jar, battery holder, cable channel, hose adapter, handle / knob, bearing housing, magnet holder,
  rotary knob and shelf support, adjusted with sliders, no AI needed. Sources in
  `packages/scad-lib/templates`; after changing one, refresh its preview with `npm run thumbs -w apps/web`
  while the app runs on :8080.
- **Dimensions and measuring** in the 3D view: dimension lines for width, depth and height, and a measuring
  tool (tap two points on the part for the distance and its X/Y/Z parts).
- Export to **3MF** (millimetres; the parameters and source are stored as metadata) and STL. The 3MF carries
  **print settings** for Bambu Studio (layer height, walls, infill, pattern, supports, brim) as per-object
  settings; Claude picks them for each part as a `// @print ...` line in the code, and you can change them under
  *Print settings*. Printer and filament presets are chosen in Bambu Studio as usual. Separate pieces (box and lid,
  several caps side by side) become separate objects, so the slicer can move, rotate or skip each one.
- **Printers** (⚙︎ → *Printers*): the printer chosen in the profile also sets the build volume. About 30 common
  printers (Bambu Lab, Prusa, Creality, Elegoo, Anycubic, Voron) come with their width, depth and height; your own
  printers, or other sizes for a listed one, are added there with a rough speed class. The grid under the part has
  the plate's size, the plate bar arranges for it, and parts too large or too high for the printer get a warning
  under the preview and in the plate bar. Own printers are in the backup.
- **Own materials** (⚙︎ → *Materials*, or *Own material …* in the material list): a name such as PETG-CF and the
  material it behaves like, which gives the starting values. Each has its own fits and calibration; density and price
  per kg are optional. They are in the backup.
- **Own OpenSCAD libraries** (⚙︎ → *OpenSCAD libraries*): a `.scad` file or a whole library as a zip (up to 10 MB
  of code), there for `include <…>` and `use <…>` in every part, for AI designs and MCP renders. *Export* packs the ones a
  part uses, *Import* offers those that come with a part, and the backup holds them. The AI learns a library's modules
  only when you allow it.
- **Filament and time estimate** under *Print settings*: grams, metres, cost and a rough print time (by the
  printer's speed class) of the rendered part from its shape and the
  print settings (walls, top and bottom solid, the rest at the infill density; brim and supports left out, so the
  slicer may differ by 10–20 %). Spool prices, electricity and wear are entered under ⚙︎ → *Print costs*; each printer
  can have its own power, price, life and upkeep under *Printers*. They are kept with the library and in the backup.
- English and German UI, with a searchable help (**?** in the header): a short article for every function, with "Show me"
  leading to the place it is about; also a welcome card on the first start
- **Fit library [`partailor.scad`](packages/scad-lib/README.md)**: `fit_hole`, `fit_peg`, `fit_pocket`, `screw_hole`
  (through / heat-set insert / tap, socket or countersunk heads), `nut_trap`, `stock_hole` for bearings, magnets and battery cells by name, driven by a tolerance profile
- **Tolerance profiles** per material (PLA, PETG, ABS/ASA, TPU) for the Bambu Lab P2S. Switching material re-renders
  the part with the new clearances. Under *Clearances* each value shows its source (calibrated, estimated from
  another material, atlas, starting value) and the number of rated prints, and the hole compensation to set in the
  slicer for models from elsewhere (Partailor's own 3MF files set it to 0 on their objects).
- **Fits in this part**: under the export buttons, every fit the part uses with its clearance, marked when it is not
  calibrated yet, with a small test piece (ring, frame, pin, or bolt and nut) to print first. Rating
  the test piece counts for the profile like the rating of a part.
- **AI assistants over MCP** (Partailor Server, ⚙︎ → *AI assistants*, off by default): `/mcp` offers Claude Code,
  Claude Desktop, Cursor and other MCP apps the tools `get_fit_profile`, `design_guide`, `list_templates`,
  `render_template`, `render_code` (with an eight-view preview) and `save_part` (new parts or versions, never
  deletes). With a second switch, off by default, `list_parts` and `get_part` let them open parts from the library (code,
  values, preview, print ratings; never the design chat). Every request needs the token shown there; from outside the home network also an app password.
- **Calibration**: print a plate with 12 numbered holes of increasing clearance (plus a peg, or use a real object
  such as a drill bit shank), rate each hole as *doesn't fit / press / slide / loose*, and Partailor derives the
  clearances (and hole compensation) for the profile. A **thread test** (a bolt and eight numbered nuts with
  increasing clearance) calibrates printed threads separately; templates use it through `p2f_thread_gap`.
  **Insert and screw-hole plates** (rows of seven holes, e.g. M3 heat-set insert, M3 tapped, wood screw 3.5 mm)
  set the hole size per type and size; `screw_hole` uses it, with the average of a type for untested sizes.
- **Snap fits**: `snap_hook` and `snap_window` size a cantilever hook for the material's strain (PLA stiff, TPU
  soft), removable or permanent; the snap-lid box template uses them.
- **Adapt an STL**: load an STL or 3MF (e.g. from Printables). *Check the fit* lists its round holes, says whether your screw, magnet or
  bearing fits on your printer, and changes them. For new ones, tap *+ Feature* in the 3D view and then the surface where a
  fitted hole, a pocket for a magnet or ball bearing, or a screw hole (through, heat-set insert or tapped, with socket or countersunk head)
  goes in. Each feature sits square to the surface, goes as deep as the material there and is fine-tuned with
  sliders. The mesh is stored in the part code (up to 250,000 triangles), so library, backup and export keep working;
  the code view and the AI see it as one line. *Orient* lays a tapped face on the bed or turns the model in
  quarter turns; features turn with it.
- **Check** in the 3D view: a section plane (X, Y or Z, moved with a slider) to see holes and pockets inside,
  overhangs over 45° in red with their area, and walls under 0.8 mm (two lines) in violet.
- **AI design** (with your own API key): describe a part and add measured dimensions. The AI writes
  parametric code with the fit library, renders it (on the server, or in the browser in Partailor Online), looks at an eight-view preview image of the
  result, fixes errors and checks the size against your dimensions, then you refine it in the chat or with the sliders.
  With **Claude** (Opus 5.6, Sonnet 5.6 or Haiku 5.5 and the thoroughness are chosen in the chat) the cost of every
  message is shown. **Any OpenAI-compatible API** works too: OpenAI, Mistral, OpenRouter, or a model on your own
  computer with Ollama or LM Studio (the model needs tool calls; results depend a lot on the model). Set it up under
  *Other AI* in the chat; Partailor checks the connection and lists the server's models.
  **Measure on a photo** (📏 in the chat): mark a bank card or a ruler length as scale, then tap two points with a
  magnifier; the length goes into the measurements with its uncertainty.
  Up to four **photos** of the object can go along with a message (downscaled in the browser); the AI uses them
  for shape and layout and reads sizes only against a visible ruler or calipers (models set up without image input
  get neither photos nor preview images). *Send previews* in the chat settings switches the preview images off to
  save credit. In **Partailor Online** the key is stored only in the browser and requests go from there straight to
  Anthropic, OpenAI or OpenRouter (other services and local models need Partailor Server); the screen stays on while
  the AI works, since a locked phone would stop the page. The loop itself (`packages/core/src/design`) is the same
  code on the server and in the browser.
  **Without an API key**, the chat can run over your chat subscription instead (claude.ai, ChatGPT, Gemini or Le Chat):
  Partailor builds the prompt, you paste it into the chat and paste the answer back; Partailor renders the code and sends render errors
  and the bounding box back with the next prompt. The chat does not see the preview this way.
- **Library**: save parts with a name; every save is a numbered version with code, slider values, the profile
  it was made with, the AI conversation and a preview image. Downloading a 3MF or STL saves the part too (new
  parts are named after their template or request, changed parts get a new version). Open any version again, continue the chat, and record
  how each print fitted (*fits / too tight / too loose*, for which fit). Feedback printed with the current
  clearance turns into a suggested profile change you can apply with one click. Give parts tags (*Garden*,
  *Kitchen*, …) and tap them above the list to filter; the search finds names and tags. Sort by last change, newest or name,
  rename or remove a tag on all parts at once, and duplicate a part to start a variant. Stored in SQLite
  (`data/partailor.db`).
  In Partailor Online the library lives in the browser's IndexedDB instead; both sit behind one interface
  (`LibraryStore` in `packages/core/src/library.ts`) and pass the same contract tests.
  Partailor Online also works offline after the first visit (a service worker, `apps/web/sw/sw.js`, caches the
  build) and asks the browser to keep its data (`navigator.storage.persist()`); ⚙︎ → *Storage* shows the state.
- **Backup** (⚙︎): download the whole library and your profiles as one JSON file, and restore it on any
  installation. Restoring adds what is missing and never overwrites; API key and password are not included.
- **Code editor** (Code tab): colours and line numbers for OpenSCAD, find and replace (Ctrl+F or Cmd+F). Lines with an
  error or a warning are marked, and a click on the message in the console goes there. While you type it suggests
  names and parameters: OpenSCAD's own, the part's, and those of the libraries it includes (Ctrl+Space opens the list,
  Enter or a tap takes one). Arrows beside the line numbers fold blocks and long comments.
- **Share a part** (Code tab): *Export* writes the code with the current slider values as `.scad`, or as
  `.zip` with `partailor.scad` and your fit profile when the part uses the library, so it also opens in
  OpenSCAD. *Import…* reads a `.scad` or such a `.zip` (also from Printables) as a new part.
- **Password** (Partailor Server, optional, ⚙︎ in the header): with one set, every device logs in once (scrypt hash; a login ends after 90 days without use, with *Log out*, or for all devices with *Log out everywhere*).
  If `settings.json` is damaged, Partailor stays locked instead of dropping the password.
  Forgotten or damaged: `docker exec partailor node dist/cli.js reset-password`.
- **Update button** (Partailor Server in Docker): the app compares its image with the registry and, on request, pulls the new
  image and replaces its own container with the same settings via a short-lived helper container, rolling back if the
  new version doesn't start. Needs `-v /var/run/docker.sock:/var/run/docker.sock` (and the folder with the host's docker login, e.g. `-v /root/.docker:/run/docker-config:ro`, on ZimaOS `/DATA/.docker`,
  for a private image) and a password.
- Example part: a box with a sliding lid. Tests confirm the lid never collides with the box for any material or fit.

## Development

```bash
npm install          # also fetches BOSL2 (pinned tag) via git
npm run dev:server   # API on :8080 (AI design, profiles, library); data in ./apps/server/data
npm run dev          # web UI at http://localhost:5173 (proxies /api to :8080)
npm test             # all workspaces; the OpenSCAD tests render real geometry via WASM
npm run build && npm start         # production build on http://localhost:8080
docker build -t partailor .        # the image
```

**Partailor Online:** `npm run build:static -w apps/web` writes a static site to `apps/web/dist-static` for any web
space, also in a sub-folder (paths are relative; `VITE_BASE=/folder/` pins an absolute one). It shows a legal notice and privacy policy (German law) filled from
`VITE_LEGAL_NAME`, `VITE_LEGAL_ADDRESS` (lines separated by `|`), `VITE_LEGAL_EMAIL` and `VITE_LEGAL_HOST` at build
time; without them the build warns and the pages show placeholders. `VITE_SOURCE_URL` sets the source-code link
(default: this repository). `node scripts/check-online.mjs [--strict]` checks a build before it goes online
(relative paths, edition, BOSL2, and with `--strict` the legal details; `build.json` in the build records the
commit). The `online` workflow builds it on every push to `main` and offers it as the artifact
`partailor-online`, with the legal details from the repository secrets `LEGAL_NAME`, `LEGAL_ADDRESS`, `LEGAL_EMAIL`
and the variable `LEGAL_HOST`. The build also writes `_headers` with a strict Content-Security-Policy and other
security headers (`apps/web/build/online.ts`); `VITE_CF_ANALYTICS_TOKEN` adds cookieless Cloudflare Web Analytics
and mentions it in the privacy policy. Publishing on Cloudflare Workers (`deploy/cloudflare/wrangler.jsonc`) is
in the same workflow and runs only when the repository variable `ONLINE_DEPLOY` is `true`. Every server install
also serves it under `/online/` (⚙︎ → *Open Partailor Online*) with its own browser storage.

Templates live in `packages/scad-lib/templates`; `npm run makerworld -w packages/scad-lib` turns each into one
self-contained `.scad` for online customizers such as MakerWorld's, as *Code → MakerWorld* does in the app for any
part (see [docs/publish](docs/publish/templates.md)).
After changing one, refresh its preview with
`npm run thumbs -w apps/web` while the app runs on :8080. App icons: `apps/web/scripts/app-icons.cjs`.

## Layout

```
apps/web           React + Vite UI, OpenSCAD render worker, browser library (IndexedDB)
apps/server        Fastify: serves the UI, runs the AI design loop (Claude or OpenAI-compatible), stores profiles and the part library (SQLite)
packages/core      Pure TS: customizer parser, fits, library interface, prompts, 3MF writer, AI design loop (core/design)
packages/scad-lib  partailor.scad fit library, templates, default profile (+ render tests)
atlas/             tolerance atlas: shared clearances (CC0), read into packages/core/src/atlasData.ts
scripts/           fetch-bosl2.mjs, atlas.ts (adds atlas entries, regenerates atlasData.ts)
```

## Support

Partailor is a hobby project: free, without ads or tracking. If it helps you, you can buy me a coffee on
[Ko-fi](https://ko-fi.com/partailor). Everything stays free either way.

## Contributing

Ideas, bug reports and printed-fit experiences are welcome as [issues](https://github.com/dhirschi/partailor/issues).
Calibrated clearances for your printer help everyone through the [tolerance atlas](atlas/README.md). For code: the
workflow is in [`CLAUDE.md`](CLAUDE.md) (tests next to the code, `npm run typecheck`, `npm test`, `npm run build`);
UI texts come in English and German (`apps/web/src/i18n.ts`). A fork sets its own support link with
`VITE_SUPPORT_URL` (`none` hides it). Screenshots and the demo above:
`npm run screenshots -w apps/web` with the app running on :8080.

## Security

Partailor Server is made for your home network. Do not open it to the internet directly (no port forwarding):
it has one shared password, no HTTPS of its own, and with the Docker socket mounted for updates a break-in would
reach the whole host. From outside, use a VPN such as WireGuard or Tailscale, or, for the add-on, Home Assistant's
remote access.

Please report vulnerabilities privately, see [SECURITY.md](SECURITY.md).

## License

Partailor is free software under the [GNU Affero General Public License v3.0 or later](LICENSE). If you run a
modified version as a service for others, you have to offer them its source code; the app links to its source in
the sidebar (`VITE_SOURCE_URL` for your fork).

Exceptions: the OpenSCAD fit library (`partailor.scad`, `partailor_profile.scad`, `print2fit.scad`,
`calibration.scad`) is under the [MIT licence](packages/scad-lib/LICENSE), so you can use it in any model. The
tolerance atlas data in `atlas/` is [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

**Your parts belong to you.** What you design with Partailor is yours to use, share and sell; the AGPL covers
Partailor itself, not your parts, which only include the MIT-licensed library.

Partailor Online runs OpenSCAD compiled to WebAssembly (GPL-2.0-or-later). The source of the shipped build is kept
as the release `openscad-source-<version>` of this repository (workflow `openscad-source`).

Bundled components:

- [openscad-wasm-prebuilt](https://github.com/lorenzowritescode/openscad-wasm): GPL-2.0-or-later (OpenSCAD)
- [BOSL2](https://github.com/BelfrySCAD/BOSL2): BSD-2-Clause
