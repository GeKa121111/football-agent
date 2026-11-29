// أنماط واجهات الألعاب المشابهة — 29 نوفمبر 2026.
// تغطي: بيانات القرار على بطاقة اللاعب + «لمحة»، شارة «جديد» وفلتر
// «وصل حديثًا»، تلميح سياقي أول زيارة للسوق (ويختفي بعد «فهمت»
// ولا يرجع بعد إعادة التحميل)، نسبة نجاح حية في التفاوض، ملخص
// الأسبوع من زر «قدّم أسبوع» الثابت، بطاقة هوية الوكيل، بطاقات
// مراجعة الموسم لكل عميل، وأقسام «النهاردة» الجديدة.
import { test, expect } from "./fixtures.js";
import { createInitialSave, isValidSave } from "../../src/core/storage.js";
import { getWorldPlayerProfiles, WORLD_DATABASE } from "../../src/data/world-database.js";
import {
  createRepresentationOffer,
  evaluateRepresentationOffer,
  getPlayerRepresentationProfile
} from "../../src/engines/representation.js";
import { createTransferOffer } from "../../src/engines/transfers.js";

const WORLD_PLAYERS = getWorldPlayerProfiles();
// العميل: صغير (≤20 سنة) وولاؤه < 4 فيفضّل عقد سنة — فيُبنى عقده
// بتاريخ توقيع قديم فينتهي بعد 20 يومًا من تاريخ اللعبة الحالي.
const CLIENT = WORLD_PLAYERS.find(
  (player) => player.age <= 20 &&
    getPlayerRepresentationProfile(player).loyalty < 4 &&
    player.potential >= player.rating
);
const SCOUT = WORLD_PLAYERS.find(
  (player) => player.id !== CLIENT.id && player.potential > player.rating
) ?? WORLD_PLAYERS[1];
const STRANGER = WORLD_PLAYERS.find(
  (player) => player.id !== CLIENT.id && player.id !== SCOUT.id
);

const NAV_LABELS = {
  today: "النهاردة",
  players: "دوّر على لاعب",
  scouting: "ابعت كشاف",
  market: "انقل عميلك",
  agency: "وكالتي وعملائي",
  calendar: "مواعيدي وعقودي"
};

function seedSave(save) {
  // عقد تمثيل نشط صالح (عبر محرك التمثيل نفسه): عُرض بشروط اللاعب
  // المفضلة بتاريخ 2025-07-21 وقُبل في نفس اليوم — ينتهي 2026-07-21،
  // أي بعد 20 يومًا من تاريخ اللعبة الحالي (2026-07-01).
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
  // عرض انتقال معلّق صالح على العميل (عبر محرك الانتقالات): الزمالك.
  const destination = WORLD_DATABASE.clubs.find((club) => club.id !== CLIENT.clubId);
  const transfer = createTransferOffer(save, CLIENT.id, destination.id, "permanent", {
    feeEur: 1000000, weeklyWageEur: 5000, signingBonusEur: 0,
    appearanceBonus: null, goalBonus: null, contractYears: 3
  }, "2026-07-01");
  if (!transfer.changed) throw new Error("seed: transfer offer failed: " + transfer.error);
  save = transfer.save;
  // الموسم الثاني عشان «سنة في مراجعة» تظهر.
  save.career.season = 2;
  const competition = WORLD_DATABASE.competitions[0];
  save.world.football.archives = [{
    id: "archive-1",
    season: 1,
    competitionId: competition.id,
    competitionName: competition.nameAr ?? competition.name,
    champion: "النادي أ",
    complete: true,
    awards: null,
    matchesTotal: 10,
    matchesPlayed: 10,
    matchesScheduled: 0,
    standings: [],
    groups: [],
    archivedOn: "2026-06-30"
  }];
  // غريب حر وصل اليوم — «جديد» في السوق.
  save.world.transfers.freeAgents = [
    { playerId: STRANGER.id, sinceDate: save.world.currentDate, formerClubId: STRANGER.clubId ?? "club-former", contractMoveId: null }
  ];
  // تقرير كشاف اكتمل اليوم: العميل + لاعب الكشاف — الاثنان «جدد».
  save.world.scouting.nextMissionSequence = 2;
  save.world.scouting.reports = [{
    id: "scout-report-1",
    missionId: "scout-mission-1",
    missionName: "بعثة محلية",
    missionType: "local",
    startDate: "2026-06-24",
    completedDate: save.world.currentDate,
    durationDays: 7,
    cost: 5000,
    accuracy: 0.62,
    countryId: "eg",
    role: "all",
    candidateCount: 2,
    findings: [
      {
        playerId: CLIENT.id, playerName: CLIENT.name, position: CLIENT.position,
        club: CLIENT.club, country: CLIENT.country, age: CLIENT.age,
        estimatedRating: CLIENT.rating, estimatedPotential: CLIENT.potential,
        confidence: 70, upside: CLIENT.potential - CLIENT.rating,
        recommendation: "أولوية", rationale: "عميل حالي رصدته البعثة.",
        discoverySourceIds: ["club-network"]
      },
      {
        playerId: SCOUT.id, playerName: SCOUT.name, position: SCOUT.position,
        club: SCOUT.club, country: SCOUT.country, age: SCOUT.age,
        estimatedRating: SCOUT.rating, estimatedPotential: SCOUT.potential,
        confidence: 65, upside: SCOUT.potential - SCOUT.rating,
        recommendation: "متابعة", rationale: "موهبة واعدة من الكشاف.",
        discoverySourceIds: ["academy"]
      }
    ]
  }];
  return save;
}

