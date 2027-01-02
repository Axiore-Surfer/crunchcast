// Student votes, the sample school's made-up voters, and the checks every move has to pass.

import { applyStep, moveKey, stepKey } from "../src/effects.js";
import { planMonth } from "../src/plan.js";
import { canBringForward, dateProblem, planProblem, stepProblem } from "../src/suggest.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addAnswer, addAsks, makeAsks, setMeetingDays } from "../src/asks.js";
import { agreedSteps, askedIds, carryOut } from "../src/answers.js";
import { keepLinks } from "../src/kept-links.js";
import { weekdayOf } from "../src/dates.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { holidaysBetween } from "../src/holidays.js";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import {
  addOffers,
  addRequest,
  ideaProblem,
  ideasToShare,
  makeOffers,
  OBJECTION,
  objectionsOnly,
  openMoves,
  picksFor,
  requestedDays,
  requestId,
  votesFor,
} from "../src/requests.js";
import { addSampleVotes, readSample, SAMPLE_TODAY } from "../src/sample.js";
import { busyDays, countVotes, planWithVotes } from "../src/votes.js";

const read = (name) => readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8");
const plain = readSample(read("class-lists"), read("work"));
const sample = addSampleVotes(plain);
const options = { month: "2027-02", today: SAMPLE_TODAY };
const left = (school, steps) => crunchReport(steps.reduce(applyStep, school)).total;
const describe = () => ({ title: "T", classes: "C" });

test("what students voted for goes into the plan first, and the rest is planned around it", () => {
  const votes = countVotes(sample, SAMPLE_TODAY);
  const { steps } = planMonth(sample, { ...options, ...votes });
  assert.equal(steps[0], votes.voted[0]);
  assert.ok(steps.some((step) => step.length === 2 && votes.voted.includes(step))); // a trade
  assert.ok((votes.picks.get(stepKey(steps[0])) ?? 0) >= 10);
  assert.ok(steps.flat().length <= 7);
  assert.equal(left(sample, steps), 56); // if every objection ruled its change out
  assert.equal(left(sample, planMonth(sample, options).steps), 36);
  assert.equal(votes.unwanted.size, 2); // one overloads students, and one is on the night of a show
  assert.ok(!steps.flat().some(({ ids, to }) => votes.unwanted.has(moveKey(ids, to))));
});

test("a change that would overload more students than picked it stays out of the plan", () => {
  const [[move]] = planMonth(plain, options).steps.filter((step) => step.length === 1);
  const unwanted = new Set([moveKey(move.ids, move.to)]);
  const { steps } = planMonth(plain, { ...options, unwanted });
  assert.ok(!steps.flat().some(({ ids, to }) => unwanted.has(moveKey(ids, to))));
});

test("a vote that helps nobody any more is left out", () => {
  const [{ offer }] = votesFor(sample, "2027-02-11", SAMPLE_TODAY);
  const closed = { ...sample, closedDays: [...sample.closedDays, offer.step[0].to] };
  const ids = offer.step[0].ids;
  const fixed = {
    ...sample,
    work: sample.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: true } : item)),
  };
  for (const school of [closed, fixed]) {
    assert.notEqual(stepProblem(school, offer.step, SAMPLE_TODAY), null);
    assert.ok(!votesFor(school, "2027-02-11", SAMPLE_TODAY).some((vote) => vote.offer === offer));
  }
});

test("a test on a no-school day is moved before anything else", () => {
  for (const day of ["2027-02-12", "2027-02-04", "2027-02-26"]) {
    const school = { ...plain, closedDays: [...plain.closedDays, day] };
    const { steps } = planMonth(school, options);
    const stranded = steps.map((step) => step.some((move) => move.from === day));
    assert.equal(stranded[0], true, day);
    assert.deepEqual(
      stranded,
      [...stranded].sort((a, b) => Number(b) - Number(a)),
    );
  }
});

// Makes the sample's plan, asks about it, and lets every teacher say yes.
function agreeToAll(school) {
  const { steps } = planMonth(school, options);
  let asked = addAsks(school, makeAsks(school, steps, SAMPLE_TODAY, describe));
  for (const ask of asked.asks ?? []) asked = addAnswer(asked, { id: ask.id, reply: "yes", dates: [] }) ?? asked;
  const titles = new Map(school.work.map((item) => [item.id, item.title]));
  return { ...asked, asks: asked.asks?.map((ask) => ({ ...ask, title: titles.get(ask.ids[0]) ?? "" })) };
}

