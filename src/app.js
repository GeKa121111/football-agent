import {
  createInitialSave,
  readSave,
  writeSave,
  readWatchlist,
  writeWatchlist,
  startNewAgency
} from "./core/storage.js";
import { WORLD_DATABASE, getWorldPlayerProfiles, getWorldSummary } from "./data/world-database.js";
import { buildCompetitionGroups } from "./data/competition-rules.js";
import {
  getUpcomingFootballFixtures,
  getRecentFootballResults,
  getCompetitionStandings,
  getCompetitionSeasonHistory
} from "./engines/football-season.js";
import {
  TRAINING_FOCUSES,
  setPlayerTrainingPlan as setPlayerTrainingPlanInEngine,
  getPlayerDevelopmentRecord
} from "./engines/player-development.js";
import {
  SCOUTING_MISSION_TYPES,
  SCOUTING_SOURCES,
  getPlayerScoutingHistory,
  getScoutingCandidates,
  getScoutingSourceLabel,
  getScoutingDaysRemaining,
  getScoutingRoster,
  getScoutingRecruitmentOptions,
  getScoutingScoutFit,
  signScoutingContract as signScoutingContractInEngine,
  renewScoutingContract as renewScoutingContractInEngine,
  startScoutingMission
} from "./engines/scouting.js";
import { createPlayerPortrait } from "./ui/player-portrait.js";
import {
  getClientPlayerIds,
  getScoutPlayerIds,
  getFreshScoutPlayerIds,
  isDateWithinWindow,
  classifyPlayer,
  filterPlayersByRelation,
  countPlayersByRelation,
  PLAYER_RELATIONS,
  PLAYER_RELATION_LABELS
} from "./ui/client-lists.js";
import { getInternationalTournamentOverview } from "./engines/international-tournament-simulation.js";
import {
  getTalentProspect,
  getTalentProspectPerformanceSummary,
  upsertTalentProspect,
  recordTalentProspectContact,
  completeTalentProspectFollowUp,
  assignTalentProspectStaff,
  handoffTalentProspectToClientManagement,
  MAX_PROSPECTS_PER_SCOUT
} from "./engines/talent-pipeline.js";
import {
  createRepresentationOffer as createRepresentationOfferInEngine,
  evaluateRepresentationOffer as evaluateRepresentationOfferInEngine,
  acceptRepresentationCounterOffer as acceptRepresentationCounterOfferInEngine,
  submitRepresentationCounterOffer as submitRepresentationCounterOfferInEngine,
  createRepresentationRenewalOffer as createRepresentationRenewalOfferInEngine,
  rejectRepresentationOffer as rejectRepresentationOfferInEngine,
  terminateRepresentationContract as terminateRepresentationContractInEngine,
  getPlayerRepresentationProfile,
  getRepresentationContractExpiry,
  getRepresentationContractCommission,
  getRepresentationContractType,
  getRepresentationRelationshipLabel,
  getAgencyReputationScore,
  createRepresentationInteraction as createRepresentationInteractionInEngine,
  completeRepresentationMeeting as completeRepresentationMeetingInEngine
} from "./engines/representation.js";

import {
  createTransferOffer as createTransferOfferInEngine,
  evaluateTransferOffer as evaluateTransferOfferInEngine,
  submitTransferCounterOffer as submitTransferCounterOfferInEngine,
  acceptTransferCounterOffer as acceptTransferCounterOfferInEngine,
  rejectTransferOffer as rejectTransferOfferInEngine,
  completeTransfer as completeTransferInEngine,
  exerciseLoanOption as exerciseLoanOptionInEngine,
  recallLoan as recallLoanInEngine,
  advanceTransferState,
  getTransferWindow,
  getPlayerCurrentClubId
} from "./engines/transfers.js";
import {
  getClubRegistrationStatus,
  getClubTransferFinancials
} from "./engines/club-transfer-rules.js";
import {
  AGENCY_BRANCH_LOCATIONS,
  AGENCY_JOB_ROLES,
  closeAgencyBranch as closeAgencyBranchInEngine,
  dismissAgencyEmployee as dismissAgencyEmployeeInEngine,
  getAgencyManagementSummary,
  getAgencyClubInterestSummary,
  getAgencyStaffModifiers,
  getAgencySponsorshipOffers,
  getAgencyCompetitorSummary,
  getAgencyCreditOffers,
  getRivalClientIds,
  signAgencySponsorship as signAgencySponsorshipInEngine,
  takeAgencyCredit as takeAgencyCreditInEngine,
  hireAgencyEmployee as hireAgencyEmployeeInEngine,
  openAgencyBranch as openAgencyBranchInEngine
} from "./engines/agency-management.js";
import {
  getPlayerIncomeSummary
} from "./engines/player-income.js";
import { getAgencyFinancialSummary } from "./engines/agency-financial-ledger.js";
import { getPlayerMediaProfile } from "./engines/player-media.js";
import {
  completeCareerTask as completeTaskInEngine,
  markCareerMessageRead,
  filterCareerEvents,
  getCareerEventTypeLabel,
  getCareerEventPriorityLabel,
  getUpcomingCareerEvents,
  filterCareerTasks,
  filterCareerMessages
} from "./engines/career-calendar.js";
import {
  advanceCareerSimulationDay,
  advanceCareerSimulationDays
} from "./engines/career-simulation.js";

const WORLD_PLAYERS = getWorldPlayerProfiles();
const WORLD_COUNTS = getWorldSummary();

function getCurrentWorldPlayers(save) {
  const currentDate = save?.world?.currentDate;
  const transferState = save?.world?.transfers;
  const nationalTeamState = save?.world?.nationalTeams ?? {};
  const friendlyStatsById = new Map((nationalTeamState.playerStats ?? [])
    .map((record) => [record.playerId, record]));
  const tournamentStatsById = new Map();
  const addTournamentStat = (record, tournamentId, tournamentName, season) => {
    const entries = tournamentStatsById.get(record.playerId) ?? new Map();
    entries.set(tournamentId + "|" + season, { ...record, tournamentId, tournamentName, season });
    tournamentStatsById.set(record.playerId, entries);
  };
  for (const seasonRecord of nationalTeamState.tournamentSeasons ?? []) {
    for (const tournament of seasonRecord.tournaments ?? []) {
      for (const record of tournament.playerStats ?? []) {
        addTournamentStat(record, tournament.id, tournament.nameAr, tournament.season);
      }
    }
  }
  // Long-lived archives remain queryable after old season snapshots are pruned.
  for (const archive of nationalTeamState.tournamentArchives ?? []) {
    for (const record of archive.playerStats ?? []) {
      addTournamentStat(record, archive.tournamentId, archive.nameAr, archive.season);
    }
  }
  const developmentById = new Map(
    (save?.world?.football?.playerDevelopment?.players ?? [])
      .map((record) => [record.playerId, record])
  );
  const clubsById = new Map(WORLD_DATABASE.clubs.map((club) => [club.id, club]));
  const leaguesById = new Map(WORLD_DATABASE.leagues.map((league) => [league.id, league]));
  const latestPermanentMoveByPlayer = new Map();

  for (const move of transferState?.moves ?? []) {
    if (move.type !== "permanent" || move.effectiveDate > currentDate) continue;
    const previous = latestPermanentMoveByPlayer.get(move.playerId);
    const moveSequence = Number(move.id.split("-").at(-1));
    const previousSequence = previous ? Number(previous.id.split("-").at(-1)) : 0;
    if (!previous || move.effectiveDate > previous.effectiveDate ||
        (move.effectiveDate === previous.effectiveDate && moveSequence > previousSequence)) {
      latestPermanentMoveByPlayer.set(move.playerId, move);
    }
  }

  return WORLD_PLAYERS.map((player) => {
    const clubId = getPlayerCurrentClubId(
      player.id, player.clubId, transferState, currentDate
    );
    const club = clubId ? clubsById.get(clubId) : null;
    const league = club ? leaguesById.get(club.leagueId) : null;
    const latestPermanentMove = latestPermanentMoveByPlayer.get(player.id);
    const development = developmentById.get(player.id);
    const competitionStats = development?.competitionStats ?? [];
    const currentSeason = save?.world?.football?.season ?? development?.season ?? 1;
    const seasonRecords = competitionStats.filter((item) => item.season === currentSeason);
    const seasonPerformance = seasonRecords.reduce((total, item) => ({
      appearances: total.appearances + item.appearances,
      minutesPlayed: total.minutesPlayed + item.minutesPlayed,
      goals: total.goals + item.goals,
      assists: total.assists + item.assists,
      ratingTotal: total.ratingTotal + (item.averageMatchRating ?? 0) * item.appearances
    }), { appearances: 0, minutesPlayed: 0, goals: 0, assists: 0, ratingTotal: 0 });
    seasonPerformance.averageMatchRating = seasonPerformance.appearances > 0
      ? Math.round((seasonPerformance.ratingTotal / seasonPerformance.appearances) * 100) / 100
      : null;
    delete seasonPerformance.ratingTotal;
    const honors = (save?.world?.football?.archives ?? []).flatMap((archive) => {
      const awards = archive.awards ?? {};
      return ["topScorer", "topAssists", "bestPlayer"]
        .filter((awardType) => awards[awardType]?.playerId === player.id)
        .map((awardType) => ({
          competitionId: archive.competitionId,
          competitionName: archive.competitionName,
          season: archive.season,
          awardType,
          value: awards[awardType].value,
          completedDate: archive.completedDate ?? null
        }));
    }).slice(-10);
    const internationalTournamentHonors = (nationalTeamState.tournamentArchives ?? []).flatMap((archive) => {
      const awards = archive.awards ?? {};
      return ["topScorer", "topAssists", "bestPlayer"]
        .filter((awardType) => awards[awardType]?.playerId === player.id)
        .map((awardType) => ({
          tournamentId: archive.tournamentId,
          competitionName: archive.nameAr,
          season: archive.season,
          awardType,
          value: awards[awardType].value,
          completedDate: archive.completedDate ?? null
        }));
    }).slice(-10);
    return {
      ...player,
      rating: Math.round(development?.rating ?? player.rating),
      potential: Math.round(development?.potential ?? player.potential),
      age: development?.age ?? player.age,
      appearances: development?.appearances ?? 0,
      minutesPlayed: development?.minutesPlayed ?? 0,
      goals: development?.goals ?? 0,
      assists: development?.assists ?? 0,
      averageMatchRating: development?.averageMatchRating ?? null,
      competitionStats,
      seasonPerformance,
      currentSeason,
      honors,
      internationalTournamentHonors,
      internationalFriendlyStats: friendlyStatsById.get(player.id) ?? null,
      internationalTournamentStats: [...(tournamentStatsById.get(player.id)?.values() ?? [])]
        .sort((left, right) => right.season - left.season || String(left.tournamentName).localeCompare(String(right.tournamentName), "ar")),
      clubId: club?.id ?? null,
      club: club?.nameAr ?? "لاعب حر",
      clubShortName: club?.shortName ?? "حر",
      clubColor: club?.primaryColor ?? null,
      leagueId: league?.id ?? null,
      league: league?.nameAr ?? "بدون دوري",
      contractUntil: latestPermanentMove?.contractEndDate ?? player.contractUntil,
      status: club ? player.status : "لاعب حر"
    };
  });
}

import { NAV_ITEMS } from "./ui/layout/navigation.js";
import { createAppShell } from "./ui/layout/app-shell.js";
import { buildJourneyCard } from "./ui/journey-card.js";
import { node, actionButton } from "./ui/dom.js";
import { formatMoney, formatEuroMoney, formatHomeNumber, CURRENCY_NOTE } from "./ui/format.js";
import { attachDialogBehavior } from "./ui/dialog.js";
import { isWakilEnabled } from "./ui/wakil.js";
import {
  renderWakilToday,
  renderWakilMarket,
  renderWakilCalendar,
  renderWakilAgencyTabs,
  buildPlayerStorySection,
  openWakilNegotiation,
  applyTrainingPlan,
  migrateTransferRoomToSave,
  getPlayerCardDecision,
  getStarPlanRewards,
  buildWeeklyDigest,
  renderWeeklyDigestContent,
  buildAgentIdentityCard
} from "./ui/wakil-screens.js";
import {
  isFirstVisit,
  markViewVisited,
  buildContextHintCard
} from "./ui/contextual-help.js";
import { openNewAgencyDialog } from "./ui/new-agency.js";

let modalSequence = 0;

function playerArt(player, featured = false, fit = "slice") {
  return createPlayerPortrait(player, { featured, fit });
}

function clubCrest(player) {
  const clubId = typeof player.clubId === "string" ? player.clubId : "unknown-club";
  const clubColor = /^#[0-9a-f]{6}$/i.test(player.clubColor) ? player.clubColor : "#344d78";
  const accentColor = /^#[0-9a-f]{6}$/i.test(player.kitLight) ? player.kitLight : "#f2f0e9";
  const crest = node("span", "club-crest");
  crest.dataset.clubId = clubId;
  crest.dataset.clubColor = clubColor;
  crest.title = "رمز ألوان " + (player.club || "النادي") + " — تصميم داخل اللعبة وليس الشعار الرسمي";
  crest.setAttribute("role", "img");
  crest.setAttribute("aria-label", crest.title);
  crest.style.setProperty("--club-color", clubColor);
  crest.style.setProperty("--club-accent", accentColor);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "club-crest-svg");
  svg.setAttribute("viewBox", "0 0 32 36");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const add = (tag, attributes) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
    svg.append(element);
    return element;
  };
  add("path", {
    d: "M4 3 H28 V18 C28 25 22 31 16 34 C10 31 4 25 4 18 Z",
    fill: clubColor,
    stroke: accentColor,
    "stroke-width": 1.4,
    "stroke-linejoin": "round"
  });
  add("path", {
    d: "M7 7 H25 V14 H7 Z",
    fill: accentColor,
    opacity: 0.92
  });
  add("path", {
    d: "M9 18 L16 26 L23 18",
    fill: "none",
    stroke: accentColor,
    "stroke-width": 2.1,
    "stroke-linecap": "round",
    "stroke-linejoin": "round"
  });
  add("circle", {
    cx: 16, cy: 11, r: 2.1, fill: clubColor, stroke: clubColor, "stroke-width": 0.5
  });
  crest.append(svg);
  return crest;
}

function playerCard(player, onDetails, options = {}) {
  const card = node("article", "player-card" + (options.isClient ? " is-client" : ""));
  card.dataset.playerId = player.id;
  const visual = node("div", "player-card-visual");
  // البطاقات العريضة (364×180 على موبايل 390px): slice كان يقصّ قمة
  // الرأس والشعر — meet يظهر الوجه كاملًا، والخلفية المطابقة تملأ الجانبين.
  visual.append(playerArt(player, false, "meet"));

  const rating = node("div", "player-rating");
  rating.append(
    node("strong", "", player.rating),
    node("span", "", "OVR")
  );
  const position = node("span", "player-position-tag", player.position);
  const countryBadge = node("span", "player-nationality-tag", player.country);
  visual.append(rating, position, countryBadge);
  if (options.isClient) visual.append(node("span", "player-client-badge", "عميلك"));

  const info = node("div", "player-card-info");
  const nameHeading = node("h3", "player-name", player.name);
  // شارة «جديد» (النمط #11 — Top Eleven NEW): بجانب الاسم، لا فوق
  // الصورة — الزاوية العلوية مشغولة بشارة العميل والتقييم.
  if (options.isNew) nameHeading.append(node("span", "player-new-badge", "جديد"));
  info.append(
    node("p", "player-country", player.age + " سنة · " + (player.foot === "left" ? "قدم يسرى" : "قدم يمنى")),
    nameHeading
  );
  const clubLine = node("div", "player-club-line");
  clubLine.append(
    clubCrest(player),
    node("p", "player-club", player.club + " · " + player.league)
  );
  info.append(clubLine);

  const potential = node("div", "player-potential-row");
  potential.append(
    node("span", "", "الإمكانيات"),
    node("strong", "", String(player.potential) + " POT")
  );
  const potentialTrack = node("div", "player-potential-track");
  const potentialFill = node("span", "player-potential-fill");
  potentialFill.style.width = Math.max(0, Math.min(100, Number(player.potential) || 0)) + "%";
  potentialTrack.append(potentialFill);
  info.append(potential, potentialTrack);

  const stats = node("div", "player-card-stats");
  stats.append(
    statMini("القيمة السوقية", formatEuroMoney(player.value)),
    statMini("العمر", player.age),
    statMini("التقييم", player.rating)
  );
  info.append(stats);

  // بيانات القرار على البطاقة نفسها (النمط #3 — Top Eleven P1):
  // الثقة والولاء وخطر المغادرة وأيام العقد — للعملاء فقط، ومن غير
  // فتح الملف. الحالة تُنقل بنص + رمز معًا، لا باللون وحده.
  if (options.decision) {
    info.append(buildDecisionStrip(options.decision));
  }

  const footer = node("div", "player-card-footer");
  footer.append(
    node("span", "scout-status", player.status),
    actionButton("لمحة", "text-button player-peek-toggle", () => togglePeek(card, player, onDetails, options.peek)),
    actionButton("ملف اللاعب", "text-button", () => onDetails(player))
  );
  card.append(visual, info, footer);
  return card;
}

// شريط بيانات القرار للعميل: ثقة/ولاء + خطر مغادرة + عقد الوكيل.
function buildDecisionStrip(decision) {
  const strip = node("div", "player-decision-strip");
  strip.append(node("p", "player-decision-trust",
    "الثقة " + decision.trust + "/100 · " + decision.trustLabel +
    " · ولاء " + decision.loyalty + "/5 · " + decision.loyaltyLabel));
  const riskTone = decision.departureRisk === "عالي" ? "high"
    : decision.departureRisk === "متوسط" ? "medium" : "low";
  const riskIcon = decision.departureRisk === "عالي" ? "⚠ "
    : decision.departureRisk === "متوسط" ? "◐ " : "✓ ";
  strip.append(node("p", "player-decision-risk tone-" + riskTone,
    riskIcon + "خطر مغادرة: " + decision.departureRisk));
  if (decision.hasContract && decision.daysToExpiry !== null && decision.daysToExpiry !== undefined) {
    const days = decision.daysToExpiry;
    strip.append(node("p", "player-decision-contract" + (days <= 30 ? " is-urgent" : ""),
      days <= 0
        ? "⚠ عقد الوكيل انتهى — جدّده فورًا"
        : days <= 30
          ? "⚠ عقد الوكيل ينتهي خلال " + days + " يوم"
          : "عقد الوكيل ينتهي خلال " + days + " يوم"));
  } else if (decision.hasContract === false) {
    strip.append(node("p", "player-decision-contract", "بلا عقد تمثيل نشط"));
  }
  if (decision.commissionRate > 0 && decision.contractTypeLabel) {
    strip.append(node("p", "player-decision-commission",
      "عمولة " + decision.commissionRate + "% · " + decision.contractTypeLabel));
  }
  return strip;
}

// «لمحة» (النمط #9 — Top Eleven P5): توسّع مضمّن في البطاقة نفسها
// بأهم فعلين، بدل Modal فوق Modal. يُبنى عند أول ضغطة فقط.
function togglePeek(card, player, onDetails, peek) {
  const toggle = card.querySelector(".player-peek-toggle");
  const existing = card.querySelector(".player-peek");
  if (existing) {
    const willShow = existing.hidden;
    existing.hidden = !willShow;
    toggle?.setAttribute("aria-expanded", String(willShow));
    toggle.textContent = willShow ? "إخفاء اللمحة" : "لمحة";
    return;
  }
  const panel = node("div", "player-peek");
  panel.hidden = false;
  const goals = peek?.goals ?? [];
  const done = goals.filter((goal) => goal.done).length;
  panel.append(node("strong", "player-peek-title",
    "خطة النجم: " + done + " من " + goals.length + " أهداف مكتملة"));
  goals.forEach((goal) => {
    panel.append(node("p", "player-peek-goal",
      (goal.done ? "✓ " : "○ ") + goal.title + " — " + goal.current + "/" + goal.target + " " + goal.unit));
  });
  if (typeof peek?.appearances === "number") {
    panel.append(node("p", "player-peek-appearances", "مشاركات الموسم: " + peek.appearances));
  }
  const actions = node("div", "player-peek-actions");
  actions.append(actionButton("افتح الملف", "button-outline", () => onDetails(player)));
  if (peek?.onDossier) {
    actions.append(actionButton("شوف عقد التمثيل", "button-outline", () => peek.onDossier()));
  } else if (peek?.onScout) {
    actions.append(actionButton("ابعت كشاف", "button-outline", () => peek.onScout()));
  }
  panel.append(actions);
  card.append(panel);
  toggle?.setAttribute("aria-expanded", "true");
  toggle.textContent = "إخفاء اللمحة";
}

// بيانات اللمحة للاعب: أهداف Star Plan + مشاركات الموسم + الفعلان
// السياقيان (عقد التمثيل للعميل، الكشاف لغير العميل).
function buildPlayerPeekData(context, player, decision) {
  return {
    goals: getStarPlanRewards(player),
    appearances: Number(player.seasonPerformance?.appearances) || 0,
    onDossier: decision?.contractId
      ? () => context.openRepresentationClientDossier(decision.contractId)
      : null,
    onScout: () => context.navigate("scouting")
  };
}

function statMini(label, value) {
  const wrapper = node("div", "mini-stat");
  wrapper.append(node("span", "", label), node("strong", "", value));
  return wrapper;
}

function sectionHeading(title, subtitle, actionLabel, callback) {
  const heading = node("div", "section-heading");
  const copy = node("div", "");
  copy.append(node("h2", "", title), node("p", "", subtitle));
  heading.append(copy);
  if (actionLabel && callback) {
    heading.append(actionButton(actionLabel, "text-button", callback));
  }
  return heading;
}

function metricCard(label, value, footnote, icon, tone = "purple") {
  const card = node("article", "metric-card metric-" + tone);
  const top = node("div", "metric-top");
  top.append(node("span", "metric-icon", icon), node("span", "metric-label", label));
  card.append(top, node("strong", "metric-value", value), node("span", "metric-footnote", footnote));
  return card;
}

function formatHomeDate(value) {
  const date = new Date(value + "T12:00:00");
  return new Intl.DateTimeFormat("ar-EG", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}

function shiftCalendarDate(value, days) {
  const date = new Date(value + "T12:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}


function formatSeasonLabel(value) {
  const date = new Date(value + "T12:00:00Z");
  if (!Number.isFinite(date.getTime())) return "2026 / 2027";
  const startYear = date.getUTCMonth() >= 6
    ? date.getUTCFullYear()
    : date.getUTCFullYear() - 1;
  return startYear + " / " + (startYear + 1);
}

function homeTile(context, icon, title, subtitle, tone, destination) {
  const tile = actionButton("", "home-tile tile-" + tone, () => {
    if (destination) {
      context.navigate(destination);
      return;
    }
    context.openModal(title, [
      node("p", "modal-copy", "قسم " + title + " جزء من عالم الوكالة، وسيُضاف ضمن مراحل التطوير القادمة."),
      node("p", "modal-note", "الأقسام المتاحة حاليًا: اللاعبون، الكشافون، سوق الانتقالات، والوكالة.")
    ], "تمام");
  }, title);
  tile.append(
    node("span", "home-tile-icon", icon),
    node("strong", "home-tile-title", title),
    node("span", "home-tile-subtitle", subtitle)
  );
  return tile;
}


// بطاقة «مهامك» الصغيرة في «النهاردة» (v2 — DESIGN.md): تحل محل قسم
// عمليات المسيرة القديم الكامل. 3 مهام كحد أقصى، وزر إنجاز لكل مهمة
// عبر context.completeTask. البريد لا يظهر هنا إطلاقًا — يُفتح بزر
// «البريد» في شاشة «اليوم» (context.openInbox). سجل الأحداث يبقى
// متاحًا من زر «السجل» الصغير في رأس البطاقة.
// قسم «ابدأ وكالة جديدة» في أسفل شاشة «النهاردة» — مشترك بين واجهة
// وكيل (renderWakilToday) والواجهة القديمة (renderDashboard).
function buildNewAgencySection(context) {
  const section = node("section", "dashboard-new-agency");
  section.append(
    node("p", "", "عايز تبدأ من الأول؟ بدء وكالة جديدة يمسح الحفظ الحالي نهائيًا — بعد تأكيد صريح، ومع فرصة لتنزيل نسخة احتياطية أولًا."),
    actionButton("ابدأ وكالة جديدة", "new-agency-button", context.openNewAgency)
  );
  return section;
}

function renderTodayTasksCard(context) {
  const card = node("section", "surface-card today-tasks-card");
  const tasks = (context.save.world.tasks ?? [])
    .filter((task) => task.status === "open" || task.status === "overdue")
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "overdue" ? -1 : 1;
      return String(a.dueDate ?? "").localeCompare(String(b.dueDate ?? ""));
    });
  const heading = node("div", "career-operations-heading");
  heading.append(
    node("h2", "", "مهامك"),
    node("span", "career-count", formatHomeNumber(tasks.length) + " معلقة"),
    actionButton("السجل", "career-history-button", context.openEventHistory),
    actionButton("سجل المهام", "career-history-button", context.openTaskHistory)
  );
  card.append(heading);

  if (tasks.length === 0) {
    card.append(node("p", "today-tasks-empty", "مفيش مهام معلقة حاليًا."));
    return card;
  }
  const list = node("div", "career-task-list");
  tasks.slice(0, 3).forEach((task) => {
    const row = node("article", task.status === "overdue" ? "career-task-row is-overdue" : "career-task-row");
    const copy = node("div", "career-activity-copy");
    copy.append(
      node("strong", "", task.title),
      node("span", "", task.description),
      node("small", "", task.status === "overdue" ? "متأخرة منذ: " + formatHomeDate(task.overdueDate) : "موعد التسليم: " + formatHomeDate(task.dueDate))
    );
    row.append(copy, actionButton("إنجاز", "task-complete-button", () => context.completeTask(task.id)));
    list.append(row);
  });
  card.append(list);
  return card;
}

function renderDashboard(context) {
  const page = node("div", "page-content home-dashboard rebuild-dashboard");
  const agency = context.save.agency;
  const career = context.save.career;
  const clients = agency.clients.length;
  const reputation = getAgencyReputationScore(agency.representation ?? {});
  const balance = formatMoney(agency.balance);
  const unreadMessages = context.save.world.inbox.filter((message) => !message.read).length;

  const intro = node("section", "dashboard-intro");
  const introCopy = node("div", "dashboard-intro-copy");
  introCopy.append(
    node("span", "dashboard-eyebrow", "FOOTBALL AGENT · CAREER MODE"),
    node("h1", "dashboard-heading", "إدارة وكالتك تبدأ من هنا"),
    node("p", "dashboard-subtitle", "تابع عملاءك، اكتشف فرصًا جديدة، واتخذ قراراتك اليومية من مركز واحد.")
  );
  const introActions = node("div", "dashboard-intro-actions");
  introActions.append(
    actionButton("ابدأ يوم جديد", "day-advance-button", context.advanceDay),
    actionButton("تقدم أسبوعًا", "week-advance-button", context.advanceWeek)
  );
  intro.append(introCopy, introActions);

  const overview = node("section", "dashboard-overview");
  const agencyCard = node("article", "dashboard-agency-card");
  const agencyTop = node("div", "dashboard-agency-top");
  const monogram = node("span", "dashboard-agency-monogram", "FA");
  const identity = node("div", "dashboard-agency-identity");
  identity.append(
    node("small", "", "ملف الوكالة · المستوى 1"),
    node("strong", "agent-name", agency.name)
  );
  agencyTop.append(monogram, identity, node("span", "dashboard-agency-status", "وكالتك نشطة"));

  const agencyStats = node("div", "dashboard-agency-stats");
  [
    ["الرصيد المتاح", balance],
    ["العملاء", formatHomeNumber(clients)],
    ["الرسائل الجديدة", formatHomeNumber(unreadMessages)]
  ].forEach(([label, value]) => {
    const stat = node("div", "dashboard-stat");
    stat.append(node("span", "", label), node("strong", "", value));
    agencyStats.append(stat);
  });
  const reputationHead = node("div", "dashboard-reputation");
  reputationHead.append(node("span", "", "سمعة الوكالة"), node("strong", "", formatHomeNumber(reputation) + " / 100"));
  const reputationTrack = node("div", "dashboard-reputation-track");
  const reputationFill = node("span", "dashboard-reputation-fill");
  reputationFill.style.width = reputation + "%";
  reputationTrack.append(reputationFill);
  agencyCard.append(agencyTop, agencyStats, reputationHead, reputationTrack);

  const dayCard = node("article", "dashboard-day-card");
  const dayHead = node("div", "dashboard-day-head");
  dayHead.append(
    node("span", "", formatHomeDate(context.save.world.currentDate)),
    node("strong", "", "الموسم " + formatHomeNumber(career.season))
  );
  const dayMetrics = node("div", "dashboard-day-metrics");
  [
    ["اليوم", formatHomeNumber(career.day)],
    ["الأسبوع", formatHomeNumber(career.week)],
    ["الوارد", formatHomeNumber(unreadMessages)]
  ].forEach(([label, value]) => {
    const metric = node("div", "dashboard-day-metric");
    metric.append(node("small", "", label), node("strong", "", value));
    dayMetrics.append(metric);
  });
  dayCard.append(
    dayHead,
    dayMetrics,
    node("p", "dashboard-day-note", "تقدم الزمن يعالج الأحداث والمواعيد والمهام بالتتابع، ويحفظ التغييرات في مسيرتك.")
  );
  overview.append(agencyCard, dayCard);

  // بطاقة الرحلة المشتركة — مصدر واحد في src/ui/journey-card.js.
  const journey = buildJourneyCard(context);

  const quickSection = node("section", "dashboard-section");
  const quickHeading = node("div", "dashboard-section-head");
  quickHeading.append(
    node("div", ""),
    node("span", "", "")
  );
  quickHeading.children[0].append(
    node("h2", "", "اختصارات العمل"),
    node("p", "", "انتقل مباشرة إلى الأنظمة المتاحة حاليًا.")
  );
  const quickActions = node("div", "dashboard-quick-actions");
  [
    ["◉", "قاعدة اللاعبين", "استعرض ملفات المواهب", "players"],
    ["⌕", "عمليات الكشافين", "ابدأ بعثة أو راجع تقريرًا", "scouting"],
    ["▦", "إدارة العملاء", "العقود والعلاقات الحالية", "agency"]
  ].forEach(([icon, title, description, destination]) => {
    const button = actionButton("", "dashboard-quick-action", () => context.navigate(destination));
    const copy = node("span", "dashboard-quick-copy");
    copy.append(node("strong", "", title), node("small", "", description));
    button.append(node("span", "dashboard-quick-icon", icon), copy);
    quickActions.append(button);
  });
  quickSection.append(quickHeading, quickActions);

  const prospectSection = node("section", "dashboard-section");
  const prospectHeading = node("div", "dashboard-section-head");
  const prospectHeadingCopy = node("div", "");
  prospectHeadingCopy.append(
    node("h2", "", "مواهب من عالم اللعبة"),
    node("p", "", "عينة من قاعدة اللاعبين الخيالية — افتح الملف لمعرفة التفاصيل.")
  );
  prospectHeading.append(
    prospectHeadingCopy,
    actionButton("عرض قاعدة اللاعبين", "text-button", () => context.navigate("players"))
  );
  const prospects = node("div", "dashboard-prospects");
  const featuredPlayers = [...context.players]
    .sort((a, b) => (Number(b.potential) || 0) - (Number(a.potential) || 0))
    .slice(0, 3);
  featuredPlayers.forEach((player) => {
    const card = node("article", "dashboard-prospect");
    const art = node("div", "dashboard-prospect-art");
    art.append(playerArt(player));
    const copy = node("div", "dashboard-prospect-copy");
    copy.append(
      node("small", "", player.position + " · " + player.age + " سنة"),
      node("strong", "", player.name),
      node("span", "", "الإمكانيات " + player.potential + " · التقييم " + player.rating),
      actionButton("فتح الملف", "", () => context.openPlayer(player))
    );
    card.append(art, copy);
    prospects.append(card);
  });
  prospectSection.append(prospectHeading, prospects);

  const newAgencySection = buildNewAgencySection(context);

  page.append(
    intro,
    overview,
    journey,
    quickSection,
    prospectSection,
    renderTodayTasksCard(context),
    newAgencySection
  );
  return page;
}

function activityRow(icon, title, detail, time, tone) {
  const row = node("div", "activity-row");
  row.append(
    node("span", "activity-icon tone-" + tone, icon),
    node("div", "activity-copy"),
    node("span", "activity-time", time)
  );
  row.children[1].append(node("strong", "", title), node("span", "", detail));
  return row;
}

function emptyResults(title, description, actionLabel, callback) {
  const empty = node("section", "empty-results");
  empty.setAttribute("role", "status");
  empty.append(
    node("span", "empty-results-icon", "⌕"),
    node("h2", "", title),
    node("p", "", description)
  );
  if (actionLabel && callback) {
    empty.append(actionButton(actionLabel, "button-outline empty-results-action", callback));
  }
  return empty;
}

function renderPlayers(context) {
  const availablePlayers = context.players ?? WORLD_PLAYERS;
  const clientIds = getClientPlayerIds(context.save ?? {});
  const scoutIds = getScoutPlayerIds(context.save ?? {});
  const freshIds = getFreshScoutPlayerIds(context.save ?? {});
  const relationCounts = countPlayersByRelation(availablePlayers, clientIds, scoutIds, freshIds);
  // الافتراضي «عملائي والكشاف»، لكن لو لسه مفيش عملاء ولا لاعبي كشاف
  // (حفظ جديد) نعرض الكل — من غير ده قاعدة اللاعبين تبقى فاضية تمامًا
  // في أول لعبة. تبويب «عملائي والكشاف» يفضل متاحًا ويعرض حالته الفاضية
  // الموجّهة عند الضغط عليه.
  const defaultRelation = () => (relationCounts.related > 0 ? "related" : "all");
  let relation = defaultRelation();
  const page = node("div", "page-content rebuild-screen players-screen");
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "إدارة المواهب"),
    node("h1", "page-title rebuild-page-title", "قاعدة اللاعبين"),
    node("p", "page-subtitle rebuild-page-subtitle", "ابحث وقارن، وافتح ملف اللاعب قبل قرار المتابعة أو التمثيل.")
  );
  const playersHint = context.firstVisitHint ? context.firstVisitHint("players") : null;
  if (playersHint) page.append(playersHint);

  // تبويبات العلاقة («عملائي أولًا»): الافتراضي عملائي + لاعبو الكشاف
  // بس، عشان محمد يشوف على طول مين المتعاقد معاهم ومين جاي من الكشاف.
  const relationTabs = node("div", "player-relation-tabs");
  relationTabs.setAttribute("role", "group");
  relationTabs.setAttribute("aria-label", "تصفية اللاعبين حسب علاقتهم بالوكالة");
  const relationButtons = {};
  const applyRelation = (value) => {
    relation = value;
    Object.entries(relationButtons).forEach(([key, button]) => {
      const active = key === value;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    refresh();
  };
  PLAYER_RELATIONS.forEach((value) => {
    const button = actionButton(
      PLAYER_RELATION_LABELS[value] + " (" + relationCounts[value] + ")",
      "player-relation-tab" + (value === relation ? " is-active" : ""),
      () => applyRelation(value)
    );
    button.setAttribute("aria-pressed", String(value === relation));
    relationButtons[value] = button;
    relationTabs.append(button);
  });

  const toolbar = node("div", "player-library-toolbar");
  const search = node("input", "search-input");
  search.type = "search";
  search.placeholder = "ابحث بالاسم أو النادي أو المركز أو البلد...";
  search.setAttribute("aria-label", "البحث عن لاعب");

  const role = node("select", "filter-select");
  role.setAttribute("aria-label", "تصفية حسب مركز اللاعب");
  [
    ["all", "كل المراكز"],
    ["هجوم", "الهجوم"],
    ["وسط", "الوسط"],
    ["دفاع", "الدفاع"],
    ["حراسة", "حراسة المرمى"]
  ].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    role.append(option);
  });

  const country = node("select", "filter-select");
  country.setAttribute("aria-label", "تصفية حسب الجنسية");
  const allCountries = node("option", "", "كل الجنسيات");
  allCountries.value = "all";
  country.append(allCountries);
  [...new Map(availablePlayers.map((player) => [player.country, player.country])).keys()]
    .sort((a, b) => a.localeCompare(b, "ar"))
    .forEach((name) => {
      const option = node("option", "", name);
      option.value = name;
      country.append(option);
    });

  const league = node("select", "filter-select");
  league.setAttribute("aria-label", "تصفية حسب الدوري");
  const allLeagues = node("option", "", "كل الدوريات");
  allLeagues.value = "all";
  league.append(allLeagues);
  [...new Map(availablePlayers.map((player) => [player.leagueId, player.league])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "ar"))
    .forEach(([id, name]) => {
      const option = node("option", "", name);
      option.value = id;
      league.append(option);
    });

  const sort = node("select", "filter-select");
  sort.setAttribute("aria-label", "ترتيب اللاعبين");
  [
    ["potential", "الأعلى إمكانيات"],
    ["rating", "الأعلى تقييمًا"],
    ["youngest", "الأصغر سنًا"],
    ["value", "الأعلى قيمة سوقية"]
  ].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    sort.append(option);
  });
  const count = node("span", "result-count player-library-count", "");
  count.setAttribute("aria-live", "polite");
  toolbar.append(search, role, country, league, sort, count);

  const grid = node("div", "players-grid players-grid-large");
  const refresh = () => {
    const query = search.value.trim().toLocaleLowerCase("ar");
    const selectedRole = role.value;
    const selectedCountry = country.value;
    const selectedLeague = league.value;
    const relatedPlayers = filterPlayersByRelation(availablePlayers, relation, clientIds, scoutIds, freshIds);
    const filtered = relatedPlayers.filter((player) => {
      const matchesText = [player.name, player.club, player.position, player.country, player.league]
        .some((value) => String(value ?? "").toLocaleLowerCase("ar").includes(query));
      const matchesRole = selectedRole === "all" || player.role === selectedRole;
      const matchesCountry = selectedCountry === "all" || player.country === selectedCountry;
      const matchesLeague = selectedLeague === "all" || player.leagueId === selectedLeague;
      return matchesText && matchesRole && matchesCountry && matchesLeague;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sort.value === "rating") return b.rating - a.rating || b.potential - a.potential;
      if (sort.value === "youngest") return a.age - b.age || b.potential - a.potential;
      if (sort.value === "value") return b.marketValueEur - a.marketValueEur || b.rating - a.rating;
      return b.potential - a.potential || b.rating - a.rating;
    });
    count.textContent = formatHomeNumber(sorted.length) + " من " + formatHomeNumber(relatedPlayers.length) + " لاعب";
    if (sorted.length === 0) {
      if (relatedPlayers.length === 0 && relation !== "all") {
        const emptyCopy = {
          related: ["لسه مفيش عملاء ولا لاعبي كشاف", "وقّع أول عميل من السوق أو ابعت كشاف يكتشف مواهب."],
          mine: ["لسه مفيش عملاء", "لما توقّع عقد تمثيل مع لاعب هيظهر هنا."],
          scout: ["لسه مفيش لاعبي كشاف", "ابعت بعثة كشف من شاشة «ابعت كشاف» وهتظهر نتائجها هنا."],
          new: ["لسه مفيش لاعبين جدد", "المواهب الجديدة من تقارير الكشاف بتظهر هنا لمدة أسبوع من وصول التقرير."]
        }[relation];
        grid.replaceChildren(emptyResults(
          emptyCopy[0],
          emptyCopy[1],
          relation === "scout" ? "روح للكشاف" : "عرض كل اللاعبين",
          () => {
            if (relation === "scout") context.navigate("scouting");
            else applyRelation("all");
          }
        ));
        return;
      }
      grid.replaceChildren(emptyResults(
        "مفيش لاعبين مطابقين للبحث",
        "جرّب تغيير المركز أو الجنسية أو كلمات البحث.",
        "مسح البحث",
        () => {
          search.value = "";
          role.value = "all";
          country.value = "all";
          league.value = "all";
          sort.value = "potential";
          applyRelation(defaultRelation());
          search.focus();
        }
      ));
      return;
    }
    grid.replaceChildren(...sorted.map((player) => {
      const { isClient } = classifyPlayer(player, clientIds, scoutIds);
      const decision = isClient ? getPlayerCardDecision(context.save, player) : null;
      return playerCard(player, context.openPlayer, {
        isClient,
        isNew: freshIds.has(player.id),
        decision,
        peek: buildPlayerPeekData(context, player, decision)
      });
    }));
  };

  search.addEventListener("input", refresh);
  role.addEventListener("change", refresh);
  country.addEventListener("change", refresh);
  league.addEventListener("change", refresh);
  sort.addEventListener("change", refresh);
  refresh();
  page.append(relationTabs, toolbar, grid);
  return page;
}

