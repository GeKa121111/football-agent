// شريط التنقل المثبّت + قوائم «عملائي أولًا» — 29 نوفمبر 2026.
// محمد من موبايله: الشريط السفلي تحت أوي ولازم سكرول طويل عشان يوصله،
// وقوائم اللاعبين بتعرض الكل ومش عارف يفرق المتعاقد معاهم.
// تغطي: ثبات الشريط في أسفل الشاشة على كل التبويبات السبعة بموبايل
// 390px، والافتراضي (عملائي + لاعبو الكشاف) مع شارة «عميلك» في قاعدة
// اللاعبين وشاشة الكشاف والسوق، وتبويبات العلاقة الأربعة، وبورتريه
// البطاقة بلا قصّ (fit=meet)، وشارة العميل في تقرير الكشاف.
import { test, expect } from "./fixtures.js";
import { createInitialSave, isValidSave } from "../../src/core/storage.js";
import { getWorldPlayerProfiles } from "../../src/data/world-database.js";

// ملفات اللاعبين المخصبة (فيها country/club/league كأسماء — السجلات
// الخام في WORLD_DATABASE.players بلا country فيفسد التحقق من الحفظ).
const WORLD_PLAYERS = getWorldPlayerProfiles();
const CLIENT = WORLD_PLAYERS[0];
const SCOUT = WORLD_PLAYERS.find(
  (player) => player.id !== CLIENT.id && player.potential > player.rating
) ?? WORLD_PLAYERS[1];
const STRANGER = WORLD_PLAYERS.find(
  (player) => player.id !== CLIENT.id && player.id !== SCOUT.id
);

const NAV_LABELS = [
  "النهاردة",
  "دوّر على لاعب",
  "ابعت كشاف",
  "ماتشات عملائي",
  "انقل عميلك",
  "وكالتي وعملائي",
  "مواعيدي وعقودي"
];

function seedSave(save) {
  save.agency.clients = [CLIENT.id];
  // عميل حر في السوق + غريب حر — عشان السوق يختبر فلتر العلاقة.
  save.world.transfers.freeAgents = [
    { playerId: CLIENT.id, sinceDate: save.world.currentDate, formerClubId: CLIENT.clubId ?? "club-former", contractMoveId: null },
    { playerId: STRANGER.id, sinceDate: save.world.currentDate, formerClubId: STRANGER.clubId ?? "club-former", contractMoveId: null }
  ];
  // تقرير كشاف واحد بنتيجتين: العميل نفسه (عميل + كشاف) ولاعب كشاف آخر.
  save.world.scouting.nextMissionSequence = 2;
  save.world.scouting.reports = [{
    id: "scout-report-1",
    missionId: "scout-mission-1",
    missionName: "بعثة محلية",
    missionType: "local",
    startDate: "2026-06-24",
    completedDate: "2026-07-01",
    durationDays: 7,
    cost: 5000,
    accuracy: 0.62,
    countryId: "eg",
    role: "all",
    candidateCount: 2,
    findings: [
      {
        playerId: CLIENT.id,
        playerName: CLIENT.name,
        position: CLIENT.position,
        club: CLIENT.club,
        country: CLIENT.country,
        age: CLIENT.age,
        estimatedRating: CLIENT.rating,
        estimatedPotential: CLIENT.potential,
        confidence: 70,
        upside: CLIENT.potential - CLIENT.rating,
        recommendation: "أولوية",
        rationale: "عميل حالي رصدته البعثة.",
        discoverySourceIds: ["club-network"]
      },
      {
        playerId: SCOUT.id,
        playerName: SCOUT.name,
        position: SCOUT.position,
        club: SCOUT.club,
        country: SCOUT.country,
        age: SCOUT.age,
        estimatedRating: SCOUT.rating,
        estimatedPotential: SCOUT.potential,
        confidence: 65,
        upside: SCOUT.potential - SCOUT.rating,
        recommendation: "متابعة",
        rationale: "موهبة واعدة من الكشاف.",
        discoverySourceIds: ["academy"]
      }
    ]
  }];
  return save;
}

async function gotoTab(page, label) {
  await page.locator(".mobile-nav").getByRole("button", { name: label, exact: true }).click();
}