test("agreed moves are only made while they help, and nobody is asked to move that test again", () => {
  const asked = agreeToAll(plain);
  const agreed = agreedSteps(asked, SAMPLE_TODAY);
  assert.equal(agreed.flat().length, 7);
  assert.equal(agreedSteps({ ...asked, settings: { ...DEFAULT_SETTINGS, limit: 30 } }, SAMPLE_TODAY).length, 0);

  const done = agreed.reduce((school, asks) => carryOut(school, asks[0].step, asks), asked);
  const moved = new Set(agreed.flat().flatMap((ask) => ask.ids));
  assert.equal(crunchReport(done).total, 36);
  const { steps } = planMonth(done, { ...options, skip: askedIds(done) });
  assert.ok(!steps.flat().some((move) => move.ids.some((id) => moved.has(id))));
});

test("undo never brings back a question that was asked again", () => {
  const [first] = planMonth(plain, options).steps;
  const old = addAsks(plain, makeAsks(plain, [first], SAMPLE_TODAY, describe));
  const now = addAsks(old, makeAsks(old, [first], SAMPLE_TODAY, describe));
  assert.deepEqual(keepLinks(old, now).asks, now.asks);
});

test("whatever happens first, a step that passes the check breaks no rule", () => {
  let seed = 7;
  const random = (size) => {
    seed = (seed * 16807) % 2147483647;
    return seed % size;
  };
  const offers = sample.offers ?? [];
  for (let round = 0; round < 80; round += 1) {
    let school = sample;
    for (let change = 0; change < 3; change += 1) {
      const item = school.work[random(school.work.length)];
      const edit = [{ fixed: true }, { date: "2027-02-22" }, {}][random(3)];
      school = { ...school, work: school.work.map((other) => (other.id === item.id ? { ...other, ...edit } : other)) };
      if (random(2)) school = { ...school, closedDays: [...school.closedDays, item.date] };
    }
    const { step } = offers[random(offers.length)];
    if (stepProblem(school, step, SAMPLE_TODAY)) continue;
    const ids = new Set(step.flatMap((move) => move.ids));
    for (const item of applyStep(school, step).work) {
      const before = school.work.find((other) => other.id === item.id);
      if (!ids.has(item.id)) assert.equal(item.date, before?.date);
      else assert.ok(!before?.fixed && dateProblem(school, item.date, SAMPLE_TODAY) === null);
    }
  }
});

test("a plan that only moves tests later never brings one forward, whatever students voted for", () => {
  const later = { ...sample, settings: { ...sample.settings, maxEarlier: 0 } };
  const { steps } = planMonth(later, { ...options, ...countVotes(later, SAMPLE_TODAY) });
  assert.ok(steps.length > 0);
  for (const { from, to } of steps.flat()) assert.ok(to > from, `${from} to ${to}`);
});

test("an old vote can't bring a test closer than three school days from today", () => {
  const today = "2027-02-09"; // the trade would bring the Cells test to Feb 11
  const { voted } = countVotes(sample, today);
  assert.ok(!voted.flat().some(({ from, to }) => to < from && to <= "2027-02-11"));
  for (const { from, to } of planMonth(sample, { month: "2027-02", today, voted }).steps.flat())
    assert.ok(to > from || canBringForward(sample, from, to, today), `${from} to ${to}`);
});

test("every offer and every planned step obeys the rules, on random days with random settings", () => {
  let seed = 11;
  const random = (size) => (seed = (seed * 16807) % 2147483647) % size;
  for (let round = 0; round < 40; round += 1) {
    const today = `2027-02-${String(1 + random(20)).padStart(2, "0")}`;
    const settings = {
      ...DEFAULT_SETTINGS,
      maxEarlier: random(5),
      limit: 3 + random(4),
      countDayBefore: random(2) === 0,
    };
    const school = { ...sample, settings, closedDays: [sample.work[random(sample.work.length)].date] };
    const votes = countVotes(school, today);
    const { steps } = planMonth(school, { month: "2027-02", today, ...votes });
    const offers = round % 8 === 0 ? makeOffers(school, { today }).map(({ step }) => step) : [];
    let plan = school;
    for (const step of steps) {
      assert.equal(planProblem(plan, step, today), null);
      assert.ok(!step.some(({ ids, to }) => votes.unwanted.has(moveKey(ids, to))));
      plan = applyStep(plan, step);
    }
    for (const step of offers) assert.equal(planProblem(school, step, today), null);
  }
});