async function gotoTab(page, label) {
  await page.locator(".mobile-nav").getByRole("button", { name: label, exact: true }).click();
}

test.describe("ui patterns — 390px", () => {
  test.beforeEach(async ({ page }) => {
    const seeded = seedSave(createInitialSave());
    expect(isValidSave(seeded)).toBe(true);
    await page.addInitScript((save) => {
      localStorage.setItem("football-agent.save", JSON.stringify(save));
    }, seeded);
    await page.goto("/");
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test("client card shows decision data and peek expands inline", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.players);
    const card = page.locator(".player-card", { hasText: CLIENT.name }).first();
    await expect(card).toBeVisible();
    // بيانات القرار على البطاقة نفسها — بلا فتح الملف.
    await expect(card.getByText(/ثقة \d+\/100/)).toBeVisible();
    await expect(card.getByText(/خطر مغادرة:/)).toBeVisible();
    // «لمحة» تتوسع داخل البطاقة (Star Plan + فعل سياقي)، بلا مودال.
    await card.getByRole("button", { name: "لمحة", exact: true }).click();
    await expect(card.getByText(/خطة النجم: \d+ من \d+ أهداف مكتملة/)).toBeVisible();
    await expect(card.getByText(/مشاركات الموسم:/)).toBeVisible();
    await expect(card.getByRole("button", { name: "شوف عقد التمثيل" })).toBeVisible();
    expect(await page.locator(".modal-overlay").count()).toBe(0);
  });

  test("NEW badge and 'وصل حديثًا' filter show fresh scout players only", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.players);
    const scoutCard = page.locator(".player-card", { hasText: SCOUT.name }).first();
    await expect(scoutCard.getByText("جديد", { exact: true })).toBeVisible();
    // الغريب مش في القائمة الافتراضية (عملائي والكشاف).
    await expect(page.locator(".player-card", { hasText: STRANGER.name })).toHaveCount(0);
    // تبويب «وصل حديثًا»: الكشاف ظاهر، والغريب (مش من تقرير) مخفي.
    await page.getByRole("button", { name: /وصل حديثًا/ }).first().click();
    await expect(page.locator(".player-card", { hasText: SCOUT.name })).toHaveCount(1);
    await expect(page.locator(".player-card", { hasText: STRANGER.name })).toHaveCount(0);
  });

  test("first market visit shows a contextual hint that dismisses and stays dismissed", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.market);
    const hint = page.locator(".context-hint[data-view='market']");
    await expect(hint).toBeVisible();
    await expect(hint.getByText("السوق: وقّع وانقل")).toBeVisible();
    await hint.getByRole("button", { name: /إغلاق تلميح/ }).click();
    await expect(page.locator(".context-hint[data-view='market']")).toHaveCount(0);
    // الزيارة محفوظة على القرص (ui.visitedViews) — فإعادة فتح السوق
    // في نفس الجلسة لا تعيد التلميح. (إعادة تحميل الصفحة تعيد حقن
    // بذرة الاختبار عبر addInitScript، فلا تُستخدم هنا.)
    const visited = await page.evaluate(() => {
      const raw = localStorage.getItem("football-agent.save");
      return raw ? JSON.parse(raw).ui?.visitedViews ?? [] : [];
    });
    expect(visited).toContain("market");
    await gotoTab(page, NAV_LABELS.today);
    await gotoTab(page, NAV_LABELS.market);
    await expect(page.locator(".context-hint[data-view='market']")).toHaveCount(0);
  });

  test("negotiation shows one live success % that moves with the wage slider", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.market);
    await page.getByRole("button", { name: /^عروض عملائي/ }).click();
    await page.locator(".wakil-offer-card").getByRole("button", { name: "تفاوض", exact: true }).click();
    const modal = page.locator(".modal-overlay");
    await expect(modal.getByText(/فرصة قبول العرض: \d+% —/)).toBeVisible();
    const before = await modal.getByText(/فرصة قبول العرض: \d+% —/).textContent();
    // رفع الراتب للضعف يخفض فرصة القبول (الراتب فوق موقف النادي).
    const wage = modal.locator("input[aria-label='الراتب الأسبوعي باليورو']");
    await wage.fill("10000");
    const after = await modal.getByText(/فرصة قبول العرض: \d+% —/).textContent();
    expect(after).not.toBe(before);
    expect(Number(after.match(/(\d+)%/)[1])).toBeLessThan(Number(before.match(/(\d+)%/)[1]));
    // تلميح التفاوض السياقي ظاهر في المودال.
    await expect(modal.getByText("نسبة النجاح بتتحرك معاك")).toBeVisible();
  });

  test("fixed advance-week button opens the weekly digest from any tab", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.players);
    const fab = page.locator(".advance-week-fab");
    await expect(fab).toBeVisible();
    const boxBefore = await fab.boundingBox();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const boxAfter = await fab.boundingBox();
    expect(boxAfter.y).toBeCloseTo(boxBefore.y, 0);
    await fab.click();
    await expect(page.locator(".modal-overlay").getByText("ملخص الأسبوع")).toBeVisible();
  });

  test("agency page shows the agent identity card", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.agency);
    const card = page.locator(".agent-identity-card");
    await expect(card).toBeVisible();
    await expect(card.getByText("بطاقة الوكيل")).toBeVisible();
    await expect(card.getByText(/السمعة \d+\/100/)).toBeVisible();
    await expect(card.getByText(/تفاوض \+/)).toBeVisible();
    await expect(card.getByText("1 من 3 عملاء")).toBeVisible();
  });

  test("season review shows one card per client with the best-client badge", async ({ page }) => {
    await gotoTab(page, NAV_LABELS.calendar);
    const review = page.locator(".wakil-season-review");
    await expect(review.getByText("سنة في مراجعة")).toBeVisible();
    const clientCard = review.locator(".wakil-review-client", { hasText: CLIENT.name });
    await expect(clientCard).toBeVisible();
    await expect(clientCard.getByText(/Star Plan: \d+ من \d+/)).toBeVisible();
    await expect(clientCard.getByText(/ثقة \d+\/100 · خطر مغادرة:/)).toBeVisible();
    await expect(clientCard.getByText("⭐ أفضل عميل")).toBeVisible();
  });

  test("today shows client matches and contracts expiring soon", async ({ page }) => {
    await expect(page.locator(".wakil-matches").getByText("ماتشات عملاء النهاردة")).toBeVisible();
    const contracts = page.locator(".wakil-contracts-soon");
    await expect(contracts.getByText("عقود بتخلص قريب")).toBeVisible();
    await expect(contracts.getByText(CLIENT.name)).toBeVisible();
    await expect(contracts.getByText(/ينتهي خلال 20 يوم/)).toBeVisible();
  });
});
