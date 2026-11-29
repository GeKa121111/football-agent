// اختبارات قوائم «عملائي أولًا» — تصنيف اللاعبين وعلاقات العرض.
// دوال نقية بلا DOM.
import test from "node:test";
import assert from "node:assert/strict";
import {
  getClientPlayerIds,
  getScoutPlayerIds,
  getFreshScoutPlayerIds,
  isDateWithinWindow,
  classifyPlayer,
  filterPlayersByRelation,
  countPlayersByRelation
} from "../src/ui/client-lists.js";
import { filterMarketPlayers } from "../src/ui/wakil-screens.js";

const PLAYERS = [
  { id: "p-client", name: "عميل", position: "هجوم", role: "هجوم", age: 24, rating: 75 },
  { id: "p-scout", name: "كشاف", position: "وسط", role: "وسط", age: 20, rating: 70 },
  { id: "p-both", name: "الاثنان", position: "دفاع", role: "دفاع", age: 26, rating: 72 },
  { id: "p-none", name: "غريب", position: "حراسة", role: "حراسة", age: 28, rating: 68 }
];

function saveWith({ clients = [], contracts = [], reports = [], observations = [] } = {}) {
  return {
    agency: { clients, representation: { contracts } },
    world: { scouting: { reports, observations } }
  };
}

test("clients come from the clients list and from active representation contracts", () => {
  const save = saveWith({
    clients: ["p-client"],
    contracts: [
      { playerId: "p-both", status: "active" },
      { playerId: "p-none", status: "archived" }
    ]
  });
  const ids = getClientPlayerIds(save);
  assert.deepEqual([...ids].sort(), ["p-both", "p-client"]);
  assert.equal(getClientPlayerIds({}).size, 0);
  assert.equal(getClientPlayerIds().size, 0);
});

test("scout players come from report findings and observations", () => {
  const save = saveWith({
    reports: [{ findings: [{ playerId: "p-scout" }, { playerId: "p-both" }] }],
    observations: [{ playerId: "p-scout" }]
  });
  const ids = getScoutPlayerIds(save);
  assert.deepEqual([...ids].sort(), ["p-both", "p-scout"]);
  assert.equal(getScoutPlayerIds({}).size, 0);
});

test("classifyPlayer marks client and scout independently", () => {
  const clients = new Set(["p-client", "p-both"]);
  const scouts = new Set(["p-scout", "p-both"]);
  assert.deepEqual(classifyPlayer(PLAYERS[0], clients, scouts), { isClient: true, isScout: false });
  assert.deepEqual(classifyPlayer(PLAYERS[1], clients, scouts), { isClient: false, isScout: true });
  assert.deepEqual(classifyPlayer(PLAYERS[2], clients, scouts), { isClient: true, isScout: true });
  assert.deepEqual(classifyPlayer(PLAYERS[3], clients, scouts), { isClient: false, isScout: false });
  assert.deepEqual(classifyPlayer(null, clients, scouts), { isClient: false, isScout: false });
});

test("default relation shows only clients and scout players", () => {
  const clients = new Set(["p-client", "p-both"]);
  const scouts = new Set(["p-scout", "p-both"]);
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, "related", clients, scouts).map((player) => player.id),
    ["p-client", "p-scout", "p-both"]
  );
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, "mine", clients, scouts).map((player) => player.id),
    ["p-client", "p-both"]
  );
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, "scout", clients, scouts).map((player) => player.id),
    ["p-scout", "p-both"]
  );
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, "all", clients, scouts).map((player) => player.id),
    ["p-client", "p-scout", "p-both", "p-none"]
  );
  // بلا علاقة محددة الافتراضي هو related.
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, undefined, clients, scouts).map((player) => player.id),
    ["p-client", "p-scout", "p-both"]
  );
});

test("counts feed the relation tabs", () => {
  const clients = new Set(["p-client", "p-both"]);
  const scouts = new Set(["p-scout", "p-both"]);
  assert.deepEqual(countPlayersByRelation(PLAYERS, clients, scouts), {
    related: 3,
    mine: 2,
    scout: 2,
    new: 0,
    all: 4
  });
});

test("market filter supports the relation filter without changing its default", () => {
  const clients = new Set(["p-client"]);
  const scouts = new Set(["p-scout"]);
  // بلا relation: نفس السلوك القديم — الكل.
  assert.equal(filterMarketPlayers(PLAYERS, {}).length, 4);
  assert.deepEqual(
    filterMarketPlayers(PLAYERS, { relation: "related", clientIds: clients, scoutIds: scouts })
      .map((player) => player.id),
    ["p-client", "p-scout"]
  );
  assert.deepEqual(
    filterMarketPlayers(PLAYERS, { relation: "mine", clientIds: clients, scoutIds: scouts })
      .map((player) => player.id),
    ["p-client"]
  );
  // فلتر العلاقة يتراكب مع فلتر المركز.
  assert.deepEqual(
    filterMarketPlayers(PLAYERS, { relation: "related", position: "وسط", clientIds: clients, scoutIds: scouts })
      .map((player) => player.id),
    ["p-scout"]
  );
});

test("isDateWithinWindow: داخل 7 أيام فقط، والتاريخ المستقبلي مرفوض", () => {
  assert.equal(isDateWithinWindow("2026-07-01", "2026-07-08"), true);
  assert.equal(isDateWithinWindow("2026-06-30", "2026-07-08"), false);
  assert.equal(isDateWithinWindow("2026-07-09", "2026-07-08"), false);
  assert.equal(isDateWithinWindow("ليس تاريخًا", "2026-07-08"), false);
  assert.equal(isDateWithinWindow("2026-07-08", "2026-07-08", 0), true);
});

test("getFreshScoutPlayerIds: تقرير حديث + ملاحظة حديثة فقط، القديم يُستبعد", () => {
  const save = saveWith({
    reports: [
      { completedDate: "2026-07-06", findings: [{ playerId: "p-scout" }, { playerId: "p-both" }] },
      { completedDate: "2026-06-01", findings: [{ playerId: "p-none" }] }
    ],
    observations: [{ observedAt: "2026-07-08", playerId: "p-client" }]
  });
  save.world.currentDate = "2026-07-08";
  const fresh = getFreshScoutPlayerIds(save);
  assert.deepEqual([...fresh].sort(), ["p-both", "p-client", "p-scout"]);
});

test("relation 'new' filters and counts fresh players only", () => {
  const clients = new Set(["p-client"]);
  const scouts = new Set(["p-scout", "p-both"]);
  const fresh = new Set(["p-scout", "p-none"]);
  assert.deepEqual(
    filterPlayersByRelation(PLAYERS, "new", clients, scouts, fresh).map((player) => player.id),
    ["p-scout", "p-none"]
  );
  const counts = countPlayersByRelation(PLAYERS, clients, scouts, fresh);
  assert.equal(counts.new, 2);
  assert.equal(counts.related, 3);
  assert.equal(counts.all, 4);
  // بلا freshIds: «جديد» صفر ولا يكسر الفلاتر القديمة.
  assert.equal(countPlayersByRelation(PLAYERS, clients, scouts).new, 0);
});

test("filterMarketPlayers supports relation 'new' via freshIds", () => {
  const fresh = new Set(["p-scout", "p-none"]);
  assert.deepEqual(
    filterMarketPlayers(PLAYERS, { relation: "new", freshIds: fresh }).map((player) => player.id),
    ["p-scout", "p-none"]
  );
});
