// بطاقة «اعمل إيه دلوقتي» + بطاقة الإرشاد — واجهة «وَكِيل» v2 (DESIGN.md).
// المنطق دالة pure ‏getNextStep(save, players) بجدول الأولويات الثماني المجمد.
// تعتمد على الحفظ فقط: لا قراءة من DOM ولا كتابة في المحركات.
import { node, actionButton } from "./dom.js";
import { formatHomeNumber } from "./format.js";
import {
  getPlayerRepresentationProfile,
  getRepresentationContractExpiry
} from "../engines/representation.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date.getTime();
}

// فرق الأيام من current إلى target (سالب إن كان target في الماضي).
function daysBetween(current, target) {
  const from = parseDate(current);
  const to = parseDate(target);
  if (from === null || to === null) return null;
  return Math.round((to - from) / 86400000);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function playerName(playersById, playerId, fallback = "عميلك") {
  return playersById.get(playerId)?.name ?? fallback;
}

// نفس معادلة الثقة في getPlayerTrust (wakil-screens.js) — مكررة هنا عمدًا
// لتجنب استيراد دائري (wakil-screens.js يستورد هذه الوحدة).
function departureRiskFor(player, contract, currentDate) {
  const profile = getPlayerRepresentationProfile(player);
  const loyalty = clamp(Number.isInteger(profile.loyalty) ? profile.loyalty : 3, 1, 5);
  const ambition = clamp(Number.isInteger(profile.ambition) ? profile.ambition : 3, 1, 5);
  let trust = 55 + (loyalty - 3) * 12 - (ambition >= 4 ? 5 : 0);
  let daysToExpiry = null;
  if (contract) {
    const score = Number(contract.relationshipScore);
    if (Number.isFinite(score)) trust = Math.round(trust * 0.5 + clamp(score, 0, 100) * 0.5);
    const expiry = getRepresentationContractExpiry(contract);
    if (currentDate && expiry) {
      daysToExpiry = daysBetween(currentDate, expiry);
      if (daysToExpiry !== null && daysToExpiry <= 90) trust -= 10;
      if (daysToExpiry !== null && daysToExpiry <= 30) trust -= 5;
    }
  }
  trust = clamp(Math.round(trust), 0, 100);
  const risk = trust < 40 || loyalty <= 2 ? "عالي" : trust < 65 || loyalty <= 3 ? "متوسط" : "منخفض";
  const loyaltyLabel = loyalty >= 4 ? "مخلص" : loyalty >= 3 ? "بيفكر" : "بيدوّر على وكيل تاني";
  const trustLabel = trust >= 75 ? "بيثق فيك" : trust >= 50 ? "متردد" : "فقد الثقة";
  return { trust, trustLabel, loyalty, loyaltyLabel, daysToExpiry, departureRisk: risk };
}

// التقارير اليوم بلا علامة «مُراجع» في الحفظ؛ يُعدّ التقرير غير مُراجَع
// ما لم يحمل reviewed أو readAt أو viewedAt (توافق مستقبلي إن أضافها منفذ app.js).
function isUnreviewedReport(report) {
  return report?.reviewed !== true && !report?.readAt && !report?.viewedAt;
}

// تقدّم بعثة كشف: النسبة والأيام المنقضية/المتبقية، من حقول البعثة
// نفسها (startDate/dueDate/durationDays) — بلا حقل جديد في الحفظ.
export function getMissionProgress(mission, currentDate) {
  const duration = Number.isInteger(mission?.durationDays) && mission.durationDays > 0
    ? mission.durationDays
    : null;
  const daysLeft = mission?.dueDate ? daysBetween(currentDate, mission.dueDate) : null;
  if (duration === null || daysLeft === null) return null;
  const elapsed = clamp(duration - daysLeft, 0, duration);
  return {
    percent: Math.round((elapsed / duration) * 100),
    daysLeft: Math.max(0, daysLeft),
    daysTotal: duration,
    daysElapsed: elapsed
  };
}

// شريط تقدّم بعثة — يعيد استخدام كلاسي شاشة الكشاف نفسها
// (scout-progress-track/bar)، مع نص يقرأ الحالة لا باللون وحده.
export function buildScoutProgressBar(progress) {
  const wrap = node("div", "v2-next-step-progress");
  const track = node("div", "scout-progress-track");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-valuenow", String(progress.percent));
  track.setAttribute("aria-label", "تقدّم بعثة الكشف");
  const fill = node("span", "scout-progress-bar");
  fill.style.width = progress.percent + "%";
  track.append(fill);
  wrap.append(track, node("small", "v2-next-step-progress-label",
    "تقدّم البعثة " + formatHomeNumber(progress.percent) + "% · متبقي " +
    formatHomeNumber(progress.daysLeft) + " يوم من " + formatHomeNumber(progress.daysTotal)));
  return wrap;
}

// جدول الأولويات الثماني (DESIGN.md) — الأول المطابق يفوز.
// تعيد {title, detail, action, destination}، ومع الأولوية 5 أيضًا
// ‏actionKind: "advanceWeek" لأن زرها يقدّم أسبوعًا لا ينتقل لشاشة.
export function getNextStep(save = {}, players = []) {
  const world = save.world ?? {};
  const agency = save.agency ?? {};
  const currentDate = world.currentDate ?? null;
  const playersById = new Map((Array.isArray(players) ? players : []).map((player) => [player.id, player]));
  const clients = Array.isArray(agency.clients) ? agency.clients : [];
  const scouting = world.scouting ?? {};
  const missions = Array.isArray(scouting.activeMissions) ? scouting.activeMissions : [];
  const reports = Array.isArray(scouting.reports) ? scouting.reports : [];

  // 1. عرض انتقال معلّق ← السوق.
  const transfers = world.transfers ?? {};
  const pendingOffer = (Array.isArray(transfers.offers) ? transfers.offers : [])
    .find((offer) => ["pending", "countered"].includes(offer?.status));
  if (pendingOffer) {
    return {
      title: "عرض انتقال معلّق لـ " + playerName(playersById, pendingOffer.playerId, pendingOffer.playerName ?? "عميلك"),
      detail: (pendingOffer.toClubName ?? "نادٍ") + (pendingOffer.status === "countered" ? " · النادي رد بشروط مضادة" : " · بانتظار رد النادي"),
      action: "شوف العرض",
      destination: "market"
    };
  }

  // 2. عقد تمثيل ينتهي ≤ 30 يومًا ← الوكالة.
  const representation = agency.representation ?? {};
  const contracts = Array.isArray(representation.contracts) ? representation.contracts : [];
  const activeContracts = contracts.filter((contract) => contract?.status === "active");
  let expiring = null;
  let expiringDays = null;
  for (const contract of activeContracts) {
    const expiry = getRepresentationContractExpiry(contract);
    if (!currentDate || !expiry) continue;
    const days = daysBetween(currentDate, expiry);
    if (days !== null && days <= 30 && (expiringDays === null || days < expiringDays)) {
      expiring = contract;
      expiringDays = days;
    }
  }
  if (expiring) {
    return {
      title: "عقد " + playerName(playersById, expiring.playerId) + " بيخلص خلال " + formatHomeNumber(Math.max(0, expiringDays)) + " يوم",
      detail: "جدّد العقد قبل ما ينتهي",
      action: "جدّد العقد",
      destination: "agency"
    };
  }

  // 3. عميل بخطر مغادرة عالٍ ← الوكالة.
  for (const playerId of clients) {
    const player = playersById.get(playerId);
    if (!player) continue;
    const contract = activeContracts.find((item) => item.playerId === playerId) ?? null;
    const risk = departureRiskFor(player, contract, currentDate);
    if (risk.departureRisk === "عالي") {
      return {
        title: "خطر مغادرة عالٍ: " + player.name,
        detail: "الثقة " + risk.trustLabel + " · الولاء: " + risk.loyaltyLabel,
        action: "كلم عميلك",
        destination: "agency"
      };
    }
  }

  // 4. تقرير كشافة جاهز لم يُراجَع ← الكشافون.
  const unreviewed = reports.find(isUnreviewedReport);
  if (unreviewed) {
    const findings = Array.isArray(unreviewed.findings) ? unreviewed.findings.length : 0;
    return {
      title: "تقرير كشافة جاهز",
      detail: (unreviewed.missionName ?? unreviewed.sourceLabel ?? "بعثة كشف") +
        (findings > 0 ? " · " + formatHomeNumber(findings) + " لاعب" : ""),
      action: "افتح التقرير",
      destination: "scouting"
    };
  }

  // 5. بعثة جارية — تعرض «بتخلص بعد N يوم» + زر «قدّم أسبوع».
  if (missions.length > 0) {
    const mission = missions[0];
    const daysLeft = mission?.dueDate ? daysBetween(currentDate, mission.dueDate) : null;
    return {
      title: "بعثة كشف جارية: " + (mission?.name ?? "بعثة"),
      detail: daysLeft === null
        ? "البعثة شغالة — قدّم أسبوع عشان التقرير يجهز"
        : daysLeft <= 0 ? "التقرير بيخلص النهاردة — قدّم أسبوع" : "بتخلص بعد " + formatHomeNumber(daysLeft) + " يوم",
      action: "قدّم أسبوع",
      destination: "dashboard",
      actionKind: "advanceWeek",
      progress: getMissionProgress(mission, currentDate)
    };
  }

  // 6. لا بعثة ولا تقرير ولا عميل ← «ابعت أول بعثة كشف».
  if (clients.length === 0) {
    return {
      title: "ابعت أول بعثة كشف",
      detail: "أرخص بعثة بتاخد 7 أيام — ابدأ دلوقتي والتقرير هيوصلك",
      action: "ابعت كشاف",
      destination: "scouting"
    };
  }

  // 7. عندك عميل ولا عرض ← «اعرض عميلك على الأندية» (TransferRoom).
  // «ولا عرض» هنا: عميل لم يُعرض بعد في TransferRoom ‏(save.world.transferRoom)؛
  // فلو كل العملاء معروضون أصلًا ولا عرض انتقال معلّق (الأولوية 1 لم تُصب)،
  // تنزل للأولوية 8 بدل تكرار نفس الخطوة.
  const listings = Array.isArray(world.transferRoom) ? world.transferRoom : [];
  const listedIds = new Set(listings.map((listing) => listing?.playerId).filter(Boolean));
  const unlistedClient = clients.find((playerId) => !listedIds.has(playerId));
  if (unlistedClient) {
    return {
      title: "اعرض عميلك على الأندية",
      detail: "عندك " + formatHomeNumber(clients.length) + " عميل في وكالتك — شوف اهتمام الأندية وقدّم عرض انتقال",
      action: "افتح السوق",
      destination: "market"
    };
  }

  // 8. مهمة مفتوحة، أو «استكشف قاعدة اللاعبين».
  return openTaskStep(save);
}

// الأولوية 8: مهمة مفتوحة أولًا، وإلا استكشاف قاعدة اللاعبين.
function openTaskStep(save) {
  const tasks = Array.isArray(save.world?.tasks) ? save.world.tasks : [];
  const open = tasks.find((task) => task?.status === "open" || task?.status === "overdue");
  if (open) {
    return {
      title: open.title ?? "مهمة معلقة",
      detail: open.description ?? "مهمة مفتوحة بانتظار إنجازها",
      action: "شوف المهمة",
      destination: "dashboard"
    };
  }
  return {
    title: "استكشف قاعدة اللاعبين",
    detail: "دوّر على موهبة جديدة تستحق المتابعة",
    action: "دوّر على لاعب",
    destination: "players"
  };
}

export function buildJourneyCard(context) {
  const step = getNextStep(context.save ?? {}, context.players ?? []);
  const card = node("section", "v2-next-step dashboard-journey-card");
  const copy = node("div", "v2-next-step-copy");
  copy.append(
    node("span", "v2-next-step-eyebrow", "اعمل إيه دلوقتي"),
    node("h2", "v2-next-step-title", step.title),
    node("p", "v2-next-step-detail", step.detail)
  );
  // مؤشر تقدّم بعثة الكشف — يظهر في «النهاردة» حين تكون البعثة
  // هي الخطوة التالية، بدل نص «بتخلص بعد N يوم» وحده.
  if (step.progress) copy.append(buildScoutProgressBar(step.progress));
  const onClick = step.actionKind === "advanceWeek" && typeof context.advanceWeek === "function"
    ? () => context.advanceWeek()
    : () => context.navigate(step.destination);
  card.append(copy, actionButton(step.action, "v2-next-step-cta", onClick));
  return card;
}

// بطاقة الإرشاد (3 خطوات) — تظهر للاعب الجديد حتى يوقّع أول عميل،
// وتُعلَّم كل خطوة ✓ عند إنجازها. تعيد null حين يصبح عنده عميل.
// تستدعي context.startFirstMission() وcontext.advanceWeek() وcontext.navigate()
// — الأولى يضيفها منفذ app.js؛ الاستدعاء بحذر مع fallback للتنقل إلى الكشافين.
export function buildOnboardingCard(context) {
  const save = context.save ?? {};
  const scouting = save.world?.scouting ?? {};
  const clients = Array.isArray(save.agency?.clients) ? save.agency.clients : [];
  if (clients.length > 0) return null;
  const missions = Array.isArray(scouting.activeMissions) ? scouting.activeMissions : [];
  const reports = Array.isArray(scouting.reports) ? scouting.reports : [];
  const hasMissionOrReport = missions.length > 0 || reports.length > 0;
  const hasReport = reports.length > 0;

  const card = node("section", "v2-onboarding");
  card.append(node("h2", "v2-onboarding-title", "ابدأ من هنا — 3 خطوات لأول عميل"));
  card.append(node("p", "v2-onboarding-step-detail",
    "أنت وكيل لا مدرب — لا تختار التشكيلة؛ دورك التفاوض والتمثيل."));
  const list = node("ol", "v2-onboarding-steps");

  const step = (done, number, title, description, buttons, extra = null) => {
    const item = node("li", "v2-onboarding-step" + (done ? " is-done" : ""));
    const mark = node("span", "v2-onboarding-mark", done ? "✓" : String(number));
    mark.setAttribute("aria-hidden", "true");
    const copy = node("div", "v2-onboarding-copy");
    copy.append(node("strong", "v2-onboarding-step-title", title), node("p", "v2-onboarding-step-detail", description));
    if (extra) copy.append(extra);
    const actions = node("div", "v2-onboarding-actions");
    buttons.forEach(([label, onClick]) => actions.append(actionButton(label, "v2-onboarding-cta", onClick)));
    item.append(mark, copy, actions);
    return item;
  };

  // تقدّم البعثة الجارية تحت الخطوة 1 — فاللاعب الجديد ينتظر التقرير
  // من هذه البطاقة بالذات.
  const firstProgress = missions.length > 0
    ? getMissionProgress(missions[0], save.world?.currentDate)
    : null;
  list.append(step(
    hasMissionOrReport,
    1,
    "ابعت أول كشاف",
    "بعثة محلية بإعدادات جاهزة — التقرير بيجهز بعد أسبوع.",
    [["ابعت أول كشاف", () => {
      if (typeof context.startFirstMission === "function") context.startFirstMission();
      else context.navigate("scouting");
    }]],
    firstProgress ? buildScoutProgressBar(firstProgress) : null
  ));
  list.append(step(
    hasReport,
    2,
    "قدّم أسبوع وافتح التقرير",
    "قدّم أسبوع من «النهاردة»، وبعدها افتح تقرير الكشاف.",
    [
      ["قدّم أسبوع", () => {
        if (typeof context.advanceWeek === "function") context.advanceWeek();
        else context.navigate("dashboard");
      }],
      ["افتح التقرير", () => context.navigate("scouting")]
    ]
  ));
  list.append(step(
    false,
    3,
    "قدّم عرض تمثيل",
    "اختار لاعب من التقرير وقدّم له عرض تمثيل.",
    [["قدّم عرض تمثيل", () => context.navigate("scouting")]]
  ));
  card.append(list);
  return card;
}
