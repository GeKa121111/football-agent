// وَكِيل — WAKIL — المرحلة 2: الشاشات الست (§2 في design/UXUI.md).
// طبقة عرض فوق المحركات الحالية، خلف Feature Flag نفسه
// (football-agent.wakil-ui) — لا تلمس محركات المحاكاة ولا حفظ v9.
// كل القيم الجديدة هنا «مشتقة» حتميًا من بيانات موجودة (الثقة والولاء
// ونطاق الإمكانات وStar Plan)، فلا حقل حفظ جديد ولا migration.
// الاستثناء الوحيد لحالة جديدة: لوحة TransferRoom تُحفظ داخل الحفظ
// نفسه (world.transferRoom — حقل اختياري في v9) منذ المرحلة 3، مع
// ترحيل تلقائي لمرة واحدة من المفتاح المنفصل القديم عند تحميل الحفظ.
// لا صور لاعبين حقيقيين مرخّصين إطلاقًا؛ البورتريهات SVG الحتمية
// من src/ui/player-portrait.js كما في المرحلة 1.
import { node, actionButton } from "./dom.js";
import { buildJourneyCard, buildOnboardingCard } from "./journey-card.js";
import { createPlayerPortrait } from "./player-portrait.js";
import {
  getClientPlayerIds,
  getScoutPlayerIds,
  getFreshScoutPlayerIds,
  classifyPlayer,
  countPlayersByRelation,
  PLAYER_RELATIONS,
  PLAYER_RELATION_LABELS
} from "./client-lists.js";
import { formatMoney, formatEuroMoney, formatHomeNumber, CURRENCY_NOTE } from "./format.js";
import { getTodaySummary, toggleWakilTheme, resolveWakilTheme } from "./wakil.js";
import {
  getPlayerRepresentationProfile,
  getAgencyReputationScore,
  getRepresentationContractCommission,
  getRepresentationContractExpiry,
  getRepresentationContractType,
  getRepresentationRelationshipLabel
} from "../engines/representation.js";
import { getAgencyFinancialSummary } from "../engines/agency-financial-ledger.js";
import {
  getAgencyManagementSummary,
  getAgencyStaffModifiers,
  AGENCY_JOB_ROLES,
  AGENCY_BRANCH_LOCATIONS
} from "../engines/agency-management.js";
import { getUpcomingCareerEvents } from "../engines/career-calendar.js";
import { getTransferWindow } from "../engines/transfers.js";
import { getUpcomingFootballFixtures } from "../engines/football-season.js";
import {
  getPlayerDevelopmentRecord,
  setPlayerTrainingPlan,
  TRAINING_FOCUSES
} from "../engines/player-development.js";
import { WORLD_DATABASE } from "../data/world-database.js";

// أنماط v2 الخاصة بهذا المنفذ (src/styles/wakil-v2.css) — تُستورد من هنا.
// استيراد ديناميكي مع تجاهل الفشل: Node (node --test) بلا محمّل CSS،
// فيرفض الوعد ويُتجاهل؛ أما Vite فيحقن الأنماط في المتصفح عند تحميل الوحدة.
import("../styles/wakil-v2.css").catch(() => {});
// أنماط دراسة الواجهات (12 نمطًا — UI-STUDY-2026-11-29.md) — نفس
// الاستيراد الديناميكي: Vite يحقنها، وNode يتجاهل الرفض.
import("../styles/ui-patterns.css").catch(() => {});

export const TRANSFER_ROOM_KEY = "football-agent.transfer-room";
export const WAKIL_NEGOTIATION_MAX_ROUNDS = 4;
export const WAKIL_INTERMEDIARY_MAX_PCT = 10;

const clampNum = (value, min, max) => Math.max(min, Math.min(max, value));
const asNumber = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const asInt = (value, fallback = 0) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
};

function daysBetween(fromDate, toDate) {
  const from = new Date(fromDate + "T00:00:00Z");
  const to = new Date(toDate + "T00:00:00Z");
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return null;
  return Math.round((to - from) / 86400000);
}

function formatHomeDate(value) {
  if (!value) return "—";
  const date = new Date(value + "T12:00:00Z");
  if (!Number.isFinite(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

// ---------------------------------------------------------------------------
// 1) التقييم بالنجوم ونطاق الإمكانات (UXUI §2.2 — الغموض جزء من اللعبة)
// ---------------------------------------------------------------------------

// التقييم 1–99 إلى نجوم 1–6 (درس Top Eleven): القراءة السريعة بالنجوم،
// والرقم الدقيق يظهر في التفاصيل فقط.
export function starsForRating(rating) {
  return clampNum(Math.ceil(asNumber(rating, 50) / 17), 1, 6);
}

// نطاق الإمكانات: لا يُعرض رقم إمكانات واحد مكشوف أبدًا. النطاق مركزه
// الإمكانات الحقيقية، وعرضه يضيق مع مستوى الكشافة (محلل الأداء يضيّق
// النطاق — أثر ميكانيكي مكتوب صراحة كما في §2.6).
// scoutLevel: 0 = بلا محلل، 1–2 = محلل أداء نشط.
export function getPotentialRange(player = {}, scoutLevel = 0) {
  const rating = clampNum(Math.round(asNumber(player.rating, 50)), 1, 99);
  const potential = clampNum(Math.round(asNumber(player.potential, rating)), rating, 99);
  const spread = Math.max(2, 8 - clampNum(asInt(scoutLevel, 0), 0, 3) * 2);
  const low = Math.max(rating, potential - spread);
  const high = Math.min(99, potential + spread);
  return {
    current: rating,
    low,
    high,
    spread: high - low,
    certaintyLabel: spread <= 2 ? "مؤكد" : spread <= 5 ? "غير مؤكد" : "تقدير واسع",
    scoutNote: scoutLevel > 0
      ? "محلل الأداء ضيّق النطاق إلى ±" + spread
      : "كشاف أحسن هيضيّق النطاق ده"
  };
}

// ---------------------------------------------------------------------------
// 2) الثقة والولاء وخطر المغادرة (UXUI §2.2 — فكرة FAM)
// ---------------------------------------------------------------------------

// مشتقة حتميًا من ملف التمثيل (الولاء 1–5 والطموح) ومن العقد النشط
// (علاقة التمثيل وقرب انتهاء العقد) — بلا أي حقل حفظ جديد.
export function getPlayerTrust(player = {}, contract = null, currentDate = null) {
  const profile = getPlayerRepresentationProfile(player);
  const loyalty = clampNum(asInt(profile.loyalty, 3), 1, 5);
  const ambition = clampNum(asInt(profile.ambition, 3), 1, 5);
  let trust = 55 + (loyalty - 3) * 12 - (ambition >= 4 ? 5 : 0);
  let daysToExpiry = null;
  let relationshipLabel = null;
  if (contract) {
    const score = asNumber(contract.relationshipScore, NaN);
    if (Number.isFinite(score)) {
      trust = Math.round(trust * 0.5 + clampNum(score, 0, 100) * 0.5);
      relationshipLabel = getRepresentationRelationshipLabel(Math.round(score));
    }
    const expiry = getRepresentationContractExpiry(contract);
    if (currentDate && expiry) {
      daysToExpiry = daysBetween(currentDate, expiry);
      if (daysToExpiry !== null && daysToExpiry <= 90) trust -= 10;
      if (daysToExpiry !== null && daysToExpiry <= 30) trust -= 5;
    }
  }
  trust = clampNum(Math.round(trust), 0, 100);
  const trustLabel = trust >= 75 ? "بيثق فيك" : trust >= 50 ? "متردد" : "فقد الثقة";
  const loyaltyLabel = loyalty >= 4 ? "مخلص" : loyalty >= 3 ? "بيفكر" : "بيدوّر على وكيل تاني";
  const departureRisk = trust < 40 || loyalty <= 2 ? "عالي"
    : trust < 65 || loyalty <= 3 ? "متوسط" : "منخفض";
  return {
    trust, trustLabel, loyalty, loyaltyLabel,
    ambition, departureRisk, daysToExpiry, relationshipLabel,
    needsAction: departureRisk === "عالي"
  };
}

// عقد التمثيل النشط للاعب (أو null) — يُستخدم في بطاقة القائمة
// ولوحة المسيرة و«سنة في مراجعة» حتى لا يتكرر البحث في كل مكان.
export function getActiveRepresentationContract(save = {}, playerId) {
  const contracts = save.agency?.representation?.contracts ?? [];
  if (!Array.isArray(contracts) || typeof playerId !== "string") return null;
  return contracts.find((contract) => contract.playerId === playerId && contract.status === "active") ?? null;
}

// بيانات القرار لبطاقة اللاعب (النمط #3 — Top Eleven P1): الثقة
// والولاء وخطر المغادرة وأيام العقد المتبقية والعمولة — مشتقة كلها
// من بيانات موجودة، بلا حقل حفظ جديد. تعيد null لغير العملاء.
export function getPlayerCardDecision(save = {}, player = {}) {
  const contract = getActiveRepresentationContract(save, player.id);
  const isClient = (save.agency?.clients ?? []).includes(player.id) || Boolean(contract);
  if (!isClient) return null;
  const currentDate = save.world?.currentDate ?? null;
  const trust = getPlayerTrust(player, contract, currentDate);
  const type = contract ? getRepresentationContractType(contract, currentDate) : null;
  return {
    ...trust,
    contractId: contract?.id ?? null,
    hasContract: Boolean(contract),
    commissionRate: contract ? getRepresentationContractCommission(contract, currentDate) : 0,
    contractTypeLabel: type === "exclusive" ? "حصري" : type === "non-exclusive" ? "غير حصري" : null
  };
}

// عقد الوكيل بنسبة مزدوجة (فكرة FootyAgent): نسبة الانتقال مخزنة في العقد،
// ونسبة الراتب مشتقة عرضيًا (نصف نسبة الانتقال، 3–8%) حتى تُضاف نسبة
// راتب مخزنة في مرحلة لاحقة — لا تغيير في حساب العمولة الحالي.
export function getDualCommission(contract = {}, currentDate = null) {
  const transferRate = clampNum(asInt(getRepresentationContractCommission(contract, currentDate), 0), 0, 15);
  const salaryRate = transferRate > 0 ? clampNum(Math.round(transferRate / 2), 3, 8) : 0;
  return { transferRate, salaryRate };
}

// ---------------------------------------------------------------------------
// 3) مسيرة العميل المرئية وStar Plan (UXUI §2.2 — فكرة Touchline Capital)
// ---------------------------------------------------------------------------

export function getPlayerTimeline(player = {}) {
  const entries = [];
  const season = asInt(player.currentSeason, 1);
  const perf = player.seasonPerformance ?? {};
  if (asInt(perf.appearances, 0) > 0) {
    entries.push({
      season, kind: "season",
      title: "الموسم الحالي مع " + (player.club ?? "ناديه"),
      detail: perf.appearances + " مشاركة · " + asInt(perf.goals, 0) + " هدف · " + asInt(perf.assists, 0) + " صناعة"
    });
  }
  for (const honor of Array.isArray(player.honors) ? player.honors : []) {
    const award = honor.awardType === "topScorer" ? "هداف البطولة"
      : honor.awardType === "topAssists" ? "الأكثر صناعة" : "أفضل لاعب";
    entries.push({
      season: asInt(honor.season, season), kind: "honor",
      title: award + " — " + (honor.competitionName ?? ""),
      detail: "قيمة " + (honor.value ?? "—")
    });
  }
  for (const stat of Array.isArray(player.internationalTournamentStats) ? player.internationalTournamentStats : []) {
    entries.push({
      season: asInt(stat.season, season), kind: "international",
      title: (stat.tournamentName ?? "بطولة دولية"),
      detail: stat.appearances + " مشاركة · " + stat.goals + " هدف · " + stat.assists + " صناعة"
    });
  }
  if (player.contractUntil) {
    entries.push({
      season, kind: "contract",
      title: "عقد النادي حتى " + formatHomeDate(player.contractUntil),
      detail: (player.club ?? "لاعب حر")
    });
  }
  entries.sort((a, b) => b.season - a.season);
  return entries;
}

// Star Plan: 3 أهداف فردية للعميل، من بيانات الموسم الحالي — أهداف
// قابلة للقياس، لا وعود مكتوبة يدويًا.
export function getStarPlan(player = {}) {
  const perf = player.seasonPerformance ?? {};
  const role = String(player.role ?? player.position ?? "");
  const isAttacker = /attack|هجوم|مهاجم|جناح/i.test(role);
  const isMidfielder = /midfield|وسط/i.test(role);
  const goalsTarget = isAttacker ? 10 : isMidfielder ? 6 : 3;
  const assistsTarget = isAttacker ? 5 : isMidfielder ? 8 : 3;
  const appearancesTarget = 25;
  const goals = asInt(perf.goals, 0);
  const assists = asInt(perf.assists, 0);
  const appearances = asInt(perf.appearances, 0);
  const goal = (id, title, current, target, unit) => ({
    id, title, current, target, unit,
    progressPct: clampNum(Math.round((current / Math.max(1, target)) * 100), 0, 100),
    done: current >= target
  });
  return [
    goal("goals", "سجّل " + goalsTarget + " أهداف الموسم ده", goals, goalsTarget, "هدف"),
    goal("assists", "اصنع " + assistsTarget + " أهداف الموسم ده", assists, assistsTarget, "صناعة"),
    goal("appearances", "العب " + appearancesTarget + " مباراة الموسم ده", appearances, appearancesTarget, "مباراة")
  ];
}

// ---------------------------------------------------------------------------
// 4) قرارات «اليوم» (UXUI §2.1 — القرار قبل المعلومة)
// ---------------------------------------------------------------------------

export function getTodayDecisions(save = {}, players = []) {
  const decisions = [];
  const world = save.world ?? {};
  const currentDate = world.currentDate ?? null;
  const tasks = Array.isArray(world.tasks) ? world.tasks : [];
  for (const task of tasks.filter((item) => item.status === "open" || item.status === "overdue")) {
    decisions.push({
      id: "task-" + task.id, kind: "task",
      title: task.title ?? "مهمة معلقة",
      detail: task.description ?? "",
      deadline: task.dueDate ?? null,
      overdue: task.status === "overdue",
      action: "إنجاز المهمة", destination: "dashboard"
    });
  }
  const transfers = world.transfers ?? {};
  const byId = new Map(players.map((player) => [player.id, player]));
  for (const offer of Array.isArray(transfers.offers) ? transfers.offers : []) {
    if (!["pending", "countered"].includes(offer.status)) continue;
    const player = byId.get(offer.playerId);
    decisions.push({
      id: "offer-" + offer.id, kind: "offer",
      title: "عرض انتقال لـ " + (player?.name ?? offer.playerName ?? "عميلك"),
      detail: (offer.toClubName ?? "نادٍ") + " · " + (offer.status === "countered" ? "النادي رد بشروط مضادة" : "بانتظار رد النادي"),
      deadline: offer.expiresDate ?? null,
      overdue: false, action: "شوف العرض", destination: "market", offerId: offer.id
    });
  }
  const contracts = save.agency?.representation?.contracts ?? [];
  for (const contract of contracts.filter((item) => item.status === "active")) {
    const expiry = getRepresentationContractExpiry(contract);
    if (!currentDate || !expiry) continue;
    const days = daysBetween(currentDate, expiry);
    if (days !== null && days <= 30) {
      const player = byId.get(contract.playerId);
      decisions.push({
        id: "contract-" + contract.playerId, kind: "contract",
        title: "عقد تمثيل " + (player?.name ?? "عميلك") + " بيخلص خلال " + days + " يوم",
        detail: "جدّد العقد قبل ما ينتهي", deadline: expiry,
        overdue: days <= 0, action: "جدّد العقد", destination: "agency"
      });
    }
  }
  for (const playerId of save.agency?.clients ?? []) {
    const player = byId.get(playerId);
    if (!player) continue;
    const contract = contracts.find((item) => item.playerId === playerId && item.status === "active");
    const trust = getPlayerTrust(player, contract ?? null, currentDate);
    if (trust.departureRisk === "عالي") {
      decisions.push({
        id: "trust-" + playerId, kind: "trust",
        title: "خطر مغادرة عالٍ: " + player.name,
        detail: "الثقة " + trust.trustLabel + " · الولاء: " + trust.loyaltyLabel,
        deadline: null, overdue: false, action: "كلم عميلك", destination: "agency"
      });
    }
  }
  return decisions.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
    if (a.deadline) return -1;
    if (b.deadline) return 1;
    return 0;
  });
}

export function getWeekFinance(save = {}) {
  const summary = getAgencyFinancialSummary(save);
  return {
    incomeEgp: summary.egp.operatingIncomePaidEgp,
    expensesEgp: summary.egp.operatingExpensesPaidEgp,
    netEgp: summary.egp.netOperatingCashFlowEgp,
    commissionReceivableEur: summary.eur.commissionReceivableEur,
    entryCount: summary.entryCount
  };
}

// ---------------------------------------------------------------------------
// 5) السوق الموحد (UXUI §2.3)
// ---------------------------------------------------------------------------

export function filterMarketPlayers(players = [], filters = {}) {
  const position = filters.position ?? "all";
  const ageBand = filters.ageBand ?? "all";
  const minStars = asInt(filters.minStars, 0);
  const query = String(filters.query ?? "").trim().toLocaleLowerCase("ar");
  // فلتر العلاقة («عملائي أولًا»): الافتراضي في القوائم هو related
  // (عملائي + لاعبو الكشاف)؛ بلا relation يبقى السلوك القديم (الكل).
  const relation = filters.relation ?? null;
  const toSet = (value) => (value instanceof Set ? value : new Set(Array.isArray(value) ? value : []));
  const clientIds = toSet(filters.clientIds);
  const scoutIds = toSet(filters.scoutIds);
  const freshIds = toSet(filters.freshIds);
  return players.filter((player) => {
    if (!player || typeof player.id !== "string") return false;
    if (relation === "mine" && !clientIds.has(player.id)) return false;
    if (relation === "scout" && !scoutIds.has(player.id)) return false;
    if (relation === "new" && !freshIds.has(player.id)) return false;
    if (relation === "related" && !clientIds.has(player.id) && !scoutIds.has(player.id)) return false;
    if (position !== "all" && player.position !== position && player.role !== position) return false;
    const age = asInt(player.age, 25);
    if (ageBand === "u21" && age >= 21) return false;
    if (ageBand === "21-28" && (age < 21 || age > 28)) return false;
    if (ageBand === "over28" && age <= 28) return false;
    if (minStars > 0 && starsForRating(player.rating) < minStars) return false;
    if (query && !String(player.name ?? "").toLocaleLowerCase("ar").includes(query)) return false;
    return true;
  });
}

export function sortMarketPlayers(players = [], sort = "rating") {
  const list = [...players];
  if (sort === "value") return list.sort((a, b) => asNumber(b.marketValueEur) - asNumber(a.marketValueEur));
  if (sort === "youngest") return list.sort((a, b) => asInt(a.age) - asInt(b.age));
  if (sort === "potential") return list.sort((a, b) => asNumber(b.potential) - asNumber(a.potential));
  return list.sort((a, b) => asNumber(b.rating) - asNumber(a.rating));
}

export function getMarketOffers(save = {}, players = []) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const offers = save.world?.transfers?.offers ?? [];
  return offers
    .filter((offer) => ["pending", "countered", "agreed"].includes(offer.status))
    .map((offer) => ({ offer, player: byId.get(offer.playerId) ?? null }))
    .filter((item) => item.player);
}

