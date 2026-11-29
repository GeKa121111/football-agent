import { test, expect } from "@playwright/test";

// مودال ترحيب v2 من شاشة واحدة: جملة الهدف + زر «ابدأ» (DESIGN.md).
// يظهر مرة واحدة — نفس مفتاح football-agent.tutorial.done.
test("shows the one-screen welcome once, then remembers it", async ({ page }) => {
  await page.goto("/");

  const dialog = page.getByRole("dialog", { name: "مرحبًا بك في وَكِيل" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("h2")).toHaveText("أنت وكيل لاعبين");
  await expect(dialog).toContainText("وقّع أول عميل");
  await expect(dialog).toContainText("أنت لا تختار التشكيلة");

  await dialog.getByRole("button", { name: "ابدأ" }).click();

  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "مرحبًا بك في وَكِيل" })).toHaveCount(0);
});