function renderInternationalTournamentPanel(context) {
  const state = context.save.world.nationalTeams ?? {};
  const overview = getInternationalTournamentOverview(state, context.save.world.currentDate);
  const section = node("section", "surface-card football-panel international-tournament-panel");
  const heading = node("div", "football-panel-heading");
  heading.append(
    node("h2", "", "المنتخبات والبطولات الدولية"),
    node("span", "representation-count", "الموسم " + formatHomeNumber(context.save.career.season))
  );
  section.append(heading);

  const activeTournaments = overview.tournaments.filter((tournament) => tournament.status !== "completed");
  const summary = node("div", "international-summary-grid");
  [
    ["بطولات نشطة", activeTournaments.length],
    ["مواعيد قادمة", overview.upcomingFixtures.length],
    ["أبطال محفوظون", overview.champions.length]
  ].forEach(([label, value]) => {
    const card = node("article", "international-summary-card");
    card.append(node("small", "", label), node("strong", "", formatHomeNumber(value)));
    summary.append(card);
  });
  section.append(summary);

  const tournamentByTeam = new Map();
  overview.tournaments.forEach((tournament) => {
    tournament.teams.forEach((team) => tournamentByTeam.set(team.id, team.nameAr));
  });
  const tournamentStageLabel = (stage) => ({
    groups: "دور المجموعات",
    "semi-final": "نصف النهائي",
    final: "النهائي",
    completed: "اكتملت البطولة"
  })[stage] ?? "لم تبدأ";

  const tournamentList = node("div", "international-tournament-list");
  if (overview.tournaments.length === 0) {
    tournamentList.append(node("p", "representation-empty",
      "مفيش بطولة دولية مجدولة حاليًا. البطولات القارية تُقام كل موسمين، وكأس العالم كل أربعة مواسم داخل محاكاة اللعبة."));
  } else {
    overview.tournaments.forEach((tournament) => {
      const card = node("article", "international-tournament-card");
      const top = node("div", "international-tournament-top");
      top.append(
        node("small", "", (tournament.type === "world" ? "بطولة عالمية" : "بطولة قارية") +
          " · الموسم " + formatHomeNumber(tournament.season)),
        node("span", tournament.status === "completed" ? "international-status is-complete" : "international-status",
          tournamentStageLabel(tournament.stage))
      );
      card.append(top, node("h3", "", tournament.nameAr));
      const played = tournament.fixtures.filter((fixture) => fixture.status === "played").length;
      card.append(node("p", "modal-note",
        tournament.teams.length + " منتخبات · " + played + " من " + tournament.fixtures.length + " مباراة في الجدول"));
      if (tournament.championTeamId) {
        const champion = tournament.teams.find((team) => team.id === tournament.championTeamId);
        card.append(node("p", "international-champion",
          "البطل: " + (champion?.nameAr ?? tournament.championTeamId)));
      }
      if (tournament.standings.length > 0) {
        tournament.standings.forEach((group) => {
          const groupBlock = node("div", "international-group-block");
          groupBlock.append(node("strong", "", group.nameAr));
          if (!group.standings) {
            groupBlock.append(node("small", "modal-note", "الترتيب هيظهر بعد اكتمال مباريات المجموعة."));
          } else {
            const table = node("div", "international-standings-table");
            const headerRow = node("div", "international-standings-row is-header");
            ["#", "المنتخب", "لعب", "فارق", "نقاط"].forEach((label) =>
              headerRow.append(node("span", "", label))
            );
            table.append(headerRow);
            group.standings.forEach((row, index) => {
              const line = node("div", "international-standings-row");
              [
                index + 1,
                tournamentByTeam.get(row.teamId) ?? row.teamId,
                row.played,
                row.goalDifference,
                row.points
              ].forEach((value, cellIndex) => {
                line.append(node("span", cellIndex === 1 ? "international-team-name" : "",
                  cellIndex === 1 ? String(value) : formatHomeNumber(value)));
              });
              table.append(line);
            });
            groupBlock.append(table);
          }
          card.append(groupBlock);
        });
      }
      tournamentList.append(card);
    });
  }
  section.append(tournamentList);

  const upcomingPanel = node("div", "international-fixture-panel");
  upcomingPanel.append(node("h3", "", "المواعيد الدولية القادمة"));
  if (overview.upcomingFixtures.length === 0) {
    upcomingPanel.append(node("p", "representation-empty", "لا توجد مباريات دولية قادمة في الجدول الحالي."));
  } else {
    const list = node("div", "international-fixture-list");
    overview.upcomingFixtures.slice(0, 8).forEach((fixture) => {
      const row = node("article", "international-fixture-row");
      row.append(
        node("small", "", fixture.tournamentName + " · " + formatHomeDate(fixture.date)),
        node("strong", "", (tournamentByTeam.get(fixture.homeTeamId) ?? fixture.homeTeamId) +
          "  —  " + (tournamentByTeam.get(fixture.awayTeamId) ?? fixture.awayTeamId)),
        node("span", "", tournamentStageLabel(fixture.stage))
      );
      list.append(row);
    });
    upcomingPanel.append(list);
  }
  section.append(upcomingPanel);

  const recentPanel = node("div", "international-fixture-panel");
  recentPanel.append(node("h3", "", "آخر نتائج المنتخبات"));
  if (overview.recentResults.length === 0) {
    recentPanel.append(node("p", "representation-empty", "نتائج أولى البطولات هتظهر هنا بعد تقدم المسيرة."));
  } else {
    const list = node("div", "international-fixture-list");
    overview.recentResults.slice(0, 6).forEach((result) => {
      const row = node("article", "international-fixture-row");
      const shootout = result.penaltyShootout
        ? " · ترجيح " + result.penaltyShootout.home + "-" + result.penaltyShootout.away
        : "";
      row.append(
        node("small", "", result.tournamentName + " · " + formatHomeDate(result.date)),
        node("strong", "", result.home.name + "  " + result.homeGoals + " - " + result.awayGoals + "  " + result.away.name + shootout),
        node("span", "", result.decision === "penalties" ? "حُسمت بركلات الترجيح" :
          result.homeGoals === result.awayGoals ? "تعادل" : "انتهت المباراة")
      );
      list.append(row);
    });
    recentPanel.append(list);
  }
  section.append(recentPanel);

  const archivePanel = node("div", "international-fixture-panel international-archive-panel");
  archivePanel.append(node("h3", "", "أرشيف البطولات والجوائز"));
  if (overview.archives.length === 0) {
    archivePanel.append(node("p", "representation-empty",
      "الأبطال والجوائز الدولية هتتحفظ هنا بعد اكتمال أول بطولة."));
  } else {
    const archiveList = node("div", "international-tournament-list");
    overview.archives.slice(0, 12).forEach((archive) => {
      const card = node("article", "international-tournament-card international-archive-card");
      card.append(
        node("small", "", "الموسم " + formatHomeNumber(archive.season) + " · " + formatHomeDate(archive.completedDate)),
        node("h3", "", archive.nameAr),
        node("p", "international-champion", "البطل: " + archive.championName)
      );
      const awards = node("div", "international-award-list");
      [
        ["الهداف", archive.awards.topScorer, "هدف"],
        ["الأكثر صناعة", archive.awards.topAssists, "صناعة"],
        ["أفضل لاعب", archive.awards.bestPlayer, "تقييم"]
      ].forEach(([label, award, unit]) => {
        if (!award) return;
        const row = node("div", "international-award-row");
        row.append(
          node("span", "", label),
          node("strong", "", award.playerName),
          node("small", "", label === "أفضل لاعب"
            ? formatHomeNumber(award.value) + " / 10"
            : formatHomeNumber(award.value) + " " + unit)
        );
        awards.append(row);
      });
      card.append(awards);
      archiveList.append(card);
    });
    archivePanel.append(archiveList);
  }
  section.append(archivePanel);
  return section;
}

function renderFootball(context) {
  const page = node("div", "page-content rebuild-screen football-screen");
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "محاكاة الموسم"),
    node("h1", "page-title rebuild-page-title", "المباريات وتطور اللاعبين"),
    node("p", "page-subtitle rebuild-page-subtitle", "تابع جدول المسابقات ونتائج المباريات، واضبط خطة تدريب لاعبي قاعدة العالم.")
  );
  const footballHint = context.firstVisitHint ? context.firstVisitHint("football") : null;
  if (footballHint) page.append(footballHint);

  const football = context.save.world.football;
  const clubById = new Map(WORLD_DATABASE.clubs.map((club) => [club.id, club]));
  const fixtures = getUpcomingFootballFixtures(football, context.save.world.currentDate, 12);
  const results = getRecentFootballResults(football, 8);
  const developmentPlayers = football.playerDevelopment.players;

  const schedulePanel = node("section", "surface-card football-panel");
  const scheduleHeading = node("div", "football-panel-heading");
  scheduleHeading.append(
    node("h2", "", "المواعيد القادمة"),
    node("span", "representation-count", formatHomeNumber(fixtures.length) + " مباراة ظاهرة")
  );
  schedulePanel.append(scheduleHeading);
  if (fixtures.length === 0) {
    schedulePanel.append(node("p", "representation-empty", "لا توجد مباريات قادمة في الجدول الحالي."));
  } else {
    const fixtureList = node("div", "football-fixture-grid");
    fixtures.forEach((fixture) => {
      const home = clubById.get(fixture.homeClubId);
      const away = clubById.get(fixture.awayClubId);
      const card = node("article", "football-fixture-card");
      const top = node("div", "football-fixture-meta");
      top.append(
        node("span", "", fixture.competitionName),
        node("small", "", fixture.phaseNameAr ?? ("الجولة " + formatHomeNumber(fixture.round)))
      );
      const teams = node("div", "football-fixture-teams");
      teams.append(
        node("strong", "", home?.shortName ?? fixture.homeClubId),
        node("span", "", "VS"),
        node("strong", "", away?.shortName ?? fixture.awayClubId)
      );
      card.append(
        top,
        teams,
        node("small", "football-fixture-date", formatHomeDate(fixture.date) + " · مباراة مجدولة")
      );
      fixtureList.append(card);
    });
    schedulePanel.append(fixtureList);
  }

  const standingsPanel = node("section", "surface-card football-panel");
  const standingsHeading = node("div", "football-panel-heading");
  const standingsTitle = node("h2", "", "جدول الترتيب");
  const competitionSelect = node("select", "filter-select");
  competitionSelect.setAttribute("aria-label", "اختيار المسابقة للترتيب");
  const groupSelect = node("select", "filter-select");
  groupSelect.setAttribute("aria-label", "اختيار المجموعة");
  [...WORLD_DATABASE.competitions]
    .sort((a, b) => a.nameAr.localeCompare(b.nameAr, "ar"))
    .forEach((competition) => {
      const option = node("option", "", competition.nameAr);
      option.value = competition.id;
      competitionSelect.append(option);
    });
  standingsHeading.append(standingsTitle, competitionSelect, groupSelect);
  standingsPanel.append(standingsHeading);
  const standingsTable = node("div", "football-standings-table");
  const renderStandings = () => {
    const competition = WORLD_DATABASE.competitions.find((item) => item.id === competitionSelect.value);
    const groups = competition?.type === "continental"
      ? buildCompetitionGroups(competition, WORLD_DATABASE)
      : [];
    groupSelect.replaceChildren();
    if (groups.length > 0) {
      groups.forEach((group) => {
        const option = node("option", "", group.nameAr);
        option.value = group.id;
        groupSelect.append(option);
      });
      groupSelect.style.display = "";
      if (!groups.some((group) => group.id === groupSelect.value)) {
        groupSelect.value = groups[0].id;
      }
    } else {
      groupSelect.style.display = "none";
    }

    const standings = competition?.type === "cup"
      ? []
      : getCompetitionStandings(
        football,
        competitionSelect.value,
        WORLD_DATABASE,
        football.season,
        groups.length > 0 ? groupSelect.value : null
      );
    const children = [];
    if (competition?.type === "cup") {
      children.push(node("p", "representation-empty", "بطولة خروج مغلوب — الفائز يتقدم تلقائيًا للدور التالي."));
    } else {
      const header = node("div", "football-standings-row is-header");
      ["#", "النادي", "لعب", "ف", "ت", "خ", "له", "عليه", "النقاط"].forEach((label) => {
        header.append(node("span", "", label));
      });
      children.push(header);
      standings.forEach((club) => {
        const row = node("div", "football-standings-row");
        [
          club.position,
          club.clubName,
          club.played,
          club.wins,
          club.draws,
          club.losses,
          club.goalsFor,
          club.goalsAgainst,
          club.points
        ].forEach((value, index) => {
          row.append(node("span", index === 1 ? "football-standings-club" : "",
            index === 1 ? String(value) : formatHomeNumber(value)));
        });
        children.push(row);
      });
      if (standings.every((club) => club.played === 0)) {
        children.push(node("p", "representation-empty", "الترتيب هيتحدث تلقائيًا بعد لعب أول مباراة في المسابقة."));
      }
    }

    const knockoutFixtures = football.fixtures
      .filter((fixture) => fixture.competitionId === competition?.id &&
        fixture.season === football.season &&
        (competition?.type === "cup" ||
          (competition?.type === "continental" && (fixture.stage === "knockout" || !fixture.groupId))))
      .sort((a, b) => a.round - b.round || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    if (knockoutFixtures.length > 0) {
      const bracket = node("div", "football-knockout-bracket");
      bracket.append(node("h3", "", competition?.type === "cup" ? "مراحل الكأس" : "الأدوار الإقصائية"));
      const rounds = [...new Set(knockoutFixtures.map((fixture) => fixture.round))].sort((a, b) => a - b);
      rounds.forEach((roundNumber) => {
        const roundPanel = node("section", "football-knockout-round");
        const roundFixtures = knockoutFixtures.filter((fixture) => fixture.round === roundNumber);
        const phaseName = roundFixtures.find((fixture) => fixture.phaseNameAr)?.phaseNameAr ??
          (roundFixtures.some((fixture) => fixture.phase === "final") ? "النهائي" :
            roundFixtures.some((fixture) => fixture.phase === "semi-final") ? "نصف النهائي" :
              "الدور " + formatHomeNumber(roundNumber));
        roundPanel.append(node("h3", "", phaseName));
        roundFixtures.forEach((fixture) => {
          const match = node("article", "football-knockout-match");
          const result = football.results.find((item) => item.id === fixture.id);
          const home = clubById.get(fixture.homeClubId);
          const away = clubById.get(fixture.awayClubId);
          const score = result ? result.home.goals + " - " + result.away.goals : "VS";
          const winnerId = result?.knockoutDecision?.winnerClubId;
          const winner = winnerId
            ? clubById.get(winnerId)?.nameAr ?? winnerId
            : null;
          const decision = result?.knockoutDecision?.decidedBy;
          const method = decision === "penalties" ? " · حُسمت بركلات الترجيح"
            : decision === "extra-time" ? " · حُسمت بعد الوقت الإضافي"
              : "";
          match.append(
            node("span", "", (home?.shortName ?? fixture.homeClubId) + "  " + score + "  " +
              (away?.shortName ?? fixture.awayClubId)),
            node("small", "", winner ? "المتأهل: " + winner + method : "الموعد: " + formatHomeDate(fixture.date))
          );
          roundPanel.append(match);
        });
        bracket.append(roundPanel);
      });
      children.push(bracket);
    } else if (competition?.type === "continental") {
      children.push(node("p", "representation-empty", "نصف النهائي هيتحدد تلقائيًا بعد اكتمال مباريات المجموعات."));
    }
    standingsTable.replaceChildren(...children);
  };
  competitionSelect.addEventListener("change", renderStandings);
  groupSelect.addEventListener("change", renderStandings);
  renderStandings();
  standingsPanel.append(standingsTable);

  const archivePanel = node("section", "surface-card football-panel football-archive-panel");
  const archiveHeading = node("div", "football-panel-heading");
  archiveHeading.append(
    node("h2", "", "أرشيف المواسم والجوائز"),
    node("span", "representation-count", "البطولات المكتملة")
  );
  archivePanel.append(archiveHeading);
  const archivedCompetitions = WORLD_DATABASE.competitions
    .flatMap((competition) => getCompetitionSeasonHistory(football, competition.id, WORLD_DATABASE)
      .filter((archive) => archive.complete && archive.season < football.season)
      .map((archive) => ({ competition, archive })))
    .sort((a, b) => b.archive.season - a.archive.season ||
      a.archive.competitionName.localeCompare(b.archive.competitionName, "ar"))
    .slice(0, 12);
  if (archivedCompetitions.length === 0) {
    archivePanel.append(node("p", "representation-empty", "أول موسم مكتمل هيظهر هنا مع البطل وجوائز اللاعبين."));
  } else {
    const archiveList = node("div", "football-archive-list");
    archivedCompetitions.forEach(({ archive }) => {
      const card = node("article", "football-archive-card");
      card.append(
        node("strong", "", archive.competitionName),
        node("span", "", "موسم " + formatHomeNumber(archive.season) +
          " · البطل " + (archive.championName ?? "لم يُحسم"))
      );
      const awards = archive.awards ?? {};
      const awardLines = [
        ["أفضل لاعب", awards.bestPlayer ?? awards.playerOfSeason],
        ["الهداف", awards.topScorer ?? awards.goldenBoot],
        ["الأكثر صناعة", awards.topAssists]
      ].filter(([, award]) => award);
      if (awardLines.length > 0) {
        card.append(node("small", "", awardLines.map(([label, award]) =>
          label + ": " + award.playerName + " · " + award.clubName
        ).join(" | ")));
      } else {
        card.append(node("small", "", "لا توجد جوائز فردية كافية في السجل."));
      }
      archiveList.append(card);
    });
    archivePanel.append(archiveList);
  }

  const resultsPanel = node("section", "surface-card football-panel");
  const resultsHeading = node("div", "football-panel-heading");
  resultsHeading.append(
    node("h2", "", "نتائج المباريات"),
    node("span", "representation-count", formatHomeNumber(results.length) + " نتيجة حديثة")
  );
  resultsPanel.append(resultsHeading);
  if (results.length === 0) {
    resultsPanel.append(node("p", "representation-empty", "نتائج أولى المباريات هتظهر هنا بمجرد تقدم تاريخ المسيرة إلى مواعيدها."));
  } else {
    const resultList = node("div", "football-result-list");
    results.forEach((result) => {
      const row = node("article", "football-result-row");
      const meta = node("small", "", result.competitionName + " · " + formatHomeDate(result.date));
      const score = node("strong", "football-result-score",
        result.home.name + "  " + result.home.goals + " - " + result.away.goals + "  " + result.away.name);
      const actions = node("div", "football-result-actions");
      actions.append(
        node("span", "football-result-badge", result.result === "draw" ? "تعادل" : "انتهت"),
        actionButton("تفاصيل المباراة", "button-outline football-match-details-button", () => {
          const report = node("div", "football-match-report");
          const headline = node("h3", "football-match-report-score",
            result.home.name + " " + result.home.goals + " - " + result.away.goals + " " + result.away.name);
          report.append(
            headline,
            node("p", "modal-note", result.competitionName + " · " + formatHomeDate(result.date) +
              " · " + result.durationMinutes + " دقيقة"),
            node("p", "modal-copy", "الاستحواذ " + result.home.possession + "% مقابل " + result.away.possession +
              "% · التسديدات " + result.home.shots + " مقابل " + result.away.shots +
              " · على المرمى " + result.home.shotsOnTarget + " مقابل " + result.away.shotsOnTarget)
          );
          const eventList = node("div", "football-match-events");
          result.events.forEach((event) => {
            const eventLabels = {
              goal: "هدف",
              "yellow-card": "بطاقة صفراء",
              injury: "إصابة"
            };
            const item = node("div", "football-match-event");
            item.append(
              node("strong", "", formatHomeNumber(event.minute) + "′ · " + (eventLabels[event.type] ?? "حدث")),
              node("span", "", event.playerName + (event.assistPlayerName ? " · صناعة " + event.assistPlayerName : "") +
                (event.daysOut ? " · غياب " + event.daysOut + " أيام" : ""))
            );
            eventList.append(item);
          });
          report.append(node("h4", "", "أحداث المباراة"), eventList);
          const topPlayers = [...result.playerPerformances]
            .sort((a, b) => b.rating - a.rating || b.goals - a.goals)
            .slice(0, 5);
          const performers = node("div", "football-performers-list");
          topPlayers.forEach((player) => {
            const item = node("div", "football-performer-row");
            item.append(
              node("span", "", player.playerName + (player.simulationOnly ? " · لاعب محاكاة" : "")),
              node("strong", "", formatHomeNumber(player.rating) + " / 10")
            );
            performers.append(item);
          });
          report.append(node("h4", "", "أفضل تقييمات اللاعبين"), performers,
            node("p", "player-profile-disclaimer", "التشكيلة تستخدم لاعبي قاعدة العالم المتاحين، مع لاعبين مجهولين مولّدين للمحاكاة لإكمال 11 لاعبًا. هؤلاء لا يُضافون إلى قاعدة المواهب.")
          );
          context.openModal("تقرير المباراة", [report], "إغلاق");
        })
      );
      row.append(meta, score, actions);
      resultList.append(row);
    });
    resultsPanel.append(resultList);
  }

  const trainingPanel = node("section", "surface-card football-panel football-training-panel");
  const trainingHeading = node("div", "football-panel-heading");
  trainingHeading.append(
    node("h2", "", "خطط التدريب وتطور اللاعبين"),
    node("span", "representation-count", "تدريب أسبوعي")
  );
  trainingPanel.append(
    trainingHeading,
    node("p", "football-training-intro", "تتطبق جلسة التدريب تلقائيًا يوم الاثنين داخل المسيرة. اختار تركيز كل لاعب وشدة التدريب؛ الحمل العالي يرفع الإرهاق وقد يؤخر التطور لو اللياقة منخفضة.")
  );

  const form = node("div", "football-training-form");
  const playerSelect = node("select", "filter-select");
  playerSelect.setAttribute("aria-label", "لاعب خطة التدريب");
  developmentPlayers.forEach((player) => {
    const worldProfile = WORLD_PLAYERS.find((item) => item.id === player.playerId);
    const fallbackClubId = worldProfile?.clubId ?? player.clubId;
    const currentClubId = getPlayerCurrentClubId(
      player.playerId,
      fallbackClubId,
      context.save.world.transfers,
      context.save.world.currentDate
    );
    const currentClubName = currentClubId
      ? clubById.get(currentClubId)?.nameAr ?? worldProfile?.club ?? currentClubId
      : "لاعب حر";
    const option = node("option", "", player.playerName + " · " + currentClubName);
    option.value = player.playerId;
    playerSelect.append(option);
  });
  const focusSelect = node("select", "filter-select");
  focusSelect.setAttribute("aria-label", "تركيز التدريب");
  Object.entries(TRAINING_FOCUSES).forEach(([value, definition]) => {
    const option = node("option", "", definition.label);
    option.value = value;
    focusSelect.append(option);
  });
  const intensitySelect = node("select", "filter-select");
  intensitySelect.setAttribute("aria-label", "شدة التدريب");
  [
    ["light", "خفيف"],
    ["normal", "طبيعي"],
    ["intense", "مكثف"]
  ].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    intensitySelect.append(option);
  });
  form.append(playerSelect, focusSelect, intensitySelect);

  const playerDetails = node("div", "football-development-detail");
  const refreshPlayerDetails = () => {
    const player = getPlayerDevelopmentRecord(football.playerDevelopment, playerSelect.value);
    if (!player) {
      playerDetails.replaceChildren(node("p", "representation-empty", "ملف التطور غير متاح."));
      return;
    }
    focusSelect.value = player.trainingFocus;
    intensitySelect.value = player.trainingIntensity;
    [...focusSelect.options].forEach((option) => {
      option.disabled = option.value === "goalkeeping" && player.role !== "حراسة";
    });
    const metrics = node("div", "football-player-metrics");
    [
      ["التقييم", formatHomeNumber(player.rating)],
      ["الإمكانيات", player.potential],
      ["العمر", player.age + " سنة"],
      ["المشاركات", player.appearances],
      ["الدقائق", formatHomeNumber(player.minutesPlayed)],
      ["الأهداف", player.goals],
      ["التمريرات الحاسمة", player.assists],
      ["اللياقة", player.fitness + "%"],
      ["الإرهاق", player.fatigue + "%"],
      ["الإصابة", player.injuryDays > 0 ? player.injuryDays + " يوم" : "سليم"]
    ].forEach(([label, value]) => {
      const item = node("div", "football-player-metric");
      item.append(node("small", "", label), node("strong", "", String(value)));
      metrics.append(item);
    });
    const skills = node("div", "football-skill-list");
    const skillLabels = {
      finishing: "إنهاء",
      pace: "سرعة",
      passing: "تمرير",
      dribbling: "مراوغة",
      defending: "دفاع",
      stamina: "تحمل",
      handling: "إمساك",
      reflexes: "رد فعل",
      positioning: "تمركز"
    };
    Object.entries(player.skills).forEach(([key, value]) => {
      if (value <= 20 && player.role !== "حراسة") return;
      const item = node("div", "football-skill-item");
      const line = node("div", "football-skill-line");
      line.append(node("span", "", skillLabels[key] ?? key), node("strong", "", formatHomeNumber(value)));
      const track = node("div", "football-skill-track");
      const fill = node("span", "football-skill-fill");
      fill.style.width = value + "%";
      track.append(fill);
      item.append(line, track);
      skills.append(item);
    });
    const history = football.playerDevelopment.trainingHistory
      .filter((session) => session.playerId === player.playerId)
      .slice(-5)
      .reverse();
    const historyPanel = node("div", "football-training-history");
    historyPanel.append(node("strong", "", "آخر جلسات التدريب"));
    if (history.length === 0) {
      historyPanel.append(node("small", "", "لم تبدأ جلسة تدريب لهذا اللاعب بعد."));
    } else {
      history.forEach((session) => {
        historyPanel.append(node("small", "", formatHomeDate(session.date) + " · " +
          TRAINING_FOCUSES[session.focus].label + " · " +
          (session.improvement > 0 ? "+" : "") + session.improvement));
      });
    }
    playerDetails.replaceChildren(metrics, node("h3", "", "المهارات"), skills, historyPanel);
  };
  playerSelect.addEventListener("change", refreshPlayerDetails);
  refreshPlayerDetails();

  const savePlanButton = actionButton("حفظ خطة التدريب", "button-primary football-training-save", () => {
    context.updatePlayerTrainingPlan(playerSelect.value, focusSelect.value, intensitySelect.value);
  });
  trainingPanel.append(form, savePlanButton, playerDetails);
  page.append(schedulePanel, standingsPanel, archivePanel, resultsPanel, trainingPanel, renderInternationalTournamentPanel(context));
  return page;
}

