// Renders the logo into PNGs: app icons in public/ (home screen, install) from scripts/app-icon.svg, and the
// Home Assistant add-on's icon and logo from public/favicon.svg.
// Usage: node apps/web/scripts/app-icons.cjs
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

const appIcon = fs.readFileSync(path.join(__dirname, "app-icon.svg"), "utf8");
const glyph = fs.readFileSync(path.join(__dirname, "../public/favicon.svg"), "utf8");
const addon = path.join(__dirname, "../../../homeassistant/partailor");
const tile = (size) => `<div style="width:${size}px;height:${size}px;border-radius:${size * 0.22}px;background:#fff7ed;display:flex;align-items:center;justify-content:center">${glyph.replace("<svg ", `<svg width="${size * 0.72}" height="${size * 0.72}" `)}</div>`;
const shots = [
  ...[["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]].map(([file, size]) => ({
    out: path.join(__dirname, "../public", file), w: size, h: size, transparent: false,
    html: appIcon.replace("<svg ", `<svg style="display:block;width:${size}px;height:${size}px" `),
  })),
  { out: path.join(addon, "icon.png"), w: 128, h: 128, transparent: true, html: tile(128) },
  {
    out: path.join(addon, "logo.png"), w: 250, h: 100, transparent: true,
    html: `<div style="height:100px;display:flex;align-items:center;gap:14px;padding-left:12px;font:700 30px -apple-system,Helvetica,Arial,sans-serif;color:#1c1917">${tile(64)}Partailor</div>`,
  },
];

(async () => {
  const browser = await chromium.launch();
  for (const s of shots) {
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${s.html}`);
    await page.screenshot({ path: s.out, omitBackground: s.transparent });
    await page.close();
  }
  await browser.close();
})();
