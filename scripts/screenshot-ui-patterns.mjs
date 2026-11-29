// لقطات 390px لمراجعة بصرية لأنماط واجهات 2026-11-29.
// الاستخدام: node scripts/screenshot-ui-patterns.mjs (مع خادم preview شغال على 4173)
// يبني نفس بذرة tests/e2e/ui-patterns.spec.js عبر محركات اللعبة.
import { chromium } from "@playwright/test";
import { createInitialSave } from "../src/core/storage.js";
import { getWorldPlayerProfiles, WORLD_DATABASE } from "../src/data/world-database.js";
import {
  createRepresentationOffer,
  evaluateRepresentationOffer,
  getPlayerRepresentationProfile
} from "../src/engines/representation.js";
import { createTransferOffer } from "../src/engines/transfers.js";

const OUT = new URL("../preview/ui-patterns/", import.meta.url).pathname;
const { mkdirSync } = await import("node:fs");
mkdirSync(OUT, { recursive: true });

const PLAYERS = getWorldPlayerProfiles();
const CLIENT = PLAYERS.find((p) => p.age <= 20 && getPlayerRepresentationProfile(p).loyalty < 4 && p.potential >= p.rating);
const SCOUT = PLAYERS.find((p) => p.id !== CLIENT.id && p.potential > p.rating);

function seedSave(save) {
  const profile = getPlayerRepresentationProfile(CLIENT);
  const repOffer = createRepresentationOffer(save, CLIENT, {
    commissionRate: profile.preferredCommissionRate,
    termDays: profile.preferredTermDays,
    representationType: profile.prefersExclusive ? "exclusive" : "non-exclusive",
    signingBonus: 0
  }, "2025-07-21");
  const accepted = evaluateRepresentationOffer(repOffer.save, repOffer.offer.id, "2025-07-21");
  save = accepted.save;
  const destination = WORLD_DATABASE.clubs.find((c) => c.id !== CLIENT.clubId);
  const transfer = createTransferOffer(save, CLIENT.id, destination.id, "permanent", {
    feeEur: 1000000, weeklyWageEur: 5000, signingBonusEur: 0,
    appearanceBonus: null, goalBonus: null, contractYears: 3
  }, "2026-07-01");
  save = transfer.save;
  save.career.season = 2;
  const competition = WORLD_DATABASE.competitions[0];
  save.world.football.archives = [{
    id: "archive-1", season: 1, competitionId: competition.id,
    competitionName: competition.nameAr ?? competition.name, champion: "النادي أ",
    complete: true, awards: null, matchesTotal: 10, matchesPlayed: 10,
    matchesScheduled: 0, standings: [], groups: [], archivedOn: "2026-06-30"
  }];
  save.world.transfers.freeAgents = [
    { playerId: SCOUT.id, sinceDate: save.world.currentDate, formerClubId: SCOUT.clubId ?? "club-former", contractMoveId: null }
  ];
  save.world.scouting.nextMissionSequence = 2;
  save.world.scouting.reports = [{
    id: "scout-report-1", missionId: "scout-mission-1", missionName: "بعثة محلية",
    missionType: "local", startDate: "2026-06-24", completedDate: save.world.currentDate,
    durationDays: 7, cost: 5000, accuracy: 0.62, countryId: "eg", role: "all",
    candidateCount: 2,
    findings: [
      { playerId: CLIENT.id, playerName: CLIENT.name, position: CLIENT.position, club: CLIENT.club, country: CLIENT.country, age: CLIENT.age, estimatedRating: CLIENT.rating, estimatedPotential: CLIENT.potential, confidence: 70, upside: CLIENT.potential - CLIENT.rating, recommendation: "أولوية", rationale: "عميل حالي.", discoverySourceIds: ["club-network"] },
      { playerId: SCOUT.id, playerName: SCOUT.name, position: SCOUT.position, club: SCOUT.club, country: SCOUT.country, age: SCOUT.age, estimatedRating: SCOUT.rating, estimatedPotential: SCOUT.potential, confidence: 65, upside: SCOUT.potential - SCOUT.rating, recommendation: "متابعة", rationale: "موهبة واعدة.", discoverySourceIds: ["academy"] }
    ]
  }];
  return save;
}

const seeded = seedSave(createInitialSave());
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript((save) => {
  localStorage.setItem("football-agent.tutorial.done", "1");
  localStorage.setItem("football-agent.save", JSON.stringify(save));
}, seeded);
await page.goto("http://127.0.0.1:4173/");
await page.waitForTimeout(800);

const shots = [
  ["today", null, "01-today.png"],
  ["players", "دوّر على لاعب", "02-players.png"],
  ["market", "انقل عميلك", "03-market.png"],
  ["agency", "وكالتي وعملائي", "04-agency.png"],
  ["calendar", "مواعيدي وعقودي", "05-calendar.png"]
];
for (const [, label, file] of shots) {
  if (label) await page.locator(".mobile-nav").getByRole("button", { name: label, exact: true }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + file, fullPage: false });
  console.log("shot", file);
}
// التفاوض: مودال نسبة النجاح.
await page.locator(".mobile-nav").getByRole("button", { name: "انقل عميلك", exact: true }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /^عروض عملائي/ }).click();
await page.waitForTimeout(300);
await page.locator(".wakil-offer-card").getByRole("button", { name: "تفاوض", exact: true }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + "06-negotiation.png" });
console.log("shot 06-negotiation.png");
// اللمحة على بطاقة العميل.
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.locator(".mobile-nav").getByRole("button", { name: "دوّر على لاعب", exact: true }).click();
await page.waitForTimeout(400);
await page.locator(".player-card", { hasText: CLIENT.name }).first().getByRole("button", { name: "لمحة", exact: true }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + "07-peek.png" });
console.log("shot 07-peek.png");
await browser.close();
console.log("done ->", OUT);
