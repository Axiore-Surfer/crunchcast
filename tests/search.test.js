// How good are the plans? These schools are small enough to try every possible plan, so the
// planner's answer can be held against the perfect one.

import { applyStep, rateStep } from "../src/effects.js";
import { planMonth } from "../src/plan.js";
import { nearbyDates } from "../src/suggest.js";
import test from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../src/dates.js";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import { weekChange } from "../src/weeks.js";

const TODAY = "2027-01-20";
const days = Array.from({ length: 5 }, (_, index) => addDays("2027-02-01", index));
// Only the first week is open, so there isn't room for everything and plans get hard.
const closedDays = Array.from({ length: 21 }, (_, index) => addDays("2027-02-08", index));
const types = /** @type {const} */ (["quiz", "project", "test"]);

// The same numbers every time, so a failure can be looked into.
function numbersFrom(seed) {
  let last = seed;
  return (below) => (last = (last * 16807) % 2147483647) % below;
}

function smallSchool(random) {
  const names = ["Math", "Art", "English", "Science"];
  const courses = Object.fromEntries(
    names.map((name) => [name, Array.from({ length: 8 }, (_, number) => `S${number}`).filter(() => random(3) > 0)]),
  );
  const work = Array.from({ length: 6 }, (_, number) => ({
    id: `w${number}`,
    title: `T${number}`,
    course: names[random(4)],
    type: types[random(3)],
    date: days[random(days.length)],
  }));
  return { courses, work, closedDays, settings: { ...DEFAULT_SETTINGS, maxEarlier: 5 } };
}

// The fewest overloaded days any plan that keeps the same limits leaves, by trying every date for every test.
function perfectTotal(school) {
  let fewest = Infinity;
  const tryFrom = (index, step) => {
    if (fewest === 0) return;
    const item = school.work[index];
    if (!item) {
      const isAllowed = weekChange(school, step) <= 0 && rateStep(school, step).heavy === 0;
      if (isAllowed) fewest = Math.min(fewest, crunchReport(applyStep(school, step)).total);
      return;
    }
    tryFrom(index + 1, step);
    for (const to of nearbyDates(school, item.date, TODAY)) {
      if (to !== item.date) tryFrom(index + 1, [...step, { ids: [item.id], from: item.date, to }]);
    }
  };
  tryFrom(0, []);
  return fewest;
}

test("plans come close to the perfect plan", () => {
  const random = numbersFrom(11);
  let [now, planned, perfect] = [0, 0, 0];
  for (let count = 0; count < 12; count++) {
    const school = smallSchool(random);
    now += crunchReport(school).total;
    const { steps } = planMonth(school, { month: "2027-02", today: TODAY });
    planned += crunchReport(steps.reduce(applyStep, school)).total;
    perfect += perfectTotal(school);
  }
  assert.ok(planned - perfect <= 0.05 * (now - perfect), `${now} now, ${planned} planned, ${perfect} perfect`);
});