function renderScouting(context) {
  const page = node("div", "page-content rebuild-screen scouting-screen");
  const scouting = context.scouting;
  const activeMissions = scouting.activeMissions;
  const reports = scouting.reports;
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "شبكة اكتشاف المواهب"),
    node("h1", "page-title rebuild-page-title", "الكشافون"),
    node("p", "page-subtitle rebuild-page-subtitle", "أطلق بعثة، ثم راجع تقرير المواهب وأسباب كل ترشيح.")
  );
  const scoutingHint = context.firstVisitHint ? context.firstVisitHint("scouting") : null;
  if (scoutingHint) page.append(scoutingHint);

  const summary = node("div", "metrics-grid scouting-metrics");
  summary.append(
    metricCard("بعثات نشطة", activeMissions.length + " / 3", "الحد الأقصى المتزامن", "⌕", "cyan"),
    metricCard("تقارير مكتملة", reports.length, "تقارير محفوظة في المسيرة", "▤", "purple"),
    metricCard("ميزانية الوكالة", formatMoney(context.save.agency.balance), "الرصيد المتاح للبعثات", "◈", "gold")
  );

  const scoutBanner = node("section", "scout-banner");
  const bannerCopy = node("div", "scout-banner-copy");
  bannerCopy.append(
    node("h2", "", "عينك على المستقبل"),
    node("p", "", "قاعدة البحث الحالية تضم " + WORLD_PLAYERS.length + " ملفًا خياليًا من " + WORLD_COUNTS.countries + " دولة.")
  );
  scoutBanner.append(
    node("div", "scout-symbol", "⌕"),
    bannerCopy,
    actionButton("＋ إطلاق بعثة كشف", "button-primary scout-launch-button", context.openScoutingMission)
  );

  const teamPanel = node("section", "scout-team-panel");
  const teamHeading = node("div", "scout-operations-heading");
  const roster = getScoutingRoster(scouting, context.save.world.currentDate);
  teamHeading.append(
    node("h2", "", "طاقم الكشافين"),
    node("span", "scout-count", roster.filter((scout) => !scout.isBusy && !scout.isContractExpired).length + " متاح من " + roster.length)
  );
  const teamGrid = node("div", "scout-team-grid");
  const levelThresholds = [0, 60, 140, 250, 400];
  roster.forEach((scout) => {
    const card = node("article", "scout-staff-card");
    const top = node("div", "scout-staff-topline");
    top.append(
      node("strong", "", scout.name),
      node("span", "scout-staff-status" + (scout.isContractExpired ? " is-expired" : scout.isBusy ? " is-busy" : " is-available"), scout.isContractExpired ? "عقد منتهٍ" : scout.isBusy ? "في مهمة" : "متاح")
    );
    const nextThreshold = levelThresholds[scout.level] ?? null;
    const currentThreshold = levelThresholds[scout.level - 1] ?? 0;
    const progress = nextThreshold === null
      ? 100
      : Math.max(0, Math.min(100, ((scout.experience - currentThreshold) / (nextThreshold - currentThreshold)) * 100));
    const track = node("div", "scout-staff-progress-track");
    const bar = node("span", "scout-staff-progress-bar");
    bar.style.width = progress + "%";
    track.append(bar);
    card.append(
      top,
      node("p", "scout-staff-region", scout.region + " · المستوى " + scout.level),
      node("strong", "scout-staff-specialty", scout.specialty),
      node("p", "scout-staff-roles", (scout.roles.includes("all") ? "كل المراكز" : scout.roles.join(" · ")) + " · " + scout.experience + " نقطة خبرة"),
      track,
      node("small", "scout-staff-record", scout.missionsCompleted + " بعثة مكتملة"),
      node("small", "scout-staff-record", scout.isContracted ? (scout.isContractExpired ? "انتهى العقد في " + formatHomeDate(scout.contractExpiresOn) : "ينتهي في " + formatHomeDate(scout.contractExpiresOn) + " · متبقي " + scout.contractDaysRemaining + " يوم") : "عضو أساسي دائم")
    );
    if (scout.canRenewContract) card.append(actionButton(scout.isContractExpired ? "تجديد العقد" : "تجديد مبكر", "button-outline scout-contract-renew-button", () => context.renewScoutingContract(scout.id)));
    teamGrid.append(card);
  });
  teamPanel.append(teamHeading, teamGrid);

  const recruitOptions = getScoutingRecruitmentOptions(scouting);
  const recruitmentPanel = node("section", "scout-team-panel scout-recruitment-panel");
  if (recruitOptions.length > 0) {
    const recruitHeading = node("div", "scout-operations-heading");
    recruitHeading.append(node("h2", "", "كشافون متاحون للتعاقد"), node("span", "scout-count", recruitOptions.length + " مرشح"));
    const recruitGrid = node("div", "scout-team-grid");
    recruitOptions.forEach((candidate) => {
      const card = node("article", "scout-staff-card scout-recruit-card");
      const top = node("div", "scout-staff-topline");
      top.append(node("strong", "", candidate.name), node("span", "scout-staff-status is-available", "متاح للتعاقد"));
      card.append(top, node("p", "scout-staff-region", candidate.region), node("strong", "scout-staff-specialty", candidate.specialty),
        node("p", "scout-staff-roles", candidate.roles.join(" · ") + " · " + candidate.countryIds.length + " نطاق جغرافي"),
        node("small", "scout-staff-record", "عقد سنوي " + candidate.contractDays + " يومًا · مقدم " + formatMoney(candidate.contractCost)),
        node("small", "scout-staff-record", "رسوم التجديد " + formatMoney(candidate.renewalCost)),
        actionButton("توقيع عقد سنوي", "button-outline scout-sign-contract-button", () => context.signScoutingContract(candidate.id)));
      recruitGrid.append(card);
    });
    recruitmentPanel.append(recruitHeading, recruitGrid);
  }

  const operations = node("div", "scout-operations-grid");
  const activePanel = node("section", "scout-operations-panel");
  const activeHeading = node("div", "scout-operations-heading");
  activeHeading.append(
    node("h2", "", "البعثات الجارية"),
    node("span", "scout-count", activeMissions.length + " نشطة")
  );
  activePanel.append(activeHeading);
  const activeList = node("div", "scout-mission-list");
  if (activeMissions.length === 0) {
    activeList.append(node("p", "scout-empty", "مفيش بعثات شغالة حاليًا. اختار الدولة والمستوى وابدأ أول مهمة كشف."));
  } else {
    activeMissions.forEach((mission) => {
      const remaining = getScoutingDaysRemaining(mission, context.save.world.currentDate) ?? 0;
      const progress = Math.round(((mission.durationDays - remaining) / mission.durationDays) * 100);
      const row = node("article", "scout-mission-row");
      const heading = node("div", "scout-mission-topline");
      heading.append(
        node("strong", "", mission.name),
        node("span", "scout-mission-status", "قيد التنفيذ")
      );
      const scope = WORLD_DATABASE.countries.find((country) => country.id === mission.countryId)?.nameAr ?? "كل الدول";
      const roleLabel = mission.role === "all" ? "كل المراكز" : mission.role;
      const assignment = mission.scoutName ? " · الكشاف " + mission.scoutName + " (مستوى " + mission.scoutLevel + ")" : "";
      const details = node("p", "scout-mission-details", scope + " · " + roleLabel + " · " + getScoutingSourceLabel(mission.sourceId ?? "all") + " · " + mission.targetCount + " لاعب محتمل" + assignment);
      const track = node("div", "scout-progress-track");
      const bar = node("span", "scout-progress-bar");
      bar.style.width = progress + "%";
      track.append(bar);
      const footer = node("div", "scout-mission-footer");
      footer.append(
        node("span", "", "الموعد: " + formatHomeDate(mission.dueDate)),
        node("span", "", remaining === 0 ? "بانتظار التقرير" : "متبقي " + remaining + " يوم"),
        node("span", "", "الدقة المستهدفة " + Math.round(mission.accuracy * 100) + "%")
      );
      row.append(heading, details, track, footer);
      activeList.append(row);
    });
  }
  activePanel.append(activeList);

  const reportsPanel = node("section", "scout-operations-panel");
  const reportsHeading = node("div", "scout-operations-heading");
  reportsHeading.append(
    node("h2", "", "تقارير الاستكشاف"),
    node("span", "scout-count", reports.length + " تقرير")
  );
  reportsPanel.append(reportsHeading);
  const reportList = node("div", "scout-report-list");
  if (reports.length === 0) {
    reportList.append(node("p", "scout-empty", "أول تقرير هيظهر هنا بعد انتهاء مدة بعثتك."));
  } else {
    reports.slice(0, 8).forEach((report) => {
      const row = node("article", "scout-report-row");
      const copy = node("div", "scout-report-copy");
      const titleRow = node("div", "scout-report-title-row");
      titleRow.append(node("strong", "", report.missionName));
      // شارة «جديد» (النمط #11): تقرير اكتمل خلال آخر 7 أيام.
      if (isDateWithinWindow(report.completedDate, context.save.world.currentDate)) {
        titleRow.append(node("span", "player-new-badge", "جديد"));
      }
      copy.append(
        titleRow,
        node("span", "", formatHomeDate(report.completedDate) + " · " + getScoutingSourceLabel(report.sourceId ?? "all") + " · " + report.candidateCount + " موهبة · دقة " + Math.round(report.accuracy * 100) + "%" + (report.scoutName ? " · " + report.scoutName : ""))
      );
      row.append(copy, actionButton("عرض التقرير", "button-outline scout-report-button", () => context.openScoutingReport(report)));
      reportList.append(row);
    });
  }
  reportsPanel.append(reportList);
  operations.append(activePanel, reportsPanel);

  const toolbar = node("div", "list-toolbar");
  const search = node("input", "search-input");
  search.type = "search";
  search.placeholder = "ابحث عن اسم أو مركز أو نادٍ أو بلد...";
  search.setAttribute("aria-label", "البحث في المواهب");
  const position = node("select", "filter-select");
  position.setAttribute("aria-label", "تصفية حسب المركز");
  [["all", "كل المراكز"], ["هجوم", "الهجوم"], ["وسط", "الوسط"], ["دفاع", "الدفاع"], ["حراسة", "حراسة المرمى"]].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    position.append(option);
  });
  const availablePlayers = context.players ?? WORLD_PLAYERS;
  const clientIds = getClientPlayerIds(context.save ?? {});
  const scoutIds = getScoutPlayerIds(context.save ?? {});
  const freshIds = getFreshScoutPlayerIds(context.save ?? {});
  const relationCounts = countPlayersByRelation(availablePlayers, clientIds, scoutIds, freshIds);
  // نفس الافتراضي الذكي في قاعدة اللاعبين: «عملائي والكشاف» لو فيه
  // نتائج، وإلا الكل — عشان حفظ جديد بلا عملاء ما يفتحش على شبكة فاضية.
  const defaultRelation = () => (relationCounts.related > 0 ? "related" : "all");
  let relation = defaultRelation();
  const count = node("span", "result-count", availablePlayers.length + " نتائج");
  count.setAttribute("aria-live", "polite");
  toolbar.append(search, position, count);

  // تبويبات العلاقة («عملائي أولًا») — نفس الافتراضي في قاعدة اللاعبين:
  // عملائي + لاعبو الكشاف بس، عشان محمد يشوف على طول مين المتعاقد معاهم.
  const relationTabs = node("div", "player-relation-tabs");
  relationTabs.setAttribute("role", "group");
  relationTabs.setAttribute("aria-label", "تصفية المواهب حسب علاقتها بالوكالة");
  const relationButtons = {};
  const applyRelation = (value) => {
    relation = value;
    Object.entries(relationButtons).forEach(([key, button]) => {
      const active = key === value;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    refresh();
  };
  PLAYER_RELATIONS.forEach((value) => {
    const button = actionButton(
      PLAYER_RELATION_LABELS[value] + " (" + relationCounts[value] + ")",
      "player-relation-tab" + (value === relation ? " is-active" : ""),
      () => applyRelation(value)
    );
    button.setAttribute("aria-pressed", String(value === relation));
    relationButtons[value] = button;
    relationTabs.append(button);
  });

  const grid = node("div", "players-grid players-grid-large");
  const refresh = () => {
    const query = search.value.trim().toLocaleLowerCase("ar");
    const role = position.value;
    const relatedPlayers = filterPlayersByRelation(availablePlayers, relation, clientIds, scoutIds, freshIds);
    const filtered = relatedPlayers.filter((player) => {
      const matchesText = [player.name, player.club, player.position, player.country].some((value) =>
        value.toLocaleLowerCase("ar").includes(query)
      );
      const matchesRole = role === "all" || player.role === role;
      return matchesText && matchesRole;
    });

    count.textContent = filtered.length + " من " + relatedPlayers.length + " نتائج";
    if (filtered.length === 0) {
      if (relatedPlayers.length === 0 && relation !== "all") {
        const emptyCopy = {
          related: ["لسه مفيش عملاء ولا لاعبي كشاف", "وقّع أول عميل من السوق أو ابعت بعثة كشف — نتائجها هتظهر هنا."],
          mine: ["لسه مفيش عملاء", "لما توقّع عقد تمثيل مع لاعب هيظهر هنا."],
          scout: ["لسه مفيش لاعبي كشاف", "ابعت بعثة كشف من فوق وهتظهر نتائجها هنا بعد انتهاء مدتها."],
          new: ["لسه مفيش لاعبين جدد", "المواهب الجديدة من تقارير الكشاف بتظهر هنا لمدة أسبوع من وصول التقرير."]
        }[relation];
        grid.replaceChildren(emptyResults(
          emptyCopy[0],
          emptyCopy[1],
          "عرض كل اللاعبين",
          () => applyRelation("all")
        ));
        return;
      }
      grid.replaceChildren(emptyResults(
        "مفيش مواهب مطابقة",
        "وسّع البحث أو اختار كل المراكز علشان تشوف اقتراحات تانية.",
        "إعادة ضبط البحث",
        () => {
          search.value = "";
          position.value = "all";
          applyRelation(defaultRelation());
          search.focus();
        }
      ));
      return;
    }

    grid.replaceChildren(...filtered.map((player) => {
      const { isClient } = classifyPlayer(player, clientIds, scoutIds);
      const decision = isClient ? getPlayerCardDecision(context.save, player) : null;
      const card = playerCard(player, context.openPlayer, {
        isClient,
        isNew: freshIds.has(player.id),
        decision,
        peek: buildPlayerPeekData(context, player, decision)
      });
      const alreadyWatched = context.watchlist.has(player.id);
      const follow = actionButton(
        alreadyWatched ? "✓  في قائمة المتابعة" : "＋  أضف للمتابعة",
        alreadyWatched ? "watch-button is-active" : "watch-button",
        () => {
          if (context.addToWatchlist(player)) {
            follow.textContent = "✓  في قائمة المتابعة";
            follow.classList.add("is-active");
            follow.disabled = context.watchlist.has(player.id);
          }
        }
      );
      follow.disabled = alreadyWatched;
      follow.setAttribute("aria-pressed", String(alreadyWatched));
      card.append(follow);
      return card;
    }));
  };

  search.addEventListener("input", refresh);
  position.addEventListener("change", refresh);
  refresh();
  page.append(summary, scoutBanner, teamPanel);
  if (recruitOptions.length > 0) page.append(recruitmentPanel);
  page.append(operations, relationTabs, toolbar, grid);
  return page;
}

function renderFreeAgentsPanel(context) {
  const panel = node("section", "panel free-agents-panel");
  const records = context.transferState?.freeAgents ?? [];
  panel.append(node("h2", "", "سوق اللاعبين الأحرار"));
  if (!records.length) {
    panel.append(node("p", "", "لا يوجد لاعبون أحرار حاليًا. تظهر هنا أسماء اللاعبين الذين انتهت عقودهم."));
    return panel;
  }
  const byId = new Map((context.players ?? []).map((player) => [player.id, player]));
  const clientIds = getClientPlayerIds(context.save ?? {});
  const list = node("div", "free-agents-list");
  records
    .map((record) => ({ record, player: byId.get(record.playerId) }))
    .filter((item) => item.player)
    .sort((a, b) => b.player.rating - a.player.rating)
    .slice(0, 40)
    .forEach(({ record, player }) => {
      const row = node("div", "free-agent-row" + (clientIds.has(player.id) ? " is-client" : ""));
      const nameCell = node("div", "free-agent-name");
      nameCell.append(node("strong", "", player.name));
      if (clientIds.has(player.id)) nameCell.append(node("span", "client-badge-inline", "عميلك"));
      row.append(
        nameCell,
        node("span", "", player.position + " · " + player.age + " سنة · تقييم " + player.rating),
        node("span", "", "حر منذ " + formatHomeDate(record.sinceDate) + " · القيمة " + formatEuroMoney(player.marketValueEur))
      );
      list.append(row);
    });
  panel.append(node("p", "", records.length + " لاعب حر (الأعلى تقييمًا أولًا)."), list);
  return panel;
}

function renderMarket(context) {
  const page = node("div", "page-content rebuild-screen market-screen");
  const marketDraft = context.marketDraft ?? null;
  const currentDate = context.save.world.currentDate;
  const transferState = context.transferState;
  const destinationWindows = WORLD_DATABASE.clubs.map((club) => ({
    club,
    ...getTransferWindow(currentDate, club.id)
  }));
  const activeDestinationWindows = destinationWindows.filter((item) => item.active && item.window);
  const nextDestinationWindow = destinationWindows
    .map((item) => item.nextWindow)
    .filter(Boolean)
    .sort((left, right) => left.startDate.localeCompare(right.startDate))[0] ?? null;
  const windowInfo = {
    active: activeDestinationWindows.length > 0,
    openClubCount: activeDestinationWindows.length,
    openLeagueCount: new Set(activeDestinationWindows.map((item) => item.leagueId).filter(Boolean)).size,
    openWindowTypes: [...new Set(activeDestinationWindows.map((item) => item.window.type))],
    earliestClosingDate: activeDestinationWindows
      .map((item) => item.window.endDate)
      .sort()[0] ?? null,
    nextWindow: nextDestinationWindow
  };
  const activeContracts = context.save.agency.representation.contracts.filter((contract) =>
    contract.status === "active" && getRepresentationContractExpiry(contract) > currentDate
  );
  const representedPlayers = activeContracts.map((contract) => ({
    contract,
    player: context.players.find((player) => player.id === contract.playerId)
  })).filter((item) => item.player);
  const openOffers = transferState.offers.filter((offer) => ["pending", "countered", "agreed"].includes(offer.status));
  const completedMoves = transferState.moves;

  page.append(
    node("p", "eyebrow rebuild-page-kicker", "حركة الأندية والصفقات"),
    node("h1", "page-title rebuild-page-title", "سوق الانتقالات"),
    node("p", "page-subtitle rebuild-page-subtitle", "قدّم عروض الانتقال والإعارة لعملائك، وتفاوض مع الأندية.")
  );

  const windowCard = node("section", "transfer-window-card" + (windowInfo.active ? " is-open" : " is-closed"));
  const windowCopy = node("div", "transfer-window-copy");
  const openWindowLabels = windowInfo.openWindowTypes.map((type) =>
    type === "summer" ? "الصيفية" : "الشتوية"
  );
  const windowTitle = windowInfo.active
    ? openWindowLabels.length === 1
      ? "النافذة " + openWindowLabels[0] + " مفتوحة"
      : "نوافذ " + openWindowLabels.join(" و") + " مفتوحة"
    : "كل نوافذ الانتقالات مغلقة";
  windowCopy.append(
    node("span", "transfer-window-kicker", "حالة السوق · " + formatHomeDate(currentDate)),
    node("h2", "", windowTitle),
    node("p", "", windowInfo.active
      ? "متاحة في " + windowInfo.openLeagueCount + " دوريات و" + windowInfo.openClubCount +
        " أندية. أقرب إغلاق في " + formatHomeDate(windowInfo.earliestClosingDate) + "."
      : "أقرب نافذة تفتح في " + formatHomeDate(windowInfo.nextWindow?.startDate ?? currentDate) + ".")
  );
  windowCard.append(node("span", "transfer-window-icon", "⇄"), windowCopy);
  windowCard.append(node("span", "transfer-window-status", windowInfo.active ? "OPEN" : "CLOSED"));

  const incomeSummary = getPlayerIncomeSummary(context.save);
  const summary = node("div", "market-summary transfer-summary");
  summary.append(
    metricCard("نافذة السوق", windowInfo.active ? "مفتوحة" : "مغلقة",
      windowInfo.active ? windowInfo.openClubCount + " أندية متاحة" : "تبدأ " + formatHomeDate(windowInfo.nextWindow?.startDate ?? currentDate), "⇄", "purple"),
    metricCard("تفاوض نشط", formatHomeNumber(openOffers.length), "عروض تنتظر قرارًا", "◷", "cyan"),
    metricCard("عمولات الوكالة", formatEuroMoney(incomeSummary.totalAgencyCommissionEur),
      "تاريخية ومحققة · يورو", "€", "gold")
  );

  const proposalPanel = node("section", "surface-card transfer-proposal-panel");
  proposalPanel.append(sectionHeading("فتح ملف انتقال جديد", "صفقة جديدة لعميل بعقد تمثيل نشط."));

  const field = (label, control) => {
    const wrapper = node("label", "transfer-form-field");
    wrapper.append(node("span", "", label), control);
    return wrapper;
  };

  if (representedPlayers.length === 0) {
    const emptyClients = node("div", "transfer-empty-clients");
    emptyClients.append(
      node("strong", "", "لا توجد صفقات عملاء جاهزة"),
      node("p", "", "لازم يكون اللاعب عميلًا بعقد تمثيل نشط قبل ما تقدر تتفاوض على انتقاله أو إعارته."),
      actionButton("إدارة العملاء والعقود", "button-primary", () => context.navigate("agency"))
    );
    proposalPanel.append(emptyClients);
  } else if (!windowInfo.active) {
    proposalPanel.append(node("p", "transfer-window-hint", "تقدر تراجع عروضك الحالية، لكن إرسال عروض جديدة أو تنفيذ اتفاقات مؤجل حتى افتتاح النافذة القادمة."));
  } else {
    const proposalForm = node("form", "transfer-proposal-form");
    const playerSelect = node("select", "search-input transfer-player-select");
    playerSelect.setAttribute("aria-label", "لاعب الانتقال");
    representedPlayers.forEach(({ player }) => {
      const option = node("option", "", player.name + " · " + player.club + " · " + player.position);
      option.value = player.id;
      playerSelect.append(option);
    });
    if (marketDraft?.playerId && representedPlayers.some((item) => item.player.id === marketDraft.playerId)) {
      playerSelect.value = marketDraft.playerId;
    }

    const clubSelect = node("select", "search-input transfer-club-select");
    clubSelect.setAttribute("aria-label", "النادي المستهدف");
    const typeSelect = node("select", "search-input transfer-type-select");
    [["permanent", "انتقال نهائي"], ["loan", "إعارة"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      typeSelect.append(option);
    });

    const amountInput = node("input", "search-input");
    amountInput.type = "number";
    amountInput.min = "0";
    amountInput.step = "1000";
    amountInput.required = true;
    amountInput.value = String(representedPlayers[0].player.marketValueEur ?? 0);

    const wageInput = node("input", "search-input");
    wageInput.type = "number";
    wageInput.min = "0";
    wageInput.step = "100";
    wageInput.required = true;
    wageInput.value = "10000";

    const bonusInput = node("input", "search-input");
    bonusInput.type = "number";
    bonusInput.min = "0";
    bonusInput.step = "1000";
    bonusInput.value = "0";

    const periodSelect = node("select", "search-input");
    const optionInput = node("input", "search-input");
    optionInput.type = "number";
    optionInput.min = "0";
    optionInput.step = "1000";
    optionInput.value = "0";
    const amountField = field("قيمة الصفقة / رسوم الإعارة", amountInput);
    const periodField = field("مدة العقد / الإعارة", periodSelect);
    const amountLabel = amountField.querySelector("span");
    const periodLabel = periodField.querySelector("span");
    const optionField = field("بند أحقية الشراء / الشراء الإلزامي (€)", optionInput);

    const competitionSelect = node("select", "search-input");
    [["league", "قائمة الدوري"], ["continental", "القائمة القارية"], ["domestic-cup", "قائمة الكأس المحلية"]].forEach(([value, label]) => {
      const option = node("option", "", label); option.value = value; competitionSelect.append(option);
    });
    const appearanceThreshold = node("input", "search-input");
    appearanceThreshold.type = "number"; appearanceThreshold.min = "0"; appearanceThreshold.max = "1000"; appearanceThreshold.step = "1"; appearanceThreshold.value = "0";
    const appearanceAmount = node("input", "search-input");
    appearanceAmount.type = "number"; appearanceAmount.min = "0"; appearanceAmount.step = "1000"; appearanceAmount.value = "0";
    const goalThreshold = node("input", "search-input");
    goalThreshold.type = "number"; goalThreshold.min = "0"; goalThreshold.max = "1000"; goalThreshold.step = "1"; goalThreshold.value = "0";
    const goalAmount = node("input", "search-input");
    goalAmount.type = "number"; goalAmount.min = "0"; goalAmount.step = "1000"; goalAmount.value = "0";
    const mandatoryBuy = node("input", "search-input"); mandatoryBuy.type = "checkbox";
    const recallable = node("input", "search-input"); recallable.type = "checkbox";
    const recallNotice = node("select", "search-input");
    [[7, "7 أيام"], [14, "14 يومًا"], [30, "30 يومًا"]].forEach(([value, label]) => {
      const option = node("option", "", label); option.value = String(value); if (value === 14) option.selected = true; recallNotice.append(option);
    });
    const wageShare = node("select", "search-input");
    [[100, "100% على النادي المستعير"], [75, "75% على النادي المستعير"], [50, "50% على كل نادٍ"], [25, "25% على النادي المستعير"]].forEach(([value, label]) => {
      const option = node("option", "", label); option.value = String(value); wageShare.append(option);
    });
    const mandatoryField = field("شراء إلزامي عند نهاية الإعارة", mandatoryBuy);
    const recallField = field("السماح بالاستدعاء المبكر", recallable);
    const recallNoticeField = field("مهلة إشعار الاستدعاء", recallNotice);
    const wageShareField = field("حصة الراتب على النادي المستعير", wageShare);
    const appearanceThresholdField = field("مكافأة بعد عدد المشاركات", appearanceThreshold);
    const appearanceAmountField = field("قيمة مكافأة المشاركات (€)", appearanceAmount);
    const goalThresholdField = field("مكافأة بعد عدد الأهداف", goalThreshold);
    const goalAmountField = field("قيمة مكافأة الأهداف (€)", goalAmount);
    const competitionField = field("قائمة التسجيل المطلوبة", competitionSelect);
    const refreshLoanClauseAvailability = () => {
      const hasMandatoryBuy = mandatoryBuy.checked;
      if (hasMandatoryBuy) recallable.checked = false;
      recallable.disabled = hasMandatoryBuy;
      recallNotice.disabled = hasMandatoryBuy;
    };
    mandatoryBuy.addEventListener("change", refreshLoanClauseAvailability);

    const destinationHint = node("small", "transfer-window-hint");
    let submitButton = null;
    const refreshDestinationClubs = () => {
      const selectedPlayer = representedPlayers.find((item) => item.player.id === playerSelect.value)?.player;
      const fromClubId = selectedPlayer
        ? getPlayerCurrentClubId(selectedPlayer.id, selectedPlayer.clubId, transferState, currentDate)
        : null;
      const openClubs = WORLD_DATABASE.clubs.filter((club) =>
        club.id !== fromClubId &&
        getTransferWindow(currentDate, club.id).active &&
        getClubRegistrationStatus(
          club.id,
          selectedPlayer.id,
          transferState,
          currentDate,
          WORLD_DATABASE,
          typeSelect.value,
          competitionSelect.value
        ).eligible
      );
      clubSelect.replaceChildren();
      openClubs.forEach((club) => {
        const option = node("option", "", club.nameAr);
        option.value = club.id;
        clubSelect.append(option);
      });
      if (marketDraft?.destinationClubId && openClubs.some((club) => club.id === marketDraft.destinationClubId)) {
        clubSelect.value = marketDraft.destinationClubId;
      }
      destinationHint.textContent = openClubs.length > 0
        ? "الوجهات المعروضة هي الأندية التي تسمح نافذتها بإرسال عرض في التاريخ الحالي."
        : "لا يوجد نادٍ آخر بنافذة انتقالات مفتوحة لهذا اللاعب حاليًا.";
      if (submitButton) submitButton.disabled = openClubs.length === 0;
    };
    const refreshTerms = () => {
      const player = representedPlayers.find((item) => item.player.id === playerSelect.value)?.player;
      const currentClubId = player
        ? getPlayerCurrentClubId(player.id, player.clubId, transferState, currentDate)
        : null;
      const isFreeAgent = !currentClubId;
      const loanOption = Array.from(typeSelect.options).find((option) => option.value === "loan");
      if (loanOption) loanOption.disabled = isFreeAgent;
      if (isFreeAgent && typeSelect.value === "loan") typeSelect.value = "permanent";
      const isLoan = typeSelect.value === "loan";
      amountLabel.textContent = isLoan
        ? "رسوم الإعارة باليورو"
        : isFreeAgent ? "رسوم التعاقد للاعب حر (يورو)" : "قيمة الانتقال باليورو";
      amountInput.readOnly = isFreeAgent && !isLoan;
      periodLabel.textContent = isLoan ? "مدة الإعارة" : "مدة العقد الجديد";
      periodSelect.replaceChildren();
      (isLoan ? [3, 6, 9, 12, 18, 24] : [1, 2, 3, 4, 5]).forEach((value) => {
        const option = node("option", "", isLoan ? value + " شهر" : value + " سنة");
        option.value = String(value);
        if (value === (isLoan ? 6 : 3)) option.selected = true;
        periodSelect.append(option);
      });
      optionField.hidden = !isLoan;
      mandatoryField.hidden = !isLoan;
      recallField.hidden = !isLoan;
      recallNoticeField.hidden = !isLoan;
      wageShareField.hidden = !isLoan;
      refreshLoanClauseAvailability();
      const marketValue = player?.marketValueEur ?? 0;
      amountInput.value = String(isLoan ? Math.round(marketValue * 0.02) : isFreeAgent ? 0 : marketValue);
    };
    playerSelect.addEventListener("change", () => {
      refreshTerms();
      refreshDestinationClubs();
    });
    typeSelect.addEventListener("change", () => {
      refreshTerms();
      refreshDestinationClubs();
    });
    competitionSelect.addEventListener("change", refreshDestinationClubs);
    refreshDestinationClubs();
    refreshTerms();
    if (marketDraft) {
      const draftPlayer = representedPlayers.find((item) => item.player.id === marketDraft.playerId)?.player;
      const draftClub = WORLD_DATABASE.clubs.find((club) => club.id === marketDraft.destinationClubId);
      if (draftPlayer && draftClub && clubSelect.value === marketDraft.destinationClubId) {
        destinationHint.textContent = "تم تجهيز عرض " + draftPlayer.name + " إلى " + draftClub.nameAr +
          " بناءً على اهتمام النادي. راجع القيمة والراتب وبنود العقد قبل الإرسال.";
      } else if (draftPlayer && draftClub) {
        destinationHint.textContent = "اهتمام " + draftClub.nameAr + " محفوظ، لكن الوجهة غير مؤهلة حاليًا وفق نافذة الانتقالات أو قواعد التسجيل.";
      }
      context.clearMarketDraft?.();
    }

    proposalForm.append(
      field("اللاعب العميل", playerSelect),
      field("النادي المستهدف", clubSelect),
      destinationHint,
      field("نوع الصفقة", typeSelect),
      amountField,
      field("الراتب الأسبوعي باليورو", wageInput),
      field("مكافأة التوقيع باليورو", bonusInput),
      periodField,
      optionField,
      mandatoryField,
      recallField,
      recallNoticeField,
      wageShareField,
      appearanceThresholdField,
      appearanceAmountField,
      goalThresholdField,
      goalAmountField,
      competitionField
    );
    submitButton = actionButton("إرسال العرض للنادي", "button-primary transfer-submit-button", () => {});
    submitButton.type = "submit";
    submitButton.disabled = clubSelect.options.length === 0;
    proposalForm.append(submitButton);
    proposalForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const type = typeSelect.value;
      const appearanceBonus = Number(appearanceThreshold.value) > 0 && Number(appearanceAmount.value) > 0
        ? { appearances: Number(appearanceThreshold.value), amountEur: Number(appearanceAmount.value) } : null;
      const goalBonus = Number(goalThreshold.value) > 0 && Number(goalAmount.value) > 0
        ? { goals: Number(goalThreshold.value), amountEur: Number(goalAmount.value) } : null;
      const common = {
        weeklyWageEur: Number(wageInput.value), signingBonusEur: Number(bonusInput.value),
        appearanceBonus, goalBonus, registrationCompetition: competitionSelect.value
      };
      const terms = type === "loan"
        ? {
            ...common,
            loanFeeEur: Number(amountInput.value),
            loanMonths: Number(periodSelect.value),
            optionToBuyEur: Number(optionInput.value),
            mandatoryBuy: mandatoryBuy.checked,
            mandatoryBuyContractYears: 3,
            recallable: recallable.checked,
            recallNoticeDays: Number(recallNotice.value),
            wageSharePercent: Number(wageShare.value)
          }
        : { ...common, feeEur: Number(amountInput.value), contractYears: Number(periodSelect.value) };
      context.createTransferProposal(playerSelect.value, clubSelect.value, type, terms);
    });
    proposalPanel.append(proposalForm);
  }

  const listPanel = node("section", "surface-card transfer-list-panel");
  listPanel.append(sectionHeading("ملفات التفاوض", "العروض المرسلة، ردود الأندية، والاتفاقات التي تنتظر التنفيذ."));
  const offerList = node("div", "transfer-deal-list");
  if (transferState.offers.length === 0) {
    offerList.append(node("p", "transfer-history-empty", "لسه مفيش عروض انتقال أو إعارة. اختار عميلًا وابدأ أول تفاوض من النموذج."));
  } else {
    transferState.offers.slice(0, 30).forEach((offer) => {
      const card = node("article", "transfer-deal-card transfer-status-" + offer.status);
      const details = node("div", "transfer-deal-details");
      const labels = { pending: "بانتظار رد النادي", countered: "النادي أرسل عرضًا مضادًا",
        agreed: "اتفاق مبدئي · جاهز للتنفيذ", completed: "تم تنفيذ الصفقة",
        rejected: "مرفوض / ملغي", expired: "انتهت الصلاحية" };
      const terms = ["agreed", "completed"].includes(offer.status) ? offer.agreedTerms : offer.terms;
      const price = offer.type === "loan"
        ? "رسوم الإعارة " + formatEuroMoney(terms.loanFeeEur) + " · " +
          (terms.mandatoryBuy ? "شراء إلزامي " : "خيار شراء ") + formatEuroMoney(terms.optionToBuyEur)
        : "قيمة الانتقال " + formatEuroMoney(terms.feeEur);
      details.append(
        node("div", "transfer-deal-title", offer.playerName + " · " + (offer.type === "loan" ? "إعارة" : "انتقال نهائي")),
        node("p", "", offer.fromClubId + " ← " + offer.toClubName),
        node("p", "", price + " · راتب أسبوعي " + formatEuroMoney(terms.weeklyWageEur)),
        node("small", "", [
          terms.appearanceBonus ? "مكافأة " + terms.appearanceBonus.appearances + " مشاركة" : "",
          terms.goalBonus ? "مكافأة " + terms.goalBonus.goals + " هدف" : "",
          "قائمة " + (terms.registrationCompetition === "continental" ? "قارية" : terms.registrationCompetition === "domestic-cup" ? "كأس" : "دوري"),
          "دور " + (terms.playingRole ?? "تناوب"),
          terms.sellOnPct ? "بند بيع مستقبلي " + formatHomeNumber(terms.sellOnPct) + "%" : "",
          "الجولة " + offer.round + " من 4 · أُرسل " + formatHomeDate(offer.createdDate)
        ].filter(Boolean).join(" · ")),
        node("span", "transfer-deal-status", labels[offer.status] ?? offer.status)
      );
      card.append(details);

      if (offer.status === "pending") {
        card.append(actionButton("محاكاة رد النادي", "button-primary", () => context.evaluateTransferOffer(offer.id)));
        card.append(actionButton("إلغاء", "button-outline", () => context.rejectTransferOffer(offer.id)));
      } else if (offer.status === "countered" && offer.counterOffer) {
        card.append(actionButton("قبول شروط النادي", "button-primary", () => context.acceptTransferCounterOffer(offer.id)));
        const counterForm = node("form", "transfer-counter-form");
        counterForm.hidden = offer.round >= 4;
        if (offer.round >= 4) {
          details.append(node("p", "transfer-window-hint", "ده آخر عرض من النادي في الجولة الرابعة؛ تقدر تقبله أو ترفضه، لكن لا توجد جولة تفاوض إضافية."));
        }
        const counterAmount = node("input", "search-input");
        counterAmount.type = "number"; counterAmount.min = "0"; counterAmount.step = "1000"; counterAmount.required = true;
        counterAmount.value = String(offer.type === "loan" ? offer.counterOffer.loanFeeEur : offer.counterOffer.feeEur);
        const counterWage = node("input", "search-input");
        counterWage.type = "number"; counterWage.min = "0"; counterWage.step = "100"; counterWage.required = true;
        counterWage.value = String(offer.counterOffer.weeklyWageEur);
        const counterBonus = node("input", "search-input");
        counterBonus.type = "number"; counterBonus.min = "0"; counterBonus.step = "1000";
        counterBonus.value = String(offer.counterOffer.signingBonusEur);
        const counterPeriod = node("select", "search-input");
        (offer.type === "loan" ? [3, 6, 9, 12, 18, 24] : [1, 2, 3, 4, 5]).forEach((value) => {
          const option = node("option", "", offer.type === "loan" ? value + " شهر" : value + " سنة");
          option.value = String(value);
          if (value === (offer.type === "loan" ? offer.counterOffer.loanMonths : offer.counterOffer.contractYears)) option.selected = true;
          counterPeriod.append(option);
        });
        const counterOption = node("input", "search-input");
        counterOption.type = "number"; counterOption.min = "0"; counterOption.step = "1000";
        counterOption.value = String(offer.counterOffer.optionToBuyEur ?? 0);
        counterForm.append(
          field(offer.type === "loan" ? "رسوم الإعارة المضادة (€)" : "قيمة الانتقال المضادة (€)", counterAmount),
          field("الراتب الأسبوعي (€)", counterWage),
          field("مكافأة التوقيع (€)", counterBonus),
          field(offer.type === "loan" ? "مدة الإعارة" : "مدة العقد", counterPeriod)
        );
        if (offer.type === "loan") counterForm.append(field("خيار الشراء (€)", counterOption));
        const counterSubmit = actionButton("إرسال عرض مضاد", "button-outline", () => {});
        counterSubmit.type = "submit";
        counterForm.append(counterSubmit);
        counterForm.addEventListener("submit", (event) => {
          event.preventDefault();
          const common = { weeklyWageEur: Number(counterWage.value), signingBonusEur: Number(counterBonus.value) };
          const retainedClauses = {
            appearanceBonus: offer.terms.appearanceBonus ?? null,
            goalBonus: offer.terms.goalBonus ?? null,
            registrationCompetition: offer.terms.registrationCompetition ?? "league"
          };
          const counterTerms = offer.type === "loan"
            ? {
                ...common, ...retainedClauses,
                loanFeeEur: Number(counterAmount.value), loanMonths: Number(counterPeriod.value),
                optionToBuyEur: Number(counterOption.value),
                mandatoryBuy: offer.terms.mandatoryBuy === true,
                mandatoryBuyContractYears: offer.terms.mandatoryBuyContractYears ?? 3,
                recallable: offer.terms.recallable === true,
                recallNoticeDays: offer.terms.recallNoticeDays ?? 14,
                wageSharePercent: offer.terms.wageSharePercent ?? 100
              }
            : { ...common, ...retainedClauses, feeEur: Number(counterAmount.value), contractYears: Number(counterPeriod.value) };
          context.submitTransferCounterOffer(offer.id, counterTerms);
        });
        card.append(counterForm, actionButton("رفض التفاوض", "button-outline", () => context.rejectTransferOffer(offer.id)));
      } else if (offer.status === "agreed") {
        card.append(actionButton("تنفيذ الصفقة", "button-primary", () => context.completeTransfer(offer.id)));
        card.append(actionButton("إلغاء الاتفاق", "button-outline", () => context.rejectTransferOffer(offer.id)));
      }
      offerList.append(card);
    });
  }
  listPanel.append(offerList);

  const movesPanel = node("section", "surface-card transfer-moves-panel");
  movesPanel.append(sectionHeading("سجل الانتقالات والإعارات", "حركة اللاعبين التي تم تنفيذها بالفعل، مع تاريخ نهاية الإعارة عند وجودها."));
  if (completedMoves.length === 0) {
    movesPanel.append(node("p", "transfer-history-empty", "لا توجد انتقالات منفذة حتى الآن."));
  } else {
    const clubNames = new Map(WORLD_DATABASE.clubs.map((club) => [club.id, club.nameAr]));
    const moveList = node("div", "transfer-move-list");
    completedMoves.slice(0, 20).forEach((move) => {
      const row = node("article", "transfer-move-row");
      row.append(
        node("strong", "", move.playerName),
        node("span", "", (clubNames.get(move.fromClubId) ?? move.fromClubId) + " ← " + (clubNames.get(move.toClubId) ?? move.toClubId)),
        node("small", "", (move.type === "loan" ? "إعارة" : "انتقال نهائي") + " · " + formatHomeDate(move.effectiveDate) +
          (move.type === "loan" ? " · عودة " + formatHomeDate(move.returnDate) + (move.status === "returned" ? " · عاد" : " · نشطة") : "")),
        node("small", "", move.type === "loan" ? "رسوم الإعارة " + formatEuroMoney(move.loanFeeEur) : "رسوم الانتقال " + formatEuroMoney(move.feeEur)),
        node("small", "", "دور " + (move.playingRole ?? "تناوب") + (move.sellOnPct ? " · بند بيع مستقبلي " + formatHomeNumber(move.sellOnPct) + "%" : ""))
      );
      if (move.type === "loan" && move.status === "active" && move.optionToBuyEur > 0 && move.mandatoryBuy !== true) {
        row.append(actionButton("تفعيل خيار الشراء · " + formatEuroMoney(move.optionToBuyEur), "button-primary", () => context.exerciseLoanOption(move.id)));
      }
      if (move.type === "loan" && move.status === "active" && move.mandatoryBuy === true) {
        row.append(node("small", "", "شراء إلزامي عند " + formatHomeDate(move.returnDate)));
      }
      if (move.type === "loan" && move.status === "active" && move.recallable === true && !move.recallReturnDate) {
        row.append(actionButton("طلب استدعاء اللاعب", "button-outline", () => context.recallLoan(move.id)));
      }
      if (move.type === "loan") {
        row.append(node("small", "", "النادي المستعير يتحمل " + (move.wageSharePercent ?? 100) + "% من الراتب الأسبوعي."));
      }
      moveList.append(row);
    });
    movesPanel.append(moveList);
  }

  const financePanel = node("section", "surface-card transfer-finance-panel");
  financePanel.append(sectionHeading("المراجعة المالية للأندية", "إيرادات سنوية متوقعة، تكلفة الرواتب والتشغيل، وصافي الموسم ورصيد الانتقالات. الأرقام افتراضية داخل المحاكاة."));
  const financeRows = WORLD_DATABASE.clubs.map((club) => ({
    club, finance: getClubTransferFinancials(club.id, transferState, currentDate)
  })).sort((a, b) => b.finance.projectedAnnualNetEur - a.finance.projectedAnnualNetEur);
  financeRows.forEach(({ club, finance }) => {
    const row = node("article", "club-finance-row");
    row.append(
      node("strong", "", club.nameAr),
      node("small", "", "الميزانية " + formatEuroMoney(finance.budgetEur) +
        " · الرواتب سنويًا " + formatEuroMoney(finance.projectedAnnualWageCostsEur)),
      node("small", "", "إيراد متوقع " + formatEuroMoney(finance.projectedAnnualRevenueEur) +
        " · تشغيل " + formatEuroMoney(finance.projectedAnnualOperatingCostsEur)),
      node("small", "", "صافي سنوي متوقع " + formatEuroMoney(finance.projectedAnnualNetEur) +
        " · رصيد المواسم " + formatEuroMoney(finance.seasonBalanceEur))
    );
    financePanel.append(row);
  });

  page.append(windowCard, summary, proposalPanel, listPanel, movesPanel, financePanel,
    node("p", "transfer-market-disclaimer", "قواعد التسجيل والنوافذ والمال هنا نماذج محاكاة مبسطة، وليست نقلًا حرفيًا للوائح الاتحادات أو بيانات مالية رسمية."));
  page.append(renderFreeAgentsPanel(context));
  return page;
}

