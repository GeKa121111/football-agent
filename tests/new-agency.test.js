import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  SAVE_VERSION,
  WATCHLIST_KEY,
  createInitialSave,
  isValidSave,
  readSave,
  writeSave,
  startNewAgency,
  PER_SAVE_KEYS
} from "../src/core/storage.js";

function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    }
  };
}

test("startNewAgency replaces a progressed save with a fresh v9 save with no clients", () => {
  const storage = memoryStorage();
  const progressed = createInitialSave("2026-07-01T00:00:00.000Z");
  progressed.agency.balance = 12345;
  progressed.agency.name = "وكالة التقدم";
  progressed.career.day = 8;
  progressed.career.week = 2;
  writeSave(progressed, storage, "2026-07-09T00:00:00.000Z");
  storage.setItem(WATCHLIST_KEY, JSON.stringify(["demo-yassin-adel"]));
  storage.setItem("football-agent.transfer-room", JSON.stringify([]));
  storage.setItem("football-agent.tutorial.done", "1");

  const fresh = startNewAgency(storage, "2026-11-29T18:00:00.000Z");

  assert.equal(fresh.meta.version, SAVE_VERSION);
  assert.equal(fresh.agency.balance, 100000);
  assert.equal(fresh.agency.clients.length, 0);
  assert.equal(fresh.career.day, 1);
  assert.equal(fresh.career.week, 1);
  assert.equal(fresh.career.season, 1);
  assert.ok(isValidSave(fresh));
  const loaded = readSave(storage);
  assert.equal(loaded.status, "loaded");
  assert.equal(loaded.save.agency.name, "وكالتك الجديدة");
  // بيانات الحفظ القديم المرتبطة تُمسح معه — ومنها علامة الترحيب،
  // فيظهر الإرشاد الأول من جديد بعد إعادة التحميل. مفتاح الحفظ نفسه
  // يحمل الآن الحفظ الجديد، لا القديم.
  assert.notEqual(storage.getItem(STORAGE_KEY), null);
  for (const key of PER_SAVE_KEYS) {
    if (key === STORAGE_KEY) continue;
    assert.equal(storage.getItem(key), null);
  }
});

test("startNewAgency keeps user backups and general preferences", () => {
  const storage = memoryStorage();
  writeSave(createInitialSave("2026-07-01T00:00:00.000Z"), storage, "2026-07-01T01:00:00.000Z");
  storage.setItem(`${STORAGE_KEY}.slot.1`, storage.getItem(STORAGE_KEY));
  storage.setItem(`${STORAGE_KEY}.pre-import`, storage.getItem(STORAGE_KEY));
  storage.setItem("football-agent.theme", "dark");
  storage.setItem("football-agent.sound", "off");

  startNewAgency(storage, "2026-11-29T18:00:00.000Z");

  assert.notEqual(storage.getItem(`${STORAGE_KEY}.slot.1`), null);
  assert.notEqual(storage.getItem(`${STORAGE_KEY}.pre-import`), null);
  assert.equal(storage.getItem("football-agent.theme"), "dark");
  assert.equal(storage.getItem("football-agent.sound"), "off");
});

test("startNewAgency throws without touching the save when removal is unsupported", () => {
  const storage = memoryStorage();
  writeSave(createInitialSave("2026-07-01T00:00:00.000Z"), storage, "2026-07-01T01:00:00.000Z");
  const before = storage.getItem(STORAGE_KEY);
  delete storage.removeItem;

  assert.throws(() => startNewAgency(storage), /غير مدعومة/);
  assert.equal(storage.getItem(STORAGE_KEY), before);
});