test("each phone counts once for a change, and a student with no bad days can object", () => {
  const offers = makeOffers(plain, { today: SAMPLE_TODAY });
  const test7B = plain.work.find(({ title, course }) => title === "Ancient Rome test" && course === "History 7B");
  const rome = offers.filter(({ step }) => step.length === 1 && step[0].ids.includes(test7B?.id ?? ""));
  assert.equal(rome.length, 2); // the same change is offered for two days
  let school = addOffers({ ...plain, shareId: "abc" }, offers);
  const send = (phone, date, pick, harms) => {
    const id = requestId(phone, pick === OBJECTION ? "no" : date);
    school = addRequest(school, { id, share: "abc", date, pick, harms }) ?? school;
  };
  for (const offer of rome) send("p1", offer.date, "", [offer.id]);
  assert.equal(votesFor(school, rome[0].date, SAMPLE_TODAY)[0].harms, 1);
  for (const phone of ["p2", "p3", "p4"]) send(phone, "2027-02-26", OBJECTION, [rome[0].id]);
  assert.equal(countVotes(school, SAMPLE_TODAY).unwanted.size, 0); // four is too few to steer the plan
  send("p5", "2027-02-26", OBJECTION, [rome[1].id]);
  assert.equal(countVotes(school, SAMPLE_TODAY).unwanted.size, 1);
  assert.ok(!requestedDays(school).some(({ count }) => count > 1)); // objecting isn't asking
  assert.equal(objectionsOnly({ ...school, requests: school.requests?.slice(2) }, SAMPLE_TODAY)[0].harms, 4);
});

test("a student's own idea becomes a change others can vote for, if the limits allow it", () => {
  const item = plain.work.find(({ title }) => title === "Still life");
  const from = item?.date ?? "";
  const ask = (/** @type {string} */ phone, /** @type {string} */ to) => ({
    id: requestId(phone, from),
    share: "abc",
    date: from,
    pick: "",
    harms: [],
    own: { title: "Still life", course: "Art 8", from, to },
  });
  const start = { ...plain, shareId: "abc" };
  let school = addRequest(start, ask("p1", "2027-02-16"), SAMPLE_TODAY);
  school = addRequest(school ?? start, ask("p2", "2027-02-16"), SAMPLE_TODAY) ?? start;
  assert.equal(school.offers?.length, 1); // the same idea twice is one change with two votes
  const [idea] = ideasToShare(school, SAMPLE_TODAY, []);
  assert.deepEqual([idea.own, picksFor(school, idea)], [true, 2]);
  assert.equal(ideasToShare(school, SAMPLE_TODAY, [item?.id ?? ""]).length, 0); // already asked about

  const refused = addRequest(start, ask("p3", "2027-02-13"), SAMPLE_TODAY); // a Saturday
  assert.deepEqual([refused?.offers, refused?.requests?.length], [undefined, 1]); // it still counts as asking
});

test("holidays land on the right dates", () => {
  const dates = new Map(holidaysBetween("2027-01-01", "2027-12-31").map(({ name, date }) => [name, date]));
  assert.equal(dates.get("Martin Luther King Jr. Day"), "2027-01-18");
  assert.equal(dates.get("Presidents' Day"), "2027-02-15");
  assert.equal(dates.get("Memorial Day"), "2027-05-31");
  assert.equal(dates.get("Thanksgiving"), "2027-11-25");
  assert.ok(!dates.has("Juneteenth")); // a Saturday in 2027
});

test("every change the calendar lets a student suggest is one the planner can use", async () => {
  const school = { ...plain, shareId: "abc" };
  const shared = await readCalendar(
    await calendarLink("https://x.org/", school, [], openMoves(school, { today: SAMPLE_TODAY })),
  );
  assert.ok(shared && shared.ideas.length > 30);
  for (const { test: number, to } of shared.ideas) {
    const item = shared.work.find((work) => work.test === number);
    assert.ok(item);
    const own = { title: item.title, course: item.course, from: item.date, to };
    const request = { id: requestId("p1", item.date), share: "abc", date: item.date, pick: "", harms: [], own };
    assert.equal(ideaProblem(school, request, SAMPLE_TODAY), null);
    assert.ok(addRequest(school, request, SAMPLE_TODAY)?.requests?.[0].pick);
  }
  const isLocked = (/** @type {{ title: string, course: string }} */ { title, course }) =>
    plain.work.some((work) => work.fixed && work.title === title && work.course === course);
  const suggested = shared.work.filter((work) => shared.ideas.some((idea) => idea.test === work.test));
  assert.ok(!suggested.some(isLocked));
});

