// اختبارات المرحلة 2 من وكيل — الدوال النقية في src/ui/wakil-screens.js.
// دوال العرض (DOM) تُغطى باختبارات المتصفح؛ هنا المنطق فقط.
import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSave } from "../src/core/storage.js";
import { WORLD_DATABASE } from "../src/data/world-database.js";
import { createInitialPlayerDevelopmentState } from "../src/engines/player-development.js";
import {
  starsForRating,
  getPotentialRange,
  getPlayerTrust,
  getActiveRepresentationContract,
  getPlayerCardDecision,
  getClientFixtures,
  buildWeeklyDigest,
  buildAgentIdentityCard,
  getDualCommission,
  getPlayerTimeline,
  getStarPlan,
  getTodayDecisions,
  getWeekFinance,
  filterMarketPlayers,
  sortMarketPlayers,
  getMarketOffers,
  createNegotiation,
  getCollapseRisk,
  getNegotiationSuccess,
  buildCounterTerms,
  applyNegotiationCounter,
  getCalendarData,
  getAgencyLevel,
  getStaffEffects,
  readTransferRoomListings,
  writeTransferRoomListings,
  createTransferRoomListing,
  resolveTransferRoomResponses,
  migrateTransferRoomToSave,
  getNextFixtureForPlayer,
  getMediaPrediction,
  getAgentMatchAdvice,
  setMatchDecision,
  getMatchDecision,
  clearMatchDecisions,
  getPreMatchBrief,
  recommendTrainingFocus,
  recommendLoanOrStay,
  getDevelopmentHub,
  applyTrainingPlan,
  getStarPlanRewards,
  getStarPlanSummary,
  getCareerBoard,
  getSeasonReview,
  renderWakilToday,
  renderWakilMarket,
  renderWakilCalendar,
  renderWakilAgencyTabs,
  buildPlayerStorySection,
  openWakilNegotiation,
  TRANSFER_ROOM_KEY,
  WAKIL_NEGOTIATION_MAX_ROUNDS
} from "../src/ui/wakil-screens.js";

