import test from "node:test";
import assert from "node:assert/strict";
import { createStore, repair } from "../src/store.js";

// A stand-in for the browser's storage.
function fakeStorage(saved = {}) {
  globalThis.localStorage = {
    getItem: (key) => saved[key] ?? null,
    setItem: (key, value) => {
      saved[key] = value;
    },
  };
}
const school = (title) => ({
  courses: { Maths: ["S1"] },
  work: [{ id: "1", title, course: "Maths", type: "test", date: "2027-02-11" }],
  closedDays: [],
  settings: { limit: 4, points: { quiz: 1, project: 2, test: 3 }, countDayBefore: true, maxEarlier: 3, weekLimit: 4 },
});

test("undo goes back one change at a time", () => {
  fakeStorage();
  const store = createStore(() => {});
  for (const title of ["A", "B", "C"]) store.change(school(title));
  store.undo();
  assert.equal(store.school.work[0].title, "B");
  store.undo();
  assert.equal(store.school.work[0].title, "A");
  assert.equal(store.canUndo, false);
});

test("a saved school comes back after a reload", () => {
  fakeStorage();
  createStore(() => {}).change(school("A"));
  const store = createStore(() => {});
  assert.equal(store.restore(), "ok");
  assert.deepEqual(store.school, school("A"));
});

test("damaged saves are refused, and older saves get the missing parts", () => {
  const restore = (text) => {
    fakeStorage({ "crunchcast-school-v1": text });
    const store = createStore(() => {});
    store.restore();
    return store.school;
  };
  assert.equal(restore("not json"), null);
  assert.equal(restore("{}"), null);
  const { courses, work, settings } = school("A");
  const old = { courses, work };
  const restored = restore(JSON.stringify({ ...old, settings: { limit: 5, points: settings.points } }));
  assert.deepEqual(restored.closedDays, []);
  assert.deepEqual(restored.settings, {
    limit: 5,
    points: settings.points,
    countDayBefore: true,
    maxEarlier: 3,
    weekLimit: 4,
  });
});

test("one damaged piece is left out, and the rest of the school still opens", () => {
  const good = school("A");
  const { school: repaired, lost } = repair({
    ...good,
    asks: 5,
    work: [...good.work, { ...good.work[0], id: "2", date: "2027-02-31" }, { ...good.work[0], id: "3", type: "party" }],
  });
  assert.deepEqual(repaired.work, good.work);
  assert.deepEqual(repaired.asks, []);
  assert.equal(lost, 2);
  assert.equal(
    repair({ ...good, courses: { ...good.courses, Art: "S1" }, work: [...good.work, ...good.work] }).lost,
    2,
  ); // not a list, and the same id twice
  assert.equal(repair({ work: [] }), null);
});

test("a question with a broken part is left out, because it would stop the page", () => {
  const ask = {
    id: "a",
    step: "s",
    ids: ["1"],
    title: "Cells",
    classes: "Bio",
    from: "2027-02-11",
    to: "2027-02-12",
    helped: 1,
    hurt: 0,
    swap: null,
    dates: [],
    replyDates: [],
    reply: null,
    near: [["2027-02-11", "Ratios", 9]],
  };
  const base = school("A");
  assert.equal(repair({ ...base, asks: [ask] })?.school.asks.length, 1);
  for (const broken of [
    { near: [["soon", "Ratios", 9]] },
    { near: "x" },
    { near: [null] },
    { swap: 5 },
    { type: "party" },
    { picked: -1 },
  ])
    assert.equal(repair({ ...base, asks: [{ ...ask, ...broken }] })?.school.asks.length, 0);
});

test("whatever is broken inside a save, the rest of the school survives", () => {
  const base = { ...school("A"), offers: [], requests: [], asks: [], told: {}, skipped: [] };
  const junk = [null, 5, "x", {}, [], [null], [[null]], { ids: null }, { step: [null] }];
  for (const key of ["work", "closedDays", "asks", "requests", "offers", "told", "skipped"])
    for (const piece of junk)
      for (const value of [piece, [piece], [{ id: "o", date: "2027-02-11", step: piece }]])
        assert.ok(key === "work" && !Array.isArray(value) ? true : repair({ ...base, [key]: value }), key);
});

test("an unreadable save is kept to the side before the sample replaces it", () => {
  const saved = { "crunchcast-school-v1": "{broken" };
  fakeStorage(saved);
  assert.equal(createStore(() => {}).restore(), "damaged");
  assert.equal(saved["crunchcast-school-v1-damaged"], "{broken");
});

test("a change from another tab can be undone like any other", () => {
  const saved = {};
  fakeStorage(saved);
  const store = createStore(() => {});
  store.change(school("A"));
  store.change(school("B"));
  saved["crunchcast-school-v1"] = JSON.stringify(school("C"));
  store.restore();
  assert.equal(store.school.work[0].title, "C");
  store.undo();
  assert.equal(store.school.work[0].title, "B");
});

test("the app still works when the browser blocks storage", () => {
  globalThis.localStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  let warnings = 0;
  const store = createStore(
    () => {},
    () => {
      warnings += 1;
    },
  );
  assert.equal(store.restore(), "nothing");
  store.change(school("A"));
  store.change(school("A"));
  assert.equal(warnings, 1); // once is enough
  assert.equal(store.school.work[0].title, "A");
});

test("undo brings old lesson days back, but never drops the ones a teacher sent", () => {
  fakeStorage();
  const store = createStore(() => {});
  store.change(school("A"));
  store.change({ ...store.school, meets: { Math: [1, 3] } });
  store.undo();
  assert.equal(store.school.meets, undefined);
  store.change({ ...store.school, closedDays: ["2027-02-15"] });
  store.keep({ ...store.school, meets: { Math: [2, 4] } }); // came with an answer
  store.undo();
  assert.deepEqual([store.school.closedDays, store.school.meets], [[], { Math: [2, 4] }]);
});
