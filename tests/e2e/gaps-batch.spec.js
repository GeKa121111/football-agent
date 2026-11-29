// دفعة الفجوات 2026-11-29 — اختبارات متصفح 390px للبنود الخمسة:
// مؤشر تقدّم الكشاف في «النهاردة»، اتساق السمعة (50) بين الواجهة
// والحفظ، عرض بنود التفاوض المتفق عليها، وبقاء قوائم TransferRoom
// بعد إعادة التحميل (حفظ beforeunload). جملة الترحيب مغطاة في
// onboarding.spec.js (السياق هناك بلا علامة tutorial.done).
import { test, expect } from "./fixtures.js";
import { createInitialSave, isValidSave } from "../../src/core/storage.js";
import { getWorldPlayerProfiles, WORLD_DATABASE } from "../../src/data/world-database.js";
import {
  createRepresentationOffer,
  evaluateRepresentationOffer,
  getPlayerRepresentationProfile
} from "../../src/engines/representation.js";
import { createTransferOffer } from "../../src/engines/transfers.js";
import { startScoutingMission } from "../../src/engines/scouting.js";

const WORLD_PLAYERS = getWorldPlayerProfiles();
const CLIENT = WORLD_PLAYERS.find(
  (player) => player.age <= 20 &&
    getPlayerRepresentationProfile(player).loyalty < 4 &&
    player.potential >= player.rating
);

const NAV_LABELS = {
  today: "النهاردة",
  market: "انقل عميلك",
  agency: "وكالتي وعملائي"
};

async function gotoTab(page, label) {
  await page.locator(".mobile-nav").getByRole("button", { name: label, exact: true }).click();
}

function startLocalMission(save) {
  const players = [...(WORLD_DATABASE.players ?? []), ...(WORLD_DATABASE.squadPlayers ?? [])];
  const mission = startScoutingMission(save, { type: "local" }, players);
  if (!mission.changed) throw new Error("seed: scouting mission failed: " + mission.error);
  return mission.save;
}

// بذرة كاملة: عميل ممثَّل بعقد نشط + عرض انتقال معلّق ببنود تفاوض
// (بند بيع 10% ودور أساسي) + بعثة كشف محلية جارية.
function seedFullSave() {
  let save = createInitialSave();
  const profile = getPlayerRepresentationProfile(CLIENT);
  const repOffer = createRepresentationOffer(save, CLIENT, {
    commissionRate: profile.preferredCommissionRate,
    termDays: profile.preferredTermDays,
    representationType: profile.prefersExclusive ? "exclusive" : "non-exclusive",
    signingBonus: 0
  }, "2025-07-21");
  if (!repOffer.changed) throw new Error("seed: representation offer failed: " + repOffer.error);
  const accepted = evaluateRepresentationOffer(repOffer.save, repOffer.offer.id, "2025-07-21");
  if (!accepted.changed || accepted.status !== "signed") {
    throw new Error("seed: representation not signed: " + (accepted.error ?? accepted.status));
  }
  save = accepted.save;
  const destination = WORLD_DATABASE.clubs.find((club) => club.id !== CLIENT.clubId);
  const transfer = createTransferOffer(save, CLIENT.id, destination.id, "permanent", {
    feeEur: 1000000, weeklyWageEur: 5000, signingBonusEur: 0,
    appearanceBonus: null, goalBonus: null, contractYears: 3,
    sellOnPct: 10, playingRole: "أساسي"
  }, "2026-07-01");
  if (!transfer.changed) throw new Error("seed: transfer offer failed: " + transfer.error);
  return startLocalMission(transfer.save);
}

async function installSave(page, save) {
  expect(isValidSave(save)).toBe(true);
  // تُزرع البذرة مرة واحدة فقط: addInitScript يعمل عند كل تنقل، فلو
  // أعاد الكتابة عند إعادة التحميل لمحا حفظ beforeunload المراد اختباره.
  await page.addInitScript((seeded) => {
    if (!localStorage.getItem("football-agent.save")) {
      localStorage.setItem("football-agent.save", JSON.stringify(seeded));
    }
    localStorage.setItem("football-agent.tutorial.done", "1");
  }, save);
  await page.goto("/");
  await page.setViewportSize({ width: 390, height: 844 });
}

async function readStoredSave(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem("football-agent.save");
    return raw ? JSON.parse(raw) : null;
  });
}

test("reputation unifies on load: stale 1 becomes the live 51", async ({ page }) => {
  // بذرة بالتناقض القديم: agency.reputation يتيمة = 1 والسمعة الحية 51
  // (توقيع عقد التمثيل يرفعها من القانونية 50 إلى 51).
  const save = seedFullSave();
  save.agency.reputation = 1;
  await installSave(page, save);
  await gotoTab(page, NAV_LABELS.agency);
  await expect(page.locator(".agent-identity-card").first()).toContainText("السمعة 51/100");
  // حفظ صريح يكتب النسخة المطبَّعة في الذاكرة إلى التخزين.
  await page.locator(".save-button, .save-chip").first().click();
  const stored = await readStoredSave(page);
  expect(stored.agency.reputation).toBe(51);
  expect(stored.agency.representation.reputationScore).toBe(51);
});

test("client offer card shows the agreed sell-on clause and playing role", async ({ page }) => {
  await installSave(page, seedFullSave());
  await gotoTab(page, NAV_LABELS.market);
  await page.getByRole("button", { name: /^عروض عملائي/ }).click();
  const card = page.locator(".wakil-offer-card", { hasText: CLIENT.name }).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText("دور أساسي");
  await expect(card).toContainText(/بند بيع مستقبلي ١٠%/);
});

test("TransferRoom listings survive a reload via the beforeunload save", async ({ page }) => {
  await installSave(page, seedFullSave());
  await gotoTab(page, NAV_LABELS.market);
  // إنشاء القائمة من الواجهة: تُكتب في الذاكرة فقط بلا حفظ صريح —
  // فبقاؤها بعد إعادة التحميل دليل حفظ beforeunload.
  const clubSelect = page.getByLabel("الأندية المهتمة — اختر حتى 3 أندية");
  await clubSelect.selectOption([{ index: 0 }, { index: 1 }]);
  await page.getByRole("button", { name: "اعرض العميل", exact: true }).click();
  const roomItem = page.locator(".wakil-transfer-room-item", { hasText: CLIENT.name }).first();
  await expect(roomItem).toBeVisible();
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoTab(page, NAV_LABELS.market);
  await expect(page.locator(".wakil-transfer-room-item", { hasText: CLIENT.name }).first()).toBeVisible();
  const stored = await readStoredSave(page);
  expect(Array.isArray(stored.world.transferRoom)).toBe(true);
  expect(stored.world.transferRoom.length).toBeGreaterThan(0);
  expect(stored.world.transferRoom[0].playerId).toBe(CLIENT.id);
});

// بطاقة «النهاردة» مع بعثة فقط — بلا عرض معلّق ولا عقد يقترب انتهاؤه،
// فالأولوية 5 (البعثة الجارية) هي التي تظهر.
test("Today shows the running scouting mission with progress text", async ({ page }) => {
  await installSave(page, startLocalMission(createInitialSave()));
  const card = page.locator(".dashboard-journey-card").first();
  await expect(card).toBeVisible();
  await expect(card).toContainText("بعثة كشف جارية: بعثة محلية");
  const bar = card.locator('[role="progressbar"][aria-label="تقدّم بعثة الكشف"]');
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  await expect(card).toContainText(/متبقي ٧ يوم من ٧/);
});
