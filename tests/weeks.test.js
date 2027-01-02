// The weekly limit: no suggestion may push a student over it.

import { planMonth } from "../src/plan.js";
import { planProblem, suggestDates } from "../src/suggest.js";
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { newlyOverWeek, studentsOverWeek, weekChange, weekOf } from "../src/weeks.js";

const TODAY = "2027-01-20";
// S1 has a test on each of these days, in a class of its own.
const withTests = (/** @type {string[]} */ dates, settings = {}) => ({
  courses: Object.fromEntries(dates.map((_, index) => [`C${index}`, ["S1"]])),
  work: dates.map((date, index) => ({ id: `w${index}`, title: `T${index}`, course: `C${index}`, type: "test", date })),
  closedDays: [],
  settings: { ...DEFAULT_SETTINGS, weekLimit: 2, ...settings },
});
/** @returns {any} */
const school = (/** @type {string[]} */ dates, settings = {}) => withTests(dates, settings);

test("a week starts on its Monday, before and after February", () => {
  assert.equal(weekOf("2027-02-01"), "2027-02-01");
  assert.equal(weekOf("2027-02-05"), "2027-02-01");
  assert.equal(weekOf("2027-01-31"), "2027-01-25");
  assert.equal(weekOf("2026-12-30"), "2026-12-28");
});

test("students over the weekly limit are counted, even if no day is overloaded", () => {
  const spread = school(["2027-02-01", "2027-02-03", "2027-02-05"]);
  assert.equal(studentsOverWeek(spread, "2027-02"), 1);
  assert.equal(studentsOverWeek(spread, "2027-03"), 0);
  assert.equal(studentsOverWeek({ ...spread, settings: { ...spread.settings, weekLimit: 0 } }, "2027-02"), 0);
  const quizzes = { ...spread, work: spread.work.map((item) => ({ ...item, type: "quiz" })) };
  assert.equal(studentsOverWeek(quizzes, "2027-02"), 0);
});

test("no suggestion fills a week that has no room", () => {
  // Two tests share Feb 4. The week after is full, so only the same week is left.
  const full = school(["2027-02-04", "2027-02-04", "2027-02-08", "2027-02-10"]);
  const [move] = [{ ids: ["w0"], from: "2027-02-04", to: "2027-02-12" }];
  assert.equal(weekChange(full, [move]), 1);
  assert.match(planProblem(full, [move], TODAY) ?? "", /one week/);
  for (const { date } of suggestDates(full, [full.work[0]], TODAY)) assert.equal(weekOf(date), "2027-02-01");
  for (const [step] of planMonth(full, { month: "2027-02", today: TODAY }).steps)
    assert.equal(weekOf(step.to), "2027-02-01");
});

test("a new test says how many students it would put over the weekly limit", () => {
  const two = school(["2027-02-01", "2027-02-03"]);
  const draft = { id: "n", title: "New", course: "C0", type: "test", date: "2027-02-05" };
  assert.equal(newlyOverWeek(two, [/** @type {any} */ (draft)]), 1);
  assert.equal(newlyOverWeek(two, [/** @type {any} */ ({ ...draft, type: "quiz" })]), 0);
  assert.equal(newlyOverWeek(two, [/** @type {any} */ ({ ...draft, date: "2027-02-10" })]), 0);
});
