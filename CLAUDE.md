# Partailor: notes for Claude

Self-hosted web app that designs functional 3D-printable parts (OpenSCAD) that fit the first time, using the
printer's calibrated tolerance profile. See README.md for features and layout. Formerly called Print2Fit.

## Workflow for a change

1. Implement, with tests next to the code (vitest in every workspace).
2. Check: `npm run typecheck`, `npm test --workspaces --if-present`, `npm run build`.
3. For UI changes, look at it in a real browser: `npm run build -w apps/web`, then
   `cd apps/server && npx tsx test/e2e-server.ts` (port 8080, temporary data dir) and drive it with Playwright,
   including an iPhone viewport. Check for page errors.
4. The `image` workflow tests every push to `main` and publishes the Docker image.

## Conventions

- UI strings live in `apps/web/src/i18n.ts`, always in English and German.
- Part code: Customizer parameters at the top, `include <partailor.scad>`, fits via the library (`fit_hole`, …),
  and a `// @i18n de` block (`text => Übersetzung`) translating every shown parameter name, description, group and
  dropdown label. The template tests enforce this for `packages/scad-lib/templates`.
- Wall-mounted templates put the wall side at the back (+y), so previews show the front.
- Template preview images: `npm run thumbs -w apps/web` with the app running on :8080.
- Inputs need a font size of at least 16px on touch devices, or iOS zooms in.
- Download file names are ASCII only (umlauts transliterated).
- Every function users see has a help article: `apps/web/src/help/articles/<id>.<en|de>.md`, listed in
  `help/articles.ts`. A new function gets one, or a step in an existing one; keep them under 150 words. Bold words must
  be the labels in the app (tested), so adapt the article when a label changes.
- Changes users notice get a short EN/DE entry in `apps/web/src/changes.ts` ("What's new" after an update): five to seven
  points per update, each with the help article that says more.

## Never break existing installs

Existing installs hold real data. Keep these working:

- Parts that `include <print2fit.scad>` (alias for `partailor.scad`), backups with format `print2fit-backup`,
  `print2fit.db` (moved to `partailor.db` on start), browser storage keys `print2fit.*` (moved to `partailor.*`).
- Existing installs run from `ghcr.io/dhirschi/print2fit`; the workflow publishes both image names, and the update
  button moves them to `ghcr.io/dhirschi/partailor`. Their container and data folder keep the old name `print2fit`.
- Database changes need migrations; backup restore only adds, never overwrites.

## Editions

Two editions from one code base, under AGPL-3.0: **Partailor Server** (Docker, SQLite, AI with API key,
self-hosted, also as Home Assistant add-on) and **Partailor Online** (static build, `VITE_STATIC=true`, data only in
the browser). `/online/` in the server image stays only until Partailor Online is published.

- The web app uses relative paths (`api/...`, Vite base `./`) so it also runs in a sub-folder, as behind the Home
  Assistant sidebar (Ingress). Never use absolute `/api` or `/assets` URLs in the web app.
- Home Assistant add-on: `repository.yaml` and `homeassistant/partailor/`. When a change should reach add-on users,
  add an entry with the next version (YYYY.M.N) at the top of `CHANGELOG.md`. Never change `version` in `config.yaml` by
  hand: the image workflow publishes the image, then commits the version to `main`, so Home Assistant never offers an
  update that cannot be downloaded yet. Fetch and merge `main` before the next change.
