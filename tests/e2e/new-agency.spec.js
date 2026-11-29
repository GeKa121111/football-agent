import { test, expect } from "@playwright/test";

// «ابدأ وكالة جديدة» — تأكيد صريح بخطوتين، وإلغاء لا يمسح الحفظ،
// وتأكيد يمسح الحفظ ويبدأ وكالة جديدة بلا عملاء مع عودة الترحيب.
// لا يستخدم ./fixtures.js عمدًا: الفيكسچر يفرض علامة إنجاز الترحيب،
// بينما هذا التدفق يتحقق أن بدء وكالة جديدة يمسحها فيظهر الترحيب مجددًا.
async function navigateTo(page, view) {
  const viewport = page.viewportSize();
  const nav = page.locator(viewport && viewport.width <= 760 ? ".mobile-nav" : ".sidebar");
  await expect(nav).toBeVisible();
  const button = nav.getByRole("button", { name: view, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "page");
}

async function readSave(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("football-agent.save")));
}

async function dismissWelcome(page) {
  const welcome = page.getByRole("dialog", { name: "مرحبًا بك في وَكِيل" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "ابدأ" }).click();
  await expect(welcome).toHaveCount(0);
}

// تقدّم وهمي بتعديل حقول عددية فقط في حفظ v9 صالح — يكفي لإثبات
// أن الإلغاء يحفظه وأن التأكيد يستبدله بحفظ بداية جديد.
// الحفظ لا يُكتب في localStorage إلا مع أول حفظ فعلي، فاحفظ أولًا.
async function seedProgressedSave(page) {
  await page.getByRole("button", { name: "حفظ المسيرة" }).first().click();
  await expect.poll(async () => page.evaluate(() => localStorage.getItem("football-agent.save"))).not.toBeNull();
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem("football-agent.save"));
    save.agency.balance = 12345;
    save.career.day = 8;
    save.career.week = 2;
    localStorage.setItem("football-agent.save", JSON.stringify(save));
  });
  await page.reload();
}

async function openNewAgencyDialog(page) {
  await page.getByRole("button", { name: "ابدأ وكالة جديدة" }).first().click();
  const dialog = page.getByRole("dialog", { name: "ابدأ وكالة جديدة" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("start a new agency", () => {
  test("cancel keeps the save; confirm wipes it and starts fresh with onboarding", async ({ page }) => {
    await page.goto("/");
    await dismissWelcome(page);

    await seedProgressedSave(page);
    let save = await readSave(page);
    expect(save.agency.balance).toBe(12345);
    expect(save.career.day).toBe(8);

    // الزر ظاهر على شاشة «النهاردة».
    await expect(page.getByRole("button", { name: "ابدأ وكالة جديدة" })).toBeVisible();

    const dialog = await openNewAgencyDialog(page);
    // ملخص الحفظ الحالي ظاهر في المودال قبل التأكيد.
    await expect(dialog).toContainText("12,345");

    // زر التأكيد معطّل حتى تفعيل خانة الإقرار الصريحة.
    const confirm = dialog.getByRole("button", { name: "امسح الحفظ وابدأ من جديد" });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await expect(confirm).toBeEnabled();

    // تنزيل نسخة احتياطية قبل المسح يستخدم التصدير الموجود.
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "تنزيل نسخة احتياطية أولًا" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("football-agent-save.json");
    await expect(dialog.locator(".new-agency-msg")).toContainText("تم تنزيل النسخة الاحتياطية");

    // الإلغاء لا يمسح الحفظ.
    await dialog.getByRole("button", { name: "إلغاء" }).click();
    await expect(dialog).toHaveCount(0);
    save = await readSave(page);
    expect(save.agency.balance).toBe(12345);
    expect(save.career.day).toBe(8);

    // التأكيد يمسح الحفظ ويبدأ وكالة جديدة من الصفر.
    const dialogAgain = await openNewAgencyDialog(page);
    await dialogAgain.getByRole("checkbox").check();
    await dialogAgain.getByRole("button", { name: "امسح الحفظ وابدأ من جديد" }).click();

    // إعادة تحميل تلقائية + عودة مودال الترحيب (علامة إنجازه مُسحت).
    const welcome = page.getByRole("dialog", { name: "مرحبًا بك في وَكِيل" });
    await expect(welcome).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("football-agent.tutorial.done"))).toBeNull();
    await welcome.getByRole("button", { name: "ابدأ" }).click();
    await expect(welcome).toHaveCount(0);

    save = await readSave(page);
    expect(save.meta.version).toBe(9);
    expect(save.agency.balance).toBe(100000);
    expect(save.agency.clients).toEqual([]);
    expect(save.career.day).toBe(1);
    expect(save.career.week).toBe(1);
    expect(save.career.season).toBe(1);
    // الزر ما زال ظاهرًا على شاشة «النهاردة» بعد البدء من جديد.
    await expect(page.getByRole("button", { name: "ابدأ وكالة جديدة" })).toBeVisible();
  });

  test.describe("mobile", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("button is reachable from the Agency screen and cancel keeps the save", async ({ page }) => {
      await page.goto("/");
      await dismissWelcome(page);
      await seedProgressedSave(page);

      await navigateTo(page, "وكالتي وعملائي");
      const dialog = await openNewAgencyDialog(page);
      await expect(dialog.getByRole("button", { name: "امسح الحفظ وابدأ من جديد" })).toBeDisabled();
      await dialog.getByRole("button", { name: "إلغاء" }).click();
      await expect(dialog).toHaveCount(0);

      const save = await readSave(page);
      expect(save.agency.balance).toBe(12345);
      expect(save.career.day).toBe(8);
    });
  });
});