async function hasNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  expect(dimensions.document, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.body, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport);
}

test.describe("nav fixed + client-first lists — 390px", () => {
  test.beforeEach(async ({ page }) => {
    // الحفظ لا يُكتب في localStorage فور التحميل، فالبذرة تُبنى في Node
    // من createInitialSave وتُحقن قبل تحميل الصفحة.
    const seeded = seedSave(createInitialSave());
    expect(isValidSave(seeded)).toBe(true);
    await page.addInitScript((save) => {
      localStorage.setItem("football-agent.save", JSON.stringify(save));
    }, seeded);
    await page.goto("/");
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test("bottom nav stays fixed and visible on every tab without scrolling", async ({ page }) => {
    // التمرير من الشاشة اللي فاتت لا يرحّل للشاشة الجديدة.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    for (const label of NAV_LABELS) {
      await gotoTab(page, label);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      const nav = page.locator(".rebuild-mobile-nav");
      await expect(nav).toBeVisible();
      const geometry = await nav.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          position: getComputedStyle(element).position,
          top: rect.top,
          bottom: rect.bottom,
          viewportHeight: window.innerHeight
        };
      });
      expect(geometry.position, label + " nav must be fixed").toBe("fixed");
      expect(geometry.bottom, label + " nav must sit inside the viewport").toBeLessThanOrEqual(geometry.viewportHeight);
      expect(geometry.top, label + " nav must be visible without scrolling").toBeGreaterThan(0);
      await hasNoHorizontalOverflow(page);
    }
    // زرّا النسخ الاحتياطي والصوت في نهاية الصفحة لا يتغطيان بالشريط.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const navTop = await page.locator(".rebuild-mobile-nav").evaluate((element) => element.getBoundingClientRect().top);
    for (const selector of [".backup-fab:not(.sound-fab)", ".sound-fab"]) {
      const bottom = await page.locator(selector).evaluate((element) => element.getBoundingClientRect().bottom);
      expect(bottom, selector + " must sit above the fixed nav").toBeLessThanOrEqual(navTop);
    }
  });

  test("players screen defaults to clients + scout players with the client badge", async ({ page }) => {
    await gotoTab(page, "دوّر على لاعب");
    await expect(page.locator(".players-screen .player-relation-tab.is-active")).toHaveText("عملائي والكشاف (2)");
    await expect(page.locator(".players-screen .player-relation-tab", { hasText: "عملائي (1)" })).toHaveCount(1);
    await expect(page.locator(".players-screen .player-relation-tab", { hasText: "من الكشاف (2)" })).toHaveCount(1);

    const grid = page.locator(".players-screen .players-grid");
    await expect(grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + SCOUT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + STRANGER.id + "\"]")).toHaveCount(0);

    const clientCard = grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"]");
    await expect(clientCard).toHaveClass(/is-client/);
    await expect(clientCard.locator(".player-client-badge")).toHaveText("عميلك");
    await expect(grid.locator(".player-card[data-player-id=\"" + SCOUT.id + "\"] .player-client-badge")).toHaveCount(0);

    // تبويب «عملائي»: الكشاف يختفي والعميل يفضل.
    await page.locator(".players-screen .player-relation-tab", { hasText: "عملائي (1)" }).click();
    await expect(grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + SCOUT.id + "\"]")).toHaveCount(0);
    // تبويب «من الكشاف»: العميل والكشاف يظهران (العميل جاي من الكشاف كمان).
    await page.locator(".players-screen .player-relation-tab", { hasText: "من الكشاف (2)" }).click();
    await expect(grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + SCOUT.id + "\"]")).toHaveCount(1);
    // تبويب «الكل»: الغريب يظهر.
    await page.locator(".players-screen .player-relation-tab", { hasText: /الكل/ }).click();
    await expect(grid.locator(".player-card[data-player-id=\"" + STRANGER.id + "\"]")).toHaveCount(1);
    await hasNoHorizontalOverflow(page);
  });

  test("scouting screen grid defaults to clients + scout players with the badge", async ({ page }) => {
    await gotoTab(page, "ابعت كشاف");
    await expect(page.locator(".scout-operations-panel .scout-report-row")).toHaveCount(1);
    const grid = page.locator(".page-content .players-grid");
    await expect(grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + SCOUT.id + "\"]")).toHaveCount(1);
    await expect(grid.locator(".player-card[data-player-id=\"" + STRANGER.id + "\"]")).toHaveCount(0);
    await expect(
      grid.locator(".player-card[data-player-id=\"" + CLIENT.id + "\"] .player-client-badge")
    ).toHaveText("عميلك");
    await hasNoHorizontalOverflow(page);
  });

  test("card portraits show the full face without cropping the head", async ({ page }) => {
    await gotoTab(page, "دوّر على لاعب");
    const portrait = page.locator(".players-screen .player-card .player-portrait").first();
    await expect(portrait).toBeVisible();
    const geometry = await portrait.evaluate((element) => {
      const svg = element.querySelector(".portrait-svg");
      const wrapperRect = element.getBoundingClientRect();
      // الوجه والجسم فقط (.portrait-athlete): هالة الخلفية البيضاء
      // الزخرفية تمتد عمدًا خارج الـ viewBox وتُقصّ بـ overflow:hidden
      // فلا تُقاس هنا — المهم أن الوجه نفسه لا يُقصّ.
      const athlete = svg.querySelector(".portrait-athlete");
      let minTop = Infinity;
      let maxBottom = -Infinity;
      const measure = (node) => {
        const rect = node.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        minTop = Math.min(minTop, rect.top);
        maxBottom = Math.max(maxBottom, rect.bottom);
      };
      measure(athlete);
      athlete.querySelectorAll("*").forEach(measure);
      return {
        fit: element.dataset.portraitFit,
        preserveAspectRatio: svg.getAttribute("preserveAspectRatio"),
        wrapperTop: wrapperRect.top,
        wrapperBottom: wrapperRect.bottom,
        minTop,
        maxBottom
      };
    });
    expect(geometry.fit).toBe("meet");
    expect(geometry.preserveAspectRatio).toBe("xMidYMid meet");
    expect(geometry.minTop, "portrait content must not overflow the top").toBeGreaterThanOrEqual(geometry.wrapperTop - 4);
    expect(geometry.maxBottom, "portrait content must not overflow the bottom").toBeLessThanOrEqual(geometry.wrapperBottom + 4);
  });

  test("market free list defaults to clients + scout players with the badge", async ({ page }) => {
    await gotoTab(page, "انقل عميلك");
    await expect(page.locator(".wakil-tab-button", { hasText: "مواهب حرة (2)" })).toHaveCount(1);
    const list = page.locator(".wakil-market-list");
    await expect(page.locator(".wakil-relation-chips .wakil-chip-filter.is-active")).toHaveText("عملائي والكشاف (1)");
    await expect(list.locator(".wakil-market-card")).toHaveCount(1);
    const clientCard = list.locator(".wakil-market-card").first();
    await expect(clientCard).toHaveClass(/is-client/);
    await expect(clientCard.locator(".client-badge-inline")).toHaveText("عميلك");
    await expect(clientCard).toContainText(CLIENT.name);
    // «الكل» يظهر الغريب الحر.
    await page.locator(".wakil-relation-chips .wakil-chip-filter", { hasText: "الكل (2)" }).click();
    await expect(list.locator(".wakil-market-card")).toHaveCount(2);
    await expect(list.locator(".wakil-market-card", { hasText: STRANGER.name })).toHaveCount(1);
    await expect(list.locator(".wakil-market-card", { hasText: STRANGER.name }).locator(".client-badge-inline")).toHaveCount(0);
    await hasNoHorizontalOverflow(page);
  });

  test("scout report marks the client finding with the badge", async ({ page }) => {
    await gotoTab(page, "ابعت كشاف");
    await page.locator(".scout-report-row .scout-report-button").first().click();
    const modal = page.locator(".modal-overlay");
    await expect(modal).toBeVisible();
    const rows = modal.locator(".scout-finding-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.first().locator(".client-badge-inline")).toHaveText("عميلك");
    await expect(rows.nth(1).locator(".client-badge-inline")).toHaveCount(0);
    await expect(rows.first()).toContainText(CLIENT.name);
    await expect(rows.nth(1)).toContainText(SCOUT.name);
  });
});