// ---------------------------------------------------------------------------
// 6) المفاوضات — 3 عناصر على جولات (UXUI §2.4)
// ---------------------------------------------------------------------------

export const NEGOTIATION_ROLES = Object.freeze(["أساسي", "تناوب", "احتياطي"]);

// حالة تفاوض جديدة من عرض انتقال موجود في المحرك. دور وقت اللعب وبند
// البيع المستقبلي تفضيلان تفاوضيان يُرسلان للمحرك مع الرد ويُحفظان مع
// العقد (normalizeTerms)؛ أما المدة والراتب وقيمة الانتقال فتُركَّب منها
// شروط الرد وتُرسل للمحرك كما هي.
export function createNegotiation(offer = {}, player = {}) {
  const terms = offer.status === "countered" && offer.counterOffer ? offer.counterOffer : offer.terms ?? {};
  const isLoan = offer.type === "loan";
  return {
    offerId: offer.id,
    playerId: offer.playerId,
    playerName: player.name ?? offer.playerName ?? "لاعب",
    clubName: offer.toClubName ?? "",
    marketValueEur: asInt(player.marketValueEur, 0),
    type: offer.type ?? "permanent",
    round: asInt(offer.round, 1),
    maxRounds: WAKIL_NEGOTIATION_MAX_ROUNDS,
    expiresDate: offer.expiresDate ?? null,
    role: "تناوب",
    contractYears: isLoan
      ? Math.round(asInt(terms.loanMonths, 6) / 6)
      : clampNum(asInt(terms.contractYears, 3), 1, 5),
    weeklyWageEur: asInt(terms.weeklyWageEur, 0),
    feeEur: isLoan ? asInt(terms.loanFeeEur, 0) : asInt(terms.feeEur, 0),
    clubFeeEur: isLoan ? asInt(terms.loanFeeEur, 0) : asInt(terms.feeEur, 0),
    clubWageEur: asInt(terms.weeklyWageEur, 0),
    sellOnPct: 0,
    useIntermediary: false,
    log: [{
      round: asInt(offer.round, 1),
      text: offer.status === "countered"
        ? "النادي رد بشروط مضادة — راجعها قبل ما ترد."
        : "أرسلت العرض الأول — بانتظار رد النادي."
    }]
  };
}

// خطر انهيار الصفقة: فجوة الراتب + فجوة القيمة + طموح الدور + رقم الجولة.
// الوسيط يخفض الخطر 15 نقطة (بحد أقصى 10% من الصفقة — يُعرض قبل الموافقة).
export function getCollapseRisk(neg = {}) {
  const reasons = [];
  let score = 0;
  const wageGap = neg.clubWageEur > 0
    ? (asNumber(neg.weeklyWageEur) - asNumber(neg.clubWageEur)) / neg.clubWageEur : 0;
  if (wageGap > 0) {
    score += Math.min(40, Math.round(wageGap * 100));
    reasons.push("الراتب المطلوب أعلى من موقف النادي بـ " + Math.round(wageGap * 100) + "%");
  }
  const feeGap = neg.clubFeeEur > 0
    ? (asNumber(neg.feeEur) - asNumber(neg.clubFeeEur)) / neg.clubFeeEur : 0;
  if (feeGap > 0) {
    score += Math.min(25, Math.round(feeGap * 50));
    reasons.push("القيمة المطلوبة أعلى من موقف النادي بـ " + Math.round(feeGap * 100) + "%");
  }
  if (neg.role === "أساسي") {
    score += 15;
    reasons.push("طلب دور أساسي بيرفع سقف مطالب النادي");
  }
  const round = asInt(neg.round, 1);
  if (round > 1) {
    score += (round - 1) * 10;
    reasons.push("الجولة " + round + " من " + WAKIL_NEGOTIATION_MAX_ROUNDS + " — كل جولة بتزوّد الخطر");
  }
  if (neg.useIntermediary) {
    score -= 15;
    reasons.push("الوسيط بيخفف الخطر 15 نقطة مقابل حتى 10% من الصفقة");
  }
  score = clampNum(Math.round(score), 0, 100);
  return {
    score,
    level: score < 35 ? "low" : score < 65 ? "medium" : "high",
    levelLabel: score < 35 ? "منخفض" : score < 65 ? "متوسط" : "عالٍ",
    reasons
  };
}

// نسبة نجاح حية واحدة (النمط #5 — Pitch Agent 27 + FA Empire):
// مشتقة من حدود القبول الحتمية نفسها في evaluateTransferOffer
// (رسوم >= 0.9 × القيمة السوقية، أو رسوم إعارة >= 1.5% منها؛
// والراتب ضمن موقف النادي)، بلا منطق محرك جديد وبلا عشوائية —
// الرقم يعلّم اللاعب قواعد اللعبة بنفسه مع كل تعديل.
export function getNegotiationSuccess(neg = {}, marketValueEur = 0) {
  const marketValue = asNumber(marketValueEur, 0);
  const isLoan = neg.type === "loan";
  const minFee = marketValue > 0 ? Math.round(marketValue * (isLoan ? 0.015 : 0.9)) : 0;
  const fee = asNumber(neg.feeEur, 0);
  const feeGate = minFee <= 0 ? 1 : Math.min(1, fee / minFee);
  const clubWage = asNumber(neg.clubWageEur, 0);
  const wage = asNumber(neg.weeklyWageEur, 0);
  const wageGate = clubWage <= 0 ? 1 : wage <= clubWage ? 1 : clubWage / Math.max(1, wage);
  let score = Math.round(100 * (0.6 * feeGate + 0.4 * wageGate));
  const reasons = [];
  if (minFee > 0 && fee < minFee) {
    reasons.push("القيمة أقل من الحد الأدنى للنادي (" + formatEuroMoney(minFee) + ") بـ " +
      Math.round((1 - fee / minFee) * 100) + "%");
  }
  if (clubWage > 0 && wage > clubWage) {
    reasons.push("الراتب أعلى من موقف النادي بـ " +
      Math.round(((wage - clubWage) / clubWage) * 100) + "%");
  }
  if (neg.role === "أساسي") {
    score -= 10;
    reasons.push("طلب دور أساسي بيصعّب القبول");
  }
  const round = asInt(neg.round, 1);
  if (round > 1) {
    score -= (round - 1) * 5;
    reasons.push("الجولة " + round + " من " + WAKIL_NEGOTIATION_MAX_ROUNDS);
  }
  if (neg.useIntermediary) {
    score += 10;
    reasons.push("الوسيط بيزوّد فرصة القبول");
  }
  score = clampNum(score, 0, 100);
  return {
    score,
    minFee,
    level: score >= 75 ? "high" : score >= 50 ? "medium" : score >= 25 ? "low" : "very-low",
    levelLabel: score >= 75 ? "مرجح جدًا" : score >= 50 ? "ممكن" : score >= 25 ? "صعب" : "شبه مستحيل",
    reasons
  };
}

// يركّب شروط الرد من عناصر التفاوض الثلاثة (+ القيمة) بصيغة المحرك.
export function buildCounterTerms(neg = {}) {
  const isLoan = neg.type === "loan";
  const common = {
    weeklyWageEur: Math.max(0, asInt(neg.weeklyWageEur, 0)),
    signingBonusEur: 0,
    sellOnPct: clampNum(asInt(neg.sellOnPct, 0), 0, 25),
    playingRole: neg.role
  };
  if (isLoan) {
    return {
      ...common,
      loanFeeEur: Math.max(0, asInt(neg.feeEur, 0)),
      loanMonths: clampNum(asInt(neg.contractYears, 1), 1, 4) * 6,
      optionToBuyEur: 0,
      mandatoryBuy: false,
      mandatoryBuyContractYears: 3,
      recallable: true,
      recallNoticeDays: 14,
      wageSharePercent: 100
    };
  }
  return { ...common, feeEur: Math.max(0, asInt(neg.feeEur, 0)), contractYears: clampNum(asInt(neg.contractYears, 1), 1, 5) };
}

export function applyNegotiationCounter(neg = {}, counter = {}) {
  const next = {
    ...neg,
    role: NEGOTIATION_ROLES.includes(counter.role) ? counter.role : neg.role,
    contractYears: clampNum(asInt(counter.contractYears, neg.contractYears), 1, 5),
    weeklyWageEur: Math.max(0, asInt(counter.weeklyWageEur, neg.weeklyWageEur)),
    feeEur: Math.max(0, asInt(counter.feeEur, neg.feeEur)),
    sellOnPct: clampNum(asInt(counter.sellOnPct, neg.sellOnPct ?? 0), 0, 25),
    useIntermediary: counter.useIntermediary === true,
    round: Math.min(WAKIL_NEGOTIATION_MAX_ROUNDS, asInt(neg.round, 1) + 1),
    log: [...(neg.log ?? []), {
      round: Math.min(WAKIL_NEGOTIATION_MAX_ROUNDS, asInt(neg.round, 1) + 1),
      text: "عارضت: " + (counter.role ?? neg.role) + " · " +
        asInt(counter.contractYears, neg.contractYears) + " مواسم · راتب " +
        formatEuroMoney(asInt(counter.weeklyWageEur, neg.weeklyWageEur)) + " أسبوعيًا" +
        (asInt(counter.sellOnPct, 0) > 0 ? " · بند بيع مستقبلي " + asInt(counter.sellOnPct, 0) + "%" : "") +
        (counter.useIntermediary ? " · بوسيط" : "")
    }]
  };
  return next;
}

// ---------------------------------------------------------------------------
// 6-ب) الملخص الأسبوعي (النمط #7 — Football Agent weekly digest):
// بعد كل «قدّم أسبوع»: بطاقة ملخص واحدة بدل رسائل متفرقة.
// ---------------------------------------------------------------------------

// يبني بيانات الملخص من فرق الحفظين + ما أرجعه المحرك — بلا تغيير
// في المحرك نفسه. نتائج المباريات: الجديدة فقط (بمعرّفها) وفيها نادٍ
// يضم عميلًا؛ الرسائل: الجديدة فقط (بمعرّفها).
export function buildWeeklyDigest(previousSave = {}, nextSave = {}, simulationResult = {}, players = []) {
  const previousDate = previousSave.world?.currentDate ?? null;
  const currentDate = nextSave.world?.currentDate ?? null;
  const balanceDelta = asNumber(nextSave.agency?.balance, 0) - asNumber(previousSave.agency?.balance, 0);
  const prevInboxIds = new Set((previousSave.world?.inbox ?? []).map((message) => message.id));
  const newMessages = (nextSave.world?.inbox ?? []).filter((message) => !prevInboxIds.has(message.id));
  const prevResultIds = new Set((previousSave.world?.football?.results ?? []).map((result) => result.id));
  const clientIds = new Set(Array.isArray(nextSave.agency?.clients) ? nextSave.agency.clients : []);
  const byId = new Map((Array.isArray(players) ? players : []).map((player) => [player.id, player]));
  const clientClubIds = new Set(
    [...clientIds].map((id) => byId.get(id)?.clubId).filter(Boolean)
  );
  const clubById = new Map(WORLD_DATABASE.clubs.map((club) => [club.id, club]));
  const clubName = (clubId) => clubById.get(clubId)?.nameAr ?? "نادٍ";
  const clientResults = (nextSave.world?.football?.results ?? [])
    .filter((result) => !prevResultIds.has(result.id))
    .filter((result) => {
      const homeId = result.home?.clubId ?? result.homeClubId;
      const awayId = result.away?.clubId ?? result.awayClubId;
      return clientClubIds.has(homeId) || clientClubIds.has(awayId);
    })
    .slice(0, 3)
    .map((result) => ({
      home: clubName(result.home?.clubId ?? result.homeClubId),
      away: clubName(result.away?.clubId ?? result.awayClubId),
      homeGoals: result.home?.goals ?? result.homeGoals ?? 0,
      awayGoals: result.away?.goals ?? result.awayGoals ?? 0,
      competitionName: result.competitionName ?? "",
      date: result.date ?? null
    }));
  const reports = Array.isArray(simulationResult.completedReports) ? simulationResult.completedReports : [];
  const expiredOffers = Array.isArray(simulationResult.expiredOffers) ? simulationResult.expiredOffers : [];
  const expiredContracts = Array.isArray(simulationResult.expiredContracts) ? simulationResult.expiredContracts : [];
  const commissionEur = asNumber(simulationResult.playerIncomeCommissionEur, 0);
  const isQuiet = newMessages.length === 0 && clientResults.length === 0 && reports.length === 0 &&
    expiredOffers.length === 0 && expiredContracts.length === 0 && commissionEur === 0;
  return {
    previousDate, currentDate, balanceDelta, commissionEur,
    reports, expiredOffers, expiredContracts,
    newMessages: newMessages.slice(0, 3),
    newMessagesCount: newMessages.length,
    clientResults,
    isQuiet
  };
}

