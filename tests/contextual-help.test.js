// اختبارات المساعدة السياقية (النمط #6) — الدوال النقية فقط.
// بناء البطاقة (DOM) يُغطى باختبارات المتصفح.
import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSave } from "../src/core/storage.js";
import {
  CONTEXTUAL_HINTS,
  getVisitedViews,
  isFirstVisit,
  markViewVisited
} from "../src/ui/contextual-help.js";

test("visited views start empty and a first visit is recorded once", () => {
  const save = createInitialSave();
  assert.deepEqual(getVisitedViews(save), []);
  assert.equal(isFirstVisit(save, "market"), true);
  assert.equal(isFirstVisit(save, "dashboard"), false); // بلا تلميح أصلًا
  assert.equal(isFirstVisit(save, "no-such-view"), false);

  assert.equal(markViewVisited(save, "market"), true);
  assert.equal(isFirstVisit(save, "market"), false);
  assert.deepEqual(getVisitedViews(save), ["market"]);
  // تسجيل ثانٍ لا يكرر ولا يعيد true.
  assert.equal(markViewVisited(save, "market"), false);
  assert.deepEqual(getVisitedViews(save), ["market"]);

  assert.equal(markViewVisited(save, "scouting"), true);
  assert.deepEqual(getVisitedViews(save), ["market", "scouting"]);
});

test("a save without the ui field is treated as first visit everywhere", () => {
  const save = createInitialSave();
  delete save.ui;
  assert.deepEqual(getVisitedViews(save), []);
  assert.equal(isFirstVisit(save, "players"), true);
  assert.equal(markViewVisited(save, "players"), true);
  assert.deepEqual(save.ui.visitedViews, ["players"]);
});

test("every hinted view has a title and one-line body", () => {
  for (const [view, hint] of Object.entries(CONTEXTUAL_HINTS)) {
    assert.ok(hint.title.length > 0, view);
    assert.ok(hint.body.length > 10, view);
  }
  assert.ok(Object.keys(CONTEXTUAL_HINTS).length >= 7);
});