function getTalentPipelineRecords(context) {
  const records = new Map();
  const rivalClientIds = getRivalClientIds(context.save);
  const representation = context.save.agency.representation;
  const pipeline = context.save.agency.talentPipeline;
  const add = (playerId, sourceId) => {
    const savedEntry = (pipeline?.entries ?? []).find((entry) => entry.playerId === playerId);
    const offerSnapshot = representation.offers.find((item) => item.playerId === playerId);
    const contractSnapshot = representation.contracts.find((item) => item.playerId === playerId);
    const sourcePlayer = context.players?.find((candidate) => candidate.id === playerId) ?? WORLD_PLAYERS.find((candidate) => candidate.id === playerId);
    const snapshot = savedEntry ?? offerSnapshot ?? contractSnapshot;
    const player = sourcePlayer ?? (snapshot ? {
      id: playerId,
      name: snapshot.name ?? snapshot.playerName,
      age: snapshot.age,
      club: snapshot.club,
      position: snapshot.position,
      rating: snapshot.rating,
      potential: snapshot.potential,
      country: snapshot.country ?? "غير محدد",
      league: snapshot.league ?? "غير محدد",
      value: snapshot.value ?? "غير متاح",
      role: snapshot.role ?? "غير محدد",
      status: "ملف محفوظ"
    } : null);
    if (!player || typeof player.name !== "string" || !player.name.trim()) return;
    let record = records.get(playerId);
    if (!record) {
      record = { player, sourceIds: new Set(), entry: null };
      records.set(playerId, record);
    } else if (!sourcePlayer && snapshot) {
      record.player = player;
    }
    if (sourceId) record.sourceIds.add(sourceId);
  };

  const scouting = context.save.world.scouting;
  const scoutingRoster = getScoutingRoster(scouting, context.save.world.currentDate);
  (scouting?.reports ?? []).forEach((report) => {
    (report.findings ?? []).forEach((finding) => add(finding.playerId, "scouting"));
  });
  (scouting?.observations ?? []).forEach((observation) => add(observation.playerId, "scouting"));
  context.watchlist.forEach((playerId) => add(playerId, "watchlist"));

  representation.offers
    .filter((offer) => ["pending", "countered"].includes(offer.status))
    .forEach((offer) => add(offer.playerId, "manual"));
  representation.contracts
    .filter((contract) => contract.status === "active")
    .forEach((contract) => add(contract.playerId, "manual"));
  context.save.agency.clients.forEach((playerId) => add(playerId, "manual"));

  (pipeline?.entries ?? []).forEach((entry) => {
    add(entry.playerId, null);
    const record = records.get(entry.playerId);
    if (record) {
      record.entry = entry;
      entry.sourceIds.forEach((sourceId) => record.sourceIds.add(sourceId));
    }
  });

  return [...records.values()].filter((record) => !rivalClientIds.has(record.player.id)).map((record) => {
    const playerId = record.player.id;
    const offer = representation.offers.find((item) =>
      item.playerId === playerId && ["pending", "countered"].includes(item.status)
    );
    const contract = representation.contracts.find((item) =>
      item.playerId === playerId && item.status === "active"
    );
    const isClient = context.save.agency.clients.includes(playerId) || Boolean(contract);
    const stage = isClient
      ? "client"
      : offer
        ? "negotiating"
        : record.entry?.stage ?? (record.sourceIds.has("watchlist") ? "shortlisted" : "discovered");
    const sourceLabels = [];
    if (record.sourceIds.has("scouting")) sourceLabels.push("تقارير الكشافين");
    if (record.sourceIds.has("watchlist")) sourceLabels.push("قائمة المتابعة");
    if (offer) sourceLabels.push("عرض تمثيل مفتوح");
    if (isClient) sourceLabels.push("عميل حالي");
    if (record.entry?.sourceIds.includes("manual")) sourceLabels.push("متابعة الوكالة");
    return {
      ...record,
      offer,
      contract,
      isClient,
      stage,
      sourceLabels: [...new Set(sourceLabels)],
      nextFollowUpDate: record.entry?.nextFollowUpDate ?? null,
      lastContactDate: record.entry?.lastContactDate ?? null,
      activity: record.entry?.activity ?? [],
      note: record.entry?.note ?? "",
      assignedScoutId: record.entry?.assignedScoutId ?? null,
      assignedScout: scoutingRoster.find((scout) => scout.id === record.entry?.assignedScoutId) ?? null
    };
  }).sort((a, b) => {
    const order = { negotiating: 0, contacted: 1, shortlisted: 2, discovered: 3, client: 4, archived: 5 };
    return order[a.stage] - order[b.stage] ||
      (b.player.potential - a.player.potential) ||
      a.player.name.localeCompare(b.player.name, "ar");
  });
}

function renderAgencyStaffAssignments(context) {
  const records = getTalentPipelineRecords(context);
  const roster = getScoutingRoster(context.save.world.scouting, context.save.world.currentDate);
  const assignedRecords = records.filter((item) =>
    item.assignedScoutId && !item.isClient && item.stage !== "archived"
  );
  const unassignedCount = records.filter((item) =>
    !item.isClient && item.stage !== "archived" && !item.assignedScoutId
  ).length;
  const panel = node("section", "surface-card representation-panel talent-staff-panel");
  const heading = node("div", "representation-heading");
  heading.append(
    node("div", "talent-pipeline-heading-copy"),
    node("span", "representation-count", assignedRecords.length + " ملف مكلف · " + unassignedCount + " بدون مسؤول")
  );
  heading.children[0].append(
    node("h2", "", "إدارة طاقم الاستقطاب"),
    node("p", "", "وزّع ملفات المواهب على الكشافين النشطين. الحد الأقصى لكل كشاف 6 ملفات حتى تظل المتابعة قابلة للإدارة.")
  );
  panel.append(heading);

  const rosterGrid = node("div", "talent-staff-grid");
  roster.forEach((scout) => {
    const assigned = assignedRecords.filter((item) => item.assignedScoutId === scout.id);
    const load = Math.min(100, Math.round((assigned.length / MAX_PROSPECTS_PER_SCOUT) * 100));
    const status = scout.isContractExpired
      ? "عقد منتهٍ"
      : scout.isBusy ? "في بعثة كشف" : assigned.length >= MAX_PROSPECTS_PER_SCOUT ? "مكتمل الملفات" : "متاح للتكليف";
    const card = node("article", "talent-staff-card");
    const top = node("div", "talent-staff-card-top");
    top.append(
      node("strong", "", scout.name),
      node("span", "talent-staff-status" + (scout.isContractExpired ? " is-expired" : scout.isBusy ? " is-busy" : ""), status)
    );
    const copy = node("div", "talent-staff-card-copy");
    copy.append(
      node("span", "", scout.region + " · مستوى " + scout.level),
      node("small", "", scout.specialty)
    );
    const track = node("div", "talent-staff-load-track");
    const fill = node("span", "talent-staff-load-fill");
    fill.style.width = load + "%";
    track.append(fill);
    const work = node("div", "talent-staff-workload");
    work.append(
      node("strong", "", assigned.length + " / " + MAX_PROSPECTS_PER_SCOUT + " ملفات"),
      node("small", "", scout.missionsCompleted + " بعثة مكتملة")
    );
    card.append(top, copy, work, track);
    if (assigned.length > 0) {
      const assignedList = node("div", "talent-staff-assigned-list");
      assigned.slice(0, 3).forEach((item) => {
        assignedList.append(node("span", "", item.player.name));
      });
      if (assigned.length > 3) {
        assignedList.append(node("small", "", "و " + (assigned.length - 3) + " ملفات أخرى"));
      }
      card.append(assignedList);
    } else {
      card.append(node("p", "talent-staff-empty", "لا توجد ملفات مواهب مكلف بها حاليًا."));
    }
    rosterGrid.append(card);
  });
  if (roster.length === 0) {
    rosterGrid.append(node("p", "representation-empty", "لا يوجد كشافون في طاقم الوكالة حاليًا."));
  }
  panel.append(rosterGrid);
  return panel;
}

function renderTalentPipeline(context) {
  const records = getTalentPipelineRecords(context);
  const panel = node("section", "surface-card representation-panel talent-pipeline-panel");
  const heading = node("div", "representation-heading");
  heading.append(
    node("div", "talent-pipeline-heading-copy"),
    node("span", "representation-count", records.length + " ملف موحّد")
  );
  heading.children[0].append(
    node("h2", "", "صندوق المواهب"),
    node("p", "", "كل لاعب اكتشفته أو أضفته للمتابعة أو بدأت معه تفاوضًا يظهر هنا مرة واحدة.")
  );
  panel.append(heading);

  const counts = node("div", "talent-pipeline-counts");
  [
    ["مكتشف", records.filter((item) => item.stage === "discovered").length],
    ["متابعة", records.filter((item) => ["shortlisted", "contacted"].includes(item.stage)).length],
    ["تفاوض", records.filter((item) => item.stage === "negotiating").length],
    ["عملاء", records.filter((item) => item.stage === "client").length]
  ].forEach(([label, value]) => {
    const item = node("div", "talent-pipeline-count");
    item.append(node("small", "", label), node("strong", "", String(value)));
    counts.append(item);
  });
  panel.append(counts);

  const toolbar = node("div", "talent-pipeline-toolbar");
  const search = node("input", "search-input");
  search.type = "search";
  search.placeholder = "ابحث باللاعب أو النادي أو المركز...";
  search.setAttribute("aria-label", "البحث في صندوق المواهب");
  const filter = node("select", "filter-select");
  filter.setAttribute("aria-label", "تصفية مرحلة المواهب");
  [
    ["active", "كل المواهب النشطة"],
    ["discovered", "مكتشف حديثًا"],
    ["shortlisted", "قائمة المتابعة"],
    ["contacted", "تم التواصل"],
    ["negotiating", "قيد التفاوض"],
    ["client", "عملاء الوكالة"],
    ["archived", "مؤرشفة"]
  ].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    filter.append(option);
  });
  filter.value = "active";
  const resultCount = node("span", "representation-count", "");
  resultCount.setAttribute("aria-live", "polite");
  toolbar.append(search, filter, resultCount);
  panel.append(toolbar);

  const grid = node("div", "talent-pipeline-grid");
  panel.append(grid);
  const stageLabels = {
    discovered: "مكتشف",
    shortlisted: "قائمة المتابعة",
    contacted: "تم التواصل",
    negotiating: "قيد التفاوض",
    client: "عميل حالي",
    archived: "مؤرشف"
  };
  const contactKindLabels = { call: "مكالمة", message: "رسالة", meeting: "اجتماع" };
  const contactOutcomeLabels = {
    pending: "بانتظار الرد",
    positive: "رد إيجابي",
    neutral: "رد محايد",
    negative: "رد سلبي",
    no_response: "لا يوجد رد"
  };
  const refresh = () => {
    const query = search.value.trim().toLocaleLowerCase("ar");
    const selectedStage = filter.value;
    const filtered = records.filter((item) => {
      const matchesStage = selectedStage === "active"
        ? item.stage !== "archived"
        : item.stage === selectedStage;
      const matchesQuery = [
        item.player.name, item.player.club, item.player.position,
        item.player.country, item.player.league
      ].some((value) => String(value ?? "").toLocaleLowerCase("ar").includes(query));
      return matchesStage && matchesQuery;
    });
    resultCount.textContent = filtered.length + " نتيجة";
    if (filtered.length === 0) {
      grid.replaceChildren(emptyResults(
        "صندوق المواهب فاضي حاليًا",
        "ابدأ ببعثة كشف أو أضف لاعبًا لقائمة المتابعة، وهتلاقي كل الملفات هنا.",
        "افتح شبكة الكشافين",
        () => context.navigate("scouting")
      ));
      return;
    }
    grid.replaceChildren(...filtered.map((item) => {
      const player = item.player;
      const card = node("article", "talent-pipeline-card");
      const portrait = node("div", "talent-pipeline-portrait");
      portrait.append(playerArt(player));
      const copy = node("div", "talent-pipeline-copy");
      copy.append(
        node("strong", "", player.name),
        node("span", "", player.position + " · " + player.club + " · " + player.age + " سنة"),
        node("small", "", "تقييم " + player.rating + " · إمكانيات " + player.potential),
        node("small", "talent-pipeline-sources", item.sourceLabels.join(" · ") || "متابعة الوكالة"),
        node("small", "talent-pipeline-owner", "مسؤول الملف: " + (item.assignedScout?.name ?? (item.assignedScoutId ? "موظف سابق" : "لم يتم التعيين")))
      );
      const state = node("span", "talent-pipeline-stage stage-" + item.stage, stageLabels[item.stage]);
      const followUpTask = item.entry
        ? context.save.world.tasks.find((task) =>
          task.category === "talent-follow-up" &&
          task.prospectId === item.entry.id &&
          ["open", "overdue"].includes(task.status)
        )
        : null;
      if (item.nextFollowUpDate) {
        const overdue = item.nextFollowUpDate < context.save.world.currentDate;
        const dueToday = item.nextFollowUpDate === context.save.world.currentDate;
        const followUpClass = overdue ? "is-overdue" : dueToday ? "is-due" : "";
        const followUpLabel = overdue
          ? "متابعة متأخرة منذ "
          : dueToday ? "موعد المتابعة اليوم " : "المتابعة القادمة ";
        copy.append(node("small", "talent-pipeline-followup " + followUpClass,
          followUpLabel + formatHomeDate(item.nextFollowUpDate)));
      }
      const lastContact = [...item.activity].reverse().find((event) => event.type === "contact");
      if (lastContact) {
        copy.append(node("small", "talent-pipeline-last-contact",
          "آخر تواصل: " + contactKindLabels[lastContact.kind] + " · " + contactOutcomeLabels[lastContact.outcome] +
          " · " + formatHomeDate(lastContact.date)));
      }
      if (item.note) copy.append(node("small", "talent-pipeline-note", item.note));
      const actions = node("div", "talent-pipeline-actions");
      actions.append(
        actionButton("ملف اللاعب", "button-outline talent-pipeline-profile-button", () => context.openPlayer(player)),
        actionButton(item.entry ? "إدارة المتابعة" : "إضافة لصندوق المواهب", "button-primary talent-pipeline-manage-button",
          () => context.manageTalentProspect(player))
      );
      if (followUpTask) {
        actions.append(actionButton(
          followUpTask.status === "overdue" ? "تأكيد مراجعة المتابعة المتأخرة" : "تأكيد مراجعة المتابعة",
          "button-outline talent-pipeline-complete-followup-button",
          () => context.completeTask(followUpTask.id)
        ));
      }
      if (!item.isClient && !item.offer) {
        actions.append(actionButton(lastContact ? "تسجيل تواصل" : "تواصل أولي",
          "button-outline talent-pipeline-contact-button",
          () => context.manageTalentContact(player, [...item.sourceIds])));
        if (lastContact?.outcome === "positive") {
          actions.append(actionButton("بدء تفاوض التمثيل", "button-primary talent-pipeline-offer-button",
            () => context.openRepresentationOffer(player)));
        }
      }
      if (item.activity.length > 0) {
        actions.append(actionButton("سجل النشاط", "button-outline talent-pipeline-history-button",
          () => context.openTalentProspectHistory(player)));
      }
      card.append(portrait, copy, state, actions);
      return card;
    }));
  };
  search.addEventListener("input", refresh);
  filter.addEventListener("change", refresh);
  refresh();
  return panel;
}

