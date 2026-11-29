// معرض بورتريهات «وَكِيل» v2 — تحقق بصري آلي + لقطات للمراجعة بالعين.
// يولّد صفحة المعرض (scripts/generate-portrait-sheet.js)، ويعرضها عبر
// خادم Vite للتطوير، ويلتقط اللقطات النهائية في
// ~/workspace/football-agent-rebuild/preview/ui-v2/.
// تشغيل: npm run build && npx playwright test tests/e2e/portrait-gallery.spec.js --project=chromium
import { test, expect } from "@playwright/test";
import { spawn, execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const worktree = resolve(fileURLToPath(import.meta.url), "../../..");
const sheetPath = join(worktree, "portrait-sheet.html");
const previewDir = join(
  process.env.HOME ?? "",
  "workspace/football-agent-rebuild/preview/ui-v2"
);
const DEV_PORT = 5199;
const DEV_URL = `http://127.0.0.1:${DEV_PORT}/portrait-sheet.html`;

let server = null;

async function waitForServer(url, timeoutMs = 30_000) {
  const started = Date.now();
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    if (Date.now() - started > timeoutMs) throw new Error("Vite dev server did not start: " + url);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
}

test.beforeAll(async () => {
  execSync("node scripts/generate-portrait-sheet.js", { cwd: worktree, stdio: "pipe" });
  server = spawn(
    process.execPath,
    [join(worktree, "node_modules/vite/bin/vite.js"), "--port", String(DEV_PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: worktree, stdio: "pipe" }
  );
  await waitForServer(DEV_URL);
});

test.afterAll(async () => {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
});

test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

test("portrait gallery renders 48 faces in both styles without forbidden filters", async ({ page }) => {
  // اللقطات عالية الدقة (deviceScaleFactor 2) لورقتي اتصال كبيرتين
  // تستغرق ~45 ثانية؛ المهلة الافتراضية 60 ثانية لا تكفي.
  test.setTimeout(180_000);
  await page.goto(DEV_URL);
  const flat = page.locator("#grid-flat .player-portrait");
  const shaded = page.locator("#grid-shaded .player-portrait");
  await expect(flat).toHaveCount(48);
  await expect(shaded).toHaveCount(48);

  const audit = await page.evaluate(() => {
    const portraits = [...document.querySelectorAll(".player-portrait")];
    return {
      total: portraits.length,
      withSvg: portraits.filter((el) => el.querySelector("svg.portrait-svg")).length,
      minPaths: Math.min(...portraits.map((el) => el.querySelectorAll("svg path").length)),
      filters: document.querySelectorAll("feGaussianBlur").length,
      flatCount: portraits.filter((el) => el.dataset.renderStyle === "flat").length,
      shadedCount: portraits.filter((el) => el.dataset.renderStyle === "shaded").length,
      versions: [...new Set(portraits.map((el) => el.dataset.portraitVersion))],
      faces: [...new Set(portraits.map((el) => el.dataset.faceShape))],
      beards: [...new Set(portraits.map((el) => el.dataset.facialHair))]
    };
  });
  expect(audit.total).toBe(96);
  expect(audit.withSvg).toBe(96);
  expect(audit.minPaths).toBeGreaterThanOrEqual(10);
  expect(audit.filters).toBe(0);
  expect(audit.flatCount).toBe(48);
  expect(audit.shadedCount).toBe(48);
  expect(audit.versions).toEqual(["2"]);
  expect(audit.faces.length).toBe(5);
  expect(audit.beards.length).toBeGreaterThanOrEqual(3);

  // اللقطات النهائية للمراجعة بالعين (مساراتها في تقرير التسليم).
  await page.locator("#grid-flat").screenshot({ path: join(previewDir, "portrait-sheet-flat.png") });
  await page.locator("#grid-shaded").screenshot({ path: join(previewDir, "portrait-sheet-shaded.png") });
  await page.screenshot({ path: join(previewDir, "portrait-sheet-full.png"), fullPage: true });
  expect(existsSync(join(previewDir, "portrait-sheet-flat.png"))).toBe(true);
  expect(existsSync(join(previewDir, "portrait-sheet-shaded.png"))).toBe(true);
  expect(existsSync(join(previewDir, "portrait-sheet-full.png"))).toBe(true);
});

test("gallery portraits stay readable on a phone viewport", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(DEV_URL);
  await expect(page.locator("#grid-flat .player-portrait").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // لقطة نافذة العرض فقط: لقطة العنصر الكامل تفشل في Firefox لأن شبكة
  // الـ 48 وجهًا في عمود واحد أطول من حد اللقطة (32767px).
  await page.screenshot({ path: join(previewDir, "portrait-sheet-mobile.png") });
});
