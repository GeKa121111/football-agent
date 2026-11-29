// قوائم «عملائي أولًا» — تصنيف اللاعبين حسب علاقتهم بالوكالة.
//
// محمد (29 نوفمبر 2026، سكرين شوت موبايل): قوائم اللاعبين كانت تعرض
// كل اللاعبين ومش عارف يفرق المتعاقد معاهم من اللي مش متعاقد معاهم.
// القاعدة من هنا: القوائم الافتراضية تعرض بس عملاء الوكالة + لاعبي
// الكشاف، مع شارة «عميلك» على بطاقة أي لاعب متعاقد معاه، وفلاتر
// (عملائي / من الكشاف / الكل). نفس النمط موثّق في
// research/UI-STUDY-2026-11-29.md (النمط #2: Top Eleven + FA).
//
// دوال نقية بلا DOM حتى تُختبر في Node مباشرة.

// علاقات العرض في قوائم اللاعبين:
// - related: عملائي + لاعبو الكشاف (الافتراضي)
// - mine: عملائي فقط
// - scout: لاعبو الكشاف فقط
// - new: وصل حديثًا (تقرير كشاف خلال آخر 7 أيام داخل اللعبة)
// - all: الكل
export const PLAYER_RELATIONS = Object.freeze(["related", "mine", "scout", "new", "all"]);

export const PLAYER_RELATION_LABELS = Object.freeze({
  related: "عملائي والكشاف",
  mine: "عملائي",
  scout: "من الكشاف",
  new: "وصل حديثًا",
  all: "الكل"
});

function toIdSet(value) {
  if (value instanceof Set) return value;
  if (Array.isArray(value)) return new Set(value.filter((id) => typeof id === "string"));
  return new Set();
}

// عميل = في قائمة agency.clients أو بعقد تمثيل نشط — نفس تعريف
// getTalentPipelineRecords في app.js حتى لا ينحرف أي مكان عن الآخر.
export function getClientPlayerIds(save = {}) {
  const ids = new Set();
  const clients = save.agency?.clients ?? [];
  if (Array.isArray(clients)) {
    clients.forEach((id) => {
      if (typeof id === "string" && id.trim()) ids.add(id);
    });
  }
  const contracts = save.agency?.representation?.contracts ?? [];
  if (Array.isArray(contracts)) {
    contracts.forEach((contract) => {
      if (contract?.status === "active" && typeof contract.playerId === "string") {
        ids.add(contract.playerId);
      }
    });
  }
  return ids;
}

// لاعب كشاف = ظهر في تقرير كشاف (finding) أو في ملاحظة رصد
// (observation) — نفس مصدر «تقارير الكشافين» في سجل المواهب.
export function getScoutPlayerIds(save = {}) {
  const ids = new Set();
  const scouting = save.world?.scouting ?? {};
  const reports = Array.isArray(scouting.reports) ? scouting.reports : [];
  reports.forEach((report) => {
    const findings = Array.isArray(report?.findings) ? report.findings : [];
    findings.forEach((finding) => {
      if (typeof finding?.playerId === "string" && finding.playerId.trim()) {
        ids.add(finding.playerId);
      }
    });
  });
  const observations = Array.isArray(scouting.observations) ? scouting.observations : [];
  observations.forEach((observation) => {
    if (typeof observation?.playerId === "string" && observation.playerId.trim()) {
      ids.add(observation.playerId);
    }
  });
  return ids;
}

export function classifyPlayer(player, clientIds, scoutIds) {
  const clients = toIdSet(clientIds);
  const scouts = toIdSet(scoutIds);
  const id = player?.id;
  return {
    isClient: typeof id === "string" && clients.has(id),
    isScout: typeof id === "string" && scouts.has(id)
  };
}

// هل التاريخ داخل نافذة آخر N يومًا قبل التاريخ الحالي داخل اللعبة؟
// (لشارة «جديد» — النمط #11 في research/UI-STUDY-2026-11-29.md.)
export function isDateWithinWindow(date, currentDate, windowDays = 7) {
  if (typeof date !== "string" || typeof currentDate !== "string") return false;
  const window = Number.isSafeInteger(windowDays) && windowDays >= 0 ? windowDays : 7;
  const from = Date.parse(date + "T00:00:00.000Z");
  const to = Date.parse(currentDate + "T00:00:00.000Z");
  if (!Number.isFinite(from) || !Number.isFinite(to)) return false;
  const days = Math.round((to - from) / 86400000);
  return days >= 0 && days <= window;
}

// لاعبون «جدد»: ظهروا في تقرير كشاف اكتمل خلال آخر 7 أيام داخل
// اللعبة، أو في ملاحظة رصد خلال نفس النافذة.
export function getFreshScoutPlayerIds(save = {}, windowDays = 7) {
  const ids = new Set();
  const currentDate = save.world?.currentDate;
  if (typeof currentDate !== "string") return ids;
  const scouting = save.world?.scouting ?? {};
  const reports = Array.isArray(scouting.reports) ? scouting.reports : [];
  reports.forEach((report) => {
    if (!isDateWithinWindow(report?.completedDate, currentDate, windowDays)) return;
    const findings = Array.isArray(report?.findings) ? report.findings : [];
    findings.forEach((finding) => {
      if (typeof finding?.playerId === "string" && finding.playerId.trim()) {
        ids.add(finding.playerId);
      }
    });
  });
  const observations = Array.isArray(scouting.observations) ? scouting.observations : [];
  observations.forEach((observation) => {
    if (isDateWithinWindow(observation?.observedAt, currentDate, windowDays) &&
        typeof observation?.playerId === "string" && observation.playerId.trim()) {
      ids.add(observation.playerId);
    }
  });
  return ids;
}

export function filterPlayersByRelation(players = [], relation = "related", clientIds, scoutIds, freshIds) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean);
  const clients = toIdSet(clientIds);
  const scouts = toIdSet(scoutIds);
  const fresh = toIdSet(freshIds);
  if (relation === "mine") return list.filter((player) => clients.has(player.id));
  if (relation === "scout") return list.filter((player) => scouts.has(player.id));
  if (relation === "new") return list.filter((player) => fresh.has(player.id));
  if (relation === "all") return list;
  return list.filter((player) => clients.has(player.id) || scouts.has(player.id));
}

export function countPlayersByRelation(players = [], clientIds, scoutIds, freshIds) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean);
  const clients = toIdSet(clientIds);
  const scouts = toIdSet(scoutIds);
  const fresh = toIdSet(freshIds);
  let mine = 0;
  let scout = 0;
  let related = 0;
  let freshCount = 0;
  list.forEach((player) => {
    const isClient = clients.has(player.id);
    const isScout = scouts.has(player.id);
    if (isClient) mine += 1;
    if (isScout) scout += 1;
    if (isClient || isScout) related += 1;
    if (fresh.has(player.id)) freshCount += 1;
  });
  return { related, mine, scout, new: freshCount, all: list.length };
}