function renderAgencyManagementPanel(context) {
  const agency = context.save.agency;
  const management = agency.management;
  const summary = getAgencyManagementSummary(context.save);
  const financialSummary = getAgencyFinancialSummary(context.save);
  const staffModifiers = getAgencyStaffModifiers(context.save);
  const panel = node("section", "surface-card agency-management-panel");
  const heading = node("div", "representation-heading");
  heading.append(node("div", "talent-pipeline-heading-copy"), node("span", "representation-count", "إدارة وتشغيل"));
  heading.children[0].append(
    node("h2", "", "إدارة وتوسّع الوكالة"),
    node("p", "", "كوّن فريقك، افتح فروعًا جديدة، وراقب الالتزامات الأسبوعية قبل التوسع.")
  );
  panel.append(heading);

  const metrics = node("div", "agency-operations-metrics");
  [
    ["الموظفون", summary.activeStaff],
    ["الفروع النشطة", summary.activeBranches],
    ["التزامات أسبوعية", formatMoney(summary.weeklyCostsEgp)],
    ["متأخرات التشغيل", formatMoney(summary.arrearsEgp)],
    ["إيرادات التشغيل المحصلة", formatMoney(financialSummary.egp.operatingIncomePaidEgp)],
    ["مصروفات التشغيل المدفوعة", formatMoney(financialSummary.egp.operatingExpensesPaidEgp)],
    ["صافي التدفق التشغيلي", formatMoney(financialSummary.egp.netOperatingCashFlowEgp)],
    ["تمويل جديد محصل", formatMoney(financialSummary.egp.financingDrawdownEgp)],
    ["سداد التمويل", formatMoney(financialSummary.egp.financingRepaymentEgp)],
    ["دخل الرعايات أسبوعيًا", formatMoney(summary.activeSponsorshipRevenueEgp)],
    ["الدين القائم", formatMoney(summary.totalDebtEgp)],
    ["قسط التمويل الأسبوعي", formatMoney(summary.weeklyCreditRepaymentEgp)],
    ["متأخرات أقساط", summary.lateCreditFacilities],
    ["السيولة بعد الالتزامات", formatMoney(summary.cashAfterWeeklyCommitmentsEgp)],
    ["عمولات مستحقة للوكالة", formatEuroMoney(financialSummary.eur.commissionReceivableEur)],
    ["عمولات تاريخية غير مسوّاة", formatEuroMoney(financialSummary.eur.historicalCommissionUnreconciledEur)],
    ["عدد مستحقات العمولة", financialSummary.eur.commissionEntryCount],
    ["صافي التدفق النقدي الكلي", formatMoney(financialSummary.egp.totalCashFlowEgp)],
    ["صافي التدفق التمويلي", formatMoney(financialSummary.egp.netFinancingCashFlowEgp)]
  ].forEach(([label, value]) => {
    const card = node("article", "agency-operations-metric");
    card.append(node("small", "", label), node("strong", "", value));
    metrics.append(card);
  });
  panel.append(metrics);
  panel.append(node("p", "agency-management-note", CURRENCY_NOTE));

  const staffSection = node("section", "agency-operations-section");
  staffSection.append(
    node("h3", "", "فريق الوكالة"),
    node("p", "representation-intro", "رواتب الوظائف تُخصم أسبوعيًا يوم الاثنين. إنهاء التعاقد يوقف الراتب من التسوية التالية.")
  );
  const activeStaff = management.staff.filter((employee) => employee.status === "active");
  const staffList = node("div", "agency-operations-list");
  if (activeStaff.length === 0) {
    staffList.append(node("p", "representation-empty", "لسه مفيش موظفين متعيّنين. ابدأ بوظيفة تساعدك في إدارة الوكالة."));
  } else {
    activeStaff.forEach((employee) => {
      const row = node("article", "agency-operations-row");
      const copy = node("div", "representation-copy");
      copy.append(
        node("strong", "", employee.name),
        node("span", "", "راتب أسبوعي " + formatMoney(employee.weeklySalaryEgp)),
        node("small", "", "تاريخ التعيين " + formatHomeDate(employee.hiredDate))
      );
      row.append(copy, actionButton("إنهاء التعاقد", "button-outline agency-dismiss-button",
        () => context.dismissAgencyEmployee(employee.id)));
      staffList.append(row);
    });
  }
  staffSection.append(staffList);

  const hiringGrid = node("div", "agency-operations-catalog");
  AGENCY_JOB_ROLES.forEach((role) => {
    const count = activeStaff.filter((employee) => employee.roleId === role.id).length;
    const card = node("article", "agency-operations-offer");
    card.append(
      node("strong", "", role.name),
      node("p", "", role.description),
      node("small", "", "تكلفة التعيين " + formatMoney(role.hiringCostEgp)),
      node("small", "", "راتب أسبوعي " + formatMoney(role.weeklySalaryEgp)),
      node("small", "", "الموظفون في المنصب " + count + " / " + role.maxHeadcount)
    );
    const hireButton = actionButton("تعيين الموظف", "button-primary agency-hire-button",
      () => context.hireAgencyEmployee(role.id));
    hireButton.disabled = count >= role.maxHeadcount || activeStaff.length >= 6 || agency.balance < role.hiringCostEgp;
    card.append(hireButton);
    hiringGrid.append(card);
  });
  staffSection.append(hiringGrid);

  const branchesSection = node("section", "agency-operations-section");
  branchesSection.append(
    node("h3", "", "شبكة الفروع"),
    node("p", "representation-intro", "كل فرع له تكلفة افتتاح وإيجار أسبوعي ثابت. المقر الرئيسي لا يمكن إغلاقه.")
  );
  const branchList = node("div", "agency-operations-list");
  management.branches.filter((branch) => branch.status === "active").forEach((branch) => {
    const row = node("article", "agency-operations-row");
    const copy = node("div", "representation-copy");
    copy.append(
      node("strong", "", branch.name),
      node("span", "", branch.isHeadquarters ? "المقر الرئيسي" : "فرع " + branch.region),
      node("small", "", "إيجار أسبوعي " + formatMoney(branch.weeklyRentEgp))
    );
    row.append(copy);
    if (!branch.isHeadquarters) {
      row.append(actionButton("إغلاق الفرع", "button-outline agency-close-branch-button",
        () => context.closeAgencyBranch(branch.id)));
    }
    branchList.append(row);
  });
  branchesSection.append(branchList);

  const expansionGrid = node("div", "agency-operations-catalog");
  AGENCY_BRANCH_LOCATIONS.forEach((location) => {
    const active = management.branches.some((branch) =>
      branch.locationId === location.id && branch.status === "active");
    const card = node("article", "agency-operations-offer");
    card.append(
      node("strong", "", location.name),
      node("p", "", "منطقة " + location.region),
      node("small", "", "تكلفة الافتتاح " + formatMoney(location.setupCostEgp)),
      node("small", "", "إيجار أسبوعي " + formatMoney(location.weeklyRentEgp))
    );
    const openButton = actionButton(active ? "الفرع مفتوح" : "افتتاح الفرع", "button-primary agency-open-branch-button",
      () => context.openAgencyBranch(location.id));
    openButton.disabled = active || summary.activeBranches >= 4 || agency.balance < location.setupCostEgp;
    card.append(openButton);
    expansionGrid.append(card);
  });
  branchesSection.append(expansionGrid);

  const skillPanel = node("section", "agency-operations-section");
  skillPanel.append(
    node("h3", "", "تأثير الفريق على أداء الوكالة"),
    node("p", "representation-intro", "مهارات الموظفين بتدخل في قرارات التفاوض واستقطاب المواهب وحماية العملاء وجذب الرعاة.")
  );
  const skillGrid = node("div", "agency-operations-metrics");
  [
    ["قوة التفاوض", "+" + staffModifiers.negotiationBonus],
    ["دقة الاستكشاف", "+" + Math.round(staffModifiers.scoutingAccuracyBonus * 100) + "%"],
    ["حماية العملاء", "+" + staffModifiers.legalProtectionBonus],
    ["قوة العلامة", "+" + staffModifiers.brandReachBonus]
  ].forEach(([label,value]) => {
    const card = node("article", "agency-operations-metric");
    card.append(node("small", "", label),node("strong", "", value));
    skillGrid.append(card);
  });
  skillPanel.append(skillGrid,
    node("small", "agency-management-note", "مدير العمليات يخفض تكلفة التشغيل الأسبوعية بنسبة " + staffModifiers.operationsEfficiencyPct + "%.")
  );

  const sponsorshipSection = node("section", "agency-operations-section agency-sponsorship-section");
  sponsorshipSection.append(
    node("h3", "", "عقود الرعاية والشراكات"),
    node("p", "representation-intro", "وقّع اتفاقات تجارية للوكالة. مكافأة التوقيع تُضاف فورًا، والدفعات المتكررة تدخل كل يوم اثنين.")
  );
  const sponsorshipOffers = getAgencySponsorshipOffers(context.save);
  const sponsorshipGrid = node("div", "agency-operations-catalog");
  sponsorshipOffers.forEach((offer) => {
    const card = node("article", "agency-operations-offer");
    card.append(
      node("strong", "", offer.name),
      node("p", "", offer.description),
      node("small", "", "مكافأة التوقيع " + formatMoney(offer.signingBonusEgp)),
      node("small", "", "دخل أسبوعي " + formatMoney(offer.weeklyRevenueEgp)),
      node("small", "", "مدة الاتفاق " + Math.round(offer.termDays / 365) + " سنة")
    );
    const button = actionButton(offer.active ? "اتفاق نشط" : offer.available ? "توقيع اتفاق الرعاية" : offer.lockedReason,
      "button-primary agency-sponsorship-sign-button",() => context.signAgencySponsorship(offer.id));
    button.disabled = !offer.available;
    card.append(button);
    sponsorshipGrid.append(card);
  });
  sponsorshipSection.append(sponsorshipGrid);
  const activeSponsorships = (management.sponsorships ?? []).filter((deal) => deal.status === "active");
  if (activeSponsorships.length > 0) {
    const activeList = node("div", "agency-operations-list");
    activeSponsorships.forEach((deal) => {
      const row = node("article", "agency-operations-row");
      row.append(
        node("div", "representation-copy"),
        node("span", "representation-count", "دخل أسبوعي " + formatMoney(deal.weeklyRevenueEgp))
      );
      row.children[0].append(
        node("strong", "", deal.name),
        node("small", "", "ينتهي " + formatHomeDate(deal.expiresDate) +
          (deal.lastPaidDate ? " · آخر دفعة " + formatHomeDate(deal.lastPaidDate) : " · بانتظار أول دفعة"))
      );
      activeList.append(row);
    });
    sponsorshipSection.append(activeList);
  }

  const creditSection = node("section", "agency-operations-section agency-credit-section");
  creditSection.append(
    node("h3", "", "السيولة والتمويل"),
    node("p", "representation-intro", "التسهيل يزيد السيولة لكنه دين مستحق، وليس دخلًا. كل منتج يوضح الفائدة والقسط قبل التوقيع، ولا يمكن طلب تسهيل ثانٍ قبل سداد الأول."),
    node("small", "agency-management-note", "مؤشر السيولة: " +
      (summary.liquidityStatus === "attention" ? "هناك متأخرات أو أقساط متأخرة تحتاج متابعة." :
        summary.liquidityStatus === "watch" ? "السيولة المتاحة أقل من التزامات أسبوعين متوقعين." :
        "السيولة تغطي أكثر من أسبوعين من الالتزامات الحالية."))
  );
  const creditOffers = getAgencyCreditOffers(context.save);
  const creditGrid = node("div", "agency-operations-catalog");
  creditOffers.forEach((offer) => {
    const card = node("article", "agency-operations-offer");
    card.append(
      node("strong", "", offer.name),
      node("p", "", offer.description),
      node("small", "", "قيمة التمويل " + formatMoney(offer.principalEgp)),
      node("small", "", "الفائدة الثابتة " + offer.interestRatePct + "% · السداد " + offer.termWeeks + " أسبوعًا"),
      node("small", "", "إجمالي السداد " + formatMoney(offer.totalRepaymentEgp)),
      node("small", "", "القسط الأسبوعي " + formatMoney(offer.weeklyInstallmentEgp))
    );
    const button = actionButton(offer.eligible ? "طلب التسهيل" : offer.lockedReason,
      "button-primary agency-credit-request-button",() => context.takeAgencyCredit(offer.id));
    button.disabled = !offer.eligible;
    card.append(button);
    creditGrid.append(card);
  });
  creditSection.append(creditGrid);
  const activeLoans = (management.creditFacilities ?? []).filter((loan) => loan.status === "active");
  if (activeLoans.length > 0) {
    const loansList = node("div", "agency-operations-list");
    activeLoans.forEach((loan) => {
      const row = node("article", "agency-operations-row");
      const copy = node("div", "representation-copy");
      copy.append(
        node("strong", "", loan.name),
        node("span", "", "المتبقي " + formatMoney(loan.remainingEgp) + " من " + formatMoney(loan.totalRepaymentEgp)),
        node("small", "", "القسط " + formatMoney(loan.weeklyInstallmentEgp) +
          " · موعد القسط " + formatHomeDate(loan.nextPaymentDate)),
        node("small", "", "تأخير " + loan.lateWeeks + " أسبوع")
      );
      row.append(copy);
      loansList.append(row);
    });
    creditSection.append(loansList);
  }

  const competitorsSection = node("section", "agency-operations-section agency-competitors-section");
  competitorsSection.append(
    node("h3", "", "الوكالات المنافسة"),
    node("p", "representation-intro", "الوكالات الأخرى تتحرك كل أسبوع، تستهدف المواهب وترسل عروضًا مستقلة عن فتح الشاشة.")
  );
  const competitorGrid = node("div", "agency-operations-catalog");
  getAgencyCompetitorSummary(context.save).forEach((competitor) => {
    const card = node("article", "agency-operations-offer agency-competitor-card");
    card.append(
      node("strong", "", competitor.name),
      node("p", "", competitor.region + " · " + competitor.focus),
      node("small", "", "السمعة " + competitor.reputation + "/100"),
      node("small", "", competitor.clients + " عميل · " + competitor.pendingOffers + " عرض قيد الرد"),
      node("small", "", "ميزانية النشاط " + formatMoney(competitor.budgetEgp))
    );
    competitorGrid.append(card);
  });
  competitorsSection.append(competitorGrid);
  const competitiveHistory = (management.competitiveHistory ?? []).slice(0,6);
  if (competitiveHistory.length > 0) {
    const historyList = node("div", "agency-operations-list");
    competitiveHistory.forEach((entry) => {
      const row = node("article", "agency-operations-ledger-row");
      const eventLabel = entry.type === "offer-sent" ? "عرض منافس جديد" :
        entry.type === "offer-accepted" ? "ضم لاعب بواسطة منافس" : "فشل عرض منافس";
      row.append(
        node("strong", "", eventLabel),
        node("span", "", formatHomeDate(entry.date)),
        node("small", "", entry.agencyName + " · " + entry.playerName + " · " + entry.note)
      );
      historyList.append(row);
    });
    competitorsSection.append(historyList);
  }

  const clubInterestSection = node("section", "agency-operations-section agency-club-interests-section");
  const clubInterestSummary = getAgencyClubInterestSummary(context.save);
  clubInterestSection.append(
    node("h3", "", "اهتمامات الأندية بعملائك"),
    node("p", "representation-intro", "محرك الأندية يراقب عملاء الوكالة كل أسبوع ويحدد الأندية التي قد تحتاج خدماتهم. الاهتمام ليس عرض انتقال رسميًا حتى يصل لمرحلة تفاوض من سوق الانتقالات.")
  );
  const interestMetrics = node("div", "agency-operations-metrics");
  [
    ["إجمالي الاهتمامات", clubInterestSummary.total],
    ["متابعة", clubInterestSummary.monitoring],
    ["استفسارات خلال نافذة", clubInterestSummary.enquiries]
  ].forEach(([label,value]) => {
    const card = node("article", "agency-operations-metric");
    card.append(node("small", "", label),node("strong", "", value));
    interestMetrics.append(card);
  });
  clubInterestSection.append(interestMetrics);
  const interestList = node("div", "agency-operations-list");
  const clubInterests = (management.clubInterests ?? [])
    .filter((interest) => ["monitoring","enquiry"].includes(interest.status))
    .slice(0,10);
  if (clubInterests.length === 0) {
    interestList.append(node("p", "representation-empty", "لا توجد اهتمامات مسجلة حتى الآن. ستظهر بعد تقدم المسيرة وقيام الأندية بمراجعة عملائك."));
  } else {
    clubInterests.forEach((interest) => {
      const row = node("article", "agency-operations-row agency-club-interest-row");
      const copy = node("div", "representation-copy");
      const club = WORLD_DATABASE.clubs.find((item) => item.id === interest.clubId);
      const performanceSnapshot = interest.performanceSnapshot ?? null;
      const mediaSnapshot = interest.mediaSnapshot ?? null;
      const mediaTierLabels = {
        limited: "حضور محدود",
        rising: "صاعد",
        prominent: "بارز",
        star: "نجم إعلامي"
      };
      const seasonAppearances = performanceSnapshot?.appearances ?? interest.seasonAppearances ?? 0;
      const seasonGoals = performanceSnapshot?.goals ?? interest.seasonGoals ?? 0;
      const seasonAssists = performanceSnapshot?.assists ?? interest.seasonAssists ?? 0;
      const averageMatchRating = performanceSnapshot?.averageMatchRating ?? interest.averageMatchRating ?? null;
      const awardLabels = (performanceSnapshot?.awardLabels ?? []).map((award) => ({
        "player-of-season": "أفضل لاعب",
        "golden-boot": "هداف البطولة",
        "top-assists": "الأكثر صناعة"
      }[award] ?? award));
      copy.append(
        node("strong", "", interest.clubName + " · " + interest.playerName),
        node("span", "", (club?.nameAr ?? "نادي") + " · " + interest.position + " · ملاءمة " + interest.fitScore + "/100"),
        ...(seasonAppearances > 0 ? [node("small", "", "أداء الموسم: " +
          seasonAppearances + " مشاركة · " + seasonGoals + " أهداف · " +
          seasonAssists + " صناعة · " +
          (averageMatchRating === null ? "لا يوجد متوسط تقييم" : averageMatchRating + "/10") +
          (awardLabels.length > 0 ? " · " + awardLabels.join("، ") : ""))] : []),
        ...(mediaSnapshot ? [node("small", "", "السمعة الإعلامية: " +
          mediaSnapshot.score + "/100 · " + (mediaTierLabels[mediaSnapshot.tierKey] ?? "حضور محدود") +
          " · تأثير +" + mediaSnapshot.clubInterestBonus + " على الملاءمة")] : []),
        node("small", "", "ميزانية انتقال النادي " + formatEuroMoney(interest.clubBudgetEur) +
          " · قيمة تقديرية للاعب " + formatEuroMoney(interest.estimatedFeeEur)),
        node("small", "", interest.status === "enquiry"
          ? "النافذة مفتوحة حتى " + formatHomeDate(interest.transferWindowEndDate)
          : "متابعة مستقبلية · ينتهي الاهتمام " + formatHomeDate(interest.expiresDate))
      );
      const existingOffer = context.transferState.offers.find((offer) =>
        offer.playerId === interest.playerId && offer.toClubId === interest.clubId &&
        ["pending","countered","agreed"].includes(offer.status)
      );
      const startNegotiation = actionButton(
        existingOffer ? "تفاوض قائم" : interest.status === "enquiry" ? "ابدأ التفاوض" : "انتظر فتح النافذة",
        "button-outline agency-club-interest-action",
        () => context.openMarketForInterest(interest)
      );
      startNegotiation.disabled = Boolean(existingOffer) || interest.status !== "enquiry";
      row.append(
        copy,
        node("span", "representation-count", interest.status === "enquiry" ? "استفسار" : "متابعة"),
        startNegotiation
      );
      interestList.append(row);
    });
  }
  clubInterestSection.append(interestList);

  const ledgerPanel = node("section", "agency-operations-section");
  ledgerPanel.append(node("h3", "", "السجل المالي الموحد"));
  ledgerPanel.append(node("p", "agency-management-note", CURRENCY_NOTE));
  const entries = financialSummary.ledger.slice(0, 12);
  if (entries.length === 0) {
    ledgerPanel.append(node("p", "representation-empty", "أي حركة رعاية أو تشغيل أو تمويل أو عمولة مستحقة هتظهر هنا."));
  } else {
    const list = node("div", "agency-operations-list");
    entries.forEach((entry) => {
      const row = node("article", "agency-operations-ledger-row");
      const amountText = entry.currency === "EUR" ? formatEuroMoney(entry.amount) : formatMoney(entry.amount);
      const paymentText = entry.currency === "EUR"
        ? entry.status === "receivable"
          ? "مستحق " + amountText + " · غير محصل"
          : "قيمة " + amountText + " · حالة التحصيل غير موثقة"
        : "المبلغ " + amountText + " · المدفوع " + formatMoney(entry.paidAmount) +
          (entry.outstandingAmount > 0 ? " · المتبقي " + formatMoney(entry.outstandingAmount) : "");
      row.append(
        node("strong", "", entry.description),
        node("span", "", formatHomeDate(entry.date) + " · " + (entry.currency === "EUR" ? "يورو" : "جنيه")),
        node("small", "", paymentText)
      );
      list.append(row);
    });
    ledgerPanel.append(list);
  }
  panel.append(staffSection, skillPanel, branchesSection, sponsorshipSection, creditSection, competitorsSection, clubInterestSection, ledgerPanel);
  return panel;
}

function renderAgency(context) {
  const page = node("div", "page-content rebuild-screen agency-screen");
  page.append(
    node("p", "eyebrow rebuild-page-kicker", "إدارة أعمالك"),
    node("h1", "page-title rebuild-page-title", "الوكالة"),
    node("p", "page-subtitle rebuild-page-subtitle", "ابنِ قائمة عملائك، وتفاوض على شروط التمثيل.")
  );
  const agencyHint = context.firstVisitHint ? context.firstVisitHint("agency") : null;
  if (agencyHint) page.append(agencyHint);

  // المرحلة 2 من وكيل: تبويبات المالية/الموظفون/المكتب فوق صفحة الوكالة
  // الحالية — باقي الصفحة (العقود والموظفين والإدارة) كما هي تحتها.
  if (context.wakilEnabled) {
    // بطاقة هوية الوكيل (النمط #8): المستوى والسمعة والمهارات فوق.
    page.append(buildAgentIdentityCard(context));
    page.append(renderWakilAgencyTabs(context));
  }

  const agency = context.save.agency;
  const representation = agency.representation;
  const activeContracts = representation.contracts.filter((contract) => contract.status === "active");
  const openOffers = representation.offers.filter((offer) => ["pending", "countered"].includes(offer.status));
  const interactions = Array.isArray(representation.interactions) ? representation.interactions : [];
  const openInteractions = interactions.filter((item) => ["pending_response", "scheduled"].includes(item.status));
  const rivalClientIds = getRivalClientIds(context.save);
  const prospects = context.players
    .filter((player) => !rivalClientIds.has(player.id) && !agency.clients.includes(player.id) &&
      !openOffers.some((offer) => offer.playerId === player.id))
    .sort((a, b) => b.potential - a.potential || b.rating - a.rating);

  const personalityLabels = {
    ambitious: "طموح",
    loyal: "وفيّ",
    pragmatic: "عملي",
    cautious: "حذر",
    professional: "احترافي"
  };

  const overview = node("section", "agency-overview");
  const monogram = node("div", "agency-monogram", "FA");
  const summary = node("div", "agency-summary");
  summary.append(
    node("span", "agency-label", "وكالتك"),
    node("h2", "", agency.name),
    node("p", "", "وكالة مستقلة · إدارة التمثيل والعلاقات")
  );
  overview.append(
    monogram,
    summary,
    actionButton("حفظ التقدم", "button-primary", context.saveCareer),
    actionButton("ابدأ وكالة جديدة", "new-agency-button", context.openNewAgency)
  );

  const cards = node("div", "metrics-grid agency-metrics");
  cards.append(
    metricCard("الرصيد", formatMoney(agency.balance), "الأموال المتاحة", "◈", "purple"),
    metricCard("العملاء", agency.clients.length, "لاعبون ممثلون", "◎", "cyan"),
    metricCard("العقود النشطة", activeContracts.length, "عقود تمثيل سارية", "▤", "gold"),
    metricCard("سمعة الوكالة", getAgencyReputationScore(representation) + "/100", "سمعة الوكالة بين اللاعبين", "★", "cyan")
  );

  const talentPipelinePanel = renderTalentPipeline(context);
  const staffAssignmentsPanel = renderAgencyStaffAssignments(context);
  const managementPanel = renderAgencyManagementPanel(context);

  const contractsPanel = node("section", "surface-card representation-panel");
  const contractsHeading = node("div", "representation-heading");
  const contractsCount = node("span", "representation-count", activeContracts.length + " عقد نشط");
  contractsHeading.append(node("h2", "", "عملاء الوكالة"), contractsCount);
  contractsPanel.append(contractsHeading);

  const clientToolbar = node("div", "representation-client-toolbar");
  const clientSearch = node("input", "search-input");
  clientSearch.type = "search";
  clientSearch.placeholder = "ابحث عن عميل بالاسم أو النادي أو المركز...";
  clientSearch.setAttribute("aria-label", "البحث في عملاء الوكالة");
  clientToolbar.append(clientSearch);
  const contractList = node("div", "representation-list");
  const renderContracts = () => {
    const query = clientSearch.value.trim().toLocaleLowerCase("ar");
    const filteredContracts = activeContracts.filter((contract) =>
      [contract.playerName, contract.position, contract.club]
        .some((value) => String(value ?? "").toLocaleLowerCase("ar").includes(query))
    );
    contractsCount.textContent = filteredContracts.length + " من " + activeContracts.length + " عقد نشط";
    if (activeContracts.length === 0) {
      contractList.replaceChildren(node("p", "representation-empty", "لسه مفيش عقود تمثيل موقعة. اختار لاعب من قائمة الاستقطاب وابدأ التفاوض."));
      return;
    }
    if (filteredContracts.length === 0) {
      contractList.replaceChildren(emptyResults(
        "مش لاقيين عميل مطابق",
        "جرّب اسم لاعب أو نادي أو مركز مختلف.",
        "مسح البحث",
        () => {
          clientSearch.value = "";
          renderContracts();
          clientSearch.focus();
        }
      ));
      return;
    }
    contractList.replaceChildren(...filteredContracts.map((contract) => {
      const row = node("article", "representation-row representation-contract-row");
      const copy = node("div", "representation-copy");
      const effectiveExpiry = getRepresentationContractExpiry(contract);
      const commissionRate = getRepresentationContractCommission(contract, context.save.world.currentDate);
      const representationType = getRepresentationContractType(contract, context.save.world.currentDate);
      const relationshipLabel = getRepresentationRelationshipLabel(contract.relationshipScore);
      const remainingDays = Math.round((Date.parse(effectiveExpiry + "T00:00:00.000Z") -
        Date.parse(context.save.world.currentDate + "T00:00:00.000Z")) / 86400000);
      const hasOpenRenewal = openOffers.some((offer) =>
        offer.kind === "renewal" && offer.renewalContractId === contract.id
      );
      copy.append(
        node("strong", "", contract.playerName),
        node("span", "", contract.position + " · " + contract.club + " · " + contract.age + " سنة"),
        node("small", "", (representationType === "exclusive" ? "تمثيل حصري" : "تمثيل غير حصري") +
          " · عمولتك " + commissionRate + "% · حتى " + formatHomeDate(effectiveExpiry)),
        node("small", "", "الثقة " + contract.relationshipScore + "/100 · العلاقة " + relationshipLabel),
        node("small", "", hasOpenRenewal
          ? "يوجد تفاوض تجديد مفتوح"
          : remainingDays <= 90
            ? "متبقي " + Math.max(0, remainingDays) + " يومًا · متاح للتجديد"
            : "متبقي " + remainingDays + " يومًا على العقد")
      );
      const actions = node("div", "representation-actions");
      actions.append(actionButton("ملف العميل", "button-outline representation-client-dossier-button", () => context.openRepresentationClientDossier(contract.id)));
      actions.append(actionButton("رسالة", "button-outline representation-message-button", () => context.sendRepresentationInteraction(contract.id, "message")));
      actions.append(actionButton("اتصال", "button-outline representation-call-button", () => context.sendRepresentationInteraction(contract.id, "call")));
      actions.append(actionButton("اجتماع", "button-outline representation-meeting-button", () => context.openRepresentationMeeting(contract.id)));
      if (remainingDays >= 1 && remainingDays <= 90 && !hasOpenRenewal) {
        actions.append(actionButton("تجديد العقد", "button-primary representation-renew-button", () => context.openRepresentationRenewal(contract.id)));
      }
      actions.append(actionButton("إنهاء التمثيل", "button-outline representation-terminate-button", () => context.terminateRepresentationContract(contract.id)));
      row.append(copy, actions);
      return row;
    }));
  };
  clientSearch.addEventListener("input", renderContracts);
  renderContracts();
  contractsPanel.append(clientToolbar, contractList);

  const interactionsPanel = node("section", "surface-card representation-panel representation-interactions-panel");
  const interactionsHeading = node("div", "representation-heading");
  interactionsHeading.append(
    node("h2", "", "الرسائل والمواعيد"),
    node("span", "representation-count", openInteractions.length + " متابعة مفتوحة")
  );
  interactionsPanel.append(interactionsHeading);
  if (openInteractions.length === 0) {
    interactionsPanel.append(node("p", "representation-empty", "مفيش رسائل مستنية رد أو اجتماعات مجدولة. ابعت رسالة أو حدد اجتماع من بطاقة العميل."));
  } else {
    const followupList = node("div", "representation-list");
    openInteractions.forEach((interaction) => {
      const row = node("article", "representation-row representation-interaction-row");
      const copy = node("div", "representation-copy");
      const kindLabel = interaction.kind === "meeting" ? "اجتماع" : interaction.kind === "call" ? "مكالمة" : "رسالة";
      const stateLabel = interaction.kind === "meeting"
        ? "موعد الاجتماع " + formatHomeDate(interaction.dueDate)
        : "موعد الرد المتوقع " + formatHomeDate(interaction.dueDate);
      copy.append(
        node("strong", "", interaction.playerName + " · " + kindLabel),
        node("span", "", stateLabel),
        node("small", "", interaction.status === "scheduled"
          ? "الاجتماع متحدد؛ سجل نتيجته من يوم الموعد وحتى 7 أيام بعده."
          : "بانتظار رد اللاعب. الرد هيتسجل تلقائيًا عند تقدم التاريخ.")
      );
      row.append(copy);
      if (interaction.kind === "meeting" && context.save.world.currentDate >= interaction.dueDate) {
        row.append(actionButton("تسجيل نتيجة الاجتماع", "button-primary representation-meeting-complete-button", () => context.openRepresentationMeetingOutcome(interaction.id)));
      }
      followupList.append(row);
    });
    interactionsPanel.append(followupList);
  }
  const recentInteractions = interactions.filter((item) => item.status === "resolved" || item.status === "missed").slice(0, 5);
  if (recentInteractions.length > 0) {
    interactionsPanel.append(node("p", "representation-intro", "آخر التفاعلات"));
    const recentList = node("div", "representation-history-list");
    recentInteractions.forEach((interaction) => {
      const outcomeLabel = interaction.status === "missed"
        ? "اجتماع فائت"
        : interaction.kind === "meeting"
          ? interaction.outcome === "positive" ? "اجتماع ناجح" : interaction.outcome === "neutral" ? "اجتماع محايد" : "اجتماع سلبي"
          : interaction.outcome === "positive" ? "رد إيجابي" : interaction.outcome === "neutral" ? "رد محايد" : "رد سلبي";
      const row = node("div", "representation-history-row");
      row.append(
        node("strong", "", outcomeLabel),
        node("span", "", interaction.playerName + " · " + formatHomeDate(interaction.resolvedDate))
      );
      recentList.append(row);
    });
    interactionsPanel.append(recentList);
  }

  const offersPanel = node("section", "surface-card representation-panel");
  const offersHeading = node("div", "representation-heading");
  offersHeading.append(
    node("h2", "", "التفاوض والعروض"),
    node("span", "representation-count", openOffers.length + " عرض مفتوح")
  );
  offersPanel.append(offersHeading);
  const offerList = node("div", "representation-list");
  if (openOffers.length === 0) {
    offerList.append(node("p", "representation-empty", "لا توجد عروض معلقة. العروض الجديدة هتظهر هنا لمتابعة رد اللاعب."));
  } else {
    openOffers.forEach((offer) => {
      const row = node("article", offer.status === "countered"
        ? "representation-row representation-offer-row is-countered"
        : "representation-row representation-offer-row");
      const copy = node("div", "representation-copy");
      const profile = offer.playerPreferences ?? getPlayerRepresentationProfile({
        id: offer.playerId, age: offer.age, rating: offer.rating, potential: offer.potential
      });
      const personality = personalityLabels[profile.personality] ?? "متوازن";
      copy.append(
        node("strong", "", offer.playerName + (offer.kind === "renewal" ? " · تجديد عقد" : "")),
        node("span", "", "عرض الوكالة: عمولة " + offer.commissionRate + "% · " + Math.round(offer.termDays / 365) + " سنة"),
        node("small", "", offer.status === "countered"
          ? "اللاعب يطلب: عمولة " + offer.counterOffer.commissionRate + "% · " + Math.round(offer.counterOffer.termDays / 365) + " سنة"
          : "بانتظار رد اللاعب · صالح حتى " + formatHomeDate(offer.expiresDate)),
        node("small", "", "شخصية " + personality + " · الجولة " + offer.round + " من 3")
      );
      const actions = node("div", "representation-actions");
      if (offer.status === "pending") {
        actions.append(actionButton("متابعة رد اللاعب", "button-outline representation-evaluate-button", () => context.evaluateRepresentationOffer(offer.id)));
        actions.append(actionButton("سحب العرض", "button-outline representation-reject-button", () => context.rejectRepresentationOffer(offer.id)));
      } else {
        actions.append(actionButton(offer.kind === "renewal" ? "قبول شروط التجديد" : "قبول شروط اللاعب", "button-primary representation-accept-button", () => context.acceptRepresentationCounter(offer.id)));
        actions.append(actionButton("عرض مضاد", "button-outline representation-counter-button", () => context.openRepresentationCounter(offer.id)));
        actions.append(actionButton("رفض العرض", "button-outline representation-reject-button", () => context.rejectRepresentationOffer(offer.id)));
      }
      row.append(copy, actions);
      offerList.append(row);
    });
  }
  offersPanel.append(offerList);

  const prospectsPanel = node("section", "surface-card representation-panel");
  const prospectsHeading = node("div", "representation-heading");
  prospectsHeading.append(
    node("h2", "", "استقطاب لاعبين"),
    node("span", "representation-count", prospects.length + " لاعب متاح")
  );
  prospectsPanel.append(
    prospectsHeading,
    node("p", "representation-intro", "كل لاعب له شخصية وطموح وولاء واحترافية تؤثر على عمولته والمدة التي يقبلها.")
  );
  const prospectToolbar = node("div", "representation-prospect-toolbar");
  const prospectSearch = node("input", "search-input");
  prospectSearch.type = "search";
  prospectSearch.placeholder = "ابحث عن لاعب بالاسم أو النادي أو المركز...";
  prospectSearch.setAttribute("aria-label", "البحث عن لاعب لضمّه");
  const prospectSort = node("select", "filter-select");
  prospectSort.setAttribute("aria-label", "ترتيب اللاعبين المتاحين");
  [
    ["potential", "الأعلى إمكانيات"],
    ["rating", "الأعلى تقييمًا"],
    ["youngest", "الأصغر سنًا"]
  ].forEach(([value, label]) => {
    const option = node("option", "", label);
    option.value = value;
    prospectSort.append(option);
  });
  const prospectCount = node("span", "representation-count", "");
  prospectCount.setAttribute("aria-live", "polite");
  prospectToolbar.append(prospectSearch, prospectSort, prospectCount);

  const prospectGrid = node("div", "representation-prospect-grid");
  const renderProspects = () => {
    const query = prospectSearch.value.trim().toLocaleLowerCase("ar");
    const filtered = prospects.filter((player) =>
      [player.name, player.club, player.position, player.country, player.league]
        .some((value) => String(value ?? "").toLocaleLowerCase("ar").includes(query))
    );
    filtered.sort((a, b) => {
      if (prospectSort.value === "rating") return b.rating - a.rating || b.potential - a.potential;
      if (prospectSort.value === "youngest") return a.age - b.age || b.potential - a.potential;
      return b.potential - a.potential || b.rating - a.rating;
    });
    prospectCount.textContent = formatHomeNumber(filtered.length) + " لاعب";
    if (filtered.length === 0) {
      prospectGrid.replaceChildren(emptyResults(
        "مش لاقيين لاعب مطابق",
        "غيّر كلمة البحث أو امسحها لعرض كل اللاعبين المتاحين.",
        "مسح البحث",
        () => {
          prospectSearch.value = "";
          renderProspects();
          prospectSearch.focus();
        }
      ));
      return;
    }
    prospectGrid.replaceChildren(...filtered.map((player) => {
      const profile = getPlayerRepresentationProfile(player);
      const card = node("article", "representation-prospect-card");
      const portrait = node("div", "representation-prospect-portrait");
      portrait.append(playerArt(player));
      const copy = node("div", "representation-copy");
      copy.append(
        node("strong", "", player.name),
        node("span", "", player.position + " · " + player.club),
        node("small", "", player.age + " سنة · تقييم " + player.rating + " · إمكانيات " + player.potential),
        node("small", "", "شخصية " + personalityLabels[profile.personality] +
          " · طموح " + profile.ambition + "/5 · ولاء " + profile.loyalty + "/5"),
        node("small", "", "احترافية " + profile.professionalism + "/5")
      );
      card.append(
        portrait,
        copy,
        actionButton("عرض تمثيل", "button-primary representation-offer-button", () => context.openRepresentationOffer(player))
      );
      return card;
    }));
  };
  prospectSearch.addEventListener("input", renderProspects);
  prospectSort.addEventListener("change", renderProspects);
  renderProspects();
  prospectsPanel.append(prospectToolbar, prospectGrid);

  const historyPanel = node("section", "surface-card representation-panel");
  const historyHeading = node("div", "representation-heading");
  historyHeading.append(
    node("h2", "", "سجل التعاملات"),
    node("span", "representation-count", representation.history.length + " سجل")
  );
  historyPanel.append(historyHeading);
  if (representation.history.length === 0) {
    historyPanel.append(node("p", "representation-empty", "كل عرض أو تفاوض أو توقيع هيتسجل هنا."));
  } else {
    const historyList = node("div", "representation-history-list");
    historyPanel.append(historyList);
    representation.history.slice(0, 10).forEach((entry) => {
      const row = node("div", "representation-history-row");
      const labels = {
        "offer-sent": "إرسال عرض",
        "player-countered": "عرض مضاد من اللاعب",
        "agency-countered": "عرض مضاد من الوكالة",
        "offer-accepted": "قبول العرض",
        "offer-rejected": "رفض العرض",
        "offer-expired": "انتهاء صلاحية العرض",
        "contract-signed": "توقيع عقد",
        "contract-renewed": "تجديد عقد",
        "renewal-offer-sent": "إرسال عرض تجديد",
        "message-sent": "إرسال رسالة",
        "message-replied": "رد اللاعب",
        "meeting-scheduled": "تحديد اجتماع",
        "meeting-completed": "إنهاء اجتماع",
        "meeting-missed": "اجتماع فائت",
        "contract-terminated": "إنهاء عقد",
        "contract-expired": "انتهاء عقد"
      };
      row.append(
        node("strong", "", labels[entry.type] ?? entry.type),
        node("span", "", entry.playerName + " · " + formatHomeDate(entry.date)),
        node("small", "", entry.note)
      );
      historyList.append(row);
    });
  }

  const roadmap = node("section", "surface-card roadmap-card");
  roadmap.append(
    node("h2", "", "تطور الوكالة"),
    roadmapRow("تأسيس الوكالة", "تم إعداد البنية الأساسية", true),
    roadmapRow("اكتشاف المواهب", "شبكة الكشافين والبعثات معتمدة", true),
    roadmapRow("عقود التمثيل", "المرحلة الحالية", true),
    roadmapRow("سوق الانتقالات والتفاوض مع الأندية", "المرحلة الثامنة", false)
  );
  page.append(overview, cards, managementPanel, talentPipelinePanel, staffAssignmentsPanel, contractsPanel, interactionsPanel, offersPanel, prospectsPanel, historyPanel, roadmap);
  return page;
}

