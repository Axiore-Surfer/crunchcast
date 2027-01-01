import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTable } from "../src/csv.js";
import { CLASS_LIST_FIELDS, guessLayout, importClassLists, importWork, WORK_FIELDS } from "../src/importer.js";
import { schoolDays } from "../src/dates.js";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import { applyStep, findSwap, moveWork, planMoves, rankDates, rateStep, suggestDates, tryDates } from "../src/suggest.js";

const TODAY = "2027-01-15";

// S1 and S2 take both courses. Both tests are on Wednesday, February 10.
// Two small quizzes for another class mark out the calendar as February 1 to 26.
function clash(extra = {}) {
  return {
    courses: { Maths: ["S1", "S2", "S3"], History: ["S1", "S2"], Art: ["S9"] },
    work: [
      { id: "m", title: "Algebra", course: "Maths", type: "test", date: "2027-02-10" },
      { id: "h", title: "Rome", course: "History", type: "test", date: "2027-02-10" },
      { id: "a1", title: "Colour", course: "Art", type: "quiz", date: "2027-02-01" },
      { id: "a2", title: "Shade", course: "Art", type: "quiz", date: "2027-02-26" },
    ],
    closedDays: [],
    settings: DEFAULT_SETTINGS,
    ...extra,
  };
}

test("trying a date reports who is helped", () => {
  const school = clash();
  const [same, gap] = tryDates(school, [school.work[0]], ["2027-02-10", "2027-02-12"]);
  assert.equal(same.change, 0);
  assert.deepEqual({ change: gap.change, helped: gap.helped, hurt: gap.hurt }, { change: -2, helped: 2, hurt: 0 });
});

test("a new test that is not planned yet is compared with not having it", () => {
  const school = clash({ work: [clash().work[1]] });
  const draft = { id: "new", title: "Algebra", course: "Maths", type: "test", date: "2027-02-10" };
  assert.equal(tryDates(school, [draft], ["2027-02-10"])[0].hurt, 2);
});

test("the top suggestion is the nearest clear date, and it matches a full recount", () => {
  const school = clash();
  const best = rankDates(school, [school.work[0]], TODAY)[0];
  assert.equal(best.date, "2027-02-12"); // two days away, like the 8th, but later
  assert.equal(crunchReport(moveWork(school, ["m"], best.date)).total, 0);
});

test("closed days and past days are never suggested", () => {
  const school = clash({ closedDays: ["2027-02-08", "2027-02-12"] });
  const dates = rankDates(school, [school.work[0]], "2027-02-09").map((option) => option.date);
  assert.ok(!dates.includes("2027-02-08") && !dates.includes("2027-02-12"));
  assert.ok(dates.every((date) => date >= "2027-02-09"));
});

test("the plan fixes one clash with one move and leaves fixed work alone", () => {
  const school = clash();
  school.work[0].fixed = true;
  const moves = planMoves(school, { month: "2027-02", today: TODAY });
  assert.deepEqual(moves.map((move) => move.ids), [["h"]]);
});

test("the plan makes no moves when nothing is wrong", () => {
  const school = moveWork(clash(), ["m"], "2027-02-16");
  assert.deepEqual(planMoves(school, { month: "2027-02", today: TODAY }), []);
});

test("dates after the last loaded work are not suggested", () => {
  const school = moveWork(moveWork(clash(), ["m"], "2027-02-26"), ["h"], "2027-02-26");
  const dates = rankDates(school, [school.work[0]], TODAY).map((option) => option.date);
  assert.equal(dates.sort().at(-1), "2027-02-26");
});

test("the same test for two classes is rated and moved together", () => {
  const school = clash({ courses: { Maths: ["S1"], History: ["S2"], Science: ["S1", "S2"], Art: ["S9"] } });
  school.work.push({ id: "s", title: "Cells", course: "Science", type: "test", date: "2027-02-10" });
  const pair = school.work.slice(0, 2);
  const [option] = tryDates(school, pair, ["2027-02-12"]);
  assert.deepEqual({ change: option.change, helped: option.helped }, { change: -2, helped: 2 });
  assert.equal(crunchReport(moveWork(school, ["m", "h"], "2027-02-12")).total, 0);
});