// شاشات العرض تحتاج DOM، ولا يوجد jsdom في المشروع — shim صغير يكفي
// لما تستخدمه دوال العرض (إنشاء عناصر، إلحاق، كلاسات، نص، استعلام بالكلاس).
class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this._class = "";
    this._text = "";
    this._attrs = new Map();
    this.hidden = false;
    this.value = "";
    this.classList = {
      add: (...names) => {
        const set = new Set(this._class.split(/\s+/).filter(Boolean));
        names.forEach((name) => set.add(name));
        this._class = [...set].join(" ");
      },
      remove: (...names) => {
        const set = new Set(this._class.split(/\s+/).filter(Boolean));
        names.forEach((name) => set.delete(name));
        this._class = [...set].join(" ");
      },
      toggle: (name, force) => {
        const set = new Set(this._class.split(/\s+/).filter(Boolean));
        const next = force === undefined ? !set.has(name) : Boolean(force);
        if (next) set.add(name);
        else set.delete(name);
        this._class = [...set].join(" ");
        return next;
      },
      contains: (name) => this._class.split(/\s+/).includes(name)
    };
  }

  get className() { return this._class; }
  set className(value) { this._class = String(value ?? ""); }
  get textContent() {
    return this._text + this.children.map((child) => child.textContent ?? "").join("");
  }
  set textContent(value) { this._text = value === null || value === undefined ? "" : String(value); }
  append(...nodes) {
    for (const child of nodes) this.appendChild(child);
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  replaceChildren(...nodes) {
    this.children.forEach((child) => { child.parentNode = null; });
    this.children = [];
    this.append(...nodes);
  }
  insertBefore(child, reference) {
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index >= 0) this.children.splice(index, 0, child);
    else this.children.push(child);
    child.parentNode = this;
    return child;
  }
  setAttribute(name, value) { this._attrs.set(name, String(value)); }
  getAttribute(name) { return this._attrs.get(name) ?? null; }
  addEventListener() {}
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  querySelectorAll(selector) {
    const found = [];
    const walk = (element) => {
      for (const child of element.children) {
        if (matchesSelector(child, selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
}

function matchesSelector(element, selector) {
  if (selector.startsWith(".")) return element.className.split(/\s+/).includes(selector.slice(1));
  return element.tagName.toLowerCase() === selector.toLowerCase();
}

globalThis.document = { createElement: (tag) => new FakeElement(tag) };

function todayContext(save, overrides = {}) {
  return {
    save,
    players: [],
    upcomingEvents: [],
    navigate: () => {},
    openInbox: () => {},
    advanceDay: () => {},
    advanceWeek: () => {},
    completeTask: () => {},
    openPlayer: () => {},
    toast: () => {},
    openModal: () => {},
    ...overrides
  };
}

const PLAYER = {
  id: "demo-yassin-adel",
  name: "ياسين عادل",
  rating: 72,
  potential: 85,
  age: 22,
  position: "هجوم",
  role: "attack",
  club: "النادي الأهلي",
  country: "مصر",
  marketValueEur: 2500000,
  contractUntil: "2028-06-30",
  seasonPerformance: { appearances: 10, goals: 4, assists: 2 },
  honors: [{ awardType: "topScorer", competitionName: "الدوري المصري", season: 1, value: 12 }]
};

function memStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

test("stars map ratings 1-99 onto 1-6 stars", () => {
  assert.equal(starsForRating(99), 6);
  assert.equal(starsForRating(72), 5);
  assert.equal(starsForRating(50), 3);
  assert.equal(starsForRating(1), 1);
});

test("potential range never reveals a single potential number and narrows with scouting", () => {
  const wide = getPotentialRange(PLAYER, 0);
  assert.equal(wide.current, 72);
  assert.ok(wide.low <= 85 && wide.high >= 85);
  assert.equal(wide.certaintyLabel, "تقدير واسع");
  const narrow = getPotentialRange(PLAYER, 3);
  assert.equal(narrow.spread, 4);
  assert.equal(narrow.certaintyLabel, "مؤكد");
  assert.ok(narrow.low >= wide.low && narrow.high <= wide.high);
});

test("player trust derives loyalty and departure risk without new save fields", () => {
  const trust = getPlayerTrust(PLAYER, null, "2026-07-01");
  assert.ok(trust.trust >= 0 && trust.trust <= 100);
  assert.ok(["بيثق فيك", "متردد", "فقد الثقة"].includes(trust.trustLabel));
  assert.ok(["منخفض", "متوسط", "عالي"].includes(trust.departureRisk));
  assert.equal(typeof trust.needsAction, "boolean");
  const expiring = getPlayerTrust(PLAYER, {
    relationshipScore: 30, expiresOn: "2026-07-10", renewals: []
  }, "2026-07-01");
  assert.ok(expiring.trust < trust.trust);
  assert.equal(expiring.daysToExpiry, 9);
});

test("player card decision is null for non-clients and carries trust, risk and contract for clients", () => {
  const save = createInitialSave();
  // غير عميل: بلا قرار على البطاقة.
  assert.equal(getPlayerCardDecision(save, PLAYER), null);
  assert.equal(getActiveRepresentationContract(save, PLAYER.id), null);

  // عميل بلا عقد نشط: قرار بلا عقد.
  save.agency.clients = [PLAYER.id];
  const noContract = getPlayerCardDecision(save, PLAYER);
  assert.equal(noContract.hasContract, false);
  assert.equal(noContract.contractId, null);
  assert.equal(noContract.daysToExpiry, null);
  assert.ok(["منخفض", "متوسط", "عالي"].includes(noContract.departureRisk));

  // عميل بعقد نشط ينتهي خلال 9 أيام: أيام متبقية + عمولة + نوع.
  save.agency.representation.contracts = [{
    id: "contract-1",
    playerId: PLAYER.id,
    status: "active",
    representationType: "exclusive",
    commissionRate: 10,
    relationshipScore: 30,
    expiresOn: "2026-07-10",
    renewals: []
  }];
  const withContract = getPlayerCardDecision(save, PLAYER);
  assert.equal(withContract.contractId, "contract-1");
  assert.equal(withContract.hasContract, true);
  assert.equal(withContract.daysToExpiry, 9);
  assert.equal(withContract.commissionRate, 10);
  assert.equal(withContract.contractTypeLabel, "حصري");
  assert.ok(withContract.trust < noContract.trust);

  // عقد مؤرشف لا يُحسب.
  save.agency.representation.contracts[0].status = "terminated";
  assert.equal(getActiveRepresentationContract(save, PLAYER.id), null);
});

test("today shows client fixtures from their clubs and expiring contracts", () => {
  const save = createInitialSave();
  const firstFixture = (save.world.football.fixtures ?? [])
    .find((fixture) => fixture.status === "scheduled");
  assert.ok(firstFixture, "expected scheduled fixtures in the initial football state");
  // عميل يلعب في نادي المباراة المضيف.
  save.agency.clients = ["client-1"];
  const players = [{ id: "client-1", name: "عميل الاختبار", clubId: firstFixture.homeClubId }];
  const fixtures = getClientFixtures(save, players, 3);
  assert.ok(fixtures.length >= 1);
  assert.equal(fixtures[0].homeClubId, firstFixture.homeClubId);
  assert.ok(fixtures[0].homeClubName.length > 0);
  assert.ok(fixtures[0].awayClubName.length > 0);
  // بلا عملاء: لا ماتشات عملاء.
  assert.deepEqual(getClientFixtures(createInitialSave(), players, 3), []);

  // عقد تمثيل ينتهي خلال 20 يومًا يظهر في «النهاردة».
  const contractSave = createInitialSave();
  contractSave.agency.clients = [PLAYER.id];
  contractSave.agency.representation.contracts = [{
    id: "contract-1", playerId: PLAYER.id, status: "active",
    representationType: "exclusive", commissionRate: 10,
    relationshipScore: 70, expiresOn: "2026-07-21", renewals: []
  }];
  const page = renderWakilToday(todayContext(contractSave, { players: [PLAYER] }));
  assert.ok(page.textContent.includes("عقود بتخلص قريب"));
  assert.ok(page.textContent.includes(PLAYER.name));
  assert.ok(page.textContent.includes("ينتهي خلال 20 يوم"));
});

test("weekly digest diffs two saves and filters client results", () => {
  const previous = createInitialSave();
  const next = createInitialSave();
  const homeClub = WORLD_DATABASE.clubs[0];
  const awayClub = WORLD_DATABASE.clubs[1];
  next.agency.balance = 105000;
  next.agency.clients = ["client-1"];
  next.world.inbox = [
    { id: "m-old", eventId: "e-old", date: "2026-07-01", title: "قديمة", body: "", read: true },
    { id: "m-new", eventId: "e-new", date: "2026-07-05", title: "جديدة مهمة", body: "", read: false }
  ];
  previous.world.inbox = [next.world.inbox[0]];
  next.world.football.results = [{
    id: "r-1", date: "2026-07-06", competitionName: "الدوري",
    home: { clubId: homeClub.id, goals: 2 }, away: { clubId: awayClub.id, goals: 1 }
  }];
  const players = [{ id: "client-1", name: "عميل", clubId: homeClub.id }];
  const digest = buildWeeklyDigest(previous, next, {
    completedReports: [{ missionName: "بعثة مصر" }],
    expiredOffers: [{ id: "o1" }],
    expiredContracts: [],
    playerIncomeCommissionEur: 1200
  }, players);
  assert.equal(digest.balanceDelta, 5000);
  assert.equal(digest.commissionEur, 1200);
  assert.equal(digest.newMessagesCount, 1);
  assert.equal(digest.newMessages[0].title, "جديدة مهمة");
  assert.equal(digest.reports.length, 1);
  assert.equal(digest.expiredOffers.length, 1);
  assert.equal(digest.clientResults.length, 1);
  assert.equal(digest.clientResults[0].home, homeClub.nameAr);
  assert.equal(digest.clientResults[0].homeGoals, 2);
  assert.equal(digest.isQuiet, false);

  // أسبوع بلا أي جديد: هادئ (حفظان متطابقان).
  const quiet = buildWeeklyDigest(createInitialSave(), createInitialSave(), {}, []);
  assert.equal(quiet.isQuiet, true);
  assert.equal(quiet.balanceDelta, 0);
});

test("agent identity card summarizes level, reputation and staff skills", () => {
  const save = createInitialSave();
  const card = buildAgentIdentityCard(todayContext(save));
  assert.ok(card.textContent.includes("وكالتك الجديدة"));
  assert.ok(card.textContent.includes("محلية"));
  assert.ok(card.textContent.includes("السمعة"));
  assert.ok(card.textContent.includes("تفاوض"));
  assert.ok(card.textContent.includes("كشافة"));
  assert.ok(card.textContent.includes("قانون"));
  assert.ok(card.textContent.includes("0 من 3 عملاء"));
});

test("dual commission keeps the stored transfer rate and derives a salary rate", () => {
  const commission = getDualCommission({ commissionRate: 10, renewals: [] }, "2026-07-01");
  assert.equal(commission.transferRate, 10);
  assert.equal(commission.salaryRate, 5);
  assert.deepEqual(getDualCommission({}, null), { transferRate: 0, salaryRate: 0 });
});

test("player timeline and star plan come from recorded performance", () => {
  const timeline = getPlayerTimeline(PLAYER);
  assert.ok(timeline.length >= 2);
  assert.ok(timeline.some((entry) => entry.kind === "honor"));
  const plan = getStarPlan(PLAYER);
  assert.equal(plan.length, 3);
  assert.equal(plan[0].target, 10);
  assert.equal(plan[0].current, 4);
  assert.equal(plan[0].progressPct, 40);
});

test("today decisions sort overdue tasks and open offers first", () => {
  const save = createInitialSave();
  save.world.tasks = [
    { id: "t1", status: "open", title: "مهمة عادية", description: "", dueDate: "2026-07-05" },
    { id: "t2", status: "overdue", title: "مهمة متأخرة", description: "", dueDate: "2026-06-28", overdueDate: "2026-06-28" }
  ];
  save.world.transfers.offers = [{
    id: "tr-1", playerId: PLAYER.id, playerName: PLAYER.name,
    toClubId: "club-1", toClubName: "نادي الهلال", fromClubId: "club-2",
    status: "pending", round: 1, type: "permanent",
    createdDate: "2026-07-01", expiresDate: "2026-07-20",
    terms: { feeEur: 1000000, weeklyWageEur: 5000, contractYears: 3, signingBonusEur: 0 }
  }];
  const decisions = getTodayDecisions(save, [PLAYER]);
  assert.equal(decisions[0].kind, "task");
  assert.equal(decisions[0].overdue, true);
  assert.ok(decisions.some((item) => item.kind === "offer"));
});

test("week finance reads the agency ledger without changing it", () => {
  const finance = getWeekFinance(createInitialSave());
  assert.equal(finance.incomeEgp, 0);
  assert.equal(finance.expensesEgp, 0);
  assert.equal(finance.netEgp, 0);
  assert.equal(finance.commissionReceivableEur, 0);
});

test("market filters combine position, age, stars and sorting", () => {
  const players = [
    { ...PLAYER, id: "a", age: 19, position: "هجوم" },
    { ...PLAYER, id: "b", age: 30, position: "دفاع", rating: 60, potential: 65 },
    { ...PLAYER, id: "c", age: 25, position: "وسط", rating: 80, potential: 88 }
  ];
  assert.equal(filterMarketPlayers(players, { position: "هجوم" }).length, 1);
  assert.equal(filterMarketPlayers(players, { ageBand: "u21" }).length, 1);
  assert.equal(filterMarketPlayers(players, { minStars: 5 }).length, 2);
  assert.equal(sortMarketPlayers(players, "youngest")[0].id, "a");
  assert.equal(sortMarketPlayers(players, "potential")[0].id, "c");
  assert.equal(getMarketOffers(createInitialSave(), players).length, 0);
});

test("negotiation starts from the club counter-offer and measures collapse risk", () => {
  const offer = {
    id: "o1", playerId: PLAYER.id, playerName: PLAYER.name, toClubName: "نادي الهلال",
    type: "permanent", status: "countered", round: 2, expiresDate: "2026-08-01",
    terms: { feeEur: 1000000, weeklyWageEur: 5000, contractYears: 3 },
    counterOffer: { feeEur: 800000, weeklyWageEur: 4500, contractYears: 3 }
  };
  const neg = createNegotiation(offer, PLAYER);
  assert.equal(neg.round, 2);
  assert.equal(neg.clubWageEur, 4500);
  assert.equal(neg.clubFeeEur, 800000);
  const calm = getCollapseRisk(neg);
  assert.equal(calm.level, "low");
  const risky = getCollapseRisk({ ...neg, weeklyWageEur: 6000, feeEur: 1000000, role: "أساسي" });
  assert.equal(risky.level, "high");
  assert.ok(risky.reasons.length >= 2);
  const terms = buildCounterTerms({ ...neg, weeklyWageEur: 5200, feeEur: 900000, contractYears: 4, sellOnPct: 10, role: "أساسي" });
  assert.equal(terms.feeEur, 900000);
  assert.equal(terms.contractYears, 4);
  assert.equal(terms.weeklyWageEur, 5200);
  assert.equal(terms.sellOnPct, 10);
  const next = applyNegotiationCounter(neg, { role: "أساسي", contractYears: 4, weeklyWageEur: 5200, feeEur: 900000 });
  assert.equal(next.round, 3);
  assert.equal(next.log.length, 2);
  assert.ok(next.round <= WAKIL_NEGOTIATION_MAX_ROUNDS);
});

test("calendar data covers season progress, expiring contracts and archives", () => {
  const data = getCalendarData(createInitialSave(), [PLAYER]);
  assert.equal(data.season, 1);
  assert.equal(data.week, 1);
  assert.equal(data.seasonProgressPct, 0);
  assert.ok(Array.isArray(data.upcoming));
  assert.ok(Array.isArray(data.contractsExpiring));
  assert.ok(Array.isArray(data.archives));
  assert.equal(typeof data.transferWindow.activeCount, "number");
});

test("agency level and staff effects are derived from clients, balance and roles", () => {
  const fresh = getAgencyLevel(createInitialSave());
  assert.equal(fresh.level, 1);
  assert.equal(fresh.title, "محلية");
  assert.equal(fresh.clientCap, 3);
  const save = createInitialSave();
  save.agency.clients = ["a", "b", "c"];
  save.agency.balance = 30000;
  const grown = getAgencyLevel(save);
  assert.equal(grown.level, 2);
  assert.equal(grown.clientCap, 5);
  const effects = getStaffEffects(save);
  assert.ok(effects.negotiator.includes("مفاوض تعاقدات"));
  assert.ok(effects.analyst.includes("محلل أداء"));
});

test("transfer room listings persist in their own storage key and replies are deterministic", () => {
  const storage = memStorage();
  assert.deepEqual(readTransferRoomListings(storage), []);
  const listing = {
    id: "transfer-room-1-demo-yassin-adel",
    playerId: PLAYER.id,
    clubIds: ["club-1", "club-2"],
    status: "pending",
    createdDate: "2026-07-01",
    responses: []
  };
  assert.equal(writeTransferRoomListings([listing], storage), true);
  assert.equal(storage.getItem(TRANSFER_ROOM_KEY), JSON.stringify([listing]));
  assert.deepEqual(readTransferRoomListings(storage), [listing]);
  const first = resolveTransferRoomResponses(listing, [PLAYER]);
  const second = resolveTransferRoomResponses(listing, [PLAYER]);
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
  assert.ok(first.every((response) => typeof response.interested === "boolean"));
  const fresh = createTransferRoomListing(createInitialSave(), PLAYER.id, ["club-1", "club-2", "club-3", "club-4"]);
  assert.equal(fresh.clubIds.length, 3);
  assert.equal(fresh.status, "pending");
  assert.equal(fresh.playerId, PLAYER.id);
});

test("pre-match hub finds the player's next fixture with opponent and media prediction", () => {
  const clubA = WORLD_DATABASE.clubs[0].id;
  const clubB = WORLD_DATABASE.clubs[1].id;
  const player = { ...PLAYER, clubId: clubA };
  const save = createInitialSave();
  save.world.currentDate = "2026-07-01";
  save.world.football.fixtures = [
    { id: "fx-next", date: "2026-07-10", homeClubId: clubA, awayClubId: clubB, competitionName: "الدوري", round: 2, status: "scheduled" },
    { id: "fx-past", date: "2026-06-28", homeClubId: clubB, awayClubId: clubA, competitionName: "الكأس", round: 1, status: "played" }
  ];
  const next = getNextFixtureForPlayer(player, save);
  assert.equal(next.fixtureId, "fx-next");
  assert.equal(next.opponentId, clubB);
  assert.equal(next.isHome, true);
  assert.equal(next.daysUntil, 9);
  assert.equal(next.competitionName, "الدوري");
  assert.ok(typeof getMediaPrediction(next) === "string" && getMediaPrediction(next).length > 0);
  assert.ok(typeof getAgentMatchAdvice(player, next) === "string");
  const brief = getPreMatchBrief(player, save);
  assert.equal(brief.hasFixture, true);
  assert.equal(brief.next.fixtureId, "fx-next");
  assert.equal(brief.decision, null);
  // بلا مباريات مجدولة → لا إحاطة.
  save.world.football.fixtures = [];
  assert.equal(getPreMatchBrief(player, save).hasFixture, false);
  assert.equal(getNextFixtureForPlayer(player, save), null);
});

test("match decisions are session-only, validated, and never persisted", () => {
  clearMatchDecisions();
  assert.equal(getMatchDecision(PLAYER.id), null);
  assert.equal(setMatchDecision(PLAYER.id, "confident"), true);
  assert.equal(getMatchDecision(PLAYER.id), "confident");
  assert.equal(setMatchDecision(PLAYER.id, "nonsense"), false);
  assert.equal(getMatchDecision(PLAYER.id), "confident");
  clearMatchDecisions();
  assert.equal(getMatchDecision(PLAYER.id), null);
});

test("development hub recommends a focus from the weakest skill and a loan verdict by age and minutes", () => {
  const player = { ...PLAYER, clubId: WORLD_DATABASE.clubs[0].id };
  const devState = createInitialPlayerDevelopmentState([player]);
  const record = devState.players[0];
  record.skills.finishing = 40;
  record.skills.passing = 80;
  const save = createInitialSave();
  save.world.football.playerDevelopment = devState;
  const hub = getDevelopmentHub(player, save);
  assert.equal(hub.hasRecord, true);
  assert.equal(hub.currentFocus, "balanced");
  assert.equal(recommendTrainingFocus(player, record), "attacking");
  assert.equal(hub.recommendedFocus, "attacking");
  assert.equal(hub.focusChanged, true);
  // حارس المرمى دائمًا حراسة.
  const keeper = { ...PLAYER, id: "keeper-1", role: "حارس" };
  assert.equal(recommendTrainingFocus(keeper, record), "goalkeeping");
  // إعارة للصغير قليل المشاركات، بقاء للأساسي.
  assert.equal(recommendLoanOrStay({ age: 19, seasonPerformance: { appearances: 3 } }).verdict, "loan");
  assert.equal(recommendLoanOrStay({ age: 24, seasonPerformance: { appearances: 25 } }).verdict, "stay");
  assert.equal(recommendLoanOrStay({ age: 23, rating: 78, seasonPerformance: { appearances: 8 } }).verdict, "stay-ask");
});

test("applyTrainingPlan writes a new save through the engine and never mutates the original", () => {
  const player = { ...PLAYER, clubId: WORLD_DATABASE.clubs[0].id };
  const save = createInitialSave();
  save.world.football.playerDevelopment = createInitialPlayerDevelopmentState([player]);
  const result = applyTrainingPlan(save, player.id, "attacking", "intense");
  assert.equal(result.changed, true);
  assert.equal(result.save.world.football.playerDevelopment.players[0].trainingFocus, "attacking");
  assert.equal(result.save.world.football.playerDevelopment.players[0].trainingIntensity, "intense");
  assert.equal(save.world.football.playerDevelopment.players[0].trainingFocus, "balanced");
  assert.equal(applyTrainingPlan(save, player.id, "not-a-focus").changed, false);
  const noDev = createInitialSave();
  delete noDev.world.football.playerDevelopment;
  assert.equal(applyTrainingPlan(noDev, player.id, "attacking").changed, false);
});

test("star plan rewards appear only for completed goals", () => {
  const scorer = { ...PLAYER, seasonPerformance: { appearances: 30, goals: 12, assists: 6 } };
  const rewards = getStarPlanRewards(scorer);
  assert.ok(rewards.every((goal) => goal.done));
  assert.ok(rewards.every((goal) => typeof goal.reward === "string" && goal.reward.length > 0));
  const summary = getStarPlanSummary(scorer);
  assert.equal(summary.allDone, true);
  assert.equal(summary.done, 3);
  const rookie = { ...PLAYER, seasonPerformance: { appearances: 2, goals: 0, assists: 0 } };
  assert.ok(getStarPlanRewards(rookie).every((goal) => goal.reward === null));
  assert.equal(getStarPlanSummary(rookie).done, 0);
});

test("career board lists clients by potential with star plan and trust", () => {
  const save = createInitialSave();
  const second = { ...PLAYER, id: "demo-second", name: "لاعب ثانٍ", potential: 90, rating: 70 };
  save.agency.clients = [PLAYER.id, second.id];
  save.agency.representation = { contracts: [] };
  const board = getCareerBoard(save, [PLAYER, second]);
  assert.equal(board.length, 2);
  assert.equal(board[0].playerId, second.id);
  assert.equal(board[0].starPlanTotal, 3);
  assert.ok(["منخفض", "متوسط", "عالي"].includes(board[0].departureRisk));
});

test("season review returns one card per client with honors and best flag", () => {
  const save = createInitialSave();
  save.career.season = 2;
  save.world.football.archives = [
    { season: 1, competitionName: "الدوري", championName: "النادي أ" }
  ];
  const second = {
    ...PLAYER,
    id: "demo-second",
    name: "لاعب ثانٍ",
    potential: 90,
    rating: 70,
    honors: [{ season: 1, title: "هداف الدوري" }, { season: 2, title: "لقب حديث" }]
  };
  save.agency.clients = [PLAYER.id, second.id];
  const review = getSeasonReview(save, [PLAYER, second]);
  assert.equal(review.clients.length, 2);
  // الأعلى إمكانيات أولًا (ترتيب لوحة المسيرة).
  assert.equal(review.clients[0].playerId, second.id);
  assert.equal(review.clients[0].honorsCount, 1);
  assert.equal(review.clients[0].isBest, true);
  // اللاعب الأساسي عنده لقب موسم 1 في بيانات الاختبار (honors).
  assert.equal(review.clients[1].honorsCount, 1);
  assert.equal(review.clients[1].isBest, false);
  assert.equal(review.clients[0].starPlanTotal, 3);
  assert.equal(review.bestClientId, second.id);
  // بلا عملاء: مصفوفة فاضية مش null.
  save.agency.clients = [];
  assert.deepEqual(getSeasonReview(save, [PLAYER, second]).clients, []);
});

test("season review summarizes the previous season, or says it has not ended yet", () => {
  const save = createInitialSave();
  save.career.season = 1;
  const first = getSeasonReview(save, [PLAYER]);
  assert.equal(first.hasLastSeason, false);
  save.career.season = 2;
  save.world.football.archives = [
    { season: 1, competitionName: "الدوري", championName: "النادي أ" },
    { season: 2, competitionName: "الدوري", championName: "النادي ب" }
  ];
  save.agency.clients = [PLAYER.id];
  const review = getSeasonReview(save, [PLAYER]);
  assert.equal(review.hasLastSeason, true);
  assert.equal(review.season, 1);
  assert.equal(review.archives.length, 1);
  assert.equal(review.archives[0].championName, "النادي أ");
  assert.equal(review.bestClientName, PLAYER.name);
  assert.equal(review.goalsTotal, 3);
});

test("today v2 renders the frozen sections in order for a new player", () => {
  const save = createInitialSave();
  save.world.tasks = [];
  const page = renderWakilToday(todayContext(save));
  const sections = page.children.map((child) => child.className);
  assert.deepEqual(sections, [
    "dashboard-intro wakil-today-intro",
    "v2-next-step dashboard-journey-card",
    "v2-onboarding",
    "wakil-decisions",
    "wakil-matches",
    "v2-today-stats wakil-today-stats"
  ]);
  // الهيدر الصغير: تحية + اسم الوكالة بخطافه القديم + الرصيد والعملاء.
  assert.ok(page.querySelector(".dashboard-heading"));
  assert.equal(page.querySelector(".agent-name").textContent, "وكالتك الجديدة");
  assert.ok(page.textContent.includes("0 عملاء"));
  // بطاقة «اعمل إيه دلوقتي» هي buildJourneyCard كما هي (جذرها يحمل
  // كلاس .v2-next-step، والمحدد المركب غير مدعوم في DOM الاختبار الخفيف).
  assert.ok(page.querySelector(".dashboard-journey-card"));
  assert.ok(page.querySelector(".v2-next-step"));
  // لاعب جديد بلا قرارات: خطوة إرشاد بدل «يوم هادي».
  const decisions = page.querySelector(".wakil-decisions");
  assert.ok(decisions.querySelector(".v2-guidance-step"));
  assert.ok(decisions.textContent.includes("ابعت أول كشاف"));
  assert.ok(!page.textContent.includes("يوم هادي"));
  // الأقسام المحذوفة في v2 لا تظهر إطلاقًا.
  for (const removed of [".wakil-finance-summary", ".wakil-star-client", ".wakil-week-goal", ".dashboard-quick-action"]) {
    assert.equal(page.querySelector(removed), null, removed + " must be gone in v2");
  }
  for (const phrase of ["ملخص مالي", "نجم الأسبوع", "هدف الأسبوع", "اختصارات العمل", "وكالتك لسه فاضية"]) {
    assert.ok(!page.textContent.includes(phrase), phrase + " must be gone in v2");
  }
  // سطر الإحصاءات الصغير آخر قسم.
  assert.ok(page.querySelector(".v2-today-stats").textContent.includes("رسائل غير مقروءة"));
});

test("today caps decisions at three and keeps the calm-day state for returning players", () => {
  const save = createInitialSave();
  save.agency.clients = [PLAYER.id];
  save.world.tasks = [1, 2, 3, 4, 5].map((index) => ({
    id: "t" + index, status: "open", title: "مهمة " + index, description: "", dueDate: "2026-07-0" + index
  }));
  const busy = renderWakilToday(todayContext(save, { players: [PLAYER] }));
  assert.equal(busy.querySelectorAll(".wakil-decision-row").length, 3);
  assert.ok(busy.textContent.includes("قرارات معلقة"));

  const calmSave = createInitialSave();
  // عميل مسجل لكن ملفه مش في قائمة اللاعبين المعروضة → بلا قرارات،
  // واللاعب مش جديد (عنده عميل) → حالة «يوم هادي».
  calmSave.agency.clients = ["client-not-in-list"];
  calmSave.world.tasks = [];
  const calm = renderWakilToday(todayContext(calmSave, { players: [PLAYER] }));
  assert.equal(calm.querySelector(".v2-guidance-step"), null);
  assert.ok(calm.textContent.includes("يوم هادي"));
});

test("today shows client matches for the next two days", () => {
  const page = renderWakilToday(todayContext(createInitialSave(), {
    upcomingEvents: [
      { title: "الأهلي × الزمالك", description: "دوري", date: "2026-07-02", daysUntil: 1 },
      { title: "مباراة بعيدة", description: "", date: "2026-07-20", daysUntil: 19 }
    ]
  }));
  assert.equal(page.querySelectorAll(".wakil-match-row").length, 1);
  assert.ok(page.textContent.includes("الأهلي × الزمالك"));
});

test("market, calendar, agency tabs and player story use the simpler v2 headings", () => {
  const save = createInitialSave();
  save.world.transfers = { freeAgents: [], offers: [] };
  const market = renderWakilMarket(todayContext(save, { transferState: save.world.transfers }));
  assert.equal(market.querySelector("h1").textContent, "انقل عميلك");
  assert.ok(market.textContent.includes("مواهب حرة (0)"));
  assert.ok(market.textContent.includes("عروض عملائي (0)"));
  assert.ok(market.textContent.includes("اعرض عميلك على الأندية"));

  const calendar = renderWakilCalendar(todayContext(save));
  assert.equal(calendar.querySelector("h1").textContent, "مواعيدي وعقودي");
  assert.ok(calendar.textContent.includes("عقودي بتخلص إمتى"));
  assert.ok(calendar.textContent.includes("المواسم اللي فاتت"));

  const agencyTabs = renderWakilAgencyTabs(todayContext(save));
  assert.ok(agencyTabs.textContent.includes("وكالتي وعملائي"));
  for (const label of ["فلوسي", "فريقي", "مكتبي", "عملائي"]) {
    assert.ok(agencyTabs.textContent.includes(label), "agency tab " + label);
  }

  const story = buildPlayerStorySection(PLAYER, save, {});
  assert.ok(story.textContent.includes("قصة العميل"));
  assert.ok(story.textContent.includes("الماتش الجاي"));
  assert.ok(story.textContent.includes("Star Plan"));
});

test("negotiation success is one live number derived from the acceptance bounds", () => {
  const base = {
    type: "permanent", role: "تناوب", round: 1,
    feeEur: 2500000, clubFeeEur: 2250000,
    weeklyWageEur: 5000, clubWageEur: 5000,
    useIntermediary: false
  };
  // شروط ضمن الحدود: 100% — مرجح جدًا.
  const perfect = getNegotiationSuccess(base, 2500000);
  assert.equal(perfect.score, 100);
  assert.equal(perfect.levelLabel, "مرجح جدًا");
  assert.equal(perfect.minFee, 2250000);

  // قيمة أقل من الحد الأدنى (1,000,000 من 2,250,000): 67% — ممكن.
  const lowFee = getNegotiationSuccess({ ...base, feeEur: 1000000 }, 2500000);
  assert.equal(lowFee.score, 67);
  assert.equal(lowFee.levelLabel, "ممكن");
  assert.ok(lowFee.reasons.some((reason) => reason.includes("الحد الأدنى")));

  // راتب ضعف موقف النادي: بوابة الراتب 0.5 → 80%.
  const highWage = getNegotiationSuccess({ ...base, weeklyWageEur: 10000 }, 2500000);
  assert.equal(highWage.score, 80);

  // دور أساسي −10، والجولة الثانية −5، والوسيط +10.
  assert.equal(getNegotiationSuccess({ ...base, role: "أساسي" }, 2500000).score, 90);
  assert.equal(getNegotiationSuccess({ ...base, round: 2 }, 2500000).score, 95);
  assert.equal(getNegotiationSuccess({ ...base, useIntermediary: true }, 2500000).score, 100);

  // إعارة: الحد الأدنى 1.5% من القيمة السوقية.
  const loan = getNegotiationSuccess(
    { ...base, type: "loan", feeEur: 37500, clubFeeEur: 37500 }, 2500000);
  assert.equal(loan.minFee, 37500);
  assert.equal(loan.score, 100);

  // بلا قيمة سوقية معلومة: لا حد أدنى، والنسبة من الراتب فقط.
  const unknown = getNegotiationSuccess(base, 0);
  assert.equal(unknown.minFee, 0);
  assert.equal(unknown.score, 100);
});

test("negotiation modal keeps every action with the v2 wording", () => {
  let captured = null;
  const offer = {
    id: "o1", playerId: PLAYER.id, playerName: PLAYER.name, toClubName: "نادي الهلال",
    type: "permanent", status: "pending", round: 1,
    terms: { feeEur: 1000000, weeklyWageEur: 5000, contractYears: 3 }
  };
  const context = todayContext(createInitialSave(), {
    players: [PLAYER],
    openModal: (title, nodes) => { captured = { title, text: nodes.map((item) => item.textContent).join(" ") }; }
  });
  openWakilNegotiation(context, offer);
  assert.ok(captured.title.includes(PLAYER.name));
  assert.ok(captured.text.includes("دور وقت اللعب"));
  assert.ok(captured.text.includes("محاكاة رد النادي"));
  assert.ok(captured.text.includes("عارض بشروطي"));
  assert.ok(captured.text.includes("امشي من المفاوضات"));
  assert.ok(captured.text.includes("بند بيع مستقبلي:"));
  // نسبة النجاح الحية (النمط #5): قيمة 1,000,000 من حد أدنى
  // 2,250,000 ورا��ب مساوٍ لموقف النادي → 67% «ممكن»، مع معاينة
  // الرد المضاد المتوقع قبل الإرسال (النمط #10).
  assert.ok(captured.text.includes("فرصة قبول العرض: 67% — ممكن"));
  assert.ok(captured.text.includes("هيرد بمضاد بحد أدنى"));
  // زر المعارضة معطّل مع السبب لأن العرض لم يرد عليه النادي بعد.
  assert.ok(captured.text.includes("استنى رد النادي الأول"));
});

test("transfer room migrates once from the legacy key into the save (v9 safe)", () => {
  const storage = memStorage();
  const listing = {
    id: "transfer-room-1-demo-yassin-adel",
    playerId: PLAYER.id,
    clubIds: ["club-1"],
    status: "pending",
    createdDate: "2026-07-01",
    responses: []
  };
  writeTransferRoomListings([listing], storage);
  const save = createInitialSave();
  assert.equal(save.world.transferRoom, undefined);
  const result = migrateTransferRoomToSave(save, storage);
  assert.equal(result.migrated, true);
  assert.equal(result.count, 1);
  assert.deepEqual(save.world.transferRoom, [listing]);
  assert.equal(storage.getItem(TRANSFER_ROOM_KEY), null);
  // القراءة الآن من الحفظ أولًا.
  assert.deepEqual(readTransferRoomListings(save), [listing]);
  // الترحيل مرة ثانية لا يكرر.
  assert.equal(migrateTransferRoomToSave(save, storage).migrated, false);
  // الكتابة في الحفظ تمسح المفتاح القديم.
  const second = { ...listing, id: "transfer-room-2-demo-yassin-adel" };
  assert.equal(writeTransferRoomListings([listing, second], save, storage), true);
  assert.equal(save.world.transferRoom.length, 2);
  assert.equal(storage.getItem(TRANSFER_ROOM_KEY), null);
  // حفظ بلا قوائم قديمة: لا ترحيل ولا كسر.
  const emptySave = createInitialSave();
  assert.equal(migrateTransferRoomToSave(emptySave, memStorage()).migrated, false);
  assert.equal(emptySave.world.transferRoom, undefined);
});