// محتوى مودال الملخص الأسبوعي — مصفوفة عقد DOM تُمرَّر لـ openModal.
export function renderWeeklyDigestContent(digest = {}) {
  const nodes = [];
  const range = digest.previousDate && digest.currentDate
    ? "من " + formatHomeDate(digest.previousDate) + " إلى " + formatHomeDate(digest.currentDate)
    : "";
  if (range) nodes.push(node("p", "wakil-note", range));
  const delta = digest.balanceDelta ?? 0;
  nodes.push(node("p", "wakil-digest-line",
    "الرصيد: " + (delta >= 0 ? "+" : "−") + formatMoney(Math.abs(delta)) +
    (digest.commissionEur > 0 ? " · منها عمولات رواتب " + formatEuroMoney(digest.commissionEur) : "")));
  if (digest.clientResults?.length > 0) {
    nodes.push(node("strong", "", "نتائج عملائك هذا الأسبوع"));
    digest.clientResults.forEach((result) => {
      nodes.push(node("p", "wakil-digest-line",
        result.home + " " + result.homeGoals + " - " + result.awayGoals + " " + result.away +
        (result.competitionName ? " · " + result.competitionName : "")));
    });
  }
  if (digest.reports?.length > 0) {
    nodes.push(node("p", "wakil-digest-line",
      "تقارير كشافة مكتملة: " + digest.reports.length +
      " — " + digest.reports.slice(0, 2).map((report) => report.missionName ?? "تقرير").join("، ")));
  }
  if (digest.expiredOffers?.length > 0 || digest.expiredContracts?.length > 0) {
    nodes.push(node("p", "wakil-digest-line",
      "أُرشف: " + digest.expiredOffers.length + " عروض و" + digest.expiredContracts.length + " عقود انتهت صلاحيتها."));
  }
  if (digest.newMessagesCount > 0) {
    nodes.push(node("p", "wakil-digest-line",
      "رسائل جديدة: " + digest.newMessagesCount +
      (digest.newMessages?.length > 0
        ? " — " + digest.newMessages.map((message) => message.title).join("، ") : "")));
  }
  if (digest.isQuiet) {
    nodes.push(node("p", "wakil-note", "أسبوع هادي — مفيش نتائج عملاء ولا تقارير كشافة جديدة ولا رسائل."));
  }
  return nodes;
}

// ---------------------------------------------------------------------------
// 7) التقويم والمواسم (UXUI §2.5)
// ---------------------------------------------------------------------------

export function getCalendarData(save = {}, players = []) {
  const career = save.career ?? {};
  const world = save.world ?? {};
  const currentDate = world.currentDate ?? "2026-07-01";
  const season = asInt(career.season, 1);
  const week = asInt(career.week, 1);
  const day = asInt(career.day, 1);
  const seasonWeek = clampNum(week, 1, 52);
  let upcoming = [];
  try {
    upcoming = getUpcomingCareerEvents(currentDate, season, 365) ?? [];
  } catch {
    upcoming = [];
  }
  const byId = new Map(players.map((player) => [player.id, player]));
  const contracts = (save.agency?.representation?.contracts ?? [])
    .filter((contract) => contract.status === "active")
    .map((contract) => {
      const expiry = getRepresentationContractExpiry(contract);
      const days = expiry ? daysBetween(currentDate, expiry) : null;
      return {
        playerId: contract.playerId,
        playerName: byId.get(contract.playerId)?.name ?? "عميل",
        expiry, days,
        urgency: days === null ? "low" : days <= 30 ? "high" : days <= 180 ? "medium" : "low"
      };
    })
    .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  const archives = (world.football?.archives ?? []).slice(-5).reverse().map((archive) => ({
    competitionName: archive.competitionName ?? "بطولة",
    season: asInt(archive.season, season),
    champion: archive.championName ?? archive.winnerName ?? "—",
    completedDate: archive.completedDate ?? null
  }));
  const transferWindow = (() => {
    try {
      const windows = WORLD_DATABASE.clubs.map((club) => getTransferWindow(currentDate, club.id));
      const active = windows.filter((item) => item.active);
      const next = windows.map((item) => item.nextWindow).filter(Boolean)
        .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))[0] ?? null;
      return { activeCount: active.length, nextWindow: next };
    } catch {
      return { activeCount: 0, nextWindow: null };
    }
  })();
  return {
    currentDate, season, week, day,
    seasonProgressPct: clampNum(Math.round(((seasonWeek - 1) / 51) * 100), 0, 100),
    upcoming: upcoming.slice(0, 10),
    contractsExpiring: contracts,
    archives,
    transferWindow
  };
}

// ---------------------------------------------------------------------------
// 8) الوكالة — المستوى والسقف والرخص (UXUI §2.6)
// ---------------------------------------------------------------------------

export const AGENCY_LEVELS = Object.freeze([
  Object.freeze({ level: 1, title: "محلية", clientCap: 3, requirement: "ابدأ بأول عميل" }),
  Object.freeze({ level: 2, title: "صاعدة", clientCap: 5, requirement: "3 عملاء + رصيد 25,000" }),
  Object.freeze({ level: 3, title: "إقليمية", clientCap: 7, requirement: "5 عملاء + رصيد 50,000" }),
  Object.freeze({ level: 4, title: "قارية", clientCap: 9, requirement: "7 عملاء + رصيد 100,000" }),
  Object.freeze({ level: 5, title: "دولية", clientCap: 12, requirement: "9 عملاء + رصيد 250,000" }),
  Object.freeze({ level: 6, title: "أسطورية", clientCap: 15, requirement: "12 عميلًا + رصيد 500,000" })
]);

export function getAgencyLevel(save = {}) {
  const clients = asInt(save.agency?.clients?.length, 0);
  const balance = asNumber(save.agency?.balance, 0);
  let level = 1;
  if (clients >= 12 && balance >= 500000) level = 6;
  else if (clients >= 9 && balance >= 250000) level = 5;
  else if (clients >= 7 && balance >= 100000) level = 4;
  else if (clients >= 5 && balance >= 50000) level = 3;
  else if (clients >= 3 && balance >= 25000) level = 2;
  const current = AGENCY_LEVELS[level - 1];
  const next = AGENCY_LEVELS[level] ?? null;
  return {
    level, title: current.title, clientCap: current.clientCap,
    clients, balance,
    nextLevel: next ? { level: next.level, title: next.title, requirement: next.requirement } : null,
    progressPct: next
      ? clampNum(Math.round((clients / next.clientCap) * 100), 0, 100) : 100
  };
}

// الأثر الميكانيكي لكل دور موظف — مكتوب صراحة (UXUI §2.6): ممنوع موظف
// من غير أثر مكتوب. الأرقام من getAgencyStaffModifiers في المحرك.
export function getStaffEffects(save = {}) {
  const modifiers = getAgencyStaffModifiers(save);
  return {
    negotiator: "مفاوض تعاقدات — مكافأة تفاوض +" + modifiers.negotiationBonus + " (تسهّل قبول الشروط)",
    analyst: "محلل أداء — دقة كشافة +" + Math.round(modifiers.scoutingAccuracyBonus * 100) + "% (بيضيّق نطاق الإمكانات)",
    legal: "مستشار قانوني — حماية قانونية +" + modifiers.legalProtectionBonus + "%",
    media: "مسؤول إعلام — وصول العلامة +" + modifiers.brandReachBonus + "%",
    operations: "مدير عمليات — كفاءة تشغيل +" + modifiers.operationsEfficiencyPct + "% (بيقلل المصروف الأسبوعي)"
  };
}

// ---------------------------------------------------------------------------
// 9) لوحة TransferRoom (UXUI §2.3 — فكرة FM24)
// ---------------------------------------------------------------------------

