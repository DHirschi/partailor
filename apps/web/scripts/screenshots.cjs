// Screenshots and a short demo for the README and link previews, from the running app.
// Usage: start Partailor on :8080 (e.g. `cd apps/server && npx tsx test/e2e-server.ts` after `npm run build -w apps/web`),
// then `npm run screenshots -w apps/web` (SHOTS_URL=http://host:8080/ for another address).
// Writes docs/images/screenshot-{desktop,iphone}[-dark].jpg and, with ffmpeg installed, docs/images/demo.{gif,mp4}.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium, devices } = require("playwright");

const url = process.env.SHOTS_URL ?? "http://localhost:8080/";
const out = path.resolve(__dirname, "../../../docs/images");
const GL = ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"];

async function start(page) {
  await page.goto(url);
  await page.getByTestId("bbox").waitFor({ timeout: 120000 });
  await page.getByRole("button", { name: "Start", exact: true }).click().catch(() => {});
}

async function openTemplate(page, name, phone) {
  if (phone) await page.locator("nav button", { hasText: "Templates" }).click();
  else if ((await page.getByRole("tab", { name: "Templates" }).getAttribute("aria-selected")) !== "true") {
    await page.getByRole("tab", { name: "Templates" }).click();
  }
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
  await page.waitForTimeout(3500);
}

async function shots(browser) {
  for (const scheme of ["light", "dark"]) {
    const suffix = scheme === "dark" ? "-dark" : "";
    const desk = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1, locale: "en", colorScheme: scheme });
    await start(desk);
    await openTemplate(desk, "Box with snap-on lid", false);
    // keep the gallery open next to the part
    if ((await desk.getByRole("tab", { name: "Templates" }).getAttribute("aria-selected")) !== "true") await desk.getByRole("tab", { name: "Templates" }).click();
    await desk.waitForTimeout(1500);
    await desk.screenshot({ path: path.join(out, `screenshot-desktop${suffix}.jpg`), type: "jpeg", quality: 85 });
    await desk.close();

    const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: "en", colorScheme: scheme });
    const phone = await ctx.newPage();
    await start(phone);
    await openTemplate(phone, "Pipe clamp", true);
    await phone.locator("nav button", { hasText: "Adjust" }).click();
    await phone.waitForTimeout(2500);
    await phone.screenshot({ path: path.join(out, `screenshot-iphone${suffix}.jpg`), type: "jpeg", quality: 85 });
    await ctx.close();
    console.log("wrote screenshots", scheme);
  }
}

/** About 20 s: pick a template, set the pipe size and the fit, download. */
async function demo(browser) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "partailor-demo-"));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, locale: "en", recordVideo: { dir, size: { width: 1280, height: 760 } } });
  const page = await ctx.newPage();
  await start(page);
  await page.waitForTimeout(800);
  await openTemplate(page, "Pipe clamp", false);
  const field = page.locator(".number input:not([type=range])").first();
  for (const v of ["22", "25", "28", "32"]) {
    await field.fill(v);
    await field.press("Enter");
    await page.waitForTimeout(1300);
  }
  const fit = page.locator("select").filter({ has: page.locator('option[value="press"]') }).first();
  if (await fit.count()) {
    for (const o of ["press", "slide"]) {
      await fit.selectOption(o).catch(() => {});
      await page.waitForTimeout(1300);
    }
  }
  await page.getByRole("button", { name: "Dimensions" }).click().catch(() => {});
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: /Download 3MF/ }).click().catch(() => {});
  await page.waitForTimeout(2000);
  const video = page.video();
  await ctx.close();
  const webm = await video.path();
  // The first seconds show the app loading; skip them.
  const filter = "fps=8,scale=720:-1:flags=lanczos";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "2", "-i", webm, "-vf", `${filter},split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, path.join(out, "demo.gif")]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "2", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-movflags", "+faststart", "-an", path.join(out, "demo.mp4")]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("wrote demo.gif and demo.mp4");
}

(async () => {
  const browser = await chromium.launch({ args: GL });
  await shots(browser);
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    await demo(browser);
  } catch (e) {
    console.log("demo skipped:", e.message.split("\n")[0]);
  }
  await browser.close();
})();
