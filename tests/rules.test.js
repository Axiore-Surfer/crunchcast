// Rules that are easy to delete by accident, tried on random schools where breaking them shows.

import { rateStep } from "../src/effects.js";
import { planMonth } from "../src/plan.js";
import { findSwap } from "../src/trades.js";
import test from "node:test";
import assert from "node:assert/strict";
import { makeAsks } from "../src/asks.js";
import { schoolDays } from "../src/dates.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { addOffers, addRequest, objectionsOnly, votedOffers } from "../src/requests.js";
import { isBusyDay } from "../src/votes.js";
import { askEffect } from "../src/words.js";

const TODAY = "2027-01-20";
const DAYS = schoolDays("2027-02-08", "2027-02-26", []);
const PRESIDENTS_DAY = "2027-02-15";
const options = { month: "2027-02", today: TODAY };

function randomSchool(seed, tests = 26) {
  let state = seed * 7919 + 1;
  const random = (size) => (state = (state * 16807) % 2147483647) % size;
  const names = ["Math", "English", "Science", "History", "Art", "Music"];
  const students = Array.from({ length: 30 }, (_, index) => `S${index}`);
  return {
    courses: Object.fromEntries(names.map((name) => [name, students.filter(() => random(2))])),
    work: Array.from({ length: tests }, (_, index) => ({
      id: `w${index}`,
      title: `T${index}`,
      course: names[random(6)],
      type: ["project", "test"][random(2)],
      date: DAYS[random(DAYS.length)],
    })),
    closedDays: [],
    settings: DEFAULT_SETTINGS,
    shareId: "abc",
  };
}
const many = Array.from({ length: 30 }, (_, index) => randomSchool(index + 1));

test("no trade uses a holiday until someone says there is school", () => {
  const usesHoliday = (school) => findSwap(school, options)?.step.some(({ to }) => to === PRESIDENTS_DAY) ?? false;
  assert.equal(many.filter(usesHoliday).length, 0);
  assert.ok(many.some((school) => usesHoliday({ ...school, openDays: [PRESIDENTS_DAY] })));
});

test("no other date a teacher is offered gives a student more than two tests' worth", () => {
  let offered = 0;
  for (const school of many.slice(0, 8)) {
    const describe = ({ ids: [id] }) => ({ ...school.work.find((item) => item.id === id), classes: "" });
    const { steps } = planMonth(school, { ...options });
    for (const [index, step] of steps.entries()) {
      const [ask] = makeAsks(school, [step], TODAY, describe);
      if (step.length > 1 || ask.together) continue;
      for (const to of ask.dates) {
        assert.equal(rateStep(school, [{ ...step[0], to }]).heavy, 0, `step ${index}`);
        offered += 1;
      }
    }
  }
  assert.ok(offered > 20, `only ${offered} dates`);
});

test("votes never take the room that a test on a no-school day needs", () => {
  let full = 0;
  for (const base of many.slice(0, 6)) {
    const school = { ...base, closedDays: [DAYS[2]], work: [...base.work] };
    school.work.push({ id: "stuck", title: "Stuck", course: "Art", type: "test", date: DAYS[2] });
    const voted = planMonth({ ...base, closedDays: [DAYS[2]] }, options).steps;
    const { steps } = planMonth(school, { ...options, voted });
    if (voted.flat().length < 7) continue;
    full += 1;
    assert.ok(steps.flat().some(({ ids }) => ids.includes("stuck")));
  }
  assert.ok(full > 2, `only ${full} plans were full`);
});

test("a change students voted for is only offered again while the rules allow it", () => {
  const school = many.find((one) => planMonth(one, options).steps.length > 0);
  const [step] = planMonth(school, options).steps;
  const offer = { id: "o", date: step[0].from, step };
  const voted = ["a", "b"].reduce(
    (state, phone) => addRequest(state, { id: `${phone}-x`, share: "abc", date: offer.date, pick: "o" }) ?? state,
    addOffers(school, [offer]),
  );
  assert.deepEqual(
    votedOffers(voted, { today: TODAY }).map(({ id }) => id),
    ["o"],
  );
  assert.deepEqual(votedOffers({ ...voted, closedDays: [step[0].to] }, { today: TODAY }), []);
  assert.deepEqual(votedOffers(voted, { today: TODAY, skip: step[0].ids }), []);
});

test("a tie between votes and games isn't a busy day", () => {
  const vote = { offer: { id: "o", date: "", step: [] }, harms: 0, against: 6, busy: 6 };
  assert.deepEqual([isBusyDay({ ...vote, picks: 6 }), isBusyDay({ ...vote, picks: 5 })], [false, true]);
});

test("a question to a teacher says every downside it knows about", () => {
  const text = askEffect({ helped: 13, hurt: 6, shifted: 22, together: true }).join(" ");
  for (const part of ["13 students", "more for 6", "22 students", "other tests moving"]) assert.ok(text.includes(part));
  assert.equal(askEffect({ helped: 9, hurt: 0, shifted: 0, together: false }).length, 1);
});

test("the dates a student may suggest are the same after the trip through the link", async () => {
  const school = many[0];
  const [item] = school.work;
  const open = [{ id: item.id, date: "2027-02-24", helped: 9, hurt: 0 }];
  const shared = await readCalendar(await calendarLink("", school, [], open));
  assert.deepEqual(
    shared?.ideas.map(({ to }) => to),
    ["2027-02-24"],
  );
});

test("changes nobody asked about but someone objects to are listed once, and quiet ones are not", () => {
  const school = many.find((one) => planMonth(one, options).steps.length > 1);
  const offers = planMonth(school, options).steps.map((step, index) => ({ id: `o${index}`, date: step[0].from, step }));
  const against = addRequest(addOffers(school, offers), {
    id: "p-no",
    share: "abc",
    date: offers[0].date,
    pick: "-",
    harms: ["o0"],
  });
  assert.deepEqual(
    objectionsOnly(against, TODAY).map(({ offer }) => offer.id),
    ["o0"],
  );
});

test("two tests in two days are allowed, and a point more is a terrible day", () => {
  const base = { id: "a", title: "A", course: "X", type: "test", date: "2027-02-10" };
  const school = (type) => ({
    ...many[0],
    courses: { X: ["S"], Y: ["S"], Z: ["S"] },
    work: [
      { ...base, date: "2027-02-22" },
      { ...base, id: "b", course: "Y" },
      ...(type ? [{ ...base, id: "c", course: "Z", type }] : []),
    ],
  });
  const step = [{ ids: ["a"], from: "2027-02-22", to: "2027-02-10" }];
  assert.equal(rateStep(school(null), step).heavy, 0);
  assert.equal(rateStep(school("quiz"), step).heavy, 1);
});