export function readTransferRoomListings(source, storage) {
  // source: حفظ (كائن له world) أو storage قديم — التوقيع القديم
  // readTransferRoomListings(storage) ما زال يعمل كما هو.
  if (source && typeof source === "object" && "world" in source) {
    const fromSave = getTransferRoomFromSave(source);
    if (fromSave !== null) return fromSave;
  }
  const store = (source && typeof source.getItem === "function")
    ? source
    : (storage ?? globalThis.localStorage);
  try {
    const raw = store?.getItem(TRANSFER_ROOM_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeTransferRoomListings(listings, source, storage) {
  if (source && typeof source === "object" && "world" in source) {
    if (!source.world || typeof source.world !== "object") source.world = {};
    source.world.transferRoom = Array.isArray(listings) ? [...listings] : [];
    try {
      (storage ?? globalThis.localStorage)?.removeItem(TRANSFER_ROOM_KEY);
    } catch {
      // إزالة المفتاح القديم أفضل جهد — فشلها لا يمنع الحفظ داخل الحفظ.
    }
    return true;
  }
  const store = (source && typeof source.setItem === "function")
    ? source
    : (storage ?? globalThis.localStorage);
  try {
    store?.setItem(TRANSFER_ROOM_KEY, JSON.stringify(listings));
    return true;
  } catch {
    return false;
  }
}

// القوائم المخزنة داخل الحفظ نفسه (world.transferRoom) — حقل اختياري،
// فحفظ v9 قديم بلا الحقل يبقى صالحًا تمامًا (isValidSave يتجاهل الحقول
// الإضافية، وreadSave لا يملأ قيمًا افتراضية).
export function getTransferRoomFromSave(save = {}) {
  const listings = save.world?.transferRoom;
  return Array.isArray(listings) ? listings : null;
}

// ترحيل لمرة واحدة من المفتاح المنفصل إلى داخل الحفظ — يُستدعى عند تحميل
// الحفظ في app.js. يعدّل كائن الحفظ في الذاكرة فقط، ويُحفظ مع أول writeSave
// تالٍ؛ فلا كتابة مباشرة ولا تغيير إصدار هنا.
export function migrateTransferRoomToSave(save = {}, storage) {
  if (!save || typeof save !== "object") return { migrated: false, count: 0, reason: "invalid-save" };
  if (Array.isArray(save.world?.transferRoom)) return { migrated: false, count: 0, reason: "already-in-save" };
  const legacy = readTransferRoomListings(storage);
  if (legacy.length === 0) return { migrated: false, count: 0, reason: "nothing-to-migrate" };
  if (!save.world || typeof save.world !== "object") save.world = {};
  save.world.transferRoom = legacy;
  try {
    (storage ?? globalThis.localStorage)?.removeItem(TRANSFER_ROOM_KEY);
  } catch {
    // المفتاح القديم قد يبقى إن تعذرت إزالته — القراءة من الحفظ أولًا
    // على أي حال، فلا ازدواج في العرض.
  }
  return { migrated: true, count: legacy.length };
}

export function createTransferRoomListing(save = {}, playerId, clubIds = []) {
  const listings = readTransferRoomListings(save);
  const listing = {
    id: "transfer-room-" + (listings.length + 1) + "-" + String(playerId ?? "unknown"),
    playerId,
    clubIds: [...new Set(clubIds)].slice(0, 3),
    status: "pending",
    createdDate: save.world?.currentDate ?? null,
    responses: []
  };
  return listing;
}

// ردود الأندية حتمية من الـ seed (id القائمة + id النادي) — نفس العرض
// = نفس الردود دائمًا، من غير Math.random.
export function resolveTransferRoomResponses(listing = {}, players = []) {
  const seedText = String(listing.id ?? "") + "|" + String(listing.playerId ?? "");
  let hash = 2166136261;
  for (const character of seedText) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  const player = players.find((item) => item.id === listing.playerId);
  const rating = asNumber(player?.rating, 60);
  return (listing.clubIds ?? []).map((clubId, index) => {
    const clubHash = (hash >>> (index * 5)) % 100;
    const interested = clubHash + rating > 95;
    const club = WORLD_DATABASE.clubs.find((item) => item.id === clubId);
    return {
      clubId,
      clubName: club?.nameAr ?? clubId,
      interested,
      note: interested
        ? "النادي مهتم — هيبعت عرض رسمي خلال أيام داخل اللعبة"
        : "النادي مش مهتم دلوقتي — الفريق مكتمل في المركز ده"
    };
  });
}

// ---------------------------------------------------------------------------
// 10) Pre-Match Hub وDevelopment Hub وStar Plan الكامل ولوحة المسيرة
// و«سنة في مراجعة» — المرحلة 3 (UXUI §5).
// كلها مشتقة حتميًا من بيانات موجودة؛ لا حقل حفظ جديد ولا migration.
// الاستثناء الوحيد لحالة جديدة: «قرار المباراة» قرار جلسة فقط
// (module-level Map) — لا يُحفظ ولا يغيّر المحاكاة، ويُعلن ذلك في الواجهة.
// ---------------------------------------------------------------------------

// أقرب مباراة قادمة لنادي اللاعب من جدول الموسم.
export function getNextFixtureForPlayer(player = {}, save = {}) {
  const football = save.world?.football ?? {};
  const currentDate = save.world?.currentDate ?? null;
  const clubId = player.clubId;
  if (typeof clubId !== "string" || !currentDate || !Array.isArray(football.fixtures)) return null;
  let upcoming = [];
  try {
    upcoming = getUpcomingFootballFixtures(football, currentDate, 10);
  } catch {
    return null;
  }
  const fixture = upcoming.find((item) => item.homeClubId === clubId || item.awayClubId === clubId);
  if (!fixture) return null;
  const isHome = fixture.homeClubId === clubId;
  const opponentId = isHome ? fixture.awayClubId : fixture.homeClubId;
  const opponent = WORLD_DATABASE.clubs.find((club) => club.id === opponentId) ?? null;
  const ownClub = WORLD_DATABASE.clubs.find((club) => club.id === clubId) ?? null;
  return {
    fixtureId: fixture.id ?? null,
    date: fixture.date ?? null,
    daysUntil: daysBetween(currentDate, fixture.date),
    isHome,
    competitionName: fixture.competitionName ?? "",
    round: fixture.round ?? null,
    opponentId,
    opponentName: opponent?.nameAr ?? opponentId,
    opponentProfile: asInt(opponent?.simulationProfile, 80),
    ownProfile: asInt(ownClub?.simulationProfile, 80)
  };
}

// توقع إعلامي حتمي من فرق قوة الفريقين (simulationProfile) — رأي صحفي
// معروض، لا تنبؤ محاكاة ولا نتيجة مضمونة.
export function getMediaPrediction(nextFixture) {
  if (!nextFixture) return null;
  const diff = asInt(nextFixture.opponentProfile, 80) - asInt(nextFixture.ownProfile, 80);
  if (diff >= 6) return "الصحافة بترشح الخصم بقوة — فريقك داخل المباراة دي كطرف أضعف على الورق.";
  if (diff >= 2) return "الخصم مرشح بفارق بسيط — مباراة ممكن تتقلب بتفصيلة واحدة.";
  if (diff <= -6) return "فريقك مرشح بقوة — الصحافة مستنية فوز مريح.";
  if (diff <= -2) return "فريقك مرشح بفارق بسيط — المطلوب التركيز عشان الفوز ما يضيعش.";
  return "مباراة متكافئة على الورق — أي نتيجة واردة.";
}

export function getAgentMatchAdvice(player = {}, nextFixture) {
  if (!nextFixture) return null;
  const perf = player.seasonPerformance ?? {};
  const goals = asInt(perf.goals, 0);
  const appearances = asInt(perf.appearances, 0);
  const diff = asInt(nextFixture.opponentProfile, 80) - asInt(nextFixture.ownProfile, 80);
  if (diff >= 6) return "الخصم أقوى بكتير — نصيحة الوكيل: العب بحذر، ركّز على التمرير الآمن، وأي نقطة مكسب.";
  if (diff >= 2) return "الخصم أقوى شوية — فرصتك تثبت نفسك: اضغط في أول ربع ساعة قبل ما الخصم يفرض إيقاعه.";
  if (goals >= 5 && appearances > 0) return "إنت في فورمة تهديفية — دي مباراتك: اطلب الكرة في المناطق الخطرة.";
  if (appearances < 5) return "لسه ما لعبتش كتير الموسم ده — المباراة دي فرصتك تثبت للمدرب إنك تستحق مكان أساسي.";
  return "مباراة في المتناول — العب لعبك الطبيعي وخلي تركيزك على تنفيذ الخطة.";
}

export const MATCH_DECISION_OPTIONS = Object.freeze(["confident", "patient", "rest"]);
export const MATCH_DECISION_LABELS = Object.freeze({
  confident: "العب بثقة وهجوم",
  patient: "العب بحذر وصبر",
  rest: "اطلب الراحة من المدرب"
});
const MATCH_DECISIONS = new Map();

export function setMatchDecision(playerId, decision) {
  if (typeof playerId !== "string" || !MATCH_DECISION_OPTIONS.includes(decision)) return false;
  MATCH_DECISIONS.set(playerId, decision);
  return true;
}

export function getMatchDecision(playerId) {
  return MATCH_DECISIONS.get(playerId) ?? null;
}

export function clearMatchDecisions() {
  MATCH_DECISIONS.clear();
}

export function getPreMatchBrief(player = {}, save = {}) {
  const next = getNextFixtureForPlayer(player, save);
  if (!next) {
    return { hasFixture: false, next: null, mediaPrediction: null, advice: null, decision: getMatchDecision(player.id) };
  }
  return {
    hasFixture: true,
    next,
    mediaPrediction: getMediaPrediction(next),
    advice: getAgentMatchAdvice(player, next),
    decision: getMatchDecision(player.id)
  };
}

// تركيز التدريب المقترح: أضعف مهارة في سجل التطوير حسب المركز.
// حارس → حراسة المرمى دائمًا (المحرك يرفض غيرها للحراس).
export function recommendTrainingFocus(player = {}, record = null) {
  const role = String(player.role ?? player.position ?? "");
  if (/حراسة|حارس|goalkeeper/i.test(role)) return "goalkeeping";
  const skills = record?.skills ?? null;
  if (!skills || typeof skills !== "object") return "balanced";
  const focusBySkill = {
    finishing: "attacking",
    passing: "technical",
    dribbling: "technical",
    defending: "defending",
    pace: "physical",
    stamina: "physical"
  };
  let weakest = null;
  let lowest = Infinity;
  for (const key of Object.keys(focusBySkill)) {
    const value = asNumber(skills[key], 99);
    if (value < lowest) {
      lowest = value;
      weakest = key;
    }
  }
  return focusBySkill[weakest] ?? "balanced";
}

export function recommendLoanOrStay(player = {}) {
  const age = asInt(player.age, 99);
  const appearances = asInt(player.seasonPerformance?.appearances, 0);
  const rating = asInt(player.rating, 0);
  if (age <= 21 && appearances < 8) {
    return { verdict: "loan", title: "إعارة أفضل", detail: "عمره " + age + " سنة ولعب " + appearances + " مباريات بس — الإعارة لنادٍ أصغر تضمن له دقائق." };
  }
  if (appearances >= 20) {
    return { verdict: "stay", title: "البقاء أفضل", detail: "لعب " + appearances + " مباراة — أساسي في فريقه، والإعارة هتضيع الاستقرار ده." };
  }
  if (rating >= 75 && appearances < 15) {
    return { verdict: "stay-ask", title: "البقاء مع طلب دقائق", detail: "موهبته أعلى من دقائقه — اطلب من المدرب دور أكبر قبل التفكير في إعارة." };
  }
  return { verdict: "stay", title: "البقاء أفضل", detail: "الموسم لسه في أوله — قيّم بعد 10 مباريات." };
}

export function getDevelopmentHub(player = {}, save = {}) {
  const devState = save.world?.football?.playerDevelopment ?? null;
  const record = devState ? getPlayerDevelopmentRecord(devState, player.id) : null;
  const currentFocus = record?.trainingFocus ?? "balanced";
  const recommended = recommendTrainingFocus(player, record);
  return {
    hasRecord: record !== null,
    currentFocus,
    currentFocusLabel: TRAINING_FOCUSES[currentFocus]?.label ?? currentFocus,
    currentIntensity: record?.trainingIntensity ?? "normal",
    recommendedFocus: recommended,
    recommendedFocusLabel: TRAINING_FOCUSES[recommended]?.label ?? recommended,
    focusChanged: recommended !== currentFocus,
    fitness: record ? asInt(record.fitness, 100) : null,
    fatigue: record ? asInt(record.fatigue, 0) : null,
    injuryDays: record ? asInt(record.injuryDays, 0) : 0,
    appearances: record ? asInt(record.appearances, 0) : asInt(player.seasonPerformance?.appearances, 0),
    averageMatchRating: record?.averageMatchRating ?? null,
    loan: recommendLoanOrStay(player)
  };
}

// تطبيق خطة تدريب على الحفظ — يعيد حفظًا جديدًا، ولا يعدّل الأصلي.
// يُستدعى من app.js (setTrainingPlan) ثم يُحفظ بـ writeSave.
export function applyTrainingPlan(save = {}, playerId, focus, intensity = "normal") {
  const devState = save.world?.football?.playerDevelopment;
  if (!devState) return { save, changed: false, reason: "no-development-state" };
  const result = setPlayerTrainingPlan(devState, playerId, focus, intensity);
  if (!result.changed) return { save, changed: false, reason: result.reason };
  return {
    save: {
      ...save,
      world: {
        ...save.world,
        football: { ...save.world.football, playerDevelopment: result.state }
      }
    },
    changed: true,
    reason: null
  };
}

// Star Plan الكامل: الأهداف الثلاثة + مكافأة معنوية لكل هدف مكتمل
// (عرض رعاية / تجديد أفضل / سمعة أعلى) — تقدير عرضي، لا قيد في الدفتر.
export function getStarPlanRewards(player = {}) {
  const plan = getStarPlan(player);
  return plan.map((goal) => ({
    ...goal,
    reward: goal.done
      ? (goal.id === "goals"
        ? "جاهز لعرض رعاية — هداف الفريق في الواجهة"
        : goal.id === "assists"
          ? "صانع اللعب الأول — يستحق التفاوض على عقد أفضل"
          : "لاعب أساسي ثابت — سمعته في السوق ارتفعت")
      : null
  }));
}

export function getStarPlanSummary(player = {}) {
  const plan = getStarPlanRewards(player);
  const done = plan.filter((goal) => goal.done).length;
  return { total: plan.length, done, allDone: done === plan.length, plan };
}

// لوحة مسيرة العملاء: كل عميل في سطر — النادي، التقييم، Star Plan،
// الثقة وخطر المغادرة، وأيام العقد المتبقية.
export function getCareerBoard(save = {}, players = []) {
  const currentDate = save.world?.currentDate ?? null;
  const clients = (save.agency?.clients ?? [])
    .map((id) => players.find((player) => player.id === id))
    .filter(Boolean);
  return clients.map((player) => {
    const contract = (save.agency?.representation?.contracts ?? [])
      .find((item) => item.playerId === player.id && item.status === "active") ?? null;
    const summary = getStarPlanSummary(player);
    const trust = getPlayerTrust(player, contract, currentDate);
    return {
      playerId: player.id,
      name: player.name,
      club: player.club ?? "لاعب حر",
      rating: asInt(player.rating, 0),
      potential: asInt(player.potential, 0),
      age: asInt(player.age, 0),
      starPlanDone: summary.done,
      starPlanTotal: summary.total,
      trust: trust.trust,
      departureRisk: trust.departureRisk,
      contractDaysLeft: trust.daysToExpiry,
      timelineCount: getPlayerTimeline(player).length
    };
  }).sort((a, b) => b.potential - a.potential || b.rating - a.rating);
}

// «سنة في مراجعة»: أرشيف الموسم الماضي (الأبطال)، وStar Plan لكل العملاء،
// وأفضل عميل (ألقاب الموسم الماضي ثم أكبر قفزة محتملة)، وملخص العمولات
// التراكمي من الدفتر — معلنًا أنه تراكمي لا موسمي، لأن الدفتر لا يفصل
// العمولات حسب الموسم.
export function getSeasonReview(save = {}, players = []) {
  const season = asInt(save.career?.season, 1);
  const lastSeason = season - 1;
  const archives = (save.world?.football?.archives ?? [])
    .filter((archive) => asInt(archive.season, 0) === lastSeason);
  const clients = (save.agency?.clients ?? [])
    .map((id) => players.find((player) => player.id === id))
    .filter(Boolean);
  const plans = clients.map((player) => getStarPlanSummary(player));
  const goalsDone = plans.reduce((sum, item) => sum + item.done, 0);
  const goalsTotal = plans.reduce((sum, item) => sum + item.total, 0);
  const bestClient = [...clients].sort((a, b) => {
    const honorsA = (a.honors ?? []).filter((honor) => asInt(honor.season, 0) === lastSeason).length;
    const honorsB = (b.honors ?? []).filter((honor) => asInt(honor.season, 0) === lastSeason).length;
    return honorsB - honorsA ||
      ((b.potential - b.rating) - (a.potential - a.rating)) ||
      b.rating - a.rating;
  })[0] ?? null;
  let finance = null;
  try {
    const summary = getAgencyFinancialSummary(save);
    finance = {
      commissionReceivableEur: summary.eur.commissionReceivableEur,
      commissionEntryCount: summary.eur.commissionEntryCount,
      netOperatingCashFlowEgp: summary.egp.netOperatingCashFlowEgp
    };
  } catch {
    finance = null;
  }
  // مراجعة لكل عميل (النمط #12 — Development Day): نفس صف لوحة
  // المسيرة + ألقاب الموسم الماضي + شارة أفضل عميل.
  const clientsReview = getCareerBoard(save, players).map((row) => ({
    ...row,
    honorsCount: (players.find((player) => player.id === row.playerId)?.honors ?? [])
      .filter((honor) => asInt(honor.season, 0) === lastSeason).length,
    isBest: row.playerId === (bestClient?.id ?? null)
  }));
  return {
    season: lastSeason,
    hasLastSeason: lastSeason >= 1,
    archives,
    clientsCount: clients.length,
    clients: clientsReview,
    goalsDone,
    goalsTotal,
    bestClientId: bestClient?.id ?? null,
    bestClientName: bestClient?.name ?? null,
    finance
  };
}

// ---------------------------------------------------------------------------
// محركات العرض (DOM) — الشاشات الست. تُستدعى من src/app.js خلف الـ Flag فقط.
// كل شاشة تتسلم مع حالاتها الثلاث (فارغ/تحميل/خطأ) كما في UXUI §5.
// ---------------------------------------------------------------------------

function starsRow(stars) {
  const row = node("span", "wakil-stars");
  row.setAttribute("role", "img");
  row.setAttribute("aria-label", "تقييم " + stars + " من 6 نجوم");
  for (let index = 1; index <= 6; index += 1) {
    row.append(node("span", index <= stars ? "wakil-star is-filled" : "wakil-star", index <= stars ? "★" : "☆"));
  }
  return row;
}

function meterBar(pct, tone = "") {
  const track = node("div", "wakil-meter-track" + (tone ? " tone-" + tone : ""));
  const fill = node("span", "wakil-meter-fill");
  fill.style.width = clampNum(Math.round(pct), 0, 100) + "%";
  track.append(fill);
  return track;
}

function statusChip(text, tone) {
  return node("span", "wakil-chip tone-" + tone, text);
}

function sectionHeading(title, subtitle, level = "h2") {
  const head = node("div", "wakil-section-head");
  head.append(node(level, "", title));
  if (subtitle) head.append(node("p", "", subtitle));
  return head;
}

function emptyState(title, description, actionLabel, onAction) {
  const section = node("section", "wakil-empty");
  section.setAttribute("role", "status");
  section.append(node("h2", "", title), node("p", "", description));
  if (actionLabel && onAction) {
    section.append(actionButton(actionLabel, "button-primary wakil-empty-action", onAction));
  }
  return section;
}

// ---------------------------------------------------------------------------
// 2.1 شاشة «اليوم» v2 — البنية المجمدة في DESIGN.md (5 أقسام فقط، بهذا
// الترتيب): هيدر صغير | بطاقة «اعمل إيه دلوقتي» (buildJourneyCard) |
// بطاقة الإرشاد (buildOnboardingCard — تُستدعى بحذر، قد لا توجد بعد) |
// «محتاج قرارك» (بحد أقصى 3) | «ماتشات عملاء النهاردة» + سطر إحصاءات.
// تحافظ على خطافات الاختبارات (.dashboard-intro و.dashboard-heading
// و.agent-name و.wakil-decisions و.wakil-matches).
// ---------------------------------------------------------------------------

// أقرب ماتشات عملاء (النمط #4 — SM25/FM Home): مباريات مجدولة
// يشارك فيها نادٍ يضم عميلًا من عملاء الوكالة — من
// getUpcomingFootballFixtures مع تصفية على أندية العملاء.
export function getClientFixtures(save = {}, players = [], limit = 3) {
  const currentDate = save.world?.currentDate ?? null;
  const clientIds = new Set(Array.isArray(save.agency?.clients) ? save.agency.clients : []);
  const byId = new Map((Array.isArray(players) ? players : []).map((player) => [player.id, player]));
  const clientClubIds = new Set(
    [...clientIds].map((id) => byId.get(id)?.clubId).filter(Boolean)
  );
  if (clientClubIds.size === 0 || !currentDate) return [];
  const clubById = new Map(WORLD_DATABASE.clubs.map((club) => [club.id, club]));
  return getUpcomingFootballFixtures(save.world?.football, currentDate, 10)
    .filter((fixture) => clientClubIds.has(fixture.homeClubId) || clientClubIds.has(fixture.awayClubId))
    .slice(0, limit)
    .map((fixture) => ({
      ...fixture,
      homeClubName: clubById.get(fixture.homeClubId)?.nameAr ?? "نادٍ",
      awayClubName: clubById.get(fixture.awayClubId)?.nameAr ?? "نادٍ",
      daysUntil: daysBetween(currentDate, fixture.date),
      clientClubName: clientClubIds.has(fixture.homeClubId)
        ? clubById.get(fixture.homeClubId)?.nameAr ?? null
        : clubById.get(fixture.awayClubId)?.nameAr ?? null
    }));
}

export function renderWakilToday(context) {
  const save = context.save ?? {};
  const summary = getTodaySummary(save);
  const decisions = getTodayDecisions(save, context.players ?? []);
  const agency = save.agency ?? {};
  const unread = (save.world?.inbox ?? []).filter((message) => !message.read).length;
  // لاعب جديد = لا عملاء ولا بعثات كشف جارية ولا تقارير كشافة — حسب تعريف
  // بطاقة الإرشاد في DESIGN.md (لا حقل جديد؛ كلها حقول حفظ موجودة).
  const scouting = save.world?.scouting ?? {};
  const isNewPlayer = (agency.clients ?? []).length === 0
    && (scouting.activeMissions ?? []).length === 0
    && (scouting.reports ?? []).length === 0;

  const page = node("div", "page-content home-dashboard rebuild-dashboard wakil-today");

  // 1) هيدر صغير: تحية + التاريخ + الرصيد + عدد العملاء — بلا شعار كبير
  // وبلا فقرات. اسم الوكالة يبقى بخطاف .agent-name (اختبار e2e يعتمد عليه).
  const intro = node("section", "dashboard-intro wakil-today-intro");
  const introCopy = node("div", "dashboard-intro-copy");
  introCopy.append(
    node("h1", "dashboard-heading", "صباح الخير يا وكيل"),
    node("p", "dashboard-subtitle v2-today-meta",
      formatHomeDate(save.world?.currentDate) + " · " + formatMoney(summary.balance) +
      " · " + summary.clientsCount + " عملاء")
  );
  introCopy.append(node("strong", "agent-name", agency.name ?? "وكالتك الجديدة"));
  const introActions = node("div", "dashboard-intro-actions");
  const inboxButton = actionButton(
    unread > 0 ? "البريد (" + unread + ")" : "البريد",
    "button-outline wakil-inbox-button",
    () => context.openInbox(),
    "صندوق الوارد — " + unread + " رسائل غير مقروءة"
  );
  // زر Dark Mode — المرحلة 3 (UXUI §1.2): يبدّل بين الفاتح والداكن فورًا
  // (الكلاس على documentElement يقلب المتغيرات)، ويحدّث نصه بنفسه.
  const isDarkNow = resolveWakilTheme() === "dark";
  const themeButton = actionButton(
    isDarkNow ? "الوضع الفاتح" : "الوضع الداكن",
    "button-outline wakil-theme-button",
    () => {
      const next = toggleWakilTheme();
      const dark = next === "dark";
      themeButton.textContent = dark ? "الوضع الفاتح" : "الوضع الداكن";
      themeButton.setAttribute("aria-label", dark ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن");
    },
    isDarkNow ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن"
  );
  introActions.append(
    actionButton("ابدأ يوم جديد", "day-advance-button", context.advanceDay),
    actionButton("تقدم أسبوعًا", "week-advance-button", context.advanceWeek),
    inboxButton,
    themeButton
  );
  intro.append(introCopy, introActions);
  page.append(intro);

  // 2) بطاقة «اعمل إيه دلوقتي» — buildJourneyCard كما هي من journey-card.js
  // (جذرها نفسه يحمل كلاس .v2-next-step، فلا غلاف إضافي حولها).
  page.append(buildJourneyCard(context));

  // 3) بطاقة الإرشاد (3 خطوات) — من journey-card.js، تُعرض مباشرة هنا
  // (قبل القرارات، حسب الترتيب المجمد)؛ تختفي بنفسها عندما لا تعود هناك
  // خطوات أولى (الدالة تعيد null حينها).
  const onboardingCard = buildOnboardingCard(context);
  if (onboardingCard) page.append(onboardingCard);

  // 4) بطاقة «محتاج قرارك» — أهم بطاقة في اللعبة. بحد أقصى 3 قرارات.
  const decisionsSection = node("section", "wakil-decisions");
  decisionsSection.append(sectionHeading(
    "محتاج قرارك",
    decisions.length > 0
      ? decisions.length + " قرارات معلقة — الأقرب مهلة الأول"
      : (isNewPlayer ? "خطوتك الأولى تحت" : "يوم هادي")
  ));
  if (decisions.length === 0 && isNewPlayer) {
    // لاعب جديد بلا قرارات: لا «يوم هادي» — خطوة إرشاد بدلًا منها.
    const guidance = node("div", "v2-guidance-step");
    guidance.append(
      node("strong", "", "خطوتك الأولى: ابعت أول بعثة كشف"),
      node("p", "", "من غير كشافة مفيش لاعبين، ومن غير لاعبين مفيش عملاء. أول بعثة أرخص خطوة في اللعبة.")
    );
    guidance.append(actionButton("ابعت أول كشاف", "button-primary v2-guidance-action", () => context.navigate("scouting")));
    decisionsSection.append(guidance);
  } else if (decisions.length === 0) {
    decisionsSection.append(emptyState(
      "مفيش قرارات معلّقة — يوم هادي، استغله في الكشافة",
      "مفيش عروض تنتظر ردك ولا عقود بتخلص ولا عميل في خطر.",
      "اكتشف مواهب",
      () => context.navigate("scouting")
    ));
  } else {
    const list = node("div", "wakil-decision-list");
    decisions.slice(0, 3).forEach((decision) => {
      const row = node("article", "wakil-decision-row" + (decision.overdue ? " is-overdue" : ""));
      const copy = node("div", "wakil-decision-copy");
      copy.append(
        node("strong", "", decision.title),
        node("span", "", decision.detail),
        node("small", "", decision.deadline
          ? (decision.overdue ? "متأخرة منذ: " : "المهلة: ") + formatHomeDate(decision.deadline)
          : "بلا مهلة محددة")
      );
      const action = actionButton(decision.action, "button-primary wakil-decision-action", () => {
        if (decision.kind === "task") context.completeTask(decision.id.replace("task-", ""));
        else context.navigate(decision.destination);
      });
      row.append(copy, action);
      list.append(row);
    });
    decisionsSection.append(list);
  }
  page.append(decisionsSection);

  // عقود بتخلص قريب (النمط #4): أول 3 من بيانات التقويم نفسها
  // (getCalendarData) — بلا منطق انتهاء جديد.
  const expiringSoon = getCalendarData(save, context.players ?? [])
    .contractsExpiring.filter((contract) => contract.days !== null && contract.days <= 180)
    .slice(0, 3);
  if (expiringSoon.length > 0) {
    const contractsSection = node("section", "wakil-contracts-soon");
    contractsSection.append(sectionHeading("عقود بتخلص قريب", "جدّد قبل ما العميل يفكر يمشي"));
    const contractsList = node("div", "wakil-contracts-list");
    expiringSoon.forEach((contract) => {
      const row = node("article", "wakil-contract-row" + (contract.urgency === "high" ? " is-urgent" : ""));
      row.append(
        node("strong", "", contract.playerName),
        node("span", "", contract.days <= 0 ? "انتهى — جدّده فورًا" : "ينتهي خلال " + contract.days + " يوم"),
        node("small", "", contract.urgency === "high" ? "⚠ عاجل" : contract.urgency === "medium" ? "تابع" : "في الأمان")
      );
      contractsList.append(row);
    });
    contractsSection.append(contractsList,
      actionButton("شوف كل العقود", "button-outline", () => context.navigate("calendar")));
    page.append(contractsSection);
  }

  // ماتشات عملاء النهاردة (مصغّر Pre-Match Hub).
  const matchesSection = node("section", "wakil-matches");
  matchesSection.append(sectionHeading("ماتشات عملاء النهاردة", "عميلك هيلعب إمتى، وضد مين"));
  // ماتشات أندية عملائك أولًا؛ وإن مفيش، أحداث التقويم كما كانت.
  const clientFixtures = getClientFixtures(save, context.players ?? [], 3);
  const soon = clientFixtures.length > 0
    ? clientFixtures.map((fixture) => ({
      title: fixture.homeClubName + " × " + fixture.awayClubName,
      description: "ماتش " + (fixture.clientClubName ?? "عميلك") + " · " + (fixture.competitionName ?? ""),
      date: fixture.date,
      daysUntil: fixture.daysUntil
    }))
    : (context.upcomingEvents ?? []).filter((event) => asInt(event.daysUntil, 99) <= 2).slice(0, 3);
  if (soon.length === 0) {
    matchesSection.append(node("p", "wakil-note", "مفيش ماتشات عملاء قريبة — الماتش الجاي لعميلك هيظهر هنا قبلها بيومين."));
  } else {
    const list = node("div", "wakil-match-list");
    soon.forEach((event) => {
      const row = node("article", "wakil-match-row");
      row.append(
        node("strong", "", event.title),
        node("span", "", event.description ?? ""),
        node("small", "", formatHomeDate(event.date) + " · بعد " + event.daysUntil + " يوم")
      );
      list.append(row);
    });
    matchesSection.append(list);
  }
  page.append(matchesSection);

  // 5) سطر إحصاءات صغير: رصيد / عملاء / رسائل — آخر قسم في «النهاردة».
  page.append(node("p", "v2-today-stats wakil-today-stats",
    "الرصيد " + formatMoney(summary.balance) +
    " · " + summary.clientsCount + " عملاء" +
    " · " + unread + " رسائل غير مقروءة"));
  return page;
}

// ---------------------------------------------------------------------------
// 2.2 ملف اللاعب — قصة مش رقم (يُلحق بمودال ملف اللاعب الحالي في app.js).
// تبويبات: القصة (نطاق + ثقة + Star Plan + عقد مزدوج) | المسيرة | المحادثات
// | الماتش الجاي (Pre-Match Hub) | التطوير (Development Hub) — المرحلة 3.
// ---------------------------------------------------------------------------

export function buildPlayerStorySection(player, save = {}, actions = {}) {
  const currentDate = save.world?.currentDate ?? null;
  const contracts = save.agency?.representation?.contracts ?? [];
  const contract = contracts.find((item) => item.playerId === player.id && item.status === "active") ?? null;
  const trust = getPlayerTrust(player, contract, currentDate);
  const range = getPotentialRange(player, 0);
  const commission = getDualCommission(contract ?? {}, currentDate);
  const timeline = getPlayerTimeline(player);
  const starPlan = getStarPlanRewards(player);
  const interactions = (save.agency?.representation?.interactions ?? [])
    .filter((item) => item.playerId === player.id).slice(-6).reverse();

  const section = node("section", "wakil-player-story");
  // عنوان القسم h3 مش h2: القسم ده بيتعرض جوه ديالوج «ملف اللاعب» اللي
  // عنوانه h2 واحد، وأي h2 تانية بتكسر اختبار استعادة التركيز بعد Escape.
  section.append(sectionHeading("قصة العميل", "كل حاجة عن عميلك في مكان واحد", "h3"));

  const tabs = node("div", "wakil-tabs");
  const tabButtons = node("div", "wakil-tab-bar");
  const panels = {};
  const tabDefs = [
    ["story", "القصة"],
    ["career", "المسيرة"],
    ["talks", "المحادثات"],
    ["prematch", "الماتش الجاي"],
    ["development", "التطوير"]
  ];
  tabDefs.forEach(([id, label], index) => {
    const button = actionButton(label, "wakil-tab-button" + (index === 0 ? " is-active" : ""), () => {
      tabButtons.querySelectorAll(".wakil-tab-button").forEach((item) => item.classList.remove("is-active"));
      button.classList.add("is-active");
      Object.values(panels).forEach((panel) => { panel.hidden = true; });
      panels[id].hidden = false;
    });
    button.setAttribute("aria-label", "تبويب " + label + " في ملف اللاعب");
    tabButtons.append(button);
  });
  tabs.append(tabButtons);

  // — تبويب القصة —
  const story = node("div", "wakil-tab-panel");
  const rangeBlock = node("div", "wakil-range-block");
  rangeBlock.append(
    node("strong", "", "نطاق الإمكانات: " + range.low + "–" + range.high),
    node("span", "", "الحالي " + range.current + " · تقدير الكشافة: " + range.certaintyLabel + " — " + range.scoutNote)
  );
  rangeBlock.append(meterBar(((range.low - 1) / 98) * 100 + ((range.high - range.low) / 98) * 50));
  story.append(rangeBlock);
  story.append(starsRow(starsForRating(player.rating)));

  const trustGrid = node("div", "wakil-trust-grid");
  const trustCard = (label, value, tone) => {
    const card = node("div", "wakil-trust-card");
    card.append(node("span", "", label), node("strong", "", value));
    card.append(statusChip(tone === "danger" ? "يحتاج تدخل" : tone === "warning" ? "انتبه" : "مستقر", tone));
    return card;
  };
  trustGrid.append(
    trustCard("الثقة: " + trust.trustLabel, trust.trust + "/100", trust.trust < 50 ? "danger" : trust.trust < 75 ? "warning" : "success"),
    trustCard("الولاء: " + trust.loyaltyLabel, trust.loyalty + "/5", trust.loyalty <= 2 ? "danger" : trust.loyalty <= 3 ? "warning" : "success"),
    trustCard("خطر المغادرة", trust.departureRisk, trust.departureRisk === "عالي" ? "danger" : trust.departureRisk === "متوسط" ? "warning" : "success")
  );
  story.append(trustGrid);
  if (trust.needsAction) {
    story.append(node("p", "wakil-alert", "⚠ وكيل منافس ممكن يكلمه — اتصرف دلوقتي: كلم عميلك قبل ما يفكر يمشي."));
  }

  if (contract) {
    const contractBlock = node("div", "wakil-contract-block");
    contractBlock.append(
      node("strong", "", "عقد الوكيل — نسبة مزدوجة"),
      node("span", "", "عمولة الانتقال " + commission.transferRate + "% · عمولة الراتب " + commission.salaryRate + "% (مشتقة من العقد)"),
      node("small", "", "العقد ينتهي " + (trust.daysToExpiry !== null ? "خلال " + trust.daysToExpiry + " يوم" : "—"))
    );
    if (actions.onRenegotiate) {
      contractBlock.append(actionButton("أعد التفاوض على العقد", "button-outline", () => actions.onRenegotiate(player)));
    }
    story.append(contractBlock);
  } else {
    story.append(node("p", "wakil-note", "مفيش عقد تمثيل نشط مع اللاعب ده — ابدأ عرض تمثيل من ملف اللاعب."));
  }

  const planBlock = node("div", "wakil-star-plan");
  planBlock.append(node("strong", "", "Star Plan — خطة النجم"));
  starPlan.forEach((goal) => {
    const row = node("div", "wakil-goal-row");
    row.append(
      node("span", "", goal.title + ": " + goal.current + " من " + goal.target + " " + goal.unit),
      meterBar(goal.progressPct, goal.done ? "success" : "")
    );
    // مكافأة الهدف المكتمل (المرحلة 3) — تقدير عرضي، لا قيد في الدفتر.
    if (goal.done && goal.reward) {
      row.append(node("small", "wakil-star-reward", "✓ اكتمل — " + goal.reward));
    }
    planBlock.append(row);
  });
  story.append(planBlock);
  panels.story = story;

  // — تبويب المسيرة —
  const careerPanel = node("div", "wakil-tab-panel");
  careerPanel.hidden = true;
  if (timeline.length === 0) {
    careerPanel.append(node("p", "wakil-note", "لسه ملعبش ماتشات رسمية — المسيرة هتظهر هنا مع أول موسم."));
  } else {
    const list = node("ol", "wakil-timeline");
    timeline.forEach((entry) => {
      const item = node("li", "wakil-timeline-item");
      item.append(
        node("strong", "", "الموسم " + entry.season + " — " + entry.title),
        node("span", "", entry.detail)
      );
      list.append(item);
    });
    careerPanel.append(list);
  }
  panels.career = careerPanel;

  // — تبويب المحادثات (العملاء بيفتكروا كلامك) —
  const talksPanel = node("div", "wakil-tab-panel");
  talksPanel.hidden = true;
  if (interactions.length === 0) {
    talksPanel.append(node("p", "wakil-note", "لسه مفيش محادثات مسجلة مع العميل ده — كل وعد وكل رد هيتسجل هنا بتاريخه."));
  } else {
    const list = node("div", "wakil-talks-list");
    interactions.forEach((item) => {
      const row = node("article", "wakil-talk-row");
      row.append(
        node("strong", "", (item.kind ?? "تواصل") + " · " + formatHomeDate(item.date ?? item.createdDate)),
        node("span", "", item.summary ?? item.note ?? ""),
        node("small", "", "الحالة: " + (item.status ?? "—"))
      );
      list.append(row);
    });
    talksPanel.append(list);
  }
  panels.talks = talksPanel;

  // — تبويب الماتش الجاي — Pre-Match Hub (المرحلة 3) —
  const brief = getPreMatchBrief(player, save);
  const prematchPanel = node("div", "wakil-tab-panel");
  prematchPanel.hidden = true;
  if (!brief.hasFixture) {
    prematchPanel.append(node("p", "wakil-note", "مفيش مباراة قادمة مجدولة لفريق اللاعب ده حاليًا."));
  } else {
    const next = brief.next;
    prematchPanel.append(
      node("strong", "", "الماتش الجاي: ضد " + next.opponentName + (next.isHome ? " (على أرضك)" : " (خارج أرضك)")),
      node("span", "", next.competitionName + (next.round ? " · الجولة " + next.round : "") + " · " + formatHomeDate(next.date) + " · بعد " + next.daysUntil + " يوم"),
      node("p", "", "قوة الخصم " + next.opponentProfile + " مقابل قوة فريقك " + next.ownProfile),
      node("p", "", brief.mediaPrediction),
      node("p", "wakil-note", "نصيحة الوكيل: " + brief.advice)
    );
    const decisionNote = node("small", "", "قرارك كوكيل قبل المباراة — يُسجَّل في الجلسة دي بس، ولا يغيّر المحاكاة ولا يُحفظ.");
    const decisionRow = node("div", "wakil-decision-row");
    MATCH_DECISION_OPTIONS.forEach((option) => {
      const decisionButton = actionButton(
        MATCH_DECISION_LABELS[option],
        "button-outline" + (brief.decision === option ? " is-active" : ""),
        () => {
          setMatchDecision(player.id, option);
          decisionRow.querySelectorAll("button").forEach((item) => item.classList.remove("is-active"));
          decisionButton.classList.add("is-active");
          decisionNote.textContent = "قرارك: " + MATCH_DECISION_LABELS[option] + " — يُسجَّل في الجلسة دي بس، ولا يغيّر المحاكاة ولا يُحفظ.";
        },
        "قرار المباراة: " + MATCH_DECISION_LABELS[option]
      );
      decisionRow.append(decisionButton);
    });
    prematchPanel.append(decisionRow, decisionNote);
  }
  panels.prematch = prematchPanel;

  // — تبويب التطوير — Development Hub (المرحلة 3) —
  const dev = getDevelopmentHub(player, save);
  const devPanel = node("div", "wakil-tab-panel");
  devPanel.hidden = true;
  devPanel.append(node("strong", "", "التطوير والتدريب"));
  if (!dev.hasRecord) {
    devPanel.append(node("p", "wakil-note", "لسه مفيش سجل تطوير للاعب ده في الموسم ده."));
  } else {
    devPanel.append(
      node("span", "", "التركيز الحالي: " + dev.currentFocusLabel + " · الشدة: " + dev.currentIntensity),
      node("span", "", "اللياقة " + dev.fitness + "% · الإرهاق " + dev.fatigue + "%" + (dev.injuryDays > 0 ? " · مصاب — يرجع بعد " + dev.injuryDays + " يوم" : "")),
      node("span", "", "مشاركات الموسم: " + dev.appearances + (dev.averageMatchRating !== null ? " · متوسط تقييم المباريات " + dev.averageMatchRating : ""))
    );
    if (dev.focusChanged) {
      devPanel.append(node("p", "wakil-note", "المقترح: غيّر التركيز لـ " + dev.recommendedFocusLabel + " — أضعف مهارة عنده حسب سجل التطوير."));
      if (actions.onSetTrainingPlan) {
        devPanel.append(actionButton("طبّق تركيز " + dev.recommendedFocusLabel, "button-primary", () => actions.onSetTrainingPlan(player, dev.recommendedFocus)));
      }
    } else {
      devPanel.append(node("p", "", "التركيز الحالي هو المقترح — كمل عليه."));
    }
  }
  devPanel.append(
    node("strong", "", "إعارة ولا بقاء؟"),
    node("p", "", dev.loan.title + " — " + dev.loan.detail)
  );
  panels.development = devPanel;

  tabs.append(story, careerPanel, talksPanel, prematchPanel, devPanel);
  section.append(tabs);

  const actionsRow = node("div", "wakil-player-actions");
  if (actions.onOfferToClubs) actionsRow.append(actionButton("اعرضه على الأندية", "button-primary", () => actions.onOfferToClubs(player)));
  if (actions.onNegotiate) actionsRow.append(actionButton("تفاوض على عقد", "button-outline", () => actions.onNegotiate(player)));
  if (actions.onTalk) actionsRow.append(actionButton("كلم عميلك", "button-outline", () => actions.onTalk(player)));
  if (actionsRow.children.length > 0) section.append(actionsRow);
  return section;
}

// ---------------------------------------------------------------------------
// 2.3 السوق الموحد + TransferRoom (تحل محل renderMarket خلف الـ Flag).
// تبويبان: مواهب حرة | عروض عملائي، ولوحة عرض العميل على الأندية.
// بطاقة النافذة والنموذج وقوائم الصفقات والمالية والأحرار القديمة
// بتتضمّن من app.js تحت أقسام وكيل، عشان خطافاتها وسلوكها يفضل كما هو.
// ---------------------------------------------------------------------------

export function renderWakilMarket(context) {
  const save = context.save ?? {};
  const currentDate = save.world?.currentDate ?? "2026-07-01";
  const transferState = context.transferState ?? {};
  const freeAgents = transferState.freeAgents ?? [];
  const byId = new Map((context.players ?? []).map((player) => [player.id, player]));
  const freePlayers = freeAgents
    .map((record) => byId.get(record.playerId))
    .filter(Boolean);
  const offers = getMarketOffers(save, context.players ?? []);
  const activeContracts = (save.agency?.representation?.contracts ?? [])
    .filter((contract) => contract.status === "active" && getRepresentationContractExpiry(contract) > currentDate);
  const representedPlayers = activeContracts
    .map((contract) => (context.players ?? []).find((player) => player.id === contract.playerId))
    .filter(Boolean);

  const page = node("div", "page-content rebuild-screen market-screen wakil-market");
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "سوق الانتقالات"),
    node("h1", "page-title rebuild-page-title", "انقل عميلك"),
    node("p", "page-subtitle rebuild-page-subtitle", "وقّع مع مواهب حرة، وتابع عروض عملائك، واعرض عميلك على الأندية.")
  );
  const marketHint = context.firstVisitHint ? context.firstVisitHint("market") : null;
  if (marketHint) page.append(marketHint);

  // حالة النافذة والنموذج وقوائم الصفقات والمالية والأحرار: الأقسام القديمة
  // الكاملة بتتضمّن من app.js (renderMarket) عشان كل الخطافات والسلوك
  // يفضل زي ما هو — بطاقتي المبسطة ونموذجي المختصر اتشالوا عشان كانوا
  // بيكرروا نفس الكلاسات وبيكسروا اختبارات المتصفح.

  // تبويبا السوق.
  const tabs = node("div", "wakil-market-tabs");
  const tabBar = node("div", "wakil-tab-bar");
  const panels = {};
  const freeButton = actionButton("مواهب حرة (" + freePlayers.length + ")", "wakil-tab-button is-active", () => switchTab("free"));
  const offersButton = actionButton("عروض عملائي (" + offers.length + ")", "wakil-tab-button", () => switchTab("offers"));
  const switchTab = (id) => {
    [freeButton, offersButton].forEach((button) => button.classList.remove("is-active"));
    (id === "free" ? freeButton : offersButton).classList.add("is-active");
    panels.free.hidden = id !== "free";
    panels.offers.hidden = id !== "offers";
  };
  tabBar.append(freeButton, offersButton);
  tabs.append(tabBar);

  // — تبويب الأحرار: فلاتر + بطاقات بنطاق إمكانات —
  const freePanel = node("div", "wakil-tab-panel");
  const clientIds = getClientPlayerIds(save);
  const scoutIds = getScoutPlayerIds(save);
  // «جديد» في السوق: تقرير كشاف حديث، أو لاعب حر وصل خلال آخر
  // 7 أيام داخل اللعبة (حقل sinceDate في سجل الأحرار).
  const freshIds = new Set(getFreshScoutPlayerIds(save));
  freeAgents.forEach((record) => {
    if (!record?.playerId) return;
    const daysSince = daysBetween(record.sinceDate, currentDate);
    if (daysSince !== null && daysSince >= 0 && daysSince <= 7) freshIds.add(record.playerId);
  });
  // الافتراضي الذكي: «عملائي والكشاف» لو فيه نتائج، وإلا الكل — عشان
  // السوق ما يفتحش فاضي في حفظ جديد بلا عملاء.
  const relationCounts = countPlayersByRelation(freePlayers, clientIds, scoutIds, freshIds);
  const defaultRelation = relationCounts.related > 0 ? "related" : "all";
  const filters = { position: "all", ageBand: "all", minStars: 0, sort: "rating", relation: defaultRelation, clientIds, scoutIds, freshIds };
  const filterBar = node("div", "wakil-filter-bar");
  const filterState = node("div", "wakil-filter-state");
  const renderFreeList = () => {
    filterState.replaceChildren();
    const filtered = sortMarketPlayers(filterMarketPlayers(freePlayers, filters), filters.sort);
    if (filtered.length === 0) {
      filterState.append(emptyState(
        "مفيش لاعبين مطابقين للفلتر ده",
        "جرّب توسّع الفلتر أو استنى السوق يتجدد الأسبوع الجاي.",
        "امسح الفلاتر",
        () => {
          Object.assign(filters, { position: "all", ageBand: "all", minStars: 0, sort: "rating", relation: defaultRelation });
          syncRelationChips();
          renderFreeList();
        }
      ));
      return;
    }
    const list = node("div", "wakil-market-list");
    filtered.slice(0, 40).forEach((player) => {
      const range = getPotentialRange(player, 0);
      const { isClient } = classifyPlayer(player, clientIds, scoutIds);
      const decision = isClient ? getPlayerCardDecision(save, player) : null;
      const card = node("article", "wakil-market-card" + (isClient ? " is-client" : ""));
      const art = node("div", "wakil-market-art");
      art.append(createPlayerPortrait(player));
      const copy = node("div", "wakil-market-copy");
      const nameRow = node("div", "wakil-market-name-row");
      nameRow.append(node("strong", "", player.name));
      if (isClient) nameRow.append(node("span", "client-badge-inline", "عميلك"));
      if (freshIds.has(player.id)) nameRow.append(node("span", "player-new-badge", "جديد"));
      copy.append(
        nameRow,
        node("span", "", player.position + " · " + player.age + " سنة · " + (player.club ?? "لاعب حر")),
        starsRow(starsForRating(player.rating)),
        node("span", "", "الإمكانيات " + range.low + "–" + range.high + " · القيمة " + formatEuroMoney(player.marketValueEur))
      );
      // بيانات القرار على البطاقة (النمط #3) — للعملاء فقط.
      if (decision) {
        copy.append(node("span", "wakil-market-decision",
          "ثقة " + decision.trust + "/100 · " + decision.trustLabel +
          " · خطر مغادرة: " + decision.departureRisk +
          (decision.daysToExpiry !== null && decision.daysToExpiry !== undefined
            ? " · العقد ينتهي خلال " + decision.daysToExpiry + " يوم" : "")));
      }
      card.append(art, copy, actionButton("فتح الملف", "button-outline", () => context.openPlayer(player)));
      list.append(card);
    });
    filterState.append(list);
  };
  const chip = (label, active, onClick) => actionButton(
    label, "wakil-chip-filter" + (active ? " is-active" : ""), onClick
  );
  const positionChips = node("div", "wakil-chips");
  ["all", "حارس", "دفاع", "وسط", "هجوم"].forEach((position) => {
    positionChips.append(chip(position === "all" ? "كل المراكز" : position, filters.position === position, () => {
      filters.position = position; renderFreeList();
      positionChips.querySelectorAll(".wakil-chip-filter").forEach((item, index) => {
        item.classList.toggle("is-active", ["all", "حارس", "دفاع", "وسط", "هجوم"][index] === position);
      });
    }));
  });
  // تبويبات العلاقة («عملائي أولًا»): الافتراضي عملائي + لاعبو الكشاف،
  // والتبديل بينها لا يمس فلاتر المركز/الترتيب.
  const relationChips = node("div", "wakil-chips wakil-relation-chips");
  const syncRelationChips = () => {
    relationChips.querySelectorAll(".wakil-chip-filter").forEach((item) => {
      const active = item.dataset.relation === filters.relation;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  };
  PLAYER_RELATIONS.forEach((relation) => {
    const button = chip(
      PLAYER_RELATION_LABELS[relation] + " (" + relationCounts[relation] + ")",
      filters.relation === relation,
      () => { filters.relation = relation; syncRelationChips(); renderFreeList(); }
    );
    button.dataset.relation = relation;
    button.setAttribute("aria-pressed", String(filters.relation === relation));
    relationChips.append(button);
  });
  const sortSelect = node("select", "search-input wakil-sort-select");
  sortSelect.setAttribute("aria-label", "ترتيب السوق");
  [["rating", "الأعلى تقييمًا"], ["potential", "الأعلى إمكانيات"], ["value", "الأغلى قيمة"], ["youngest", "الأصغر سنًا"]].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    sortSelect.append(option);
  });
  sortSelect.addEventListener("change", () => { filters.sort = sortSelect.value; renderFreeList(); });
  filterBar.append(relationChips, positionChips, sortSelect);
  freePanel.append(filterBar, filterState);
  renderFreeList();
  panels.free = freePanel;

  // — تبويب عروض عملائي —
  const offersPanel = node("div", "wakil-tab-panel");
  offersPanel.hidden = true;
  if (offers.length === 0) {
    offersPanel.append(emptyState(
      "مفيش عروض لعملائك دلوقتي — اعرض عميل بنفسك",
      "العروض اللي توصل من الأندية هتظهر هنا بمهلة رد واضحة.",
      representedPlayers.length > 0 ? "اعرض عميل على الأندية" : null,
      representedPlayers.length > 0 ? () => document.querySelector(".wakil-transfer-room")?.scrollIntoView() : null
    ));
  } else {
    const list = node("div", "wakil-offer-list");
    offers.forEach(({ offer, player }) => {
      const terms = ["agreed", "completed"].includes(offer.status) ? offer.agreedTerms : offer.terms;
      const card = node("article", "wakil-offer-card wakil-status-" + offer.status);
      const copy = node("div", "wakil-offer-copy");
      copy.append(
        node("strong", "", player.name + " · " + (offer.type === "loan" ? "إعارة" : "انتقال نهائي")),
        node("span", "", (offer.fromClubId ?? "") + " ← " + (offer.toClubName ?? "")),
        node("span", "", offer.type === "loan"
          ? "رسوم الإعارة " + formatEuroMoney(terms?.loanFeeEur) + " · راتب أسبوعي " + formatEuroMoney(terms?.weeklyWageEur)
          : "قيمة الانتقال " + formatEuroMoney(terms?.feeEur) + " · راتب أسبوعي " + formatEuroMoney(terms?.weeklyWageEur)),
        node("small", "", "الجولة " + offer.round + " من 4 · أُرسل " + formatHomeDate(offer.createdDate) +
          (offer.expiresDate ? " · ينتهي " + formatHomeDate(offer.expiresDate) : "") +
          " · دور " + (terms?.playingRole ?? "تناوب") +
          (terms?.sellOnPct ? " · بند بيع مستقبلي " + formatHomeNumber(terms.sellOnPct) + "%" : ""))
      );
      card.append(copy);
      const actions = node("div", "wakil-offer-actions");
      if (offer.status === "countered") {
        actions.append(
          actionButton("اقبل شروط النادي", "button-primary", () => context.acceptTransferCounterOffer(offer.id)),
          actionButton("تفاوض", "button-outline", () => context.openWakilNegotiation(offer)),
          actionButton("ارفض", "button-outline", () => context.rejectTransferOffer(offer.id))
        );
      } else if (offer.status === "pending") {
        actions.append(
          actionButton("تفاوض", "button-primary", () => context.openWakilNegotiation(offer)),
          actionButton("محاكاة رد النادي", "button-outline", () => context.evaluateTransferOffer(offer.id)),
          actionButton("إلغاء", "button-outline", () => context.rejectTransferOffer(offer.id))
        );
      } else if (offer.status === "agreed") {
        actions.append(actionButton("تنفيذ الصفقة", "button-primary", () => context.completeTransfer(offer.id)));
      }
      card.append(actions);
      list.append(card);
    });
    offersPanel.append(list);
  }
  panels.offers = offersPanel;
  tabs.append(freePanel, offersPanel);
  page.append(tabs);

  // — نموذج فتح ملف انتقال جديد: النموذج القديم الكامل (renderMarket في
  // app.js) بيتضمّن تحت، بكل حقوله وبنوده المتقدمة ومنطق قفل الإعارة
  // للاعب الحر — النموذج المختصر اتشال عشان كان بيفقد كل ده.

  // — لوحة TransferRoom: اعرض عميلي على الأندية —
  const roomSection = node("section", "wakil-transfer-room");
  roomSection.append(sectionHeading("اعرض عميلك على الأندية", "اختار عميل و3 أندية — الردود بتوصل خلال أيام في اللعبة."));
  if (representedPlayers.length === 0) {
    // كلاس خاص بوكيل (مش transfer-empty-clients) عشان الحالة الفارغة دي
    // متتكررش مع الحالة الفارغة بتاعة نموذج الانتقال القديم.
    const emptyClients = node("div", "wakil-empty-clients");
    emptyClients.append(
      node("strong", "", "لا توجد صفقات عملاء جاهزة"),
      node("p", "", "لازم يكون اللاعب عميلًا بعقد تمثيل نشط قبل ما تقدر تعرضه على الأندية.")
    );
    roomSection.append(emptyClients);
    roomSection.append(actionButton("إدارة العملاء والعقود", "button-primary", () => context.navigate("agency")));
  } else {
    const form = node("div", "wakil-transfer-room-form");
    const playerSelect = node("select", "search-input");
    playerSelect.setAttribute("aria-label", "العميل المعروض");
    representedPlayers.forEach((player) => {
      const option = node("option", "", player.name + " · " + player.club);
      option.value = player.id;
      playerSelect.append(option);
    });
    const clubSelect = node("select", "search-input");
    clubSelect.multiple = true;
    clubSelect.setAttribute("aria-label", "الأندية المهتمة — اختر حتى 3 أندية");
    clubSelect.size = 4;
    WORLD_DATABASE.clubs.slice(0, 12).forEach((club) => {
      const option = node("option", "", club.nameAr);
      option.value = club.id;
      clubSelect.append(option);
    });
    form.append(
      node("label", "wakil-field-label", "العميل"),
      playerSelect,
      node("label", "wakil-field-label", "الأندية المهتمة (حتى 3)"),
      clubSelect,
      actionButton("اعرض العميل", "button-primary", () => {
        const chosen = [...clubSelect.selectedOptions].map((option) => option.value).slice(0, 3);
        if (chosen.length === 0) { context.toast("اختار نادي واحد على الأقل."); return; }
        const listing = createTransferRoomListing(save, playerSelect.value, chosen);
        const next = [...readTransferRoomListings(save), listing];
        writeTransferRoomListings(next, save);
        context.markUnsaved?.();
        context.toast("تم عرض العميل على " + chosen.length + " أندية — الردود هتوصل في البريد.");
        renderRoomList();
      })
    );
    roomSection.append(form);
    const roomList = node("div", "wakil-transfer-room-list");
    roomSection.append(roomList);
    const renderRoomList = () => {
      roomList.replaceChildren();
      const current = readTransferRoomListings(save);
      if (current.length === 0) {
        roomList.append(node("p", "wakil-note", "لسه مفيش عروض معروضة — أول عرض هيظهر هنا."));
        return;
      }
      current.slice(-5).reverse().forEach((listing) => {
        const item = node("article", "wakil-transfer-room-item");
        const player = byId.get(listing.playerId);
        item.append(
          node("strong", "", (player?.name ?? listing.playerId) + " — " + (listing.status === "answered" ? "وصلت الردود" : "بانتظار رد الأندية")),
          node("span", "", "الأندية: " + listing.clubIds.join("، "))
        );
        if (listing.status !== "answered") {
          item.append(actionButton("شوف ردود الأندية", "button-outline", () => {
            const responses = resolveTransferRoomResponses(listing, context.players ?? []);
            const updated = readTransferRoomListings(save).map((entry) =>
              entry.id === listing.id ? { ...entry, status: "answered", responses } : entry);
            writeTransferRoomListings(updated, save);
            context.markUnsaved?.();
            renderRoomList();
          }));
        } else {
          (listing.responses ?? []).forEach((response) => {
            item.append(node("p", "", (response.interested ? "✓ " : "✗ ") + response.clubName + " — " + response.note));
          });
        }
        roomList.append(item);
      });
    };
    renderRoomList();
  }
  page.append(roomSection);
  return page;
}

// ---------------------------------------------------------------------------
// 2.4 شاشة المفاوضات — 3 عناصر على جولات (مودال فوق السوق/ملف اللاعب).
// تُرسل شروط الرد للمحرك الحالي كما هي (submitTransferCounterOffer) —
// لا منطق تفاوض جديد في المحرك، والمودال طبقة توجيه وعرض فقط.
// ---------------------------------------------------------------------------

export function openWakilNegotiation(context, offer) {
  const player = (context.players ?? []).find((item) => item.id === offer.playerId);
  let neg = createNegotiation(offer, player ?? {});
  const isLoan = neg.type === "loan";
  const isCountered = offer.status === "countered";

  const refresh = () => {
    riskArea.replaceChildren();
    const risk = getCollapseRisk(neg);
    const riskBar = node("div", "wakil-risk-block tone-" + risk.level);
    riskBar.append(
      node("strong", "", "خطر انهيار الصفقة: " + risk.levelLabel + " (" + risk.score + "/100)"),
      meterBar(risk.score, risk.level === "high" ? "danger" : risk.level === "medium" ? "warning" : "success")
    );
    if (risk.reasons.length > 0) {
      riskBar.append(node("p", "", risk.reasons.join(" · ")));
    } else {
      riskBar.append(node("p", "", "شروطك قريبة من موقف النادي — الصفقة في أمان نسبيًا."));
    }
    riskArea.append(riskBar);

    // نسبة نجاح حية واحدة (النمط #5): تتحدث مع كل تعديل للراتب
    // أو القيمة أو الدور — رقم واحد يعلّم قواعد اللعبة.
    const success = getNegotiationSuccess(neg, neg.marketValueEur);
    const successBar = node("div", "wakil-success-block tone-" + success.level);
    successBar.append(
      node("strong", "", "فرصة قبول العرض: " + success.score + "% — " + success.levelLabel),
      meterBar(success.score, success.level === "high" ? "success" : success.level === "medium" ? "warning" : "danger")
    );
    if (success.reasons.length > 0) {
      successBar.append(node("p", "", success.reasons.join(" · ")));
    } else {
      successBar.append(node("p", "", "شروطك ضمن حدود قبول النادي — العرض مرجح."));
    }
    // معاينة أثر الفعل قبل التأكيد (النمط #10 — Top Eleven P2):
    // النادي سيرد بمضاد بحد أدنى معلوم قبل أن ترسل عرضك.
    if (success.minFee > 0 && neg.feeEur < success.minFee) {
      successBar.append(node("p", "wakil-note",
        "لو بعت بالشروط دي، النادي هيرد بمضاد بحد أدنى " + formatEuroMoney(success.minFee) + "."));
    }
    riskArea.append(successBar);
  };

  const content = node("div", "wakil-negotiation");
  const head = node("div", "wakil-negotiation-head");
  head.append(
    node("h3", "", neg.playerName + " ← " + neg.clubName),
    node("span", "", (isLoan ? "إعارة" : "انتقال نهائي") + " · الجولة " + neg.round + " من " + neg.maxRounds +
      (neg.expiresDate ? " · ينتهي " + formatHomeDate(neg.expiresDate) : ""))
  );
  content.append(head);
  // تلميح أول مرة يفتح فيها المفاوضات (النمط #6) — يختفي بزر «فهمت».
  const negotiationHint = context.firstVisitHint ? context.firstVisitHint("negotiation") : null;
  if (negotiationHint) content.append(negotiationHint);

  // العنصر 1: دور وقت اللعب (3 شرائح).
  const roleRow = node("div", "wakil-negotiation-row");
  roleRow.append(node("strong", "", "دور وقت اللعب"));
  const roleGroup = node("div", "wakil-segmented");
  NEGOTIATION_ROLES.forEach((role) => {
    const button = actionButton(role, "wakil-segment" + (neg.role === role ? " is-active" : ""), () => {
      neg = { ...neg, role };
      roleGroup.querySelectorAll(".wakil-segment").forEach((item) => item.classList.toggle("is-active", item.textContent === role));
      refresh();
    });
    button.setAttribute("aria-label", "دور وقت اللعب: " + role);
    roleGroup.append(button);
  });
  roleRow.append(roleGroup);
  content.append(roleRow);

  // العنصر 2: مدة العقد (شرائح 1–5 مواسم / للإعارة 6–24 شهرًا).
  const yearsRow = node("div", "wakil-negotiation-row");
  yearsRow.append(node("strong", "", isLoan ? "مدة الإعارة" : "مدة العقد"));
  const yearsGroup = node("div", "wakil-segmented");
  (isLoan ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]).forEach((years) => {
    const label = isLoan ? (years * 6) + " شهر" : years + " سنة";
    const button = actionButton(label, "wakil-segment" + (neg.contractYears === years ? " is-active" : ""), () => {
      neg = { ...neg, contractYears: years };
      yearsGroup.querySelectorAll(".wakil-segment").forEach((item) => item.classList.toggle("is-active", item.textContent === label));
      refresh();
    });
    button.setAttribute("aria-label", "مدة العقد: " + label);
    yearsGroup.append(button);
  });
  yearsRow.append(yearsGroup);
  content.append(yearsRow);

  // العنصر 3: الراتب الأسبوعي (Slider + رقم) + قيمة الانتقال.
  const wageRow = node("div", "wakil-negotiation-row");
  wageRow.append(node("strong", "", "الراتب الأسبوعي"));
  const wageInput = node("input", "wakil-range");
  wageInput.type = "range";
  wageInput.min = "0";
  wageInput.max = String(Math.max(10000, neg.clubWageEur * 2));
  wageInput.step = "100";
  wageInput.value = String(neg.weeklyWageEur);
  wageInput.setAttribute("aria-label", "الراتب الأسبوعي باليورو");
  const wageValue = node("strong", "wakil-range-value", formatEuroMoney(neg.weeklyWageEur));
  wageInput.addEventListener("input", () => {
    neg = { ...neg, weeklyWageEur: Number(wageInput.value) };
    wageValue.textContent = formatEuroMoney(neg.weeklyWageEur);
    refresh();
  });
  wageRow.append(wageInput, wageValue);
  content.append(wageRow);

  const feeRow = node("div", "wakil-negotiation-row");
  feeRow.append(node("strong", "", isLoan ? "رسوم الإعارة" : "قيمة الانتقال"));
  const feeInput = node("input", "search-input wakil-fee-input");
  feeInput.type = "number";
  feeInput.min = "0";
  feeInput.step = "1000";
  feeInput.value = String(neg.feeEur);
  feeInput.setAttribute("aria-label", isLoan ? "رسوم الإعارة باليورو" : "قيمة الانتقال باليورو");
  feeInput.addEventListener("input", () => {
    neg = { ...neg, feeEur: Math.max(0, Number(feeInput.value) || 0) };
    refresh();
  });
  feeRow.append(feeInput);
  content.append(feeRow);

  // بنود إضافية: بند بيع مستقبلي + وسيط.
  const extras = node("div", "wakil-negotiation-extras");
  const sellOnLabel = node("label", "wakil-field-label", "بند بيع مستقبلي: " + neg.sellOnPct + "%");
  const sellOnInput = node("input", "wakil-range");
  sellOnInput.type = "range";
  sellOnInput.min = "0";
  sellOnInput.max = "25";
  sellOnInput.step = "5";
  sellOnInput.value = String(neg.sellOnPct);
  sellOnInput.setAttribute("aria-label", "بند البيع المستقبلي بالنسبة المئوية");
  sellOnInput.addEventListener("input", () => {
    neg = { ...neg, sellOnPct: Number(sellOnInput.value) };
    sellOnLabel.textContent = "بند بيع مستقبلي: " + neg.sellOnPct + "%";
    refresh();
  });
  const intermediaryLabel = node("label", "wakil-checkbox-label");
  const intermediaryInput = node("input", "");
  intermediaryInput.type = "checkbox";
  intermediaryInput.addEventListener("change", () => {
    neg = { ...neg, useIntermediary: intermediaryInput.checked };
    refresh();
  });
  intermediaryLabel.append(intermediaryInput, node("span", "", "استعن بوسيط — حتى 10% من الصفقة (بيخفف خطر الانهيار)"));
  extras.append(sellOnLabel, sellOnInput, intermediaryLabel);
  content.append(extras);

  // مؤشر الخطر + سجل الجولات.
  const riskArea = node("div", "wakil-risk-area");
  content.append(riskArea);
  const logList = node("div", "wakil-negotiation-log");
  neg.log.forEach((entry) => {
    logList.append(node("p", "", "الجولة " + entry.round + ": " + entry.text));
  });
  content.append(node("strong", "", "سجل الجولات"), logList);
  content.append(node("p", "wakil-note", "لو عارضت، النادي ممكن يقبل أو يعارض أو يمشي — والجولة بتزيد. بعد الجولة الرابعة مفيش جولات إضافية."));
  refresh();

  const actions = node("div", "wakil-negotiation-actions");
  // ملاحظة: أكشنات المحرك (قبول/رد/رفض) تعيد رسم الصفحة كاملة، فالمودال
  // بيتقفل تلقائيًا مع إعادة الرسم — مفيش حاجة اسمها إغلاق يدوي هنا.
  if (isCountered) {
    actions.append(actionButton("اقبل شروط النادي", "button-primary", () => {
      context.acceptTransferCounterOffer(offer.id);
    }));
  } else {
    actions.append(actionButton("محاكاة رد النادي", "button-primary", () => {
      context.evaluateTransferOffer(offer.id);
    }));
  }
  const counterButton = actionButton("عارض بشروطي", "button-outline", () => {
    // المحرك يقبل الرد المضاد فقط على عرض مضاد مفتوح (status = countered).
    if (offer.status !== "countered") {
      context.toast("استنى رد النادي الأول — دوس «محاكاة رد النادي» وبعدها عارض بشروطك.");
      return;
    }
    if (neg.round >= WAKIL_NEGOTIATION_MAX_ROUNDS) {
      context.toast("ده آخر عرض من النادي في الجولة الرابعة؛ تقدر تقبله أو ترفضه، لكن لا توجد جولة تفاوض إضافية.");
      return;
    }
    neg = applyNegotiationCounter(neg, {
      role: neg.role,
      contractYears: neg.contractYears,
      weeklyWageEur: neg.weeklyWageEur,
      feeEur: neg.feeEur,
      sellOnPct: neg.sellOnPct,
      useIntermediary: neg.useIntermediary
    });
    context.submitTransferCounterOffer(offer.id, buildCounterTerms(neg));
  });
  // التحقق قبل الفعل (النمط #10 — Top Eleven P2): الفعل غير الصالح
  // يظهر معطّلًا مع سببه، لا زرًا يعمل ثم يفشل برسالة.
  const counterBlockedReason = offer.status !== "countered"
    ? "استنى رد النادي الأول — دوس «محاكاة رد النادي» وبعدها عارض بشروطك."
    : neg.round >= WAKIL_NEGOTIATION_MAX_ROUNDS
      ? "ده آخر عرض من النادي في الجولة الرابعة؛ تقدر تقبله أو ترفضه، لكن لا توجد جولة تفاوض إضافية."
      : null;
  if (counterBlockedReason) {
    counterButton.disabled = true;
    counterButton.setAttribute("aria-disabled", "true");
    counterButton.title = counterBlockedReason;
  }
  const walkButton = actionButton("امشي من المفاوضات", "button-outline wakil-danger-button", () => {
    if (walkButton.dataset.confirm !== "1") {
      walkButton.dataset.confirm = "1";
      walkButton.textContent = "تأكيد الانسحاب؟ اضغط تاني";
      return;
    }
    context.rejectTransferOffer(offer.id);
  });
  actions.append(counterButton, walkButton);
  if (counterBlockedReason) {
    actions.append(node("p", "wakil-note", counterBlockedReason));
  }
  content.append(actions);

  context.openModal("المفاوضات — " + neg.playerName, [content], "إغلاق");
}

// ---------------------------------------------------------------------------
// 2.5 التقويم / المواسم.
// ---------------------------------------------------------------------------

export function renderWakilCalendar(context) {
  const data = getCalendarData(context.save ?? {}, context.players ?? {});
  const page = node("div", "page-content rebuild-screen wakil-calendar");
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "الزمن في اللعبة"),
    node("h1", "page-title rebuild-page-title", "مواعيدي وعقودي"),
    node("p", "page-subtitle rebuild-page-subtitle", "الموسم رايح على فين، وعقود مين بتخلص إمتى.")
  );
  const calendarHint = context.firstVisitHint ? context.firstVisitHint("calendar") : null;
  if (calendarHint) page.append(calendarHint);

  const seasonSection = node("section", "wakil-season-bar");
  seasonSection.append(
    node("strong", "", "الموسم " + data.season + " — الأسبوع " + data.week + " من 52"),
    meterBar(data.seasonProgressPct),
    node("span", "", "التاريخ داخل اللعبة: " + formatHomeDate(data.currentDate) +
      (data.transferWindow.activeCount > 0
        ? " · فترة الانتقالات مفتوحة في " + data.transferWindow.activeCount + " أندية"
        : data.transferWindow.nextWindow
          ? " · أقرب نافذة: " + formatHomeDate(data.transferWindow.nextWindow.startDate)
          : ""))
  );
  seasonSection.append(actionButton("قدّم أسبوع", "button-primary", context.advanceWeek));
  page.append(seasonSection);

  const upcomingSection = node("section", "wakil-upcoming");
  upcomingSection.append(sectionHeading("اللي جاي", "مرتبة زمنيًا — أول حدث الأول"));
  if (data.upcoming.length === 0) {
    upcomingSection.append(node("p", "wakil-note", "الموسم لسه بيبدأ — الأحداث هتظهر هنا."));
  } else {
    const list = node("div", "wakil-upcoming-list");
    data.upcoming.forEach((event) => {
      const row = node("article", "wakil-upcoming-row");
      row.append(
        node("strong", "", event.title),
        node("span", "", event.description ?? ""),
        node("small", "", formatHomeDate(event.date) + " · بعد " + event.daysUntil + " يوم")
      );
      list.append(row);
    });
    upcomingSection.append(list);
  }
  upcomingSection.append(actionButton(
    "شوف تقويم السنة الجاية",
    "button-outline",
    () => context.openSeasonCalendar?.(),
    "تقويم الوكالة — السنة القادمة"
  ));
  page.append(upcomingSection);

  const contractsSection = node("section", "wakil-contracts-planner");
  contractsSection.append(sectionHeading("عقودي بتخلص إمتى", "عملاؤك مرتبين حسب تاريخ انتهاء عقد التمثيل — الأقرب الأول"));
  if (data.contractsExpiring.length === 0) {
    contractsSection.append(node("p", "wakil-note", "مفيش عقود تمثيل نشطة — وقّع مع أول عميل من السوق أو الكشافة."));
  } else {
    const list = node("div", "wakil-contracts-list");
    data.contractsExpiring.slice(0, 10).forEach((contract) => {
      const row = node("article", "wakil-contract-row" + (contract.urgency === "high" ? " is-urgent" : ""));
      row.append(
        node("strong", "", contract.playerName),
        node("span", "", contract.expiry ? "ينتهي " + formatHomeDate(contract.expiry) : "بلا تاريخ انتهاء"),
        node("small", "", contract.days !== null
          ? contract.days <= 0 ? "انتهى — جدّد فورًا" : "متبقي " + contract.days + " يوم"
          : ""),
        contract.urgency === "high"
          ? statusChip("عاجل", "danger")
          : contract.urgency === "medium" ? statusChip("قريب", "warning") : statusChip("مستقر", "success")
      );
      row.append(actionButton("ابدأ التفاوض على التجديد", "button-outline", () => context.navigate("agency")));
      list.append(row);
    });
    contractsSection.append(list);
  }
  page.append(contractsSection);

  // — سنة في مراجعة — (المرحلة 3) —
  const review = getSeasonReview(context.save ?? {}, context.players ?? []);
  const reviewSection = node("section", "wakil-season-review");
  reviewSection.append(sectionHeading("سنة في مراجعة", "ملخص الموسم اللي فات — أبطال، أهداف، وأفضل عميل"));
  if (!review.hasLastSeason) {
    reviewSection.append(node("p", "wakil-note", "لسه الموسم الأول مخلصش — المراجعة هتظهر هنا مع نهاية أول موسم."));
  } else {
    if (review.archives.length === 0) {
      reviewSection.append(node("p", "wakil-note", "الموسم " + review.season + " خلص، بس لسه مفيش أرشيف بطولات مسجل له."));
    } else {
      const list = node("div", "wakil-review-list");
      review.archives.forEach((archive) => {
        list.append(node("p", "", "الموسم " + archive.season + " — " + archive.competitionName + ": البطل " + archive.champion));
      });
      reviewSection.append(list);
    }
    // بطاقة لكل عميل (النمط #12 — Development Day) بدل السطرين
    // المجمّعين: Star Plan + ثقة + خطر مغادرة + ألقاب الموسم.
    if (review.clients.length === 0) {
      reviewSection.append(node("p", "wakil-note", "لسه مفيش عملاء — مراجعة كل عميل هتظهر هنا بعد أول توقيع."));
    } else {
      const list = node("div", "wakil-review-clients");
      review.clients.forEach((row) => {
        const card = node("article", "wakil-review-client");
        const head = node("div", "wakil-review-client-head");
        head.append(node("strong", "", row.name));
        if (row.isBest) head.append(node("span", "wakil-best-badge", "⭐ أفضل عميل"));
        card.append(
          head,
          node("span", "", row.club + " · التقييم " + row.rating + " · الإمكانيات " + row.potential),
          node("span", "", "Star Plan: " + row.starPlanDone + " من " + row.starPlanTotal),
          meterBar(row.starPlanTotal > 0 ? (row.starPlanDone / row.starPlanTotal) * 100 : 0),
          node("span", "", "ثقة " + row.trust + "/100 · خطر مغادرة: " + row.departureRisk +
            (row.honorsCount > 0 ? " · ألقاب الموسم: " + row.honorsCount : ""))
        );
        list.append(card);
      });
      reviewSection.append(list);
    }
    if (review.finance) {
      reviewSection.append(node("p", "wakil-note", "عمولات مستحقة (تراكمي من الدفتر، مش موسمي): " + formatEuroMoney(review.finance.commissionReceivableEur) + " · " + review.finance.commissionEntryCount + " قيد عمولة."));
    }
  }
  page.append(reviewSection);

  const archiveSection = node("section", "wakil-archive");
  archiveSection.append(sectionHeading("المواسم اللي فاتت", "المواسم اللي خلصت"));
  if (data.archives.length === 0) {
    archiveSection.append(node("p", "wakil-note", "لسه مفيش مواسم مكتملة في الأرشيف — أول موسم هيتسجل هنا."));
  } else {
    const list = node("div", "wakil-archive-list");
    data.archives.forEach((archive) => {
      list.append(node("p", "", "الموسم " + archive.season + " — " + archive.competitionName + ": البطل " + archive.champion));
    });
    archiveSection.append(list);
  }
  page.append(archiveSection);
  return page;
}