test("work that has already happened is never moved", () => {
  const school = clash();
  assert.deepEqual(planMoves(school, { month: "2027-02", today: "2027-02-11" }), []);
  assert.deepEqual(suggestDates(school, [school.work[0]], "2027-02-11"), []);
});

test("the plan moves the same test for two classes together", () => {
  const school = clash({ courses: { "Maths A": ["S1"], "Maths B": ["S2"], History: ["S1", "S2"], Art: ["S9"] } });
  school.work[0].course = "Maths A";
  school.work.splice(1, 0, { ...school.work[0], id: "m2", course: "Maths B" });
  const [move] = planMoves(school, { month: "2027-02", today: TODAY });
  assert.deepEqual(move.ids, ["m", "m2"]);
});

test("work on a no-school day is moved first, even if nobody is overloaded", () => {
  const school = moveWork(clash({ closedDays: ["2027-02-19"] }), ["m"], "2027-02-19");
  const moves = planMoves(school, { month: "2027-02", today: TODAY });
  assert.deepEqual(moves, [{ ids: ["m"], from: "2027-02-19", to: "2027-02-18" }]);
});

// The quick method only looks at four days. This checks it against counting everything again.
test("every date in a random school matches a full recount", () => {
  let seed = 7;
  const random = (size) => { seed = (seed * 16807) % 2147483647; return seed % size; };
  const days = schoolDays("2027-02-01", "2027-02-26");
  const names = ["A", "B", "C", "D", "E", "F"];
  for (const countDayBefore of [true, false]) {
    const school = {
      courses: Object.fromEntries(names.map((name) => [name, Array.from({ length: 12 }, (_, i) => `S${i}`).filter(() => random(2))])),
      work: Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: `${i}`, course: names[random(6)], type: ["quiz", "project", "test"][random(3)], date: days[random(days.length)] })),
      closedDays: [],
      settings: { ...DEFAULT_SETTINGS, countDayBefore },
    };
    const { total } = crunchReport(school);
    for (let i = 0; i + 1 < school.work.length; i += 1) { // two moves at once
      const [a, b] = school.work.slice(i, i + 2);
      const step = [{ ids: [a.id], from: a.date, to: b.date }, { ids: [b.id], from: b.date, to: a.date }];
      assert.equal(rateStep(school, step).change, crunchReport(applyStep(school, step)).total - total);
    }
    for (const item of school.work) {
      for (const { date, change } of tryDates(school, [item], days)) {
        assert.equal(change, crunchReport(moveWork(school, [item.id], date)).total - total);
      }
    }
  }
});

test("a plan for 1,500 students and 900 tests takes seconds at most", () => {
  const days = schoolDays("2027-02-01", "2027-02-26");
  const courses = Object.fromEntries(Array.from({ length: 300 }, (_, c) => [`C${c}`, []]));
  for (let s = 0; s < 1500; s += 1) for (let k = 0; k < 6; k += 1) courses[`C${k * 50 + ((s * (k + 3)) % 50)}`].push(`S${s}`);
  const work = Array.from({ length: 900 }, (_, i) => ({ id: `${i}`, title: `T${i}`, course: `C${i % 300}`, type: ["quiz", "project", "test"][i % 3], date: days[(i * 7) % days.length] }));
  const start = performance.now();
  const school = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS };
  planMoves(school, { month: "2027-02", today: TODAY });
  findSwap(school, { month: "2027-02", today: TODAY });
  assert.ok(performance.now() - start < 5000);
});

test("two subjects with the same test title are two tests, and can be separated", () => {
  const school = clash();
  school.work[0].title = "Midterm";
  school.work[1].title = "Midterm";
  assert.equal(planMoves(school, { month: "2027-02", today: TODAY }).length, 1);
});

test("a tiny calendar still gets suggestions inside its month", () => {
  const school = clash();
  school.work = school.work.slice(0, 2);
  assert.equal(suggestDates(school, [school.work[0]], TODAY)[0].change, -2);
});

test("students who are already overloaded are counted, not ignored", () => {
  const draft = { id: "new", title: "Extra", course: "Maths", type: "quiz", date: "2027-02-10" };
  const [option] = tryDates(clash(), [draft], ["2027-02-10"]);
  assert.deepEqual({ hurt: option.hurt, piled: option.piled }, { hurt: 0, piled: 2 });
});

