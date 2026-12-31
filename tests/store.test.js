import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";

// A stand-in for the browser's storage.
function fakeStorage(saved = {}) {
  globalThis.localStorage = { getItem: (key) => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; } };
}
const school = (title) => ({ courses: { Maths: ["S1"] }, work: [{ id: "1", title }], closedDays: [], settings: { limit: 4, points: { quiz: 1, project: 2, test: 3 }, countDayBefore: true } });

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
  assert.equal(store.restore(), true);
  assert.deepEqual(store.school, school("A"));
});

test("damaged saves are refused, and older saves get the missing parts", () => {
  const restore = (text) => {
    fakeStorage({ "crunchcast-school-v1": text });
    const store = createStore(() => {});
    return store.restore() ? store.school : null;
  };
  assert.equal(restore("not json"), null);
  assert.equal(restore("{}"), null);
  const { closedDays, settings, ...old } = school("A");
  const restored = restore(JSON.stringify({ ...old, settings: { limit: 5, points: settings.points } }));
  assert.deepEqual(restored.closedDays, []);
  assert.deepEqual(restored.settings, { limit: 5, points: settings.points, countDayBefore: true });
});

test("undo can't throw away what another tab did", () => {
  fakeStorage();
  const store = createStore(() => {});
  store.change(school("A"));
  store.change(school("B"));
  store.restore();
  assert.equal(store.canUndo, false);
});

test("the app still works when the browser blocks storage", () => {
  globalThis.localStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const store = createStore(() => {});
  assert.equal(store.restore(), false);
  store.change(school("A"));
  assert.equal(store.school.work[0].title, "A");
});