// بطاقة هوية الوكيل/الوكالة (النمط #8 — Football Agent Agent Card):
// المستوى والتقدم للسقف التالي + السمعة + 3 مهارات مشتقة من أثر
// الموظفين (تفاوض/كشافة/قانون) — الإرهاق غير موجود في اللعبة
// فلا يُعرض. تُدرج أعلى شاشة الوكالة.
export function buildAgentIdentityCard(context) {
  const save = context.save ?? {};
  const agency = save.agency ?? {};
  const level = getAgencyLevel(save);
  const reputation = getAgencyReputationScore(agency.representation ?? {});
  const modifiers = getAgencyStaffModifiers(save);
  const card = node("section", "agent-identity-card");
  card.setAttribute("aria-label", "بطاقة هوية الوكيل");
  const monogram = node("div", "agent-identity-monogram",
    String(agency.name ?? "وكالتك").trim().slice(0, 2) || "وك");
  const copy = node("div", "agent-identity-copy");
  copy.append(
    node("span", "agency-label", "بطاقة الوكيل"),
    node("h2", "", agency.name ?? "وكالتك الجديدة"),
    node("p", "", "وكالة " + level.title + " · المستوى " + level.level + " من 6 · السمعة " + reputation + "/100")
  );
  card.append(monogram, copy);
  const progress = node("div", "agent-identity-progress");
  progress.append(
    node("strong", "", level.clients + " من " + level.clientCap + " عملاء"),
    meterBar(level.progressPct),
    node("span", "", level.nextLevel
      ? "التالي — " + level.nextLevel.title + ": " + level.nextLevel.requirement
      : "وصلت لأعلى مستوى — أسطورية")
  );
  card.append(progress);
  const skills = node("div", "agent-identity-skills");
  skills.append(
    node("span", "agent-identity-skill", "🤝 تفاوض +" + modifiers.negotiationBonus),
    node("span", "agent-identity-skill", "🔍 كشافة +" + Math.round(modifiers.scoutingAccuracyBonus * 100) + "%"),
    node("span", "agent-identity-skill", "⚖️ قانون +" + modifiers.legalProtectionBonus + "%")
  );
  card.append(skills);
  return card;
}

