// Renders a preview image for every part template from the running app.
// Usage: start Partailor (e.g. `npm run dev:server` after `npm run build -w apps/web`), then
//   npm run thumbs -w apps/web            (or THUMBS_URL=http://host:8080 npm run thumbs -w apps/web)
// Writes apps/web/src/assets/templates/<id>.jpg and <id>.dark.jpg (dark theme); commit them with the template change.
// THUMBS_ONLY=snapLidBox,hinge renders only those templates.
const path = require("node:path");
const { chromium } = require("playwright");

const url = process.env.THUMBS_URL ?? "http://localhost:8080/";
const out = path.resolve(__dirname, "../src/assets/templates");
const only = process.env.THUMBS_ONLY ? new Set(process.env.THUMBS_ONLY.split(",")) : undefined;

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  // Phone layout: the 3D view spans the full width.
  for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 400, height: 560 }, deviceScaleFactor: 1, locale: "en", colorScheme: scheme });
  await page.goto(url);
  await page.getByTestId("bbox").waitFor({ timeout: 120000 });
  await page.locator("nav button", { hasText: "Templates" }).click();
  const ids = await page.locator('[data-testid^="template-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.slice("template-".length)).filter((id) => id !== "search" && id !== "stl"));
  if (only) ids.splice(0, ids.length, ...ids.filter((id) => only.has(id)));
  await page.addStyleTag({ content: "body.thumb .stage .overlay, body.thumb .stage .pane-toggle, body.thumb .stage .viewer-tools, body.thumb .stage .fullscreen-toggle { visibility: hidden !important; } body.thumb .phone-nav { display: none !important; }" });
  for (const id of ids) {
    if (!(await page.getByTestId("templates").isVisible())) await page.locator("nav button", { hasText: "Templates" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByTestId(`template-${id}`).click();
    // On a phone the 3D view only shows on the Adjust tab
    if (!(await page.locator(".stage canvas").first().isVisible())) await page.locator("nav button", { hasText: "Adjust" }).click();
    await page.evaluate(() => document.body.classList.add("thumb"));
    await page.waitForTimeout(4000); // render and camera fit
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = await page.locator(".stage canvas").first().boundingBox();
    const h = Math.min(box.height, (box.width * 3) / 4);
    const w = (h * 4) / 3;
    const file = path.join(out, scheme === "dark" ? `${id}.dark.jpg` : `${id}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 82, clip: { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h } });
    await page.evaluate(() => document.body.classList.remove("thumb"));
    console.log("wrote", path.relative(process.cwd(), file));
  }
  await page.close();
  }
  await browser.close();
})();