test("nothing is suggested for a day the class doesn't meet, and a teacher can say which days those are", () => {
  const { steps } = planMonth(plain, options);
  const asks = makeAsks(plain, steps, SAMPLE_TODAY, describe);
  const [ask] = asks;
  const courses = plain.work.filter((item) => ask.ids.includes(item.id)).map((item) => item.course);
  const weekday = weekdayOf(ask.to);
  const others = [1, 2, 3, 4, 5].filter((day) => day !== weekday);
  const school = addAnswer(addAsks(plain, asks), { id: ask.id, reply: "no", dates: [], meets: others });
  assert.deepEqual(school?.meets, Object.fromEntries(courses.map((course) => [course, others])));
  const again = planMonth({ ...plain, meets: school?.meets }, options).steps.flat();
  const moved = again.filter((move) =>
    move.ids.some((id) => courses.includes(plain.work.find((w) => w.id === id)?.course ?? "")),
  );
  assert.ok(moved.every((move) => weekdayOf(move.to) !== weekday));
  assert.match(planProblem({ ...plain, meets: school?.meets }, [ask], SAMPLE_TODAY) ?? "", /doesn't meet on a/);
  assert.deepEqual(setMeetingDays(school ?? plain, courses, [1, 2, 3, 4, 5]).meets, {}); // every day is the usual case
});

// Who gets a day over the limit that was fine before, counted from scratch.
function newlyOver(school, steps) {
  const daysOf = (state) =>
    new Map([...crunchReport(state).daysByStudent].map(([s, days]) => [s, days.map((d) => d.date)]));
  const [before, after] = [daysOf(school), daysOf(steps.reduce(applyStep, school))];
  return [...after].filter(([s, days]) => days.some((date) => !before.get(s)?.includes(date))).map(([s]) => s);
}

test("no plan overloads the students a voted-down change would hurt, whatever random students say", () => {
  let seed = 5;
  const random = (/** @type {number} */ size) => (seed = (seed * 16807) % 2147483647) % size;
  const few = Object.entries(plain.courses).map(([name, students]) => [name, students.filter((s) => /[05]$/.test(s))]);
  const small = { ...plain, courses: Object.fromEntries(few), shareId: "abc" };
  const offers = makeOffers(small, { today: SAMPLE_TODAY });
  let halves = 0;
  for (let round = 0; round < 8; round += 1) {
    // both halves of a trade are offered on their own too, so a plan can hold a change inside another
    const parts = offers
      .filter(({ step }) => step.length > 1)
      .flatMap(({ date, step }) => step.map((move, index) => ({ id: `half${index}-${date}`, date, step: [move] })));
    const all = [...offers.slice(0, 6), ...parts];
    let school = addOffers(small, all);
    for (let phone = 0; phone < 30; phone += 1) {
      const { id: pick, date } = all[random(all.length)];
      const harms = [all[random(all.length)].id, all[random(all.length)].id].filter((id) => id !== pick);
      school = addRequest(school, { id: requestId(`p${phone}`, date), share: "abc", date, pick, harms }) ?? school;
    }
    const { refused } = countVotes(school, SAMPLE_TODAY);
    const { steps } = planWithVotes(school, { ...options, skip: [], withVotes: true });
    const moves = new Set(steps.flat().map(({ ids, to }) => moveKey(ids, to)));
    for (const { offer } of refused) {
      if (!offer.step.every(({ ids, to }) => moves.has(moveKey(ids, to)))) continue;
      if (!steps.some((step) => stepKey(step) === stepKey(offer.step))) halves += 1;
      const hurt = new Set(newlyOver(school, steps));
      assert.ok(!newlyOver(school, [offer.step]).some((student) => hurt.has(student)));
    }
  }
  assert.ok(halves > 0, "a voted-down half of a trade should come up");
});

test("a phone that asks about two days in a row counts once in what the teacher sees", () => {
  const work = [{ id: "a", title: "Essay", course: "Art", type: /** @type {const} */ ("test"), date: "2027-02-10" }];
  const ask = (/** @type {string} */ phone, /** @type {string} */ date) => ({ id: requestId(phone, date), date });
  const requests = ["p1", "p2", "p3", "p4"].flatMap((phone) => [ask(phone, "2027-02-10"), ask(phone, "2027-02-11")]);
  const school = { courses: { Art: ["S1"] }, work, closedDays: [], settings: DEFAULT_SETTINGS, requests };
  const [made] = makeAsks(school, [[{ ids: ["a"], from: "2027-02-10", to: "2027-02-12" }]], SAMPLE_TODAY, describe);
  assert.equal(made.wanted, 4);
});

test("a move that students voted down is planned around, again and again if it has to be", () => {
  let seed = 9;
  const random = (/** @type {number} */ size) => (seed = (seed * 16807) % 2147483647) % size;
  let changed = 0;
  for (let round = 0; round < 15; round += 1) {
    const courses = Object.fromEntries(
      ["Math", "Art", "Bio", "Gym", "Latin", "Music"].map((name) => [
        name,
        Array.from({ length: 24 }, (_, index) => `S${index}`).filter(() => random(3) > 0),
      ]),
    );
    const work = Array.from({ length: 14 }, (_, index) => ({
      id: `w${index}`,
      title: `T${index}`,
      course: Object.keys(courses)[random(6)],
      type: /** @type {const} */ (["quiz", "project", "test"])[random(3)],
      date: `2027-02-${String(8 + random(5)).padStart(2, "0")}`,
    }));
    const start = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS, shareId: "abc" };
    // Eight students object to every move of the plan that overloads somebody.
    const first = planMonth(start, options).steps;
    const hurtful = first.filter((step) => step.length === 1 && newlyOver(start, [step]).length > 0);
    const offers = hurtful.map((step, index) => ({ id: `o${index}`, date: step[0].from, step }));
    let school = addOffers(start, offers);
    for (let phone = 0; phone < 8; phone += 1) {
      const harms = offers.map(({ id }) => id);
      const request = { id: `p${phone}-no`, share: "abc", date: "2027-02-11", pick: OBJECTION, harms };
      school = addRequest(school, request) ?? school;
    }
    const { steps, choices } = planWithVotes(school, { ...options, skip: [], withVotes: true });
    assert.equal(choices?.following.overruled ?? 0, 0);
    assert.ok(left(school, steps) <= left(school, []));
    if (choices && choices.ignoring.overruled > 0) changed += 1; // here the first plan had to be made again
  }
  assert.ok(changed > 0, `only ${changed} plans had to change`);
});

