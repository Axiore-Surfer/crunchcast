// Student votes, the sample school's made-up voters, and the checks every move has to pass.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addAnswer, addAsks, agreedSteps, askedIds, carryOut, keepLinks, makeAsks } from "../src/asks.js";
import { holidaysBetween } from "../src/holidays.js";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import { moveKey, planMonth } from "../src/plan.js";
import { countVotes, votesFor } from "../src/requests.js";
import { addSampleVotes, readSample, SAMPLE_TODAY } from "../src/sample.js";
import { applyStep, dateProblem, stepProblem } from "../src/suggest.js";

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
  assert.equal(steps[0].length, 2); // a trade
  assert.ok(votes.picks.get(steps[0]) >= 10);
  assert.ok(steps.flat().length <= 7);
  assert.equal(left(sample, steps), 36); // the students' choice costs nothing here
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
  for (let round = 0; round < 300; round += 1) {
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

test("holidays land on the right dates", () => {
  const dates = new Map(holidaysBetween("2027-01-01", "2027-12-31").map(({ name, date }) => [name, date]));
  assert.equal(dates.get("Martin Luther King Jr. Day"), "2027-01-18");
  assert.equal(dates.get("Presidents' Day"), "2027-02-15");
  assert.equal(dates.get("Memorial Day"), "2027-05-31");
  assert.equal(dates.get("Thanksgiving"), "2027-11-25");
  assert.ok(!dates.has("Juneteenth")); // a Saturday in 2027
});
