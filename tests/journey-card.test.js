// اختبارات بطاقة «اعمل إيه دلوقتي» وبطاقة الإرشاد — واجهة «وَكِيل» v2.
// getNextStep دالة pure تُختبر على حفظ حقيقي (createInitialSave)؛
// وبناء البطاقات يُختبر على DOM مزيف صغير لأن node:test بلا DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSave } from "../src/core/storage.js";
import {
  getNextStep,
  getMissionProgress,
  buildScoutProgressBar,
  buildJourneyCard,
  buildOnboardingCard
} from "../src/ui/journey-card.js";

class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.className = "";
    this.textContent = "";
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
  }
  append(...children) { this.children.push(...children); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  click() { (this.listeners.click ?? []).forEach((fn) => fn()); }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag) };

function descendants(root) {
  return [root, ...root.children.flatMap(descendants)];
}
function textOf(root) {
  return descendants(root).map((el) => el.textContent).join(" ");
}
function byClass(root, className) {
  return descendants(root).find((el) => el.className.split(/\s+/).includes(className));
}
function buttons(root) {
  return descendants(root).filter((el) => el.tagName === "BUTTON");
}

// حفظ طازج: التاريخ 2026-07-01، بلا عملاء ولا بعثات ولا تقارير،
// مع مهمة مفتوحة واحدة («إعداد خطة الموسم») — مفيدة لاختبار الأولوية 8.
function freshSave() {
  return createInitialSave();
}
const PLAYER_A = { id: "player-a", name: "ياسين عادل", rating: 72, age: 22 };
const PLAYER_B = { id: "player-b", name: "عمر خالد", rating: 70, age: 25 };
// p1 ولاؤه 5 وطموحه 5 → ثقة 74، خطر مغادرة منخفض — لاختبار الأولويات 7 و8
// دون أن تسبقها الأولوية 3.
const SAFE_PLAYER = { id: "p1", name: "كريم سامي", rating: 74, age: 24 };

test("priority 1: a pending transfer offer beats everything", () => {
  const save = freshSave();
  save.world.transfers.offers.push({
    id: "offer-1", playerId: "player-a", playerName: "ياسين عادل",
    toClubName: "الأهلي", status: "pending", expiresDate: "2026-07-10"
  });
  const step = getNextStep(save, [PLAYER_A]);
  assert.equal(step.destination, "market");
  assert.equal(step.action, "شوف العرض");
  assert.match(step.title, /ياسين عادل/);
});

test("priority 2: a representation contract expiring within 30 days", () => {
  const save = freshSave();
  save.agency.clients.push("player-a");
  save.agency.representation.contracts.push({
    id: "contract-1", playerId: "player-a", status: "active",
    signedOn: "2025-07-20", termDays: 365, expiresOn: "2026-07-20"
  });
  const step = getNextStep(save, [PLAYER_A]);
  assert.equal(step.destination, "agency");
  assert.equal(step.action, "جدّد العقد");
  assert.match(step.title, /١٩ يوم/);
});

test("priority 2 ignores contracts expiring after 30 days", () => {
  const save = freshSave();
  save.agency.clients.push("p1");
  save.agency.representation.contracts.push({
    id: "contract-1", playerId: "p1", status: "active",
    signedOn: "2025-09-01", termDays: 365, expiresOn: "2026-09-01"
  });
  save.world.tasks = [];
  const step = getNextStep(save, [SAFE_PLAYER]);
  assert.equal(step.destination, "market");
  assert.equal(step.title, "اعرض عميلك على الأندية");
});

test("priority 3: a high departure-risk client goes to the agency", () => {
  // player-a ولاؤه 2 (مشتق حتميًا من المعرّف) → خطر مغادرة عالٍ.
  const save = freshSave();
  save.agency.clients.push("player-a");
  const step = getNextStep(save, [PLAYER_A]);
  assert.equal(step.destination, "agency");
  assert.equal(step.action, "كلم عميلك");
  assert.match(step.title, /ياسين عادل/);
});

test("priority 4: an unreviewed scouting report goes to scouting", () => {
  const save = freshSave();
  save.world.scouting.reports.push({
    id: "scout-report-1", missionId: "scout-mission-1",
    missionName: "بعثة محلية", findings: [{ playerId: "player-a" }, { playerId: "player-b" }]
  });
  const step = getNextStep(save, []);
  assert.equal(step.destination, "scouting");
  assert.equal(step.action, "افتح التقرير");
  assert.match(step.detail, /٢ لاعب/);
});