test("when dates tie, the student who has it worst is protected", () => {
  // S1 already has a crunch day on the 3rd. A new test on the 17th would hurt S1, and on the 19th S2.
  const work = (id, course, date) => ({ id, title: id, course, type: "test", date });
  const school = clash({
    courses: { New: ["S1", "S2"], One: ["S1"], OneToo: ["S1"], Two: ["S2"] },
    work: [work("a", "One", "2027-02-03"), work("b", "OneToo", "2027-02-03"), work("c", "One", "2027-02-17"), work("d", "Two", "2027-02-19")],
  });
  const draft = work("new", "New", "2027-02-18");
  const [onOne, onTwo] = tryDates(school, [draft], ["2027-02-17", "2027-02-19"]);
  assert.equal(onOne.change, onTwo.change);
  assert.deepEqual([onOne.worst, onTwo.worst], [2, 1]);
});

test("a plan can keep tests from moving earlier", () => {
  const school = moveWork(moveWork(clash(), ["m"], "2027-02-26"), ["h"], "2027-02-26");
  assert.equal(planMoves(school, { month: "2027-02", today: TODAY }).length, 1);
  assert.equal(planMoves(school, { month: "2027-02", today: TODAY, laterOnly: true }).length, 0);
});

test("if one class is fixed, the same test for the others stays too", () => {
  const school = clash({ courses: { "Maths A": ["S1"], "Maths B": ["S2"], History: ["S1", "S2"], Art: ["S9"] } });
  Object.assign(school.work[0], { course: "Maths A", fixed: true });
  school.work.push({ ...school.work[0], id: "m2", course: "Maths B", fixed: false });
  assert.deepEqual(planMoves(school, { month: "2027-02", today: TODAY }).map((move) => move.ids), [["h"]]);
});

// The real sample school, to prove the swap is worth having.
function sample() {
  const read = (name) => parseTable(readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8"));
  const [lists, work] = [read("class-lists"), read("work")];
  const { courses } = importClassLists(lists, guessLayout(lists, CLASS_LIST_FIELDS));
  return { courses, work: importWork(work, guessLayout(work, WORK_FIELDS), courses, { now: TODAY }).work, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS };
}

test("a swap does what neither test could do alone", () => {
  const school = sample();
  const swap = findSwap(school, { month: "2027-02", today: TODAY });
  const { total } = crunchReport(school);
  assert.equal(crunchReport(applyStep(school, swap.step)).total - total, swap.change);
  for (const [index, move] of swap.step.entries()) {
    const items = school.work.filter((item) => move.ids.includes(item.id));
    assert.equal(Math.min(0, rankDates(school, items, TODAY)[0].change), swap.alone[index]);
    assert.ok(swap.change < swap.alone[index]);
  }
});

test("swaps leave fixed work, past work and no-school days alone", () => {
  const school = sample();
  const { step } = findSwap(school, { month: "2027-02", today: TODAY });
  const search = (change, today = TODAY) => findSwap({ ...school, ...change }, { month: "2027-02", today, ids: step[0].ids });
  const same = (found) => found?.step[1].ids.join() === step[1].ids.join();
  assert.ok(same(search({})));
  assert.ok(!same(search({ work: school.work.map((item) => (step[1].ids.includes(item.id) ? { ...item, fixed: true } : item)) })));
  assert.ok(!same(search({ closedDays: [step[1].from] })));
  assert.equal(search({}, "2027-02-25"), null);
});

test("three tests on one day are spread out, even though the first move clears nothing", () => {
  const courses = { Algebra: ["S1", "S2"], Biology: ["S1", "S2"], History: ["S1", "S2"] };
  const school = clash({ courses, work: Object.keys(courses).map((course) => ({ id: course, title: course, course, type: "test", date: "2027-02-11" })) });
  const [option] = suggestDates(school, [school.work[0]], TODAY);
  assert.equal(option.change, 0);
  assert.equal(option.eased, 2);
  const moves = planMoves(school, { month: "2027-02", today: TODAY });
  assert.equal(moves.length, 2);
  assert.equal(crunchReport(applyStep(school, moves)).total, 0);
});

test("the plan leaves skipped work alone", () => {
  const moves = planMoves(clash(), { month: "2027-02", today: TODAY, skip: ["m"] });
  assert.deepEqual(moves.map((move) => move.ids), [["h"]]);
});