test("a game that only students know about keeps a test off that day, even if nobody would be overloaded", () => {
  const [step] = planMonth(plain, options).steps; // the best single move there is
  const offer = { id: "best", date: step[0].from, step };
  const ask = (/** @type {string} */ phone, pick, busy) => ({
    id: requestId(phone, pick === OBJECTION ? "no" : offer.date),
    share: "abc",
    date: offer.date,
    pick,
    busy,
  });
  let school = addOffers({ ...plain, shareId: "abc" }, [offer]);
  const send = (request) => (school = addRequest(school, request) ?? school);
  const plan = () => planWithVotes(school, { ...options, skip: [], withVotes: true });
  const has = (steps) => steps.flat().some(({ ids, to }) => moveKey(ids, to) === stepKey(step));

  for (const phone of ["p1", "p2", "p3", "p4"]) send(ask(phone, OBJECTION, ["best"]));
  assert.ok(has(plan().steps)); // four is too few to steer the plan
  send(ask("p5", OBJECTION, ["best"]));
  const { steps, choices } = plan();
  assert.ok(!has(steps));
  assert.deepEqual([choices?.following.overruled, choices?.ignoring.overruled], [0, 5]);

  for (let phone = 6; phone < 12; phone += 1) send(ask(`p${phone}`, "best", []));
  assert.ok(has(plan().steps)); // six want it and five can't
  assert.deepEqual(
    votesFor(school, offer.date, SAMPLE_TODAY).map(({ picks, harms, busy, against }) => [picks, harms, busy, against]),
    [[6, 0, 5, 5]],
  );
  for (const phone of ["p1", "p2"]) send(ask(phone, OBJECTION, [])); // two games are called off
  assert.equal(votesFor(school, offer.date, SAMPLE_TODAY)[0].busy, 3);
});

test("a day is marked as busy once five phones say so, and a phone counts once", () => {
  const school = { courses: {}, work: [], closedDays: [], settings: DEFAULT_SETTINGS, shareId: "abc" };
  const say = (/** @type {import("../src/types.js").School} */ state, /** @type {string} */ id) =>
    addRequest(state, { id, share: "abc", date: "2027-02-12", pick: "-", days: ["2027-02-12"] }) ?? state;
  const four = ["a-no", "b-no", "c-no", "d-no", "a-2027-02-12"].reduce(say, school);
  assert.equal(busyDays(four).size, 0);
  assert.deepEqual([...busyDays(say(four, "e-no"))], [["2027-02-12", 5]]);
});