test("priority 4 ignores reports already marked reviewed", () => {
  const save = freshSave();
  save.world.scouting.reports.push({
    id: "scout-report-1", missionName: "بعثة محلية",
    findings: [], reviewed: true
  });
  const step = getNextStep(save, []);
  assert.equal(step.title, "ابعت أول بعثة كشف");
});

test("priority 5: an active mission shows days left and advances the week", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  const step = getNextStep(save, []);
  assert.equal(step.action, "قدّم أسبوع");
  assert.equal(step.actionKind, "advanceWeek");
  assert.equal(step.destination, "dashboard");
  assert.match(step.detail, /بتخلص بعد ٧ يوم/);
});

test("priority 6: no mission, no report, no client sends the first mission", () => {
  const step = getNextStep(freshSave(), []);
  assert.equal(step.title, "ابعت أول بعثة كشف");
  assert.equal(step.destination, "scouting");
  assert.equal(step.action, "ابعت كشاف");
});

test("priority 7: a client with no listing goes to the market", () => {
  const save = freshSave();
  save.agency.clients.push("p1");
  const step = getNextStep(save, [SAFE_PLAYER]);
  assert.equal(step.title, "اعرض عميلك على الأندية");
  assert.equal(step.destination, "market");
  assert.equal(step.action, "افتح السوق");
});

test("priority 8: an open task wins once the client is already listed", () => {
  const save = freshSave();
  save.agency.clients.push("p1");
  save.world.transferRoom = [{ playerId: "p1", status: "active" }];
  const step = getNextStep(save, [SAFE_PLAYER]);
  assert.equal(step.destination, "dashboard");
  assert.equal(step.title, "إعداد خطة الموسم");
});

test("priority 8: with no open task, explore the player database", () => {
  const save = freshSave();
  save.agency.clients.push("p1");
  save.world.transferRoom = [{ playerId: "p1", status: "active" }];
  save.world.tasks = [];
  const step = getNextStep(save, [SAFE_PLAYER]);
  assert.equal(step.title, "استكشف قاعدة اللاعبين");
  assert.equal(step.destination, "players");
});

test("buildJourneyCard renders the next step with one CTA that navigates", () => {
  const navigated = [];
  const card = buildJourneyCard({
    save: freshSave(), players: [],
    navigate: (view) => navigated.push(view)
  });
  assert.ok(card.className.split(/\s+/).includes("v2-next-step"));
  assert.equal(byClass(card, "v2-next-step-title").textContent, "ابعت أول بعثة كشف");
  const cta = buttons(card);
  assert.equal(cta.length, 1);
  assert.equal(cta[0].textContent, "ابعت كشاف");
  cta[0].click();
  assert.deepEqual(navigated, ["scouting"]);
});

test("buildJourneyCard advances the week instead of navigating on a mission step", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  let advanced = 0;
  const navigated = [];
  const card = buildJourneyCard({
    save, players: [],
    navigate: (view) => navigated.push(view),
    advanceWeek: () => { advanced += 1; }
  });
  buttons(card)[0].click();
  assert.equal(advanced, 1);
  assert.deepEqual(navigated, []);
});

test("buildOnboardingCard shows three steps for a new player", () => {
  const card = buildOnboardingCard({
    save: freshSave(), navigate: () => {}
  });
  assert.ok(card);
  assert.ok(card.className.split(/\s+/).includes("v2-onboarding"));
  assert.equal(textOf(card).includes("3 خطوات لأول عميل"), true);
  const steps = descendants(card).filter((el) => el.className.split(/\s+/).includes("v2-onboarding-step"));
  assert.equal(steps.length, 3);
  assert.equal(steps.filter((step) => step.className.includes("is-done")).length, 0);
});

test("buildOnboardingCard starts the first mission, or falls back to scouting", () => {
  let started = 0;
  const navigated = [];
  const withMission = buildOnboardingCard({
    save: freshSave(),
    navigate: (view) => navigated.push(view),
    startFirstMission: () => { started += 1; }
  });
  buttons(withMission)[0].click();
  assert.equal(started, 1);
  assert.deepEqual(navigated, []);

  const withoutMission = buildOnboardingCard({
    save: freshSave(),
    navigate: (view) => navigated.push(view)
  });
  buttons(withoutMission)[0].click();
  assert.deepEqual(navigated, ["scouting"]);
});

