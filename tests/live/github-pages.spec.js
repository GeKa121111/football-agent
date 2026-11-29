import { test, expect } from "@playwright/test";

test("published GitHub Pages app boots, navigates and preserves a saved career", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  // The production smoke test validates the published app flow, not onboarding.
  await page.addInitScript(() => {
    try { localStorage.setItem("football-agent.tutorial.done", "1"); } catch {}
  });

  // A relative path is important for project sites: "/" would reset to the
  // account root and silently test https://owner.github.io/ instead.
  const response = await page.goto("./", { waitUntil: "networkidle" });
  expect(response, "GitHub Pages must return a document response").not.toBeNull();
  expect(response.status(), "GitHub Pages must not return an HTTP error").toBeLessThan(400);
  await expect(page).toHaveTitle(/Football Agent/);
  await expect(page.locator(".rebuild-shell")).toBeVisible();
  await expect(page.locator("#main-content")).toBeVisible();

  // v2 (29 نوفمبر 2026): تسمية «اللاعبون» القديمة استُبدلت بـ «دوّر على لاعب»
  // في الشريط الجانبي؛ العنوان «قاعدة اللاعبين» كما هو.
  await page.locator(".sidebar").getByRole("button", { name: "دوّر على لاعب" }).click();
  await expect(page.locator(".main-stage h1.page-title")).toHaveText("قاعدة اللاعبين");

  await page.getByRole("button", { name: "حفظ المسيرة" }).click();
  const savedCareer = await page.evaluate(() => localStorage.getItem("football-agent.save"));
  expect(savedCareer, "save action must write a career to local storage").not.toBeNull();

  await page.reload({ waitUntil: "networkidle" });
  const restoredCareer = await page.evaluate(() => localStorage.getItem("football-agent.save"));
  expect(restoredCareer, "career must survive a full page reload").toBe(savedCareer);
  await expect(page.locator(".rebuild-shell")).toBeVisible();
  expect(pageErrors, "the published page must not throw uncaught JavaScript errors").toEqual([]);
});