// ---------------------------------------------------------------------------
// 2.6 شاشة الوكالة — تبويبات وكيل فوق صفحة الوكالة الحالية:
// المالية | الموظفون (بأثر ميكانيكي مكتوب) | المكتب والرخص.
// تُدرج في أعلى renderAgency في app.js خلف الـ Flag، وباقي الصفحة كما هي.
// ---------------------------------------------------------------------------

export function renderWakilAgencyTabs(context) {
  const save = context.save ?? {};
  const section = node("section", "wakil-agency-tabs");
  section.append(sectionHeading("وكالتي وعملائي", "فلوسي وفريقي ومكتبي وعملائي — كل حاجة في مكان واحد"));

  const tabBar = node("div", "wakil-tab-bar");
  const panels = {};
  const switchTab = (id, button) => {
    tabBar.querySelectorAll(".wakil-tab-button").forEach((item) => item.classList.remove("is-active"));
    button.classList.add("is-active");
    Object.values(panels).forEach((panel) => { panel.hidden = true; });
    panels[id].hidden = false;
  };
  const tabDefs = [["finance", "فلوسي"], ["staff", "فريقي"], ["office", "مكتبي"], ["board", "عملائي"]];
  tabDefs.forEach(([id, label], index) => {
    const button = actionButton(label, "wakil-tab-button" + (index === 0 ? " is-active" : ""), () => switchTab(id, button));
    button.setAttribute("aria-label", "تبويب الوكالة: " + label);
    tabBar.append(button);
  });
  section.append(tabBar);

  // — المالية —
  const financePanel = node("div", "wakil-tab-panel");
  const mgmt = getAgencyManagementSummary(save);
  const finance = getWeekFinance(save);
  const balance = asNumber(save.agency?.balance, 0);
  const weeklyBurn = asNumber(mgmt.totalOperatingCommitmentEgp, 0);
  const weeksToBankruptcy = weeklyBurn > 0 ? Math.floor(balance / weeklyBurn) : null;
  const financeGrid = node("div", "wakil-finance-grid");
  [
    ["الرصيد", formatMoney(balance), "دخل"],
    ["صافي التشغيل الأسبوعي", formatMoney(finance.netEgp), finance.netEgp >= 0 ? "دخل" : "مصروف"],
    ["التزامات أسبوعية", formatMoney(weeklyBurn), "مصروف"],
    ["عمولات مستحقة (يورو)", formatEuroMoney(finance.commissionReceivableEur), "دخل"]
  ].forEach(([label, value, tone]) => {
    const card = node("div", "wakil-finance-card");
    card.append(node("span", "", label), node("strong", "", value), node("small", "", tone));
    financeGrid.append(card);
  });
  financePanel.append(financeGrid);
  financePanel.append(node("p", "wakil-note", CURRENCY_NOTE));
  if (weeksToBankruptcy !== null && weeksToBankruptcy <= 4) {
    financePanel.append(node("p", "wakil-alert", "⚠ لو فضلت بالمعدل ده، هتفلس خلال " + weeksToBankruptcy + " أسابيع — الإفلاس نهاية محتملة، مش مفاجأة. قلل المصروف أو زود الدخل دلوقتي."));
  }
  financePanel.append(node("p", "wakil-note", "الدفتر المالي الكامل (كل المعاملات) موجود في صفحة الوكالة تحت — ده الملخص السريع بس."));
  panels.finance = financePanel;

  // — الموظفون —
  const staffPanel = node("div", "wakil-tab-panel");
  staffPanel.hidden = true;
  const effects = getStaffEffects(save);
  const staff = (save.agency?.management?.staff ?? []).filter((item) => item.status === "active");
  if (staff.length === 0) {
    staffPanel.append(node("p", "wakil-note", "إنت لوحدك دلوقتي — أول موظف هيفرق معاك."));
  } else {
    const list = node("div", "wakil-staff-list");
    staff.forEach((employee) => {
      const row = node("article", "wakil-staff-row");
      row.append(
        node("strong", "", employee.name ?? employee.roleId),
        node("span", "", effects[employee.roleId] ?? "موظف وكالة"),
        node("small", "", "راتب أسبوعي " + formatMoney(employee.weeklySalaryEgp))
      );
      row.append(actionButton("إنهاء التعاقد", "button-outline", () => context.dismissAgencyEmployee(employee.id)));
      list.append(row);
    });
    staffPanel.append(list);
  }
  const candidates = node("div", "wakil-candidates");
  candidates.append(node("strong", "", "وظّف جديد — كل دور بأثره الميكانيكي:"));
  AGENCY_JOB_ROLES.forEach((role) => {
    const card = node("article", "wakil-candidate-card");
    card.append(
      node("strong", "", role.name),
      node("span", "", role.description),
      node("span", "", effects[role.id] ?? ""),
      node("small", "", "تكلفة التعيين " + formatMoney(role.hiringCostEgp) + " · راتب أسبوعي " + formatMoney(role.weeklySalaryEgp))
    );
    card.append(actionButton("وظّف", "button-primary", () => context.hireAgencyEmployee(role.id)));
    candidates.append(card);
  });
  staffPanel.append(candidates);
  panels.staff = staffPanel;

  // — المكتب والرخص —
  const officePanel = node("div", "wakil-tab-panel");
  officePanel.hidden = true;
  const level = getAgencyLevel(save);
  const levelBlock = node("div", "wakil-level-block");
  levelBlock.append(
    node("strong", "", "مستوى الوكالة: " + level.title + " (المستوى " + level.level + " من 6)"),
    node("span", "", "عملاؤك " + level.clients + " من " + level.clientCap + " — السقف مرتبط بحجم المكتب"),
    meterBar(level.progressPct),
    node("small", "", level.nextLevel
      ? "للمستوى الجاي (" + level.nextLevel.title + "): " + level.nextLevel.requirement
      : "وصلت أعلى مستوى — أسطورية")
  );
  officePanel.append(levelBlock);
  const branches = node("div", "wakil-branches");
  branches.append(node("strong", "", "الفروع والرخص:"));
  AGENCY_BRANCH_LOCATIONS.forEach((location) => {
    const active = (save.agency?.management?.branches ?? []).some((branch) => branch.locationId === location.id && branch.status === "active");
    const card = node("article", "wakil-branch-card");
    card.append(
      node("strong", "", location.name + " — " + location.region),
      node("span", "", active ? "فرع مفتوح" : "تكلفة الافتتاح " + formatMoney(location.setupCostEgp) + " · إيجار أسبوعي " + formatMoney(location.weeklyRentEgp))
    );
    if (!active) card.append(actionButton("افتتح الفرع", "button-outline", () => context.openAgencyBranch(location.id)));
    branches.append(card);
  });
  officePanel.append(branches);
  officePanel.append(node("p", "wakil-note", "شجرة مهارات الوكيل (التفاوض / الكشافة / العلاقات) — نقاطها بتيجي من الإنجازات، ومؤجلة لمرحلة لاحقة بعد المرحلة 3."));
  panels.office = officePanel;

  // — لوحة مسيرة العملاء — (المرحلة 3) —
  const boardPanel = node("div", "wakil-tab-panel");
  boardPanel.hidden = true;
  const board = getCareerBoard(save, context.players ?? []);
  if (board.length === 0) {
    boardPanel.append(node("p", "wakil-note", "لسه مفيش عملاء — وقّع مع أول عميل من السوق أو الكشافة، ومسيرته هتظهر هنا."));
  } else {
    const list = node("div", "wakil-board-list");
    board.forEach((entry) => {
      const row = node("article", "wakil-board-row");
      row.append(
        node("strong", "", entry.name + " — " + entry.club),
        node("span", "", "التقييم " + entry.rating + " · الإمكانات " + entry.potential + " · العمر " + entry.age),
        node("span", "", "Star Plan: " + entry.starPlanDone + " من " + entry.starPlanTotal + " أهداف · الثقة " + entry.trust + "/100 · خطر المغادرة " + entry.departureRisk),
        node("small", "", entry.contractDaysLeft !== null
          ? (entry.contractDaysLeft <= 0 ? "عقد التمثيل انتهى — جدّد فورًا" : "عقد التمثيل ينتهي خلال " + entry.contractDaysLeft + " يوم")
          : "بلا عقد تمثيل نشط")
      );
      row.append(actionButton("افتح ملف اللاعب", "button-outline", () => context.openPlayer(entry.playerId)));
      list.append(row);
    });
    boardPanel.append(list);
  }
  panels.board = boardPanel;

  section.append(financePanel, staffPanel, officePanel, boardPanel);
  return section;
}