test("buildOnboardingCard marks step one done once a mission exists", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  const card = buildOnboardingCard({ save, navigate: () => {} });
  const steps = descendants(card).filter((el) => el.className.split(/\s+/).includes("v2-onboarding-step"));
  assert.equal(steps[0].className.includes("is-done"), true);
  assert.equal(steps[1].className.includes("is-done"), false);
});

test("buildOnboardingCard step two advances the week and opens the report", () => {
  const navigated = [];
  let advanced = 0;
  const card = buildOnboardingCard({
    save: freshSave(),
    navigate: (view) => navigated.push(view),
    advanceWeek: () => { advanced += 1; }
  });
  const stepButtons = buttons(card);
  const advance = stepButtons.find((button) => button.textContent === "قدّم أسبوع");
  const openReport = stepButtons.find((button) => button.textContent === "افتح التقرير");
  assert.ok(advance);
  assert.ok(openReport);
  advance.click();
  assert.equal(advanced, 1);
  openReport.click();
  assert.deepEqual(navigated, ["scouting"]);
});

test("buildOnboardingCard hides once the player has a client", () => {
  const save = freshSave();
  save.agency.clients.push("p1");
  assert.equal(buildOnboardingCard({ save, navigate: () => {} }), null);
});

// دفعة الفجوات 2026-11-29: مؤشر تقدّم الكشاف + توضيح دور الوكيل.
test("getMissionProgress reports 0% at start and partial progress mid-mission", () => {
  const mission = { startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7 };
  assert.deepEqual(getMissionProgress(mission, "2026-07-01"), { percent: 0, daysLeft: 7, daysTotal: 7, daysElapsed: 0 });
  assert.deepEqual(getMissionProgress(mission, "2026-07-04"), { percent: 43, daysLeft: 4, daysTotal: 7, daysElapsed: 3 });
  assert.deepEqual(getMissionProgress(mission, "2026-07-08"), { percent: 100, daysLeft: 0, daysTotal: 7, daysElapsed: 7 });
});

test("getMissionProgress returns null without duration or due date", () => {
  assert.equal(getMissionProgress({ startDate: "2026-07-01" }, "2026-07-01"), null);
  assert.equal(getMissionProgress({ dueDate: "2026-07-08" }, "2026-07-01"), null);
  assert.equal(getMissionProgress(null, "2026-07-01"), null);
});

test("priority 5 carries scouting progress for the Today card", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  const step = getNextStep(save, []);
  assert.equal(step.actionKind, "advanceWeek");
  assert.deepEqual(step.progress, { percent: 0, daysLeft: 7, daysTotal: 7, daysElapsed: 0 });
});

test("buildJourneyCard renders the scouting progress bar with text, not color alone", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  const card = buildJourneyCard({ save, players: [] });
  const bar = byClass(card, "scout-progress-track");
  assert.ok(bar, "progress track renders in the Today card");
  assert.equal(bar.attributes.role, "progressbar");
  assert.equal(bar.attributes["aria-valuenow"], "0");
  assert.equal(bar.attributes["aria-valuemax"], "100");
  assert.match(textOf(card), /متبقي ٧ يوم من ٧/);
});

test("buildScoutProgressBar fills the track to the reported percent", () => {
  const bar = buildScoutProgressBar({ percent: 43, daysLeft: 4, daysTotal: 7, daysElapsed: 3 });
  const fill = byClass(bar, "scout-progress-bar");
  assert.equal(fill.style.width, "43%");
  assert.match(textOf(bar), /٤٣%/);
});

test("buildOnboardingCard states the agent role: no picking the lineup", () => {
  const card = buildOnboardingCard({ save: freshSave(), navigate: () => {} });
  assert.match(textOf(card), /أنت وكيل لا مدرب — لا تختار التشكيلة/);
});

test("buildOnboardingCard shows mission progress under step one while a mission runs", () => {
  const save = freshSave();
  save.world.scouting.activeMissions.push({
    id: "scout-mission-1", name: "بعثة محلية",
    startDate: "2026-07-01", dueDate: "2026-07-08", durationDays: 7
  });
  const card = buildOnboardingCard({ save, navigate: () => {} });
  assert.ok(byClass(card, "scout-progress-track"), "progress track renders under step one");
  assert.match(textOf(card), /متبقي ٧ يوم من ٧/);
});