function roadmapRow(title, detail, active) {
  const row = node("div", "roadmap-row");
  row.append(node("span", active ? "roadmap-dot is-active" : "roadmap-dot"), node("div", "roadmap-copy"));
  row.children[1].append(node("strong", "", title), node("span", "", detail));
  return row;
}

export function mountApp(root) {
  const loaded = readSave();
  const save = loaded.status === "loaded" ? loaded.save : createInitialSave();
  // المرحلة 3: ترحيل TransferRoom من المفتاح المنفصل إلى داخل الحفظ
  // (world.transferRoom) — لمرة واحدة عند التحميل، في الذاكرة فقط،
  // ويُحفظ مع أول writeSave تالٍ. حفظ v9 قديم بلا الحقل لا يتأثر.
  // الترحيل نفسه تغيير غير محفوظ: يُعلَّم متسخًا فيُحفظ تلقائيًا.
  const transferRoomMigration = migrateTransferRoomToSave(save);
  const loadedWatchlist = readWatchlist();
  const state = {
    view: "dashboard",
    save,
    marketDraft: null,
    isSaved: loaded.status === "loaded" && !loaded.migrated,
    canWrite: loaded.status === "new" || loaded.status === "loaded",
    // تغييرات في الذاكرة بلا حفظ بعد (قوائم TransferRoom، ترحيلها).
    // الحفظ التلقائي وحفظ الإغلاق يعملان فقط حين يكون true — فلا
    // يُكتب فوق حفظ بدّله مصدر خارجي بعد التحميل (تبويب آخر، اختبار).
    isDirty: transferRoomMigration.migrated === true,
    watchlist: new Set(loadedWatchlist.ids),
    canPersistWatchlist: loadedWatchlist.status === "new" || loadedWatchlist.status === "loaded",
    toastMessage: "",
    toastTimer: null
  };

  function toast(message) {
    state.toastMessage = message;
    let toastElement = root.querySelector(".toast-message");
    if (!toastElement) {
      toastElement = node("div", "toast-message");
      toastElement.setAttribute("role", "status");
      toastElement.setAttribute("aria-live", "polite");
      root.append(toastElement);
    }
    toastElement.textContent = message;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      state.toastMessage = "";
      root.querySelector(".toast-message")?.remove();
    }, 2800);
  }

  function addToWatchlist(player) {
    if (state.watchlist.has(player.id)) return true;
    state.watchlist.add(player.id);

    if (!state.canPersistWatchlist) {
      toast("تمت الإضافة لهذه الجلسة فقط؛ لم نكتب فوق ملف قائمة متابعة غير صالح أو غير متاح.");
      return true;
    }

    try {
      writeWatchlist([...state.watchlist]);
      toast("تمت إضافة " + player.name + " لقائمة المتابعة.");
      return true;
    } catch (error) {
      state.watchlist.delete(player.id);
      toast("تعذر حفظ قائمة المتابعة: " + error.message);
      return false;
    }
  }

  function signScoutingContract(scoutId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نوقّع عقدًا."); return; }
    const previousSave = state.save;
    const result = signScoutingContractInEngine(state.save, scoutId);
    if (!result.changed) { toast(result.error); return; }
    state.save = result.save;
    if (saveCareer()) { render(); toast("تم توقيع العقد السنوي مقابل " + formatMoney(result.fee) + " حتى " + formatHomeDate(result.contractExpiresOn) + "."); } else state.save = previousSave;
  }

  function manageTalentProspect(player) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نغيّر صندوق المواهب."); return; }
    const existing = getTalentProspect(state.save.agency.talentPipeline, player.id);
    const form = node("div", "talent-prospect-form");
    const intro = node("p", "modal-copy", "سجّل مرحلة اللاعب وملاحظاتك وموعد المتابعة القادم. الملف يظل مرتبطًا بمعرّف اللاعب نفسه.");
    const stage = node("select", "filter-select");
    stage.setAttribute("aria-label", "مرحلة متابعة اللاعب");
    [
      ["discovered", "مكتشف"],
      ["shortlisted", "قائمة المتابعة"],
      ["contacted", "تم التواصل"],
      ["archived", "أرشفة الملف"]
    ].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      stage.append(option);
    });
    stage.value = existing?.stage ?? "shortlisted";
    const assignedStaff = node("select", "filter-select");
    assignedStaff.setAttribute("aria-label", "مسؤول ملف اللاعب");
    const unassignedOption = node("option", "", "بدون مسؤول استقطاب");
    unassignedOption.value = "";
    assignedStaff.append(unassignedOption);
    const roster = getScoutingRoster(state.save.world.scouting, state.save.world.currentDate);
    const pipelineEntries = state.save.agency.talentPipeline?.entries ?? [];
    const activeClientIds = new Set(state.save.agency.clients);
    state.save.agency.representation.contracts
      .filter((contract) => contract.status === "active")
      .forEach((contract) => activeClientIds.add(contract.playerId));
    roster.forEach((scout) => {
      const load = pipelineEntries.filter((entry) =>
        entry.assignedScoutId === scout.id &&
        entry.playerId !== player.id &&
        entry.stage !== "archived" &&
        !activeClientIds.has(entry.playerId)
      ).length;
      const option = node("option", "", scout.name + " · " + load + "/" + MAX_PROSPECTS_PER_SCOUT +
        (scout.isContractExpired ? " · عقد منتهٍ" : scout.isBusy ? " · في بعثة" : ""));
      option.value = scout.id;
      option.disabled = scout.isContractExpired || (load >= MAX_PROSPECTS_PER_SCOUT && existing?.assignedScoutId !== scout.id);
      assignedStaff.append(option);
    });
    assignedStaff.value = existing?.assignedScoutId ?? "";
    assignedStaff.disabled = stage.value === "archived";
    const note = node("textarea", "search-input");
    note.setAttribute("aria-label", "ملاحظات الوكالة");
    note.maxLength = 500;
    note.rows = 3;
    note.value = existing?.note ?? "";
    note.placeholder = "اكتب ملخص المكالمة أو المطلوب في الخطوة القادمة...";
    const followUp = node("input", "search-input");
    followUp.type = "date";
    followUp.setAttribute("aria-label", "موعد المتابعة القادمة");
    followUp.min = state.save.world.currentDate;
    followUp.value = existing?.nextFollowUpDate ?? "";
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field representation-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("مرحلة اللاعب", stage);
    addField("مسؤول ملف اللاعب", assignedStaff);
    addField("موعد المتابعة القادمة", followUp);
    addField("ملاحظات الوكالة", note);
    stage.addEventListener("change", () => {
      if (stage.value === "archived") assignedStaff.value = "";
      assignedStaff.disabled = stage.value === "archived";
    });
    const saveButton = actionButton("حفظ متابعة المواهب", "button-primary talent-prospect-save-button", () => {
      const sourceIds = [...(existing?.sourceIds ?? [])];
      const hasScoutingRecord = (state.save.world.scouting?.reports ?? [])
        .some((report) => (report.findings ?? []).some((finding) => finding.playerId === player.id)) ||
        (state.save.world.scouting?.observations ?? []).some((item) => item.playerId === player.id);
      if (hasScoutingRecord) sourceIds.push("scouting");
      if (state.watchlist.has(player.id)) sourceIds.push("watchlist");
      if (sourceIds.length === 0) sourceIds.push("manual");
      const previousSave = state.save;
      const result = upsertTalentProspect(state.save, player, {
        sourceIds: [...new Set(sourceIds)],
        stage: stage.value,
        note: note.value,
        nextFollowUpDate: followUp.value || null
      });
      if (!result.changed) { toast(result.error); return; }
      const assignment = assignTalentProspectStaff(
        result.save,
        player.id,
        stage.value === "archived" ? null : (assignedStaff.value || null)
      );
      if (assignment.error) { toast(assignment.error); return; }
      state.save = assignment.changed ? assignment.save : result.save;
      if (saveCareer()) {
        root.querySelector(".modal-overlay .icon-button")?.click();
        render();
        toast("تم حفظ متابعة " + player.name + " في صندوق المواهب.");
      } else state.save = previousSave;
    });
    form.append(intro, saveButton);
    openModal("متابعة لاعب في صندوق المواهب", [form], "إلغاء");
  }


  function manageTalentContact(player, sourceIds = []) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نسجل التواصل."); return; }
    const existing = getTalentProspect(state.save.agency.talentPipeline, player.id);
    const form = node("div", "talent-prospect-form talent-contact-form");
    form.append(node("p", "modal-copy",
      "سجّل مكالمة أو رسالة أو اجتماعًا أوليًا. ده نشاط متابعة فقط، ومش بيحوّل اللاعب لعميل أو ينشئ عقد تمثيل."));
    const kind = node("select", "filter-select");
    kind.setAttribute("aria-label", "طريقة التواصل");
    [["message", "رسالة"], ["call", "مكالمة"], ["meeting", "اجتماع أولي"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      kind.append(option);
    });
    const outcome = node("select", "filter-select");
    outcome.setAttribute("aria-label", "نتيجة التواصل");
    [
      ["pending", "بانتظار الرد"],
      ["positive", "رد إيجابي"],
      ["neutral", "رد محايد"],
      ["negative", "رد سلبي"],
      ["no_response", "لم يرد"]
    ].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      outcome.append(option);
    });
    const followUp = node("input", "search-input");
    followUp.type = "date";
    followUp.setAttribute("aria-label", "موعد المتابعة القادمة");
    followUp.min = state.save.world.currentDate;
    followUp.value = shiftCalendarDate(state.save.world.currentDate, 3);
    const note = node("textarea", "search-input");
    note.setAttribute("aria-label", "ملخص التواصل");
    note.maxLength = 500;
    note.rows = 3;
    note.value = "";
    note.placeholder = "اكتب رد اللاعب أو ملخص المكالمة والخطوة التالية...";
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field representation-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("طريقة التواصل", kind);
    addField("نتيجة التواصل", outcome);
    addField("موعد المتابعة القادمة", followUp);
    addField("ملخص التواصل", note);
    const updateFollowUpRequirement = () => {
      followUp.required = outcome.value === "pending";
      followUp.disabled = outcome.value === "no_response" && !followUp.value;
      if (outcome.value === "pending" && !followUp.value) {
        followUp.value = shiftCalendarDate(state.save.world.currentDate, 3);
      }
    };
    outcome.addEventListener("change", updateFollowUpRequirement);
    updateFollowUpRequirement();
    const saveButton = actionButton("حفظ التواصل في سجل اللاعب", "button-primary talent-prospect-save-button", () => {
      const previousSave = state.save;
      const inferredSources = [...(existing?.sourceIds ?? []), ...sourceIds];
      const hasScoutingRecord = (state.save.world.scouting?.reports ?? [])
        .some((report) => (report.findings ?? []).some((finding) => finding.playerId === player.id)) ||
        (state.save.world.scouting?.observations ?? []).some((item) => item.playerId === player.id);
      if (hasScoutingRecord) inferredSources.push("scouting");
      if (state.watchlist.has(player.id)) inferredSources.push("watchlist");
      const result = recordTalentProspectContact(state.save, player, {
        sourceIds: [...new Set(inferredSources.length ? inferredSources : ["manual"])],
        kind: kind.value,
        outcome: outcome.value,
        followUpDate: followUp.value || null,
        note: note.value
      });
      if (!result.changed) { toast(result.error); return; }
      state.save = result.save;
      if (saveCareer()) {
        root.querySelector(".modal-overlay .icon-button")?.click();
        render();
        toast("تم تسجيل " + (kind.value === "call" ? "المكالمة" : kind.value === "meeting" ? "الاجتماع" : "الرسالة") + " مع " + player.name + ".");
      } else state.save = previousSave;
    });
    form.append(saveButton);
    openModal("تواصل أولي مع " + player.name, [form], "إلغاء");
  }

  function openTalentProspectHistory(player) {
    const entry = getTalentProspect(state.save.agency.talentPipeline, player.id);
    const activity = [...(entry?.activity ?? [])].reverse();
    const stageLabels = {
      discovered: "مكتشف",
      shortlisted: "قائمة المتابعة",
      contacted: "تم التواصل",
      archived: "مؤرشف"
    };
    const kindLabels = { call: "مكالمة", message: "رسالة", meeting: "اجتماع أولي" };
    const outcomeLabels = {
      pending: "بانتظار الرد",
      positive: "رد إيجابي",
      neutral: "رد محايد",
      negative: "رد سلبي",
      no_response: "لم يرد"
    };
    const staffRoster = getScoutingRoster(state.save.world.scouting, state.save.world.currentDate);
    const staffName = (staffId) => staffRoster.find((scout) => scout.id === staffId)?.name ?? "عضو سابق";
    const body = node("div", "talent-activity-history");
    const performanceSummary = getTalentProspectPerformanceSummary(entry);
    if (performanceSummary.appearances > 0) {
      const performancePanel = node("section", "talent-performance-summary");
      performancePanel.append(
        node("strong", "", "ملخص الأداء داخل الملعب"),
        node("span", "", performanceSummary.appearances + " مشاركة · " +
          performanceSummary.minutesPlayed + " دقيقة · متوسط " +
          performanceSummary.averageMatchRating.toFixed(2) + "/10"),
        node("small", "", performanceSummary.goals + " هدف · " +
          performanceSummary.assists + " صناعة · آخر ظهور " +
          formatHomeDate(performanceSummary.lastAppearanceDate))
      );
      body.append(performancePanel);
    }
    if (!entry || activity.length === 0) {
      body.append(node("p", "representation-empty", "لا يوجد نشاط مسجل لهذا اللاعب حتى الآن."));
    } else {
      activity.forEach((event) => {
        const row = node("article", "talent-activity-row");
        const title = event.type === "stage"
          ? "تغيير المرحلة: " + (stageLabels[event.fromStage] ?? "بداية الملف") + " ← " + stageLabels[event.toStage]
          : event.type === "assignment"
            ? "تغيير مسؤول الملف: " + (event.fromScoutId ? staffName(event.fromScoutId) : "بدون مسؤول") +
              " ← " + (event.toScoutId ? staffName(event.toScoutId) : "بدون مسؤول")
            : event.type === "follow-up-reviewed"
              ? "إتمام مراجعة المتابعة"
              : event.type === "match-performance"
                ? "مشاركة في " + event.competitionName + " · " + event.clubName
                : event.type === "contact"
                  ? "تواصل " + kindLabels[event.kind] + " · " + outcomeLabels[event.outcome]
                  : "نشاط الوكالة";
        row.append(
          node("strong", "", title),
          node("small", "", formatHomeDate(event.date))
        );
        if (event.note) row.append(node("p", "", event.note));
        if (event.type === "contact" && event.followUpDate) {
          row.append(node("small", "talent-pipeline-followup", "المتابعة القادمة " + formatHomeDate(event.followUpDate)));
        }
        body.append(row);
      });
    }
    openModal("سجل نشاط " + player.name, [body], "إغلاق");
  }

  function createSigningBonusSelect(accessibleLabel, initialValue = 0) {
    const select = node("select", "filter-select");
    select.setAttribute("aria-label", accessibleLabel);
    [
      [0, "بدون مكافأة"],
      [25000, "25,000 جنيه"],
      [50000, "50,000 جنيه"],
      [100000, "100,000 جنيه"],
      [250000, "250,000 جنيه"],
      [500000, "500,000 جنيه"],
      [1000000, "مليون جنيه"],
      [2500000, "2.5 مليون جنيه"],
      [5000000, "5 ملايين جنيه"]
    ].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = String(value);
      select.append(option);
    });
    select.value = String(initialValue);
    return select;
  }

  function openRepresentationOffer(player) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نرسل عرضًا."); return; }
    const form = node("div", "representation-offer-form");
    const intro = node("p", "modal-copy", "عرض تمثيل للاعب " + player.name + ". العمولة نسبة من دخل اللاعب المستقبلي، وليست خصمًا فوريًا من رصيد الوكالة.");
    const commission = node("select", "filter-select");
    commission.setAttribute("aria-label", "نسبة العمولة");
    for (let rate = 5; rate <= 15; rate += 1) {
      const option = node("option", "", rate + "%");
      option.value = String(rate);
      commission.append(option);
    }
    commission.value = "10";
    const duration = node("select", "filter-select");
    duration.setAttribute("aria-label", "مدة العقد");
    [[365, "سنة واحدة"], [730, "سنتان"], [1095, "ثلاث سنوات"]].forEach(([days, label]) => {
      const option = node("option", "", label);
      option.value = String(days);
      duration.append(option);
    });
    duration.value = player.age <= 20 ? "365" : "730";
    const representationType = node("select", "filter-select");
    representationType.setAttribute("aria-label", "نوع التمثيل");
    [["exclusive", "تمثيل حصري"], ["non-exclusive", "تمثيل غير حصري"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      representationType.append(option);
    });
    representationType.value = getPlayerRepresentationProfile(player).prefersExclusive ? "exclusive" : "non-exclusive";
    const signingBonus = createSigningBonusSelect("مكافأة التوقيع");
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field representation-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("نسبة عمولة الوكالة", commission);
    addField("مدة التمثيل", duration);
    addField("نوع التمثيل", representationType);
    addField("مكافأة التوقيع المتفق عليها", signingBonus);
    form.append(
      intro,
      node("p", "representation-form-note", "سيتم تسجيل العرض، وبعدها تقدر تراجع رد اللاعب أو شروطه المضادة. لا توجد عمولة محصلة قبل وجود دخل فعلي للاعب.")
    );
    const submit = actionButton("إرسال عرض التمثيل", "scout-confirm-button representation-send-button", () => {
      const previousSave = state.save;
      const result = createRepresentationOfferInEngine(state.save, player, {
        commissionRate: Number(commission.value),
        termDays: Number(duration.value),
        representationType: representationType.value,
        signingBonus: Number(signingBonus.value)
      });
      if (!result.changed) { toast(result.error); return; }
      state.save = result.save;
      if (saveCareer()) {
        render();
        toast("تم إرسال عرض التمثيل إلى " + player.name + ".");
      } else state.save = previousSave;
    });
    form.append(submit);
    openModal("عرض تمثيل جديد", [form], "إغلاق");
  }

  function openRepresentationCounter(offerId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن إرسال عرض مضاد."); return; }
    const offer = state.save.agency.representation.offers.find((item) => item.id === offerId);
    if (!offer || offer.status !== "countered") { toast("عرض التفاوض لم يعد مفتوحًا."); return; }
    const form = node("div", "representation-offer-form");
    const commission = node("select", "filter-select");
    commission.setAttribute("aria-label", "نسبة العمولة في العرض المضاد");
    for (let rate = 5; rate <= 15; rate += 1) {
      const option = node("option", "", rate + "%");
      option.value = String(rate);
      commission.append(option);
    }
    commission.value = String(offer.commissionRate);
    const duration = node("select", "filter-select");
    duration.setAttribute("aria-label", "مدة العرض المضاد");
    [[365, "سنة واحدة"], [730, "سنتان"], [1095, "ثلاث سنوات"]].forEach(([days, label]) => {
      const option = node("option", "", label);
      option.value = String(days);
      duration.append(option);
    });
    duration.value = String(offer.counterOffer.termDays);
    const representationType = node("select", "filter-select");
    representationType.setAttribute("aria-label", "نوع التمثيل في العرض المضاد");
    [["exclusive", "تمثيل حصري"], ["non-exclusive", "تمثيل غير حصري"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      representationType.append(option);
    });
    representationType.value = offer.counterOffer.representationType ?? offer.representationType ?? "exclusive";
    const signingBonus = createSigningBonusSelect(
      "مكافأة التوقيع في العرض المضاد",
      offer.counterOffer.signingBonus ?? offer.signingBonus ?? 0
    );
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field representation-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("العمولة المقترحة من الوكالة", commission);
    addField("مدة العقد المقترحة", duration);
    addField("نوع التمثيل المقترح", representationType);
    addField("مكافأة التوقيع", signingBonus);
    form.append(
      node("p", "representation-form-note", "دي الجولة " + offer.round + " من 3. اللاعب ممكن يقبل أو يرد بعرض أخير أو يرفض التفاوض.")
    );
    form.append(actionButton("إرسال العرض المضاد", "scout-confirm-button representation-send-button", () => {
      const previousSave = state.save;
      const result = submitRepresentationCounterOfferInEngine(state.save, offer.id, {
        commissionRate: Number(commission.value),
        termDays: Number(duration.value),
        representationType: representationType.value,
        signingBonus: Number(signingBonus.value)
      });
      if (!result.changed) { toast(result.error); return; }
      state.save = result.save;
      if (saveCareer()) {
        render();
        toast(result.status === "signed"
          ? "وافق اللاعب وتم توقيع عقد التمثيل."
          : result.status === "renewed"
            ? "وافق اللاعب وتم تجديد عقد التمثيل."
            : result.status === "rejected"
              ? "رفض اللاعب العرض المضاد الأخير."
              : "اللاعب رد بعرض جديد. راجع شروطه.");
      } else state.save = previousSave;
    }));
    openModal("التفاوض على الشروط", [form], "إغلاق");
  }

  function openRepresentationRenewal(contractId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن فتح التجديد."); return; }
    const contract = state.save.agency.representation.contracts.find((item) => item.id === contractId);
    if (!contract || contract.status !== "active") { toast("العقد لم يعد نشطًا."); return; }
    const form = node("div", "representation-offer-form");
    const commission = node("select", "filter-select");
    commission.setAttribute("aria-label", "عمولة التجديد");
    for (let rate = 5; rate <= 15; rate += 1) {
      const option = node("option", "", rate + "%");
      option.value = String(rate);
      commission.append(option);
    }
    commission.value = String(getRepresentationContractCommission(contract, state.save.world.currentDate));
    const duration = node("select", "filter-select");
    duration.setAttribute("aria-label", "مدة التجديد");
    [[365, "سنة إضافية"], [730, "سنتان إضافيتان"], [1095, "ثلاث سنوات إضافية"]].forEach(([days, label]) => {
      const option = node("option", "", label);
      option.value = String(days);
      duration.append(option);
    });
    duration.value = "730";
    const representationType = node("select", "filter-select");
    representationType.setAttribute("aria-label", "نوع التمثيل بعد التجديد");
    [["exclusive", "تمثيل حصري"], ["non-exclusive", "تمثيل غير حصري"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      representationType.append(option);
    });
    representationType.value = getRepresentationContractType(contract, state.save.world.currentDate);
    const signingBonus = createSigningBonusSelect("مكافأة التوقيع بعد التجديد");
    form.append(
      node("p", "modal-copy", "تجديد عقد " + contract.playerName + ". مدة التجديد تبدأ بعد نهاية المدة الحالية ولا تلغي تاريخ العقد الأصلي."),
    );
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field representation-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("عمولة التجديد", commission);
    addField("مدة التجديد", duration);
    addField("نوع التمثيل بعد التجديد", representationType);
    addField("مكافأة التوقيع بعد التجديد", signingBonus);
    form.append(actionButton("إرسال عرض التجديد", "scout-confirm-button representation-send-button", () => {
      const previousSave = state.save;
      const result = createRepresentationRenewalOfferInEngine(state.save, contract.id, {
        commissionRate: Number(commission.value),
        termDays: Number(duration.value),
        representationType: representationType.value,
        signingBonus: Number(signingBonus.value)
      });
      if (!result.changed) { toast(result.error); return; }
      state.save = result.save;
      if (saveCareer()) {
        render();
        toast("تم إرسال عرض تجديد عقد " + contract.playerName + ".");
      } else state.save = previousSave;
    }));
    openModal("تجديد عقد التمثيل", [form], "إغلاق");
  }

  function openRepresentationClientDossier(contractId) {
    const representation = state.save.agency.representation;
    const contract = representation.contracts.find((item) => item.id === contractId);
    if (!contract) { toast("ملف العميل غير موجود في سجل الوكالة."); return; }

    const currentDate = state.save.world.currentDate;
    const offer = representation.offers.find((item) => item.id === contract.offerId);
    const activeType = getRepresentationContractType(contract, currentDate);
    const activeCommission = getRepresentationContractCommission(contract, currentDate);
    const expiryDate = getRepresentationContractExpiry(contract);
    const remainingDays = Math.max(0, Math.round((Date.parse(expiryDate + "T00:00:00.000Z") -
      Date.parse(currentDate + "T00:00:00.000Z")) / 86400000));
    const interactions = (representation.interactions ?? [])
      .filter((item) => item.contractId === contract.id);
    const pendingInteractions = interactions.filter((item) =>
      ["pending_response", "scheduled"].includes(item.status)
    );
    const renewals = contract.renewals ?? [];
    const playerHistory = representation.history
      .filter((entry) => entry.playerId === contract.playerId)
      .slice(0, 12);

    const content = node("div", "representation-client-dossier");
    const hero = node("section", "representation-dossier-hero");
    hero.append(
      node("span", "agency-label", "ملف عميل الوكالة"),
      node("h3", "", contract.playerName),
      node("p", "", contract.position + " · " + contract.club + " · " + contract.age + " سنة"),
      node("p", "representation-dossier-status", (contract.status === "active" ? "عميل نشط" : "عقد مؤرشف") +
        " · " + (activeType === "exclusive" ? "تمثيل حصري" : "تمثيل غير حصري"))
    );
    content.append(hero);

    const relationship = node("section", "representation-dossier-section");
    relationship.append(
      node("h3", "", "العلاقة والثقة"),
      node("div", "representation-dossier-trust", contract.relationshipScore + "/100"),
      node("p", "representation-intro", "حالة العلاقة: " + getRepresentationRelationshipLabel(contract.relationshipScore)),
      node("p", "representation-intro", "سمعة الوكالة: " + getAgencyReputationScore(representation) + "/100")
    );
    content.append(relationship);

    const termsPanel = node("section", "representation-dossier-section");
    termsPanel.append(node("h3", "", "العقد الحالي"));
    const termsGrid = node("div", "representation-dossier-grid");
    const termCards = [
      ["العمولة السارية", activeCommission + "%"],
      ["مكافأة التوقيع الأصلية", formatHomeNumber(contract.signingBonus ?? 0) + " جنيه"],
      ["تاريخ التوقيع", formatHomeDate(contract.signedOn)],
      ["نهاية العقد", formatHomeDate(expiryDate)],
      ["المتبقي", remainingDays + " يوم"],
      ["نوع التفويض", activeType === "exclusive" ? "حصري" : "غير حصري"],
      ["مدة العقد الأصلية", Math.round(contract.termDays / 365) + " سنة"]
    ];
    termCards.forEach(([label, value]) => {
      const tile = node("div", "representation-dossier-stat");
      tile.append(node("span", "", label), node("strong", "", value));
      termsGrid.append(tile);
    });
    termsPanel.append(termsGrid);
    if ((contract.signingBonus ?? 0) > 0) {
      termsPanel.append(node("p", "representation-intro",
        "مكافأة التوقيع بند متفق عليه في العقد، وليست مبلغًا مدفوعًا أو مخصومًا من رصيد الوكالة."));
    }
    if (offer) {
      termsPanel.append(node("p", "representation-intro",
        "عرض التمثيل الأصلي: عمولة " + offer.commissionRate + "% · " +
        Math.round(offer.termDays / 365) + " سنة · " + formatHomeDate(offer.createdDate)));
    }
    content.append(termsPanel);

    const playerIncome = getPlayerIncomeSummary(state.save, contract.playerId);
    const incomePanel = node("section", "representation-dossier-section");
    incomePanel.append(
      node("h3", "", "دخل اللاعب والعمولات"),
      node("div", "representation-dossier-grid")
    );
    const incomeGrid = incomePanel.querySelector(".representation-dossier-grid");
    [
      ["إجمالي الدخل المسجل", formatEuroMoney(playerIncome.grossEur)],
      ["عمولة الوكالة المحققة", formatEuroMoney(playerIncome.realizedAgencyCommissionEur)],
      ["صافي دخل اللاعب", formatEuroMoney(playerIncome.playerNetEur)],
      ["عمولة تاريخية من الصفقة", formatEuroMoney(playerIncome.legacyCommissionEur)]
    ].forEach(([label, value]) => {
      const tile = node("div", "representation-dossier-stat");
      tile.append(node("span", "", label), node("strong", "", value));
      incomeGrid.append(tile);
    });
    if (playerIncome.entries.length === 0) {
      incomePanel.append(node("p", "representation-empty",
        "لم يُسجل دخل تعاقدي لهذا اللاعب حتى الآن. الرواتب والمكافآت تظهر هنا عند دفعها داخل المسيرة."));
    } else {
      const incomeList = node("div", "representation-history-list");
      const incomeLabels = {
        salary: "راتب أسبوعي",
        "signing-bonus": "مكافأة توقيع",
        "appearance-bonus": "مكافأة مشاركات",
        "goal-bonus": "مكافأة أهداف"
      };
      playerIncome.entries.slice(-8).reverse().forEach((entry) => {
        const row = node("div", "representation-history-row");
        row.append(
          node("strong", "", incomeLabels[entry.kind] ?? entry.kind),
          node("span", "", formatHomeDate(entry.date) + " · إجمالي " + formatEuroMoney(entry.grossEur)),
          node("small", "", "عمولة " + formatEuroMoney(entry.agencyCommissionEur) +
            " · صافي اللاعب " + formatEuroMoney(entry.playerNetEur))
        );
        incomeList.append(row);
      });
      incomePanel.append(incomeList);
    }
    incomePanel.append(node("p", "representation-intro", CURRENCY_NOTE));
    content.append(incomePanel);

    const renewalsPanel = node("section", "representation-dossier-section");
    renewalsPanel.append(
      node("h3", "", "تاريخ التجديدات"),
      node("span", "representation-count", renewals.length + " تمديد")
    );
    if (renewals.length === 0) {
      renewalsPanel.append(node("p", "representation-empty", "لم يتم تجديد العقد حتى الآن."));
    } else {
      const renewalList = node("div", "representation-history-list");
      renewals.forEach((renewal, index) => {
        const row = node("div", "representation-history-row");
        row.append(
          node("strong", "", "التجديد " + (index + 1)),
          node("span", "", formatHomeDate(renewal.signedOn) + " · يبدأ " + formatHomeDate(renewal.startsOn)),
          node("small", "", (renewal.representationType === "non-exclusive" ? "غير حصري" : "حصري") +
            " · عمولة " + renewal.commissionRate + "%" +
            ((renewal.signingBonus ?? 0) > 0 ? " · مكافأة " + formatHomeNumber(renewal.signingBonus) + " جنيه" : "") +
            " · حتى " + formatHomeDate(renewal.expiresOn))
        );
        renewalList.append(row);
      });
      renewalsPanel.append(renewalList);
    }
    content.append(renewalsPanel);

    const followupsPanel = node("section", "representation-dossier-section");
    followupsPanel.append(
      node("h3", "", "الرسائل والاجتماعات"),
      node("span", "representation-count", pendingInteractions.length + " متابعة مفتوحة")
    );
    if (interactions.length === 0) {
      followupsPanel.append(node("p", "representation-empty", "لسه مفيش رسائل أو مكالمات أو اجتماعات مسجلة."));
    } else {
      const interactionList = node("div", "representation-history-list");
      interactions.slice(0, 12).forEach((interaction) => {
        const kindLabel = interaction.kind === "meeting" ? "اجتماع" : interaction.kind === "call" ? "مكالمة" : "رسالة";
        const statusLabel = interaction.status === "pending_response" ? "بانتظار الرد"
          : interaction.status === "scheduled" ? "موعد مجدول"
            : interaction.status === "missed" ? "موعد فائت"
              : interaction.outcome === "positive" ? "نتيجة إيجابية"
                : interaction.outcome === "neutral" ? "نتيجة محايدة" : "نتيجة سلبية";
        const row = node("div", "representation-history-row");
        row.append(
          node("strong", "", kindLabel + " · " + statusLabel),
          node("span", "", formatHomeDate(interaction.createdDate) + " · الموعد " + formatHomeDate(interaction.dueDate)),
          node("small", "", interaction.resolvedDate
            ? "أُغلقت في " + formatHomeDate(interaction.resolvedDate)
            : "لم تُغلق بعد")
        );
        interactionList.append(row);
      });
      followupsPanel.append(interactionList);
    }
    content.append(followupsPanel);

    const historyPanel = node("section", "representation-dossier-section");
    historyPanel.append(
      node("h3", "", "سجل العلاقة"),
      node("span", "representation-count", playerHistory.length + " حدث حديث")
    );
    if (playerHistory.length === 0) {
      historyPanel.append(node("p", "representation-empty", "لا توجد أحداث محفوظة لهذا العميل."));
    } else {
      const historyList = node("div", "representation-history-list");
      const historyLabels = {
        "offer-sent": "إرسال عرض تمثيل",
        "player-countered": "عرض مضاد من اللاعب",
        "agency-countered": "عرض مضاد من الوكالة",
        "offer-accepted": "قبول الشروط",
        "offer-rejected": "رفض العرض",
        "offer-expired": "انتهاء صلاحية العرض",
        "contract-signed": "توقيع العقد",
        "contract-renewed": "تجديد العقد",
        "renewal-offer-sent": "عرض تجديد",
        "message-sent": "إرسال رسالة",
        "message-replied": "رد اللاعب",
        "meeting-scheduled": "تحديد اجتماع",
        "meeting-completed": "اجتماع مكتمل",
        "meeting-missed": "اجتماع فائت",
        "contract-terminated": "إنهاء التمثيل",
        "contract-expired": "انتهاء العقد"
      };
      playerHistory.forEach((entry) => {
        const row = node("div", "representation-history-row");
        row.append(
          node("strong", "", historyLabels[entry.type] ?? entry.type),
          node("span", "", formatHomeDate(entry.date)),
          node("small", "", entry.note)
        );
        historyList.append(row);
      });
      historyPanel.append(historyList);
    }
    content.append(historyPanel);

    openModal("ملف العميل", [content], "إغلاق");
  }

  function sendRepresentationInteraction(contractId, kind) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نسجل التواصل."); return; }
    const previousSave = state.save;
    const result = createRepresentationInteractionInEngine(state.save, contractId, kind);
    if (!result.changed) { toast(result.error); return; }
    state.save = result.save;
    if (saveCareer()) {
      render();
      toast(kind === "message" ? "تم إرسال رسالة للاعب." : "تم تسجيل المكالمة، والرد هيوصل مع تقدم الأيام.");
    } else state.save = previousSave;
  }

  function openRepresentationMeeting(contractId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن تحديد اجتماع."); return; }
    const currentDate = state.save.world.currentDate;
    const start = new Date(currentDate + "T00:00:00.000Z");
    const addDays = (days) => {
      const value = new Date(start);
      value.setUTCDate(value.getUTCDate() + days);
      return value.toISOString().slice(0, 10);
    };
    const meetingDate = node("input", "filter-select");
    meetingDate.type = "date";
    meetingDate.setAttribute("aria-label", "موعد الاجتماع");
    meetingDate.min = addDays(1);
    meetingDate.max = addDays(30);
    meetingDate.value = addDays(3);
    const form = node("div", "representation-offer-form");
    const wrapper = node("label", "scout-form-field representation-form-field");
    wrapper.append(node("span", "", "تاريخ الاجتماع"), meetingDate);
    form.append(
      node("p", "modal-copy", "اختار موعد خلال 30 يومًا. لو الاجتماع اتفوت بأكثر من أسبوع، ثقة اللاعب وسمعة الوكالة هيتأثروا."),
      wrapper,
      actionButton("تأكيد الموعد", "scout-confirm-button representation-send-button", () => {
        const previousSave = state.save;
        const result = createRepresentationInteractionInEngine(state.save, contractId, "meeting", meetingDate.value);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) {
          render();
          toast("تم تحديد الاجتماع يوم " + formatHomeDate(meetingDate.value) + ".");
        } else state.save = previousSave;
      })
    );
    openModal("تحديد اجتماع مع اللاعب", [form], "إغلاق");
  }

  function openRepresentationMeetingOutcome(interactionId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن تسجيل نتيجة الاجتماع."); return; }
    const interaction = (state.save.agency.representation.interactions ?? []).find((item) => item.id === interactionId);
    if (!interaction || interaction.status !== "scheduled") { toast("الاجتماع لم يعد مجدولًا."); return; }
    const outcome = node("select", "filter-select");
    outcome.setAttribute("aria-label", "نتيجة الاجتماع");
    [["positive", "اجتماع ناجح — زادت الثقة"], ["neutral", "اجتماع عادي — تحسن بسيط"], ["negative", "اجتماع سيئ — تراجعت الثقة"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      outcome.append(option);
    });
    const form = node("div", "representation-offer-form");
    const wrapper = node("label", "scout-form-field representation-form-field");
    wrapper.append(node("span", "", "نتيجة اللقاء"), outcome);
    form.append(
      node("p", "modal-copy", "سجل نتيجة اجتماع " + interaction.playerName + ". الاختيار هيؤثر على مستوى الثقة وسمعة الوكالة."),
      wrapper,
      actionButton("حفظ نتيجة الاجتماع", "scout-confirm-button representation-send-button", () => {
        const previousSave = state.save;
        const result = completeRepresentationMeetingInEngine(state.save, interactionId, outcome.value);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) {
          render();
          toast("تم تسجيل نتيجة الاجتماع وتحديث العلاقة مع اللاعب.");
        } else state.save = previousSave;
      })
    );
    openModal("نتيجة اجتماع اللاعب", [form], "إغلاق");
  }

  function handoffProspectToClientManagement(save, result) {
    if (result.status !== "signed" || !result.contract?.playerId ||
        !getTalentProspect(save.agency.talentPipeline, result.contract.playerId)) return result.save;
    const handoff = handoffTalentProspectToClientManagement(result.save, result.contract.playerId);
    return handoff.changed ? handoff.save : result.save;
  }

  function evaluateRepresentationOffer(offerId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نتابع التفاوض."); return; }
    const previousSave = state.save;
    const result = evaluateRepresentationOfferInEngine(state.save, offerId);
    if (!result.changed) { toast(result.error); return; }
    state.save = handoffProspectToClientManagement(result.save, result);
    if (saveCareer()) {
      render();
      toast(result.status === "countered"
        ? "اللاعب قدم عرضًا مضادًا. راجع شروطه في قسم التفاوض."
        : result.status === "expired"
          ? "انتهت صلاحية العرض وتم أرشفته."
          : result.status === "renewed"
            ? "اللاعب وافق وتم تجديد عقد التمثيل."
            : "اللاعب وافق، وتم توقيع عقد التمثيل.");
    } else state.save = previousSave;
  }

  function acceptRepresentationCounter(offerId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نقبل العرض المضاد."); return; }
    const previousSave = state.save;
    const result = acceptRepresentationCounterOfferInEngine(state.save, offerId);
    if (!result.changed) { toast(result.error); return; }
    state.save = handoffProspectToClientManagement(result.save, result);
    if (saveCareer()) {
      render();
      toast(result.status === "renewed"
        ? "تم قبول شروط اللاعب وتجديد عقد التمثيل."
        : "تم قبول شروط اللاعب وتوقيع عقد التمثيل.");
    } else state.save = previousSave;
  }

  function rejectRepresentationOffer(offerId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نرفض العرض."); return; }
    const previousSave = state.save;
    const result = rejectRepresentationOfferInEngine(state.save, offerId);
    if (!result.changed) { toast(result.error); return; }
    state.save = result.save;
    if (saveCareer()) {
      render();
      toast("تم إغلاق عرض التمثيل دون إضافة عميل.");
    } else state.save = previousSave;
  }

  function terminateRepresentationContract(contractId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم ننهِ العقد."); return; }
    const previousSave = state.save;
    const result = terminateRepresentationContractInEngine(state.save, contractId);
    if (!result.changed) { toast(result.error); return; }
    const transferResult = advanceTransferState(result.save, result.save.world.currentDate);
    state.save = transferResult.save;
    if (saveCareer()) {
      render();
      toast("تم إنهاء عقد التمثيل وحفظه في سجل التعاملات.");
    } else state.save = previousSave;
  }

  function renewScoutingContract(scoutId) {
    if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نجدد العقد."); return; }
    const previousSave = state.save;
    const result = renewScoutingContractInEngine(state.save, scoutId);
    if (!result.changed) { toast(result.error); return; }
    state.save = result.save;
    if (saveCareer()) { render(); toast("تم تجديد العقد مقابل " + formatMoney(result.fee) + " حتى " + formatHomeDate(result.contractExpiresOn) + "."); } else state.save = previousSave;
  }

  function openScoutingMission() {
    const form = node("div", "scout-launch-form");
    const typeSelect = node("select", "filter-select");
    typeSelect.setAttribute("aria-label", "مستوى البعثة");
    Object.entries(SCOUTING_MISSION_TYPES).forEach(([value, config]) => {
      const option = node("option", "", config.label + " · " + formatMoney(config.cost) + " · " + config.durationDays + " أيام · دقة أساسية " + Math.round(config.accuracy * 100) + "%");
      option.value = value;
      typeSelect.append(option);
    });

    const sourceSelect = node("select", "filter-select");
    sourceSelect.setAttribute("aria-label", "مصدر المواهب");
    SCOUTING_SOURCES.forEach((source) => {
      const option = node("option", "", source.label);
      option.value = source.id;
      sourceSelect.append(option);
    });

    const countrySelect = node("select", "filter-select");
    countrySelect.setAttribute("aria-label", "الدولة المستهدفة");
    const allCountries = node("option", "", "كل الدول");
    allCountries.value = "all";
    countrySelect.append(allCountries);
    WORLD_DATABASE.countries.forEach((country) => {
      const option = node("option", "", country.nameAr);
      option.value = country.id;
      countrySelect.append(option);
    });

    const roleSelect = node("select", "filter-select");
    roleSelect.setAttribute("aria-label", "المركز المستهدف");
    [["all", "كل المراكز"], ["هجوم", "الهجوم"], ["وسط", "الوسط"], ["دفاع", "الدفاع"], ["حراسة", "حراسة المرمى"]].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      roleSelect.append(option);
    });

    const scoutSelect = node("select", "filter-select");
    scoutSelect.setAttribute("aria-label", "الكشاف المكلف");
    const scoutRoster = getScoutingRoster(state.save.world.scouting, state.save.world.currentDate);
    scoutRoster.forEach((scout) => {
      const status = scout.isContractExpired ? " (العقد منتهي)" : scout.isBusy ? " (مشغول)" : "";
      const option = node("option", "", scout.name + " · مستوى " + scout.level + " · " + scout.region + status);
      option.value = scout.id;
      option.disabled = scout.isBusy || scout.isContractExpired;
      scoutSelect.append(option);
    });
    const firstAvailableScout = scoutRoster.find((scout) => !scout.isBusy && !scout.isContractExpired);
    if (firstAvailableScout) scoutSelect.value = firstAvailableScout.id;

    const preview = node("div", "scout-launch-preview");
    const addField = (label, control) => {
      const wrapper = node("label", "scout-form-field");
      wrapper.append(node("span", "", label), control);
      form.append(wrapper);
    };
    addField("مستوى الاستثمار", typeSelect);
    addField("مصدر المواهب", sourceSelect);
    addField("الدولة", countrySelect);
    addField("المركز", roleSelect);
    addField("الكشاف المكلف", scoutSelect);

    let canLaunch = false;
    let confirm = null;
    const refreshPreview = () => {
      const config = SCOUTING_MISSION_TYPES[typeSelect.value];
      const currentWorldPlayers = getCurrentWorldPlayers(state.save);
      const targets = getScoutingCandidates(currentWorldPlayers, {
        countryId: countrySelect.value,
        role: roleSelect.value,
        sourceId: sourceSelect.value
      });
      const fit = getScoutingScoutFit(
        scoutSelect.value,
        state.save.world.scouting,
        countrySelect.value,
        roleSelect.value,
        config.accuracy,
        state.save.world.currentDate
      );
      preview.replaceChildren(
        node("strong", "", "تكلفة " + formatMoney(config.cost)),
        node("span", "", "مدة " + config.durationDays + " أيام · الدقة الأساسية " + Math.round(config.accuracy * 100) + "%"),
        node("span", "", targets.length + " لاعب ضمن نطاق البحث · رصيدك " + formatMoney(state.save.agency.balance)),
        node("span", "", "قناة الاكتشاف: " + getScoutingSourceLabel(sourceSelect.value))
      );
      if (fit) {
        preview.append(
          node("span", "", "الكشاف: " + fit.name + " · مستوى " + fit.level + " · " + fit.specialty),
          node("span", "scout-preview-accuracy", "الدقة بعد خبرة الكشاف: " + Math.round(fit.accuracy * 100) + "%")
        );
      }
      canLaunch = Boolean(fit && !fit.isBusy && targets.length > 0 && state.save.agency.balance >= config.cost);
      if (targets.length === 0) {
        preview.append(node("small", "scout-preview-warning", "لا توجد ملفات لاعبين مطابقة لهذا النطاق."));
      } else if (state.save.agency.balance < config.cost) {
        preview.append(node("small", "scout-preview-warning", "رصيد الوكالة لا يكفي لهذا المستوى."));
      } else if (!fit || fit.isBusy || fit.isContractExpired) {
        preview.append(node("small", "scout-preview-warning", "الكشاف غير متاح؛ راجع حالة العقد أو اختار عضوًا آخر من الشبكة."));
      }
      if (confirm) confirm.disabled = !state.canWrite || !canLaunch;
    };
    [typeSelect, sourceSelect, countrySelect, roleSelect, scoutSelect].forEach((control) => control.addEventListener("change", refreshPreview));
    refreshPreview();

    confirm = actionButton("تأكيد إطلاق البعثة", "button-primary scout-confirm-button", () => {
      if (!state.canWrite) {
        toast("ملف الحفظ غير قابل للتعديل؛ لم نبدأ بعثة.");
        return;
      }
      const previousSave = state.save;
      const result = startScoutingMission(state.save, {
        type: typeSelect.value,
        countryId: countrySelect.value,
        role: roleSelect.value,
        sourceId: sourceSelect.value,
        scoutId: scoutSelect.value
      }, getCurrentWorldPlayers(state.save));
      if (!result.changed) {
        toast(result.error);
        return;
      }
      state.save = result.save;
      if (saveCareer()) {
        root.querySelector(".modal-overlay .icon-button")?.click();
        render();
        toast("بدأت " + result.mission.name + " مع الكشاف " + result.mission.scoutName + ". موعد التقرير " + formatHomeDate(result.mission.dueDate) + ".");
      } else {
        state.save = previousSave;
      }
    });
    confirm.disabled = !state.canWrite || !canLaunch;
    form.append(preview, confirm);
    openModal("إطلاق بعثة كشف", [
      node("p", "modal-copy", "كل كشاف له خبرة وتخصص مختلف؛ الكشاف المشغول لا يمكن تكليفه ببعثة ثانية. لا يمكن تشغيل أكثر من 3 بعثات في نفس الوقت."),
      form
    ], "إلغاء");
  }

  // أول بعثة بإعدادات جاهزة (بطاقة الإرشاد — DESIGN.md): أرخص بعثة
  // (محلية)، كل الدول والمراكز والمصادر، وأول كشاف متاح. يستخدم منطق
  // openScoutingMission نفسه عبر محرك startScoutingMission.
  function startFirstMission() {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لم نبدأ بعثة.");
      return;
    }
    const cheapest = Object.entries(SCOUTING_MISSION_TYPES)
      .sort((a, b) => a[1].cost - b[1].cost)[0];
    const roster = getScoutingRoster(state.save.world.scouting, state.save.world.currentDate);
    const firstAvailableScout = roster.find((scout) => !scout.isBusy && !scout.isContractExpired);
    const previousSave = state.save;
    const result = startScoutingMission(state.save, {
      type: cheapest[0],
      countryId: "all",
      role: "all",
      sourceId: SCOUTING_SOURCES[0].id,
      scoutId: firstAvailableScout?.id
    }, getCurrentWorldPlayers(state.save));
    if (!result.changed) {
      toast(result.error);
      return;
    }
    state.save = result.save;
    if (saveCareer()) {
      render();
      toast("بدأت " + result.mission.name + " مع الكشاف " + result.mission.scoutName + ". موعد التقرير " + formatHomeDate(result.mission.dueDate) + ".");
    } else {
      state.save = previousSave;
    }
  }

  function openScoutingHistory(playerId) {
    const history = getPlayerScoutingHistory(state.save.world.scouting, playerId);
    const content = node("div", "scout-history-content");
    const overview = node("div", "scout-report-overview");
    overview.append(
      node("strong", "", history.playerName || "ملف اللاعب"),
      node("span", "", history.totalObservations + " مشاهدة محفوظة"),
      node("span", "", history.firstObservedAt ? "أول مشاهدة: " + formatHomeDate(history.firstObservedAt) : "لا توجد مشاهدات سابقة")
    );
    content.append(overview);
    const list = node("div", "scout-history-list");
    if (history.observations.length === 0) {
      list.append(node("p", "scout-empty", "لا يوجد سجل رصد محفوظ لهذا اللاعب حتى الآن."));
    } else {
      history.observations.forEach((observation, index) => {
        const row = node("article", "scout-history-observation");
        const heading = node("div", "scout-finding-heading");
        heading.append(
          node("strong", "", "مشاهدة " + (index + 1) + " · " + formatHomeDate(observation.observedAt)),
          node("span", "scout-recommendation", observation.recommendation)
        );
        const sources = node("p", "scout-finding-sources", "قناة الاكتشاف: " + observation.sourceLabels.join(" · "));
        const scout = node("p", "scout-history-scout", "الكشاف: " + (observation.scoutName ?? "غير مسجل"));
        const stats = node("div", "scout-finding-stats");
        stats.append(
          statMini("التقييم المقدر", observation.estimatedRating),
          statMini("الإمكانيات المقدرة", observation.estimatedPotential),
          statMini("الثقة", observation.confidence + "%")
        );
        const delta = observation.ratingDelta === null
          ? "أول مشاهدة محفوظة."
          : "فرق التقدير عن المشاهدة السابقة: التقييم " +
            (observation.ratingDelta > 0 ? "+" : "") + observation.ratingDelta +
            " · الإمكانيات " + (observation.potentialDelta > 0 ? "+" : "") + observation.potentialDelta;
        row.append(heading, sources, scout, stats, node("p", "scout-history-delta", delta));
        list.append(row);
      });
    }
    content.append(list, node("p", "modal-note", "فروق الأرقام تقارن تقديرات الكشافين فقط؛ لا تعني أن مستوى اللاعب الحقيقي ارتفع أو انخفض."));
    openModal("سجل رصد اللاعب", [content], "إغلاق السجل");
  }

  function openScoutingReport(report) {
    const content = node("div", "scout-report-content");
    const overview = node("div", "scout-report-overview");
    overview.append(
      node("strong", "", report.missionName),
      node("span", "", "تاريخ الإكمال: " + formatHomeDate(report.completedDate)),
      node("span", "", "التكلفة: " + formatMoney(report.cost) + " · المدة: " + report.durationDays + " أيام"),
      node("span", "", "دقة البعثة: " + Math.round(report.accuracy * 100) + "% · ملفات في النطاق: " + report.candidateCount),
      node("span", "", "مصدر المواهب: " + getScoutingSourceLabel(report.sourceId ?? "all"))
    );
    if (report.scoutName) {
      overview.append(node("span", "", "الكشاف المسؤول: " + report.scoutName + " · المستوى " + report.scoutLevel));
    }
    if (report.experienceAwarded) {
      overview.append(node("span", "", "خبرة مكتسبة للكشاف: +" + report.experienceAwarded + " نقطة"));
    }
    content.append(overview);
    const list = node("div", "scout-report-findings");
    if (report.findings.length === 0) {
      list.append(node("p", "scout-empty", "لم ينتج عن البعثة ملفات كافية لإعداد ترشيحات."));
    } else {
      report.findings.forEach((finding) => {
        const row = node("article", "scout-finding-row");
        const heading = node("div", "scout-finding-heading");
        heading.append(
          node("strong", "", finding.playerName),
          node("span", "scout-recommendation", finding.recommendation)
        );
        const subline = node("p", "scout-finding-subline", finding.position + " · " + finding.club + " · " + finding.country + " · " + finding.age + " سنة");
        const sourceLabels = (finding.discoverySourceIds ?? []).map(getScoutingSourceLabel);
        const sources = node("p", "scout-finding-sources", "قنوات متاحة: " + (sourceLabels.join(" · ") || "غير محددة"));
        const stats = node("div", "scout-finding-stats");
        stats.append(
          statMini("التقييم المقدر", finding.estimatedRating),
          statMini("الإمكانيات المقدرة", finding.estimatedPotential),
          statMini("الثقة", finding.confidence + "%")
        );
        if (finding.performance?.appearances > 0) {
          stats.append(
            statMini("مشاركات الموسم", finding.performance.appearances),
            statMini("أهداف + أسيست", finding.performance.goals + " + " + finding.performance.assists),
            statMini("متوسط الأداء", finding.performance.averageMatchRating === null
              ? "—"
              : finding.performance.averageMatchRating + "/10")
          );
        }
        const honors = finding.honors ?? [];
        const honorsNote = honors.length > 0
          ? node("p", "scout-finding-honors", "جوائز فردية: " + honors.map((honor) =>
            (honor.awardType === "topScorer" ? "هداف" : honor.awardType === "topAssists" ? "أكثر صناعة" : "أفضل لاعب") +
            " — " + honor.competitionName + " (" + honor.season + ")"
          ).join(" · "))
          : null;
        const history = getPlayerScoutingHistory(state.save.world.scouting, finding.playerId);
        const player = getCurrentWorldPlayers(state.save)
          .find((candidate) => candidate.id === finding.playerId);
        const representation = state.save.agency.representation;
        const isClient = state.save.agency.clients.includes(finding.playerId) ||
          representation.contracts.some((contract) => contract.playerId === finding.playerId && contract.status === "active");
        if (isClient) heading.append(node("span", "client-badge-inline", "عميلك"));
        const openOffer = representation.offers.find((offer) =>
          offer.playerId === finding.playerId && ["pending", "countered"].includes(offer.status)
        );
        const findingActions = node("div", "scout-finding-actions");
        if (player) {
          findingActions.append(actionButton("إضافة لصندوق المواهب", "button-outline scout-finding-pipeline-button", () => {
            root.querySelector(".modal-overlay .icon-button")?.click();
            manageTalentProspect(player);
          }));
          findingActions.append(actionButton("فتح ملف اللاعب", "button-outline scout-finding-profile-button", () => {
            root.querySelector(".modal-overlay .icon-button")?.click();
            openPlayer(player);
          }));
          if (isClient) {
            findingActions.append(node("span", "scout-finding-state", "عميل حالي في الوكالة"));
          } else if (openOffer) {
            findingActions.append(actionButton("متابعة عرض التمثيل", "button-outline scout-finding-followup-button", () => {
              root.querySelector(".modal-overlay .icon-button")?.click();
              navigate("agency");
            }));
          } else {
            findingActions.append(actionButton("بدء عرض تمثيل", "button-primary scout-finding-representation-button", () => {
              root.querySelector(".modal-overlay .icon-button")?.click();
              openRepresentationOffer(player);
            }));
          }
        } else {
          findingActions.append(node("span", "scout-finding-state", "ملف اللاعب غير متاح في قاعدة العالم الحالية"));
        }
        row.append(
          heading,
          subline,
          sources,
          stats,
          ...(honorsNote ? [honorsNote] : []),
          node("p", "scout-finding-rationale", finding.rationale),
          actionButton("سجل الرصد (" + history.totalObservations + ")", "button-outline scout-history-button", () => openScoutingHistory(finding.playerId)),
          findingActions
        );
        list.append(row);
      });
    }
    content.append(list);
    openModal("تقرير الكشافين", [content], "إغلاق التقرير");
  }

  function saveCareer() {
    if (!state.canWrite) {
      toast(loaded.status === "unsupported" ? "ملف الحفظ من إصدار أحدث؛ لم نغيّره." : "ملف الحفظ غير صالح؛ لم نكتب فوقه.");
      return false;
    }
    try {
      state.save = writeSave(state.save);
      state.isSaved = true;
      state.isDirty = false;
      root.querySelectorAll(".save-chip, .save-button").forEach((button) => {
        button.textContent = "✓  محفوظ";
      });
      toast("تم حفظ مسيرتك بنجاح.");
      return true;
    } catch (error) {
      toast("تعذر الحفظ: " + error.message);
      return false;
    }
  }

  // تُستدعى من أي مسار يعدّل الحفظ في الذاكرة دون حفظ فوري
  // (قوائم TransferRoom) — فيُحفظ تلقائيًا وعند الإغلاق.
  function markUnsaved() {
    state.isDirty = true;
  }

  // «ابدأ وكالة جديدة»: المودال يطلب تأكيدًا صريحًا؛ عند التأكيد يُمسح
  // الحفظ الحالي ويُكتب حفظ بداية جديد، ثم تُعاد الصفحة فيظهر مودال
  // الترحيب من جديد (علامة إنجازه تُمسح مع الحفظ). لا يمر عبر
  // saveCareer/canWrite عمدًا — فهو أيضًا مخرج لحفظ تالف لا يُكتب.
  function openNewAgency() {
    openNewAgencyDialog({
      save: state.save,
      onConfirm: () => {
        try {
          startNewAgency();
        } catch (error) {
          toast("تعذر بدء وكالة جديدة: " + error.message);
          return;
        }
        location.reload();
      }
    });
  }

  function advanceDay() {
    if (!state.canWrite) {
      toast(loaded.status === "unsupported"
        ? "ملف الحفظ من إصدار أحدث؛ لا يمكن بدء يوم جديد."
        : "ملف الحفظ غير صالح أو غير متاح؛ لم نغيّره.");
      return;
    }

    const previousSave = state.save;
    try {
      const simulationResult = advanceCareerSimulationDay(state.save, getCurrentWorldPlayers);
      state.save = simulationResult.save;
      if (saveCareer()) {
        render();
        if (simulationResult.completedReports.length > 0) {
          toast("اكتملت بعثة كشف ووصل تقرير جديد إلى مكتبك.");
        } else if (simulationResult.expiredContracts.length > 0 || simulationResult.expiredOffers.length > 0) {
          toast("انتهت صلاحية عقد أو عرض تمثيل وتم تحديث سجل الوكالة.");
        }
      } else state.save = previousSave;
    } catch (error) {
      toast("تعذر تقدم التقويم: " + error.message);
    }
  }

  // خطة تدريب جديدة من Development Hub (المرحلة 3): تطبيق حتمي عبر
  // المحرك (setPlayerTrainingPlan) على نسخة جديدة من الحفظ، ثم حفظ
  // وإعادة رسم — والمودال بيتقفل من الأكشن نفسه قبل النداء.
  function setTrainingPlan(playerId, focus) {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن تغيير خطة التدريب.");
      return;
    }
    const result = applyTrainingPlan(state.save, playerId, focus);
    if (!result.changed) {
      toast("تعذر تغيير خطة التدريب: " + (result.reason ?? "غير معروف"));
      return;
    }
    state.save = result.save;
    if (saveCareer()) {
      toast("تم تطبيق خطة التدريب الجديدة — هتظهر في ملف اللاعب.");
      render();
    }
  }

  function advanceWeek() {
    if (!state.canWrite) {
      toast(loaded.status === "unsupported"
        ? "ملف الحفظ من إصدار أحدث؛ لا يمكن تقدم أسبوع."
        : "ملف الحفظ غير صالح أو غير متاح؛ لم نغيّره.");
      return;
    }

    const previousSave = state.save;
    try {
      const simulationResult = advanceCareerSimulationDays(state.save, 7, getCurrentWorldPlayers);
      state.save = simulationResult.save;
      if (saveCareer()) {
        render();
        // ملخص أسبوعي واحد (النمط #7) بدل toast بثلاثة فروع: الرصيد
        // والعمولات ونتائج العملاء والتقارير والرسائل الجديدة.
        const digest = buildWeeklyDigest(
          previousSave, state.save, simulationResult, getCurrentWorldPlayers(state.save));
        openModal("ملخص الأسبوع", renderWeeklyDigestContent(digest), "تمام");
      } else {
        state.save = previousSave;
      }
    } catch (error) {
      toast("تعذر تقدم الأسبوع: " + error.message);
    }
  }

  function commitTransferResult(result, successMessage) {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لم نغيّر أي صفقة.");
      return;
    }
    if (!result.changed) {
      toast(result.error || "تعذر تحديث ملف الانتقال.");
      return;
    }
    const previousSave = state.save;
    state.save = result.save;
    if (saveCareer()) {
      render();
      toast(successMessage);
    } else {
      state.save = previousSave;
    }
  }

  function createTransferProposal(playerId, destinationClubId, type, terms) {
    commitTransferResult(createTransferOfferInEngine(state.save, playerId, destinationClubId, type, terms), "تم إرسال عرض الانتقال إلى النادي.");
  }
  function evaluateTransferOffer(offerId) {
    const result = evaluateTransferOfferInEngine(state.save, offerId);
    const message = result.status === "agreed" ? "وافق النادي على العرض؛ الصفقة جاهزة للتنفيذ."
      : result.status === "countered" ? "النادي أرسل شروطًا مضادة. راجعها ورد عليها."
        : result.status === "rejected" ? "النادي رفض التفاوض." : "تم تحديث رد النادي.";
    commitTransferResult(result, message);
  }
  function submitTransferCounterOffer(offerId, terms) {
    commitTransferResult(submitTransferCounterOfferInEngine(state.save, offerId, terms), "تم إرسال الشروط المضادة للنادي.");
  }
  function acceptTransferCounterOffer(offerId) {
    commitTransferResult(acceptTransferCounterOfferInEngine(state.save, offerId), "تم قبول شروط النادي. الصفقة جاهزة للتنفيذ.");
  }
  function rejectTransferOffer(offerId) {
    commitTransferResult(rejectTransferOfferInEngine(state.save, offerId), "تم إغلاق ملف التفاوض.");
  }
  function completeTransfer(offerId) {
    commitTransferResult(completeTransferInEngine(state.save, offerId), "اكتملت الصفقة وتم تسجيل العمولة المستحقة باليورو.");
  }
  function exerciseLoanOption(moveId) {
    commitTransferResult(exerciseLoanOptionInEngine(state.save, moveId), "تم تفعيل خيار الشراء وتحولت الإعارة إلى انتقال نهائي.");
  }
  function recallLoan(moveId) {
    const result = recallLoanInEngine(state.save, moveId);
    const message = result.changed
      ? "تم تسجيل طلب الاستدعاء؛ عودة اللاعب في " + formatHomeDate(result.recallReturnDate) + "."
      : result.error ?? "تعذر استدعاء اللاعب.";
    commitTransferResult(result, message);
  }

  function completeTask(taskId) {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لم نغيّره.");
      return;
    }
    const result = completeTaskInEngine(state.save, taskId);
    if (!result.changed) return;
    const followUpResult = completeTalentProspectFollowUp(result.save, taskId);
    const previousSave = state.save;
    state.save = followUpResult.changed ? followUpResult.save : result.save;
    if (saveCareer()) render();
    else state.save = previousSave;
  }

  function updatePlayerTrainingPlan(playerId, focus, intensity) {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لم نغيّر خطة التدريب.");
      return false;
    }
    const previousSave = state.save;
    const result = setPlayerTrainingPlanInEngine(
      state.save.world.football.playerDevelopment,
      playerId,
      focus,
      intensity
    );
    if (!result.changed) {
      const messages = {
        "invalid-plan": "اختار تركيز وشدة تدريب صالحين.",
        "player-not-found": "ملف اللاعب غير موجود في سجل التطور.",
        "role-mismatch": "تدريب حراسة المرمى متاح لحراس المرمى فقط."
      };
      toast(messages[result.reason] ?? "تعذر تحديث خطة التدريب.");
      return false;
    }
    state.save = {
      ...state.save,
      world: {
        ...state.save.world,
        football: {
          ...state.save.world.football,
          playerDevelopment: result.state
        }
      }
    };
    if (saveCareer()) {
      render();
      toast("تم حفظ خطة التدريب. هتتطبق في جلسة يوم الاثنين القادمة.");
      return true;
    }
    state.save = previousSave;
    return false;
  }

  function markMessageRead(messageId, shouldRender = true) {
    if (!state.canWrite) {
      toast("ملف الحفظ غير قابل للتعديل؛ لم نغيّره.");
      return false;
    }
    const result = markCareerMessageRead(state.save, messageId);
    if (!result.changed) return false;
    const previousSave = state.save;
    state.save = result.save;
    if (!saveCareer()) {
      state.save = previousSave;
      return false;
    }
    if (shouldRender) render();
    return true;
  }

  function openSeasonCalendar() {
    const currentDate = state.save.world.currentDate;
    const currentDateTime = Date.parse(currentDate + "T00:00:00.000Z");
    const horizonTime = currentDateTime + 365 * 86400000;
    const followUpEvents = (state.save.world.tasks ?? [])
      .filter((task) =>
        task.category === "talent-follow-up" &&
        task.status === "open" &&
        task.dueDate >= currentDate &&
        Date.parse(task.dueDate + "T00:00:00.000Z") <= horizonTime
      )
      .map((task) => ({
        id: task.id,
        date: task.dueDate,
        type: "talent-follow-up-due",
        title: task.title,
        description: task.description,
        daysUntil: Math.round((Date.parse(task.dueDate + "T00:00:00.000Z") - currentDateTime) / 86400000)
      }));
    const internationalOverview = getInternationalTournamentOverview(
      state.save.world.nationalTeams ?? {},
      currentDate
    );
    const internationalTeamNames = new Map(
      internationalOverview.tournaments.flatMap((tournament) =>
        tournament.teams.map((team) => [team.id, team.nameAr])
      )
    );
    const internationalFixtures = internationalOverview.upcomingFixtures
      .filter((fixture) => Date.parse(fixture.date + "T00:00:00.000Z") <= horizonTime)
      .map((fixture) => ({
        id: fixture.id,
        date: fixture.date,
        type: "international-tournament-fixture",
        title: (fixture.tournamentName ?? "بطولة دولية") + " · " +
          (internationalTeamNames.get(fixture.homeTeamId) ?? fixture.homeTeamId) + " × " +
          (internationalTeamNames.get(fixture.awayTeamId) ?? fixture.awayTeamId),
        description: fixture.stage === "groups" ? "مباراة في دور المجموعات" :
          fixture.stage === "semi-final" ? "مباراة نصف النهائي" : "مباراة النهائي",
        daysUntil: Math.round((Date.parse(fixture.date + "T00:00:00.000Z") - currentDateTime) / 86400000)
      }));
    const events = [
      ...getUpcomingCareerEvents(currentDate, state.save.career.season, 365),
      ...followUpEvents,
      ...internationalFixtures
    ].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const content = node("div", "season-calendar-content");
    const intro = node("p", "modal-copy", "مواعيد الوكالة المجدولة خلال الـ365 يومًا القادمة. المواعيد تنظيمية داخل اللعبة، وليست جداول مباريات أو نوافذ انتقالات رسمية.");
    const list = node("div", "season-calendar-list");
    const labels = {
      "weekly-briefing": "إحاطة أسبوعية",
      "monthly-market": "تقرير شهري",
      "season-opening": "بداية الموسم",
      "preseason-review": "مراجعة ما قبل الموسم",
      "midseason-review": "مراجعة منتصف الموسم",
      "season-review": "تقييم نهاية الموسم",
      "season-closing": "ختام الموسم",
      "talent-follow-up-due": "متابعة موهبة",
      "international-tournament-fixture": "مباراة منتخب"
    };
    if (events.length === 0) {
      list.append(node("p", "career-activity-empty", "لا توجد أحداث مستقبلية في هذه الفترة."));
    } else {
      events.forEach((event) => {
        const row = node("article", "season-calendar-row");
        const date = node("span", "season-calendar-date", formatHomeDate(event.date));
        const copy = node("div", "career-activity-copy");
        copy.append(
          node("strong", "", event.title),
          node("span", "", event.description),
          node("small", "", [
            labels[event.type] ?? event.type,
            Number.isInteger(event.season) ? "الموسم " + formatHomeNumber(event.season) : null,
            Number.isInteger(event.daysUntil) ? (event.daysUntil === 0 ? "اليوم" : "بعد " + formatHomeNumber(event.daysUntil) + " يوم") : null
          ].filter(Boolean).join(" · "))
        );
        row.append(date, copy);
        list.append(row);
      });
    }
    content.append(intro, list);
    openModal("تقويم الوكالة — السنة القادمة", [content], "إغلاق");
  }

  function openEventHistory() {
    const events = state.save.world.events ?? [];
    const controls = node("div", "event-history-controls");
    const search = node("input", "event-history-search");
    search.type = "search";
    search.placeholder = "ابحث في عنوان الحدث أو تفاصيله...";
    search.setAttribute("aria-label", "البحث في سجل الأحداث");
    const typeFilter = node("select", "event-history-filter");
    typeFilter.setAttribute("aria-label", "تصفية نوع الحدث");
    const allOption = node("option", "", "كل الأحداث");
    allOption.value = "all";
    typeFilter.append(allOption);
    [...new Set(events.map((event) => event.type))].sort().forEach((type) => {
      const option = node("option", "", getCareerEventTypeLabel(type));
      option.value = type;
      typeFilter.append(option);
    });
    controls.append(search, typeFilter);

    const count = node("p", "event-history-count");
    const list = node("div", "event-history-results");
    const content = node("div", "event-history-content");
    content.append(controls, count, list);
    const refresh = () => {
      const filtered = filterCareerEvents(events, { type: typeFilter.value, query: search.value });
      count.textContent = formatHomeNumber(filtered.length) + " حدث";
      list.replaceChildren();
      if (filtered.length === 0) {
        list.append(node("p", "career-activity-empty", "مفيش أحداث مطابقة للبحث."));
        return;
      }
      filtered.forEach((event) => {
        const row = node("article", "event-history-row");
        const copy = node("div", "career-activity-copy");
        copy.append(
          node("strong", "", event.title),
          node("span", "", event.description),
          node("small", "", formatHomeDate(event.date) + " · " + getCareerEventTypeLabel(event.type))
        );
        const priority = node("small", "event-history-priority priority-" + event.priority,
          "الأولوية: " + getCareerEventPriorityLabel(event.priority));
        priority.setAttribute("aria-label", "أولوية الحدث: " + getCareerEventPriorityLabel(event.priority));
        copy.append(priority);
        row.append(copy);
        list.append(row);
      });
    };
    search.addEventListener("input", refresh);
    typeFilter.addEventListener("change", refresh);
    refresh();
    openModal("سجل الأحداث", [content], "إغلاق");
    search.focus();
  }

  function openTaskHistory() {
    const tasks = state.save.world.tasks ?? [];
    const controls = node("div", "event-history-controls");
    const search = node("input", "event-history-search");
    search.type = "search";
    search.placeholder = "ابحث في اسم المهمة أو تفاصيلها...";
    search.setAttribute("aria-label", "البحث في سجل المهام");

    const statusFilter = node("select", "event-history-filter");
    statusFilter.setAttribute("aria-label", "تصفية حالة المهمة");
    [
      ["all", "كل الحالات"],
      ["open", "مفتوحة"],
      ["overdue", "متأخرة"],
      ["completed", "مكتملة"]
    ].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      statusFilter.append(option);
    });
    controls.append(search, statusFilter);

    const count = node("p", "event-history-count");
    const list = node("div", "event-history-results");
    const content = node("div", "event-history-content");
    const statusLabels = { open: "مفتوحة", overdue: "متأخرة", completed: "مكتملة" };
    content.append(controls, count, list);

    const refresh = () => {
      const filtered = filterCareerTasks(tasks, { status: statusFilter.value, query: search.value });
      count.textContent = formatHomeNumber(filtered.length) + " مهمة";
      list.replaceChildren();
      if (filtered.length === 0) {
        list.append(node("p", "career-activity-empty", "مفيش مهام مطابقة للبحث أو التصفية."));
        return;
      }
      filtered.forEach((task) => {
        const row = node("article", "event-history-row task-history-row");
        const copy = node("div", "career-activity-copy");
        const detail = task.status === "completed"
          ? "أُنجزت في: " + formatHomeDate(task.completedDate) + (task.completedLate ? " · أُنجزت متأخرًا" : " · أُنجزت في الموعد")
          : task.status === "overdue"
            ? "متأخرة منذ: " + formatHomeDate(task.overdueDate)
            : "موعد التسليم: " + formatHomeDate(task.dueDate);
        copy.append(
          node("strong", "", task.title),
          node("span", "", task.description),
          node("small", "", "أُنشئت: " + formatHomeDate(task.createdDate) + " · " + detail)
        );
        const status = node("span", "task-history-status status-" + task.status, statusLabels[task.status] ?? task.status);
        if (task.status === "completed" && task.completedLate) status.textContent = "مكتملة — متأخرًا";
        row.append(copy, status);
        list.append(row);
      });
    };

    search.addEventListener("input", refresh);
    statusFilter.addEventListener("change", refresh);
    refresh();
    openModal("سجل المهام", [content], "إغلاق");
    search.focus();
  }

  function openInbox() {
    let messages = [...(state.save.world.inbox ?? [])];
    const controls = node("div", "event-history-controls");
    const search = node("input", "event-history-search");
    search.type = "search";
    search.placeholder = "ابحث في عنوان الرسالة أو محتواها...";
    search.setAttribute("aria-label", "البحث في صندوق الوارد");

    const statusFilter = node("select", "event-history-filter");
    statusFilter.setAttribute("aria-label", "تصفية حالة الرسالة");
    [
      ["all", "كل الرسائل"],
      ["unread", "غير مقروءة"],
      ["read", "مقروءة"]
    ].forEach(([value, label]) => {
      const option = node("option", "", label);
      option.value = value;
      statusFilter.append(option);
    });
    controls.append(search, statusFilter);

    const count = node("p", "event-history-count");
    const list = node("div", "event-history-results");
    const content = node("div", "event-history-content");
    content.append(controls, count, list);

    const refresh = () => {
      const filtered = filterCareerMessages(messages, {
        status: statusFilter.value,
        query: search.value
      });
      count.textContent = formatHomeNumber(filtered.length) + " رسالة";
      list.replaceChildren();
      if (filtered.length === 0) {
        list.append(node("p", "career-activity-empty", "مفيش رسائل مطابقة للبحث أو التصفية."));
        return;
      }

      filtered.forEach((message) => {
        const item = node("article", message.read ? "inbox-modal-item is-read" : "inbox-modal-item is-unread");
        item.append(
          node("strong", "", message.title),
          node("p", "modal-copy", message.body),
          node("span", "modal-note", formatHomeDate(message.date))
        );
        if (!message.read) {
          item.append(actionButton("تحديد كمقروء", "message-read-button", () => {
            if (markMessageRead(message.id, false)) {
              messages = [...state.save.world.inbox];
              refresh();
            }
          }));
        } else {
          item.append(node("span", "message-read-state", "تمت القراءة"));
        }
        list.append(item);
      });
    };

    search.addEventListener("input", refresh);
    statusFilter.addEventListener("change", refresh);
    refresh();
    openModal("صندوق الوارد", [content], "إغلاق");
    search.focus();
  }

  // حفظ هادئ بلا toast — لكتابة حالة الواجهة (زيارة صفحة أول مرة)
  // من غير إزعاج اللاعب برسالة «تم الحفظ» عند كل تنقل.
  function quietSave() {
    if (!state.canWrite) return false;
    try {
      state.save = writeSave(state.save);
      state.isSaved = true;
      state.isDirty = false;
      root.querySelectorAll(".save-chip, .save-button").forEach((button) => {
        button.textContent = "✓  محفوظ";
      });
      return true;
    } catch {
      return false;
    }
  }

  // بطاقة تلميح أول زيارة للصفحة (النمط #6 — FM Mobile Assistant
  // Help): تظهر مرة واحدة حتى يغلقها اللاعب بزر «فهمت»، فيُسجَّل
  // الإغلاق في الحفظ. تعيد null إن كانت الصفحة زِيرت من قبل.
  function firstVisitHint(view) {
    if (!isFirstVisit(state.save, view)) return null;
    return buildContextHintCard(view, (dismissedView) => {
      if (markViewVisited(state.save, dismissedView)) quietSave();
    });
  }

  function navigate(view) {
    state.view = view;
    render({ focusMain: true });
    // بعد الـ render: التركيز على .main-stage يمرّر الصفحة لمكانه،
    // فإعادة التمرير للأعلى تأتي بعده — من غير ده كل شاشة كانت تتفتح
    // من موضع التركيز لا من أولها.
    window.scrollTo(0, 0);
  }

  function openModal(title, children, closeLabel = "إغلاق") {
    const overlay = node("div", "modal-overlay");
    let restoreFocus = () => {};
    const close = () => {
      if (!overlay.isConnected) return;
      overlay.remove();
      restoreFocus();
    };
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close();
    });

    const dialog = node("section", "modal-dialog");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    const titleId = "modal-title-" + (++modalSequence);
    dialog.setAttribute("aria-labelledby", titleId);
    dialog.setAttribute("tabindex", "-1");
    restoreFocus = attachDialogBehavior(dialog, { onClose: close });

    const head = node("div", "modal-heading");
    const titleElement = node("h2", "", title);
    titleElement.id = titleId;
    head.append(titleElement, actionButton("×", "icon-button", close, "إغلاق"));
    const body = node("div", "modal-body");
    body.append(...children);
    dialog.append(head, body, actionButton(closeLabel, "button-primary modal-close", close));
    overlay.append(dialog);
    root.append(overlay);
    dialog.querySelector(".icon-button").focus();
  }

  function openPlayer(player) {
    const art = playerArt(player, true);
    art.classList.add("modal-player-art");

    const identity = node("div", "player-profile-identity");
    identity.append(
      node("span", "player-profile-kicker", "PLAYER DOSSIER · ملف اللاعب"),
      node("h3", "", player.name),
      node("p", "", player.position + " · " + player.club),
      node("span", "player-profile-status", player.status)
    );
    if (getClientPlayerIds(state.save).has(player.id)) {
      identity.append(node("span", "client-badge-inline", "عميلك"));
    }

    const profileClubLine = node("div", "player-profile-club-line");
    profileClubLine.append(
      clubCrest(player),
      node("span", "", player.club + " · " + player.league)
    );
    identity.append(profileClubLine);

    const hero = node("div", "player-profile-hero");
    hero.append(art, identity);

    const ratingCards = node("div", "player-profile-stats");
    [
      ["التقييم الحالي", player.rating, "OVR"],
      ["الإمكانيات", player.potential, "POT"],
      ["العمر", player.age, "سنة"],
      ["القيمة السوقية", player.value, "EUR"]
    ].forEach(([label, value, suffix]) => {
      const item = node("article", "player-profile-stat");
      item.append(
        node("small", "", label),
        node("strong", "", String(value)),
        node("span", "", suffix)
      );
      ratingCards.append(item);
    });

    const details = node("div", "player-profile-details");
    [
      ["الجنسية", player.country],
      ["النادي", player.club],
      ["الدوري", player.league],
      ["القدم المفضلة", player.foot === "left" ? "اليسرى" : "اليمنى"],
      ["المركز العام", player.role],
      ["نهاية عقد النادي", player.contractUntil ? formatHomeDate(player.contractUntil) : "غير متاح"]
    ].forEach(([label, value]) => {
      const row = node("div", "player-profile-detail");
      row.append(node("small", "", label), node("strong", "", String(value)));
      details.append(row);
    });

    const growth = node("section", "player-profile-growth");
    const growthHeading = node("div", "player-profile-growth-heading");
    growthHeading.append(
      node("strong", "", "مساحة التطور"),
      node("span", "", "فرق " + Math.max(0, player.potential - player.rating) + " نقطة")
    );
    const growthTrack = node("div", "player-profile-growth-track");
    const growthFill = node("span", "player-profile-growth-fill");
    growthFill.style.width = Math.max(0, Math.min(100, Number(player.potential) || 0)) + "%";
    growthTrack.append(growthFill);
    growth.append(growthHeading, growthTrack);

    const mediaProfile = getPlayerMediaProfile(player);
    const mediaSection = node("section", "player-profile-growth player-profile-media");
    const mediaHeading = node("div", "player-profile-growth-heading");
    mediaHeading.append(
      node("strong", "", "السمعة الإعلامية"),
      node("span", "", mediaProfile.score + "/100 · " + mediaProfile.tierLabel)
    );
    mediaSection.append(mediaHeading);
    const mediaGrid = node("div", "player-profile-stats");
    [
      ["جوائز محلية", mediaProfile.localHonorsCount, "AWD"],
      ["جوائز دولية", mediaProfile.internationalHonorsCount, "AWD"],
      ["مشاركات دولية", mediaProfile.internationalAppearances, "APP"],
      ["أثر اهتمام الأندية", "+" + mediaProfile.clubInterestBonus, "FIT"]
    ].forEach(([label, value, suffix]) => {
      const item = node("article", "player-profile-stat");
      item.append(node("small", "", label), node("strong", "", String(value)), node("span", "", suffix));
      mediaGrid.append(item);
    });
    mediaSection.append(mediaGrid);
    if (mediaProfile.headlines.length > 0) {
      const mediaHighlights = node("div", "player-profile-details player-profile-honors");
      mediaProfile.headlines.forEach((headline) => {
        const sourceLabel = headline.source === "international" ? "إنجاز دولي"
          : headline.source === "local" ? "إنجاز محلي"
            : headline.source === "international-record" ? "سجل المنتخب" : "أداء النادي";
        const row = node("div", "player-profile-detail");
        row.append(
          node("small", "", sourceLabel + (headline.season ? " · الموسم " + headline.season : "")),
          node("strong", "", headline.title)
        );
        mediaHighlights.append(row);
      });
      mediaSection.append(mediaHighlights);
    } else {
      mediaSection.append(node("p", "modal-note", "لا توجد إنجازات أو مشاركات كافية مسجلة لبناء حضور إعلامي حتى الآن."));
    }

    const seasonPerformance = player.seasonPerformance ?? null;
    const performanceSection = node("section", "player-profile-growth player-profile-performance");
    const performanceHeading = node("div", "player-profile-growth-heading");
    performanceHeading.append(
      node("strong", "", "أداء الموسم الحالي"),
      node("span", "", seasonPerformance?.appearances
        ? seasonPerformance.appearances + " مشاركة"
        : "لا توجد مشاركات مسجلة")
    );
    performanceSection.append(performanceHeading);
    if (seasonPerformance?.appearances > 0) {
      const performanceGrid = node("div", "player-profile-stats");
      [
        ["الدقائق", seasonPerformance.minutesPlayed, "MIN"],
        ["الأهداف", seasonPerformance.goals, "G"],
        ["الصناعة", seasonPerformance.assists, "A"],
        ["متوسط التقييم", seasonPerformance.averageMatchRating ?? "—", "/10"]
      ].forEach(([label, value, suffix]) => {
        const item = node("article", "player-profile-stat");
        item.append(node("small", "", label), node("strong", "", String(value)), node("span", "", suffix));
        performanceGrid.append(item);
      });
      performanceSection.append(performanceGrid);
    }
    const honors = Array.isArray(player.honors) ? player.honors : [];
    if (honors.length > 0) {
      const honorsList = node("div", "player-profile-details player-profile-honors");
      honors.forEach((honor) => {
        const label = honor.awardType === "topScorer" ? "هداف البطولة"
          : honor.awardType === "topAssists" ? "الأكثر صناعة"
            : "أفضل لاعب";
        const row = node("div", "player-profile-detail");
        row.append(
          node("small", "", label + " · الموسم " + honor.season),
          node("strong", "", honor.competitionName)
        );
        honorsList.append(row);
      });
      performanceSection.append(honorsList);
    }

    const internationalSection = node("section", "player-profile-growth player-profile-international");
    internationalSection.append(
      node("strong", "", "المسيرة الدولية"),
      node("p", "modal-note", player.internationalFriendlyStats
        ? "مشاركات الوديات الدولية محفوظة بشكل مستقل عن سجلات النادي."
        : "لا توجد مشاركات ودية دولية مسجلة حتى الآن.")
    );
    if (player.internationalFriendlyStats) {
      const stat = player.internationalFriendlyStats;
      const friendlyGrid = node("div", "player-profile-stats");
      [
        ["المشاركات", stat.appearances, "APP"],
        ["الدقائق", stat.minutesPlayed, "MIN"],
        ["الأهداف", stat.goals, "G"],
        ["الصناعة", stat.assists, "A"]
      ].forEach(([label, value, suffix]) => {
        const item = node("article", "player-profile-stat");
        item.append(node("small", "", label), node("strong", "", String(value)), node("span", "", suffix));
        friendlyGrid.append(item);
      });
      internationalSection.append(friendlyGrid);
    }
    const tournamentStats = player.internationalTournamentStats ?? [];
    if (tournamentStats.length > 0) {
      const tournamentList = node("div", "player-profile-details player-profile-honors");
      tournamentStats.slice(-6).reverse().forEach((stat) => {
        const row = node("div", "player-profile-detail");
        row.append(
          node("small", "", stat.tournamentName + " · الموسم " + stat.season),
          node("strong", "", stat.appearances + " مشاركة · " + stat.goals + " هدف · " + stat.assists + " صناعة")
        );
        tournamentList.append(row);
      });
      internationalSection.append(tournamentList);
    }

    const content = node("div", "player-profile-content");
    // المرحلة 2 من وكيل: ملف اللاعب قصة مش رقم — نطاق الإمكانات والثقة
    // والمسيرة وStar Plan، خلف الـ Flag فقط؛ باقي الملف كما هو.
    const wakilStory = isWakilEnabled() ? buildPlayerStorySection(player, state.save, {
      onRenegotiate: (target) => {
        root.querySelector(".modal-overlay .icon-button")?.click();
        openRepresentationOffer(target);
      },
      onOfferToClubs: () => {
        root.querySelector(".modal-overlay .icon-button")?.click();
        navigate("market");
      },
      onNegotiate: (target) => {
        root.querySelector(".modal-overlay .icon-button")?.click();
        openRepresentationOffer(target);
      },
      onTalk: () => {
        const activeContract = state.save.agency.representation.contracts.find(
          (item) => item.playerId === player.id && item.status === "active"
        );
        root.querySelector(".modal-overlay .icon-button")?.click();
        if (activeContract) openRepresentationClientDossier(activeContract.id);
        else toast("مفيش عقد تمثيل نشط مع اللاعب ده.");
      },
      onSetTrainingPlan: (target, focus) => {
        root.querySelector(".modal-overlay .icon-button")?.click();
        setTrainingPlan(target.id, focus);
      }
    }) : null;
    content.append(hero, ratingCards, details, growth,
      ...(wakilStory ? [wakilStory] : []),
      performanceSection, mediaSection, internationalSection,
      node("p", "player-profile-disclaimer", "هذا ملف لاعب خيالي من قاعدة العالم التجريبية. القيمة السوقية تقدير داخل اللعبة وليست عرض انتقال رسميًا.")
    );

    const isWatched = state.watchlist.has(player.id);
    const actions = node("div", "player-profile-actions");
    const watchButton = actionButton(
      isWatched ? "✓  تمت إضافته للمتابعة" : "＋  أضف لقائمة المتابعة",
      isWatched ? "button-outline player-profile-watch is-active" : "button-outline player-profile-watch",
      () => {
        if (addToWatchlist(player)) {
          watchButton.textContent = "✓  تمت إضافته للمتابعة";
          watchButton.classList.add("is-active");
          watchButton.disabled = true;
          watchButton.setAttribute("aria-pressed", "true");
        }
      }
    );
    watchButton.disabled = isWatched;
    watchButton.setAttribute("aria-pressed", String(isWatched));
    actions.append(
      watchButton,
      actionButton("بدء عرض تمثيل", "button-primary player-profile-representation", () => {
        root.querySelector(".modal-overlay .icon-button")?.click();
        openRepresentationOffer(player);
      })
    );

    openModal("ملف اللاعب", [content, actions]);
  }

  function render({ focusMain = false } = {}) {
    const currentPlayers = getCurrentWorldPlayers(state.save);
    const context = {
      save: state.save,
      wakilEnabled: isWakilEnabled(),
      navigate,
      firstVisitHint,
      openPlayer,
      openModal,
      openWakilNegotiation: (offer) => openWakilNegotiation(context, offer),
      openInbox,
      openEventHistory,
      openTaskHistory,
      openSeasonCalendar,
      upcomingEvents: getUpcomingCareerEvents(state.save.world.currentDate, state.save.career.season, 365),
      saveCareer,
      markUnsaved,
      openNewAgency,
      advanceDay,
      advanceWeek,
      setTrainingPlan,
      completeTask,
      markMessageRead,
      toast,
      watchlist: state.watchlist,
      scouting: state.save.world.scouting,
      openScoutingMission,
      startFirstMission,
      openScoutingReport,
      signScoutingContract,
      renewScoutingContract,
      addToWatchlist,
      players: currentPlayers,
      transferState: state.save.world.transfers,
      marketDraft: state.marketDraft,
      clearMarketDraft: () => { state.marketDraft = null; },
      openMarketForInterest: (interest) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لا يمكن فتح تفاوض جديد."); return; }
        const currentDate = state.save.world.currentDate;
        const activeMandate = state.save.agency.representation.contracts.some((contract) =>
          contract.playerId === interest.playerId && contract.status === "active" &&
          getRepresentationContractExpiry(contract) > currentDate
        );
        if (!activeMandate || !state.save.agency.clients.includes(interest.playerId)) {
          toast("اللاعب لم يعد ضمن عملاء الوكالة بعقد تمثيل نشط.");
          return;
        }
        if (interest.status !== "enquiry" || !getTransferWindow(currentDate,interest.clubId).active) {
          toast("نافذة النادي مغلقة حاليًا؛ تقدر تتابع الاهتمام لحد موعد النافذة التالية.");
          return;
        }
        const existingOffer = state.save.world.transfers.offers.find((offer) =>
          offer.playerId === interest.playerId && offer.toClubId === interest.clubId &&
          ["pending","countered","agreed"].includes(offer.status)
        );
        if (existingOffer) {
          toast("فيه بالفعل تفاوض مفتوح على اللاعب مع النادي ده.");
          return;
        }
        state.marketDraft = { playerId: interest.playerId, destinationClubId: interest.clubId };
        state.view = "market";
        render({ focusMain: true });
      },
      createTransferProposal,
      evaluateTransferOffer,
      submitTransferCounterOffer,
      acceptTransferCounterOffer,
      rejectTransferOffer,
      completeTransfer,
      exerciseLoanOption,
      recallLoan,
      updatePlayerTrainingPlan,
      openRepresentationOffer,
      manageTalentProspect,
      manageTalentContact,
      openTalentProspectHistory,
      openRepresentationCounter,
      openRepresentationRenewal,
      openRepresentationClientDossier,
      sendRepresentationInteraction,
      openRepresentationMeeting,
      openRepresentationMeetingOutcome,
      evaluateRepresentationOffer,
      acceptRepresentationCounter,
      submitRepresentationCounterOffer: (offerId, terms) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم نرسل ردًا."); return; }
        const previousSave = state.save;
        const result = submitRepresentationCounterOfferInEngine(state.save, offerId, terms);
        if (!result.changed) { toast(result.error); return; }
        state.save = handoffProspectToClientManagement(result.save, result);
        if (saveCareer()) { render(); toast("تم تحديث نتيجة التفاوض."); } else state.save = previousSave;
      },
      rejectRepresentationOffer,
      terminateRepresentationContract,
      hireAgencyEmployee: (roleId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتم التعيين."); return; }
        const previousSave = state.save;
        const result = hireAgencyEmployeeInEngine(state.save, roleId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) { render(); toast("تم تعيين " + result.employee.name + " في الوكالة."); }
        else state.save = previousSave;
      },
      dismissAgencyEmployee: (employeeId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتغير الفريق."); return; }
        const previousSave = state.save;
        const result = dismissAgencyEmployeeInEngine(state.save, employeeId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) { render(); toast("تم إنهاء التعاقد وتحديث قائمة الفريق."); }
        else state.save = previousSave;
      },
      openAgencyBranch: (locationId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتم افتتاح الفرع."); return; }
        const previousSave = state.save;
        const result = openAgencyBranchInEngine(state.save, locationId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) { render(); toast("تم افتتاح فرع " + result.branch.name + "."); }
        else state.save = previousSave;
      },
      takeAgencyCredit: (productId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتم طلب التمويل."); return; }
        const previousSave = state.save;
        const result = takeAgencyCreditInEngine(state.save,productId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) {
          render();
          toast("تم صرف " + result.loan.name + "، وتم تسجيل الالتزام وجدول السداد.");
        } else state.save = previousSave;
      },
      signAgencySponsorship: (packageId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتم توقيع اتفاق الرعاية."); return; }
        const previousSave = state.save;
        const result = signAgencySponsorshipInEngine(state.save,packageId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) { render(); toast("تم توقيع اتفاق " + result.deal.name + " وإضافة مكافأة التوقيع."); }
        else state.save = previousSave;
      },
      closeAgencyBranch: (branchId) => {
        if (!state.canWrite) { toast("ملف الحفظ غير قابل للتعديل؛ لم يتم إغلاق الفرع."); return; }
        const previousSave = state.save;
        const result = closeAgencyBranchInEngine(state.save, branchId);
        if (!result.changed) { toast(result.error); return; }
        state.save = result.save;
        if (saveCareer()) { render(); toast("تم إغلاق الفرع وتوقفت تكلفته الأسبوعية القادمة."); }
        else state.save = previousSave;
      }
    };
    // المرحلة 2 من وكيل: الشاشات الست خلف الـ Flag — لو الـ Flag مطفي،
    // الواجهة القديمة ترجع كما هي دون أي تغيير في الحفظ أو المحركات.
    const wakilOn = isWakilEnabled();
    const views = {
      dashboard: (context) => {
        if (!wakilOn) return renderDashboard(context);
        // «اليوم» + بطاقة المهام الصغيرة تحته (v2 — بلا قسم عمليات
        // المسيرة القديم؛ البريد بزر «البريد» في شاشة «اليوم» نفسها).
        const page = renderWakilToday(context);
        page.append(renderTodayTasksCard(context), buildNewAgencySection(context));
        return page;
      },
      players: renderPlayers,
      scouting: renderScouting,
      market: (context) => {
        if (!wakilOn) return renderMarket(context);
        // أقسام وكيل (تبويبات + TransferRoom) فوق، والأقسام القديمة الكاملة
        // تحتها — من غير أول 3 عناصر (eyebrow/h1/subtitle) عشان العنوان
        // ما يتكررش. ده بيحافظ على كل خطافات وسلوك السوق القديم.
        const page = renderWakilMarket(context);
        const legacy = renderMarket(context);
        [...legacy.children].slice(3).forEach((child) => page.append(child));
        return page;
      },
      football: renderFootball,
      agency: renderAgency,
      calendar: renderWakilCalendar
    };
    const page = views[state.view] ? views[state.view](context) : renderDashboard(context);
    const shell = createAppShell({
      node,
      actionButton,
      view: state.view,
      seasonLabel: "موسم " + formatSeasonLabel(state.save.world.currentDate),
      dateLabel: formatHomeDate(state.save.world.currentDate),
      saveLabel: state.isSaved ? "✓ محفوظ" : "حفظ المسيرة",
      onSave: saveCareer,
      onNavigate: navigate,
      onAdvanceWeek: advanceWeek,
      agencyName: state.save.agency.name,
      page
    });
    root.replaceChildren(shell);
    if (loadedWatchlist.status === "corrupt" || loadedWatchlist.status === "unavailable") {
      const warning = node("div", "save-warning");
      warning.textContent = loadedWatchlist.status === "corrupt"
        ? "تنبيه: ملف قائمة المتابعة غير صالح. لن نستبدله تلقائيًا."
        : "تنبيه: قائمة المتابعة غير متاحة في هذه الجلسة.";
      root.append(warning);
    }
    if (loaded.status === "corrupt" || loaded.status === "unsupported" || loaded.status === "unavailable") {
      const warning = node("div", "save-warning");
      warning.textContent = loaded.status === "unsupported"
        ? "تنبيه: ملف الحفظ من إصدار أحدث. وضع المعاينة فقط."
        : loaded.status === "corrupt"
          ? "تنبيه: ملف الحفظ الحالي غير صالح. لم يتم استبداله."
          : "تنبيه: التخزين المحلي غير متاح في هذه الجلسة.";
      root.append(warning);
    }
    if (state.toastMessage) {
      root.append(node("div", "toast-message", state.toastMessage));
    }
    if (focusMain) {
      root.querySelector(".main-stage")?.focus({ preventScroll: true });
    }
  }

  // الحفظ التلقائي (دفعة الفجوات 2026-11-29): كل 30 ثانية يُكتب الحفظ
  // الحالي بهدوء إن كان قابلًا للكتابة **وكانت فيه تغييرات غير محفوظة**
  // (isDirty) — فيغلق نوافذ التقدّم غير المحفوظ (قوائم TransferRoom في
  // الذاكرة، وزيارات الصفحات، وترحيل TransferRoom) دون انتظار زر الحفظ،
  // ودون الكتابة فوق حفظ بدّله مصدر خارجي بعد التحميل.
  // عند الإغلاق/المغادرة: محاولة حفظ أخيرة متزامنة (localStorage متزامن)
  // فقط إن كانت فيه تغييرات غير محفوظة، وإن تعذّرت الكتابة يظهر تحذير
  // المتصفح القياسي لأن تقدّمًا قد يضيع. ‏visibilitychange/pagehide
  // نسخة احتياطية لموبايل لا يطلق beforeunload دائمًا (مثل Safari على iOS).
  const AUTOSAVE_INTERVAL_MS = 30000;
  const autosaveTimer = window.setInterval(() => { if (state.isDirty) quietSave(); }, AUTOSAVE_INTERVAL_MS);
  const handleBeforeUnload = (event) => {
    if (!state.canWrite || !state.isDirty) return;
    if (!quietSave()) {
      event.preventDefault();
      event.returnValue = "";
    }
  };
  const handleVisibilityHidden = () => {
    if (document.visibilityState === "hidden" && state.isDirty) quietSave();
  };
  const handlePageHide = () => { if (state.isDirty) quietSave(); };
  window.addEventListener("beforeunload", handleBeforeUnload);
  document.addEventListener("visibilitychange", handleVisibilityHidden);
  window.addEventListener("pagehide", handlePageHide);

  render();
  return {
    navigate,
    render,
    destroy() {
      window.clearInterval(autosaveTimer);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibilityHidden);
      window.removeEventListener("pagehide", handlePageHide);
      if (state.toastTimer) clearTimeout(state.toastTimer);
      state.toastTimer = null;
      root.replaceChildren();
    }
  };
}
