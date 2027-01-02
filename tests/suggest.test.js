import { applyStep, moveWork, rateStep, tryDates } from "../src/effects.js";
import { blockedMove, isBetterMove, planDay, planMonth, planMoves } from "../src/plan.js";
import { compareDates, planProblem, rankDates, suggestDates } from "../src/suggest.js";
import { findSwap } from "../src/trades.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTable } from "../src/csv.js";
import { CLASS_LIST_FIELDS, guessLayout, WORK_FIELDS } from "../src/layout.js";
import { importClassLists, importWork } from "../src/importer.js";
import { schoolDays, schoolDaysBetween } from "../src/dates.js";
import { crunchReport, DEFAULT_SETTINGS, groupWork, TWO_TESTS } from "../src/load.js";
import { findHighlights } from "../src/highlights.js";
import { readSample, SAMPLE_TODAY } from "../src/sample.js";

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
  assert.deepEqual(
    moves.map((move) => move.ids),
    [["h"]],
  );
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
  const random = (size) => {
    seed = (seed * 16807) % 2147483647;
    return seed % size;
  };
  const days = schoolDays("2027-02-01", "2027-02-26");
  const names = ["A", "B", "C", "D", "E", "F"];
  for (const countDayBefore of [true, false]) {
    const school = {
      courses: Object.fromEntries(
        names.map((name) => [name, Array.from({ length: 12 }, (_, i) => `S${i}`).filter(() => random(2))]),
      ),
      work: Array.from({ length: 30 }, (_, i) => ({
        id: `${i}`,
        title: `${i}`,
        course: names[random(6)],
        type: ["quiz", "project", "test"][random(3)],
        date: days[random(days.length)],
      })),
      closedDays: [],
      settings: { ...DEFAULT_SETTINGS, countDayBefore },
    };
    const { total } = crunchReport(school);
    for (let i = 0; i + 1 < school.work.length; i += 1) {
      // two moves at once
      const [a, b] = school.work.slice(i, i + 2);
      const step = [
        { ids: [a.id], from: a.date, to: b.date },
        { ids: [b.id], from: b.date, to: a.date },
      ];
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
  for (let s = 0; s < 1500; s += 1)
    for (let k = 0; k < 6; k += 1) courses[`C${k * 50 + ((s * (k + 3)) % 50)}`].push(`S${s}`);
  const work = Array.from({ length: 900 }, (_, i) => ({
    id: `${i}`,
    title: `T${i}`,
    course: `C${i % 300}`,
    type: ["quiz", "project", "test"][i % 3],
    date: days[(i * 7) % days.length],
  }));
  const start = process.cpuUsage(); // not the clock, because other tests run at the same time
  const school = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS };
  planMoves(school, { month: "2027-02", today: TODAY });
  findSwap(school, { month: "2027-02", today: TODAY });
  assert.ok(process.cpuUsage(start).user < 5e6); // microseconds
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
    work: [
      work("a", "One", "2027-02-03"),
      work("b", "OneToo", "2027-02-03"),
      work("c", "One", "2027-02-17"),
      work("d", "Two", "2027-02-19"),
    ],
  });
  const draft = work("new", "New", "2027-02-18");
  const [onOne, onTwo] = tryDates(school, [draft], ["2027-02-17", "2027-02-19"]);
  assert.equal(onOne.change, onTwo.change);
  assert.deepEqual([onOne.worst, onTwo.worst], [2, 1]);
});

test("a suggestion never brings a test forward further than the school allows", () => {
  const school = moveWork(moveWork(clash(), ["m"], "2027-02-26"), ["h"], "2027-02-26");
  const earliest = (maxEarlier) =>
    rankDates({ ...school, settings: { ...school.settings, maxEarlier } }, [school.work[0]], TODAY)
      .map(({ date }) => date)
      .sort()[0];
  assert.equal(earliest(3), "2027-02-23");
  assert.equal(earliest(1), "2027-02-25");
  assert.equal(earliest(0), "2027-02-26");
  const never = { ...school, settings: { ...school.settings, maxEarlier: 0 } };
  assert.equal(planMoves(school, { month: "2027-02", today: TODAY }).length, 1);
  assert.equal(planMoves(never, { month: "2027-02", today: TODAY }).length, 0);
});

test("a test never moves to a day that is almost here", () => {
  const dates = rankDates(clash(), [clash().work[0]], "2027-02-05")
    .map(({ date }) => date)
    .sort();
  assert.equal(dates[0], "2027-02-10"); // the 8th and 9th are less than three school days away
});

test("the same exam title in two grades is two exams", () => {
  const work = ["English 7", "English 8", "Math 7A", "Math 7B", "Algebra 1", "Algebra 2"].map((course) => ({
    id: course,
    title: "Final",
    course,
    type: "test",
    date: "2027-02-11",
  }));
  assert.deepEqual(
    groupWork(work, {}).map((items) => items.map((item) => item.course)),
    [["English 7"], ["English 8"], ["Math 7A", "Math 7B"], ["Algebra 1"], ["Algebra 2"]],
  );
});

// Each rule for breaking ties, alone. Only the named number differs between two dates.
test("ties between dates are broken in the order the README gives", () => {
  const option = (date, change, worst, above, piled) => ({ date, change, worst, above, piled });
  const best = (...options) => [...options].sort(compareDates("2027-02-10")).map(({ date }) => date)[0];
  const [near, far] = ["2027-02-11", "2027-02-16"];
  assert.equal(best(option(near, 1, 0, 0, 0), option(far, 0, 9, 9, 9)), far); // fewest crunch days
  assert.equal(best(option(near, 0, 1, 0, 0), option(far, 0, 0, 9, 9)), far); // kindest to the worst off
  assert.equal(best(option(near, 0, 0, 1, 0), option(far, 0, 0, 0, 9)), far); // lightest bad days
  assert.equal(best(option(near, 0, 0, 0, 1), option(far, 0, 0, 0, 0)), far); // least piled on
  assert.equal(best(option(near, 0, 0, 0, 0), option(far, 0, 0, 0, 0)), near); // closest
  assert.equal(best(option("2027-02-08", 0, 0, 0, 0), option("2027-02-12", 0, 0, 0, 0)), "2027-02-12"); // later
});

test("the plan takes no-school days first, then the biggest drop, then the lightest day, then the shortest move", () => {
  const move = (urgent, change, above, shift) => ({ urgent, change, above, shift });
  assert.ok(isBetterMove(move(true, 5, 5, 5), move(false, 0, 0, 0)));
  assert.ok(isBetterMove(move(false, -2, 5, 5), move(false, -1, 0, 0)));
  assert.ok(isBetterMove(move(false, -1, -2, 5), move(false, -1, -1, 0)));
  assert.ok(isBetterMove(move(false, -1, -1, 1), move(false, -1, -1, 2)));
});

test("if one class is fixed, the same test for the others stays too", () => {
  const school = clash({ courses: { "Maths A": ["S1"], "Maths B": ["S2"], History: ["S1", "S2"], Art: ["S9"] } });
  Object.assign(school.work[0], { course: "Maths A", fixed: true });
  school.work.push({ ...school.work[0], id: "m2", course: "Maths B", fixed: false });
  assert.deepEqual(
    planMoves(school, { month: "2027-02", today: TODAY }).map((move) => move.ids),
    [["h"]],
  );
});

// The real sample school, to prove the swap is worth having.
function sample() {
  const read = (name) => parseTable(readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8"));
  const [lists, work] = [read("class-lists"), read("work")];
  const { courses } = importClassLists(lists, guessLayout(lists, CLASS_LIST_FIELDS));
  return {
    courses,
    work: importWork(work, guessLayout(work, WORK_FIELDS), courses, { now: TODAY }).work,
    closedDays: ["2027-02-15"],
    settings: DEFAULT_SETTINGS,
  };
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
  assert.deepEqual([swap.change, Math.min(...swap.alone)], [-25, -4]); // as the README says
});

test("swaps leave fixed work, past work and no-school days alone", () => {
  const school = sample();
  const { step } = findSwap(school, { month: "2027-02", today: TODAY });
  const search = (change, today = TODAY) =>
    findSwap({ ...school, ...change }, { month: "2027-02", today, ids: step[0].ids });
  const same = (found) => found?.step[1].ids.join() === step[1].ids.join();
  assert.ok(same(search({})));
  assert.ok(
    !same(
      search({ work: school.work.map((item) => (step[1].ids.includes(item.id) ? { ...item, fixed: true } : item)) }),
    ),
  );
  assert.ok(!same(search({ closedDays: [step[1].from] })));
  assert.equal(search({}, "2027-02-25"), null);
});

test("a swap can cross the edge of a month", () => {
  const people = (start) => Array.from({ length: 10 }, (_, number) => `S${start + number}`);
  // Each test clashes on its own day. Trading their dates clears both days.
  const courses = { Art: people(0), Bio: people(0), Coding: people(10), Dance: people(10) };
  const item = (course, date, fixed) => ({ id: course, title: course, course, type: "test", date, fixed });
  const work = [
    item("Art", "2027-02-25"),
    item("Bio", "2027-02-25", true),
    item("Coding", "2027-03-02"),
    item("Dance", "2027-03-02", true),
  ];
  const school = {
    courses,
    work,
    closedDays: ["2027-02-23", "2027-02-24", "2027-02-26", "2027-03-01", "2027-03-03", "2027-03-04"],
    settings: DEFAULT_SETTINGS,
  };
  const { step } = findSwap(school, { month: "2027-02", today: TODAY });
  assert.deepEqual(
    step.map(({ from, to }) => [from, to]),
    [
      ["2027-02-25", "2027-03-02"],
      ["2027-03-02", "2027-02-25"],
    ],
  );
});

test("the sample breaks the looser two-tests-a-day rule too", () => {
  const settings = { ...DEFAULT_SETTINGS, limit: 6, countDayBefore: false };
  const { studentsByDay } = crunchReport({ ...sample(), settings });
  assert.deepEqual(
    [...studentsByDay].map(([date, students]) => [date, students.length]),
    [["2027-02-11", 6]],
  );
});

test("three tests on one day are spread out, even though the first move clears nothing", () => {
  const courses = { Algebra: ["S1", "S2"], Biology: ["S1", "S2"], History: ["S1", "S2"] };
  const school = clash({
    courses,
    work: Object.keys(courses).map((course) => ({
      id: course,
      title: course,
      course,
      type: "test",
      date: "2027-02-11",
    })),
  });
  const [option] = suggestDates(school, [school.work[0]], TODAY);
  assert.equal(option.change, 0);
  assert.equal(option.eased, 2);
  const moves = planMoves(school, { month: "2027-02", today: TODAY });
  assert.equal(moves.length, 2);
  assert.equal(crunchReport(applyStep(school, moves)).total, 0);
});

test("the plan leaves skipped work alone", () => {
  const moves = planMoves(clash(), { month: "2027-02", today: TODAY, skip: ["m"] });
  assert.deepEqual(
    moves.map((move) => move.ids),
    [["h"]],
  );
});

test("in the sample, six steps take 189 crunch days to 36, and one is a trade", () => {
  const school = sample();
  const { steps } = planMonth(school, { month: "2027-02", today: "2027-01-29" });
  assert.equal(steps.flat().length, 7);
  assert.equal(steps.filter((step) => step.length === 2).length, 1);
  assert.deepEqual([crunchReport(school).total, crunchReport(steps.reduce(applyStep, school)).total], [189, 36]);
});

test("the steps that do the most come first, so a planner can stop early", () => {
  const school = sample();
  const { steps } = planMonth(school, { month: "2027-02", today: "2027-01-29" });
  let plan = school;
  for (const [index, step] of steps.entries()) {
    const { change } = rateStep(plan, step);
    for (const later of steps.slice(index + 1)) assert.ok(change <= rateStep(plan, later).change);
    plan = applyStep(plan, step);
  }
});

test("a plan is never worse than single moves alone, or than starting with the best swap", () => {
  const options = { month: "2027-02", today: "2027-01-29" };
  const days = schoolDays("2027-02-01", "2027-02-26", ["2027-02-15"]);
  let seed = 11;
  const random = (size) => {
    seed = (seed * 16807) % 2147483647;
    return seed % size;
  };
  const left = (school, steps) => crunchReport(steps.reduce(applyStep, school)).total;
  for (let round = 0; round < 6; round += 1) {
    // the sample school, with its tests on random days
    const start = sample();
    const school = groupWork(start.work, start.courses).reduce(
      (result, items) =>
        moveWork(
          result,
          items.map((item) => item.id),
          days[random(days.length)],
        ),
      start,
    );
    const total = left(school, planMonth(school, options).steps);
    assert.ok(total <= left(school, [planMoves(school, { ...options, maxMoves: 7 })]));
    const swap = findSwap(school, options);
    if (!swap) continue;
    const rest = planMoves(applyStep(school, swap.step), {
      ...options,
      maxMoves: 5,
      skip: swap.step.flatMap((move) => move.ids),
    });
    assert.ok(total <= left(school, [swap.step, rest]));
  }
});

test("a day students asked about gets lighter, and no other month is touched", () => {
  const school = sample();
  const steps = planDay(school, "2027-02-11", { today: "2027-01-29" });
  const count = (result) => crunchReport(result).studentsByDay.get("2027-02-11")?.length ?? 0;
  assert.ok(steps.length > 0 && count(steps.reduce(applyStep, school)) < count(school) / 2);
  assert.deepEqual(planDay(school, "2027-02-02", { today: "2027-01-29" }), []); // nobody is overloaded that day
});

test("the plan for the sample helps under other rules too, as the README says", () => {
  const read = (/** @type {string} */ name) =>
    readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8");
  const school = readSample(read("class-lists"), read("work"));
  const planned = planMonth(school, { month: "2027-02", today: SAMPLE_TODAY }).steps.reduce(applyStep, school);
  const rules = [
    [{}, 189, 36],
    [{ limit: 3 }, 230, 144],
    [{ limit: 5 }, 124, 9],
    [{ points: { quiz: 1, project: 3, test: 3 } }, 217, 90],
    [{ points: { quiz: 1, project: 1, test: 1 }, limit: 2 }, 25, 0],
    [{ countDayBefore: false }, 44, 15],
    [TWO_TESTS, 6, 0],
  ];
  for (const [rule, now, after] of rules) {
    const settings = { ...DEFAULT_SETTINGS, ...rule };
    const counts = [school, planned].map((state) => crunchReport({ ...state, settings }).total);
    assert.deepEqual(counts, [now, after], JSON.stringify(rule));
  }
});

test("students whose overloaded day only moves are counted, both ways of rating a move", () => {
  // S1 and S2 have two tests on the 10th. On the 16th they have another one already.
  const school = clash();
  school.work.push({ id: "x", title: "Essay", course: "History", type: "test", date: "2027-02-16" });
  const [option] = tryDates(school, [school.work[0]], ["2027-02-16"]);
  const step = [{ ids: ["m"], from: "2027-02-10", to: "2027-02-16" }];
  for (const { change, helped, hurt, shifted } of [option, rateStep(school, step)])
    assert.deepEqual([change, helped, hurt, shifted], [0, 0, 0, 2]);
});

test("no plan or suggestion gives anybody a worse day with more than two tests' worth, on random schools", () => {
  let seed = 7;
  const random = (/** @type {number} */ size) => (seed = (seed * 16807) % 2147483647) % size;
  const days = schoolDays("2027-02-01", "2027-02-28", []);
  // Everyone's points on every day, added up here without the planner's own sums.
  const pointsOn = ({ courses, work }) => {
    const points = new Map();
    for (const { course, date, type } of work)
      for (const student of courses[course]) {
        const key = `${student} ${date}`;
        points.set(key, (points.get(key) ?? 0) + DEFAULT_SETTINGS.points[type]);
      }
    return points;
  };
  const isFair = (before, after) => {
    const [old, now] = [pointsOn(before), pointsOn(after)];
    return [...now].every(([key, points]) => points <= 6 || points <= (old.get(key) ?? 0));
  };
  for (let round = 0; round < 16; round += 1) {
    const courses = {};
    for (let student = 0; student < 40; student += 1)
      for (const subject of ["Math", "English", "Science", "History", "Art", "Gym", "Spanish"])
        (courses[`${subject} ${6 + (student % 3)}`] ??= []).push(`S${student}`);
    const names = Object.keys(courses);
    const work = Array.from({ length: round % 2 ? 80 : 40 }, (_, index) => ({
      id: `w${index}`,
      title: `T${index}`,
      course: names[random(names.length)],
      type: ["quiz", "project", "test"][random(3)],
      date: days[random(round % 4 === 3 ? 8 : days.length)], // some of these are crammed
    }));
    const school = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS };
    const { steps } = planMonth(school, { month: "2027-02", today: TODAY });
    assert.ok(isFair(school, steps.reduce(applyStep, school)));
    for (const item of work.slice(0, 5))
      for (const { date } of suggestDates(school, [item], TODAY))
        assert.ok(isFair(school, moveWork(school, [item.id], date)));
  }
});

test("the best move stays the best one when a no-school day leaves other work without a date", () => {
  const school = sample();
  const options = { month: "2027-02", today: SAMPLE_TODAY };
  const best = (/** @type {import("../src/types.js").School} */ state) =>
    findHighlights(state, options).single?.change ?? 0;
  assert.equal(best(school), -35);
  for (const day of new Set(school.work.map(({ date }) => date).filter((date) => date > "2027-02-01"))) {
    const closed = { ...school, closedDays: [...school.closedDays, day] };
    // Whatever single move a person could find by trying them all, the card is at least as good.
    for (const items of groupWork(closed.work, closed.courses)) {
      if (items[0].date < "2027-02" || items[0].date > "2027-02-28" || items.some((item) => item.fixed)) continue;
      const [option] = suggestDates(closed, items, SAMPLE_TODAY);
      if (option?.date.startsWith("2027-02")) assert.ok(best(closed) <= option.change, `${day}: ${items[0].title}`);
    }
  }
});

test("a finished plan keeps every promise, on random schools with days off and classes that don't meet daily", () => {
  let seed = 11;
  const random = (/** @type {number} */ size) => (seed = (seed * 16807) % 2147483647) % size;
  const closedDays = ["2027-03-15"]; // a Monday
  const days = schoolDays("2027-03-01", "2027-03-26", []);
  const wholeMonth = schoolDays("2027-03-01", "2027-03-31", closedDays);
  const today = "2027-02-20";
  for (let round = 0; round < 24; round += 1) {
    const names = ["Math", "English", "Science", "History", "Art", "Gym", "Music", "French"];
    const courses = Object.fromEntries(names.map((name) => [name, /** @type {string[]} */ ([])]));
    for (let student = 0; student < 40; student += 1)
      for (const name of names) if (random(2)) courses[name].push(`S${student}`);
    const meets = { Math: [1], Art: [1, 3] };
    const meetingDays = (/** @type {string} */ course, all = days) =>
      all.filter((day) => (meets[course] ?? [1, 2, 3, 4, 5]).includes(new Date(day).getUTCDay()));
    const work = Array.from({ length: 22 }, (_, index) => {
      const course = index === 0 ? "Math" : names[random(names.length)];
      const dates = meetingDays(course);
      const type = ["quiz", "project", "test"][random(3)];
      return {
        id: `w${index}`,
        title: `T${index}`,
        course,
        type,
        date: index === 0 ? closedDays[0] : dates[random(dates.length)],
      };
    });
    const school = { courses, work, closedDays, meets, settings: DEFAULT_SETTINGS };
    const { steps } = planMonth(school, { month: "2027-03", today });
    const after = steps.reduce(applyStep, school);
    const moved = after.work.filter((item) => item.date !== work.find(({ id }) => id === item.id)?.date);
    assert.ok(moved.length <= 7 && steps.flat().length === moved.length);
    for (const item of after.work)
      assert.ok(item.date !== closedDays[0], `round ${round}: ${item.title} was left behind`);
    for (const item of moved) {
      const old = work.find(({ id }) => id === item.id)?.date ?? "";
      assert.ok(meetingDays(item.course, wholeMonth).includes(item.date));
      if (item.date < old) assert.ok(schoolDaysBetween(old, item.date, closedDays) <= DEFAULT_SETTINGS.maxEarlier);
    }
  }
});

test("no legal trade is missed, compared with trying every pair, on random schools", () => {
  let seed = 5;
  const random = (/** @type {number} */ size) => (seed = (seed * 16807) % 2147483647) % size;
  const days = schoolDays("2027-02-01", "2027-02-26", []);
  const options = { month: "2027-02", today: TODAY };
  let trades = 0;
  for (let round = 0; round < 20; round += 1) {
    const names = ["Math", "English", "Science", "History", "Art", "Gym", "Music", "French"];
    const courses = Object.fromEntries(names.map((name) => [name, /** @type {string[]} */ ([])]));
    for (let student = 0; student < 40; student += 1)
      for (const name of names) if (random(2)) courses[name].push(`S${student}`);
    const work = Array.from({ length: 30 }, (_, index) => {
      const type = ["quiz", "project", "test"][random(3)];
      return { id: `w${index}`, title: `T${index}`, course: names[random(8)], type, date: days[random(days.length)] };
    });
    const school = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS };
    const alone = new Map(
      work.map((item) => [item.id, Math.min(0, suggestDates(school, [item], TODAY)[0]?.change ?? 0)]),
    );
    let best = 0;
    for (const a of work)
      for (const b of work) {
        if (a.date >= b.date) continue;
        const step = [
          { ids: [a.id], from: a.date, to: b.date },
          { ids: [b.id], from: b.date, to: a.date },
        ];
        if (Math.abs(Date.parse(b.date) - Date.parse(a.date)) > 7 * 864e5 || planProblem(school, step, TODAY)) continue;
        const { change, heavy } = rateStep(school, step);
        if (heavy === 0 && change < Math.min(alone.get(a.id) ?? 0, alone.get(b.id) ?? 0)) best = Math.min(best, change);
      }
    assert.equal(findSwap(school, options)?.change ?? 0, best, `round ${round}`);
    if (best < 0) trades += 1;
  }
  assert.ok(trades > 10, `only ${trades} schools had a trade`);
});

test("a test that is due today stays where it is", () => {
  const school = clash();
  const { steps } = planMonth(school, { month: "2027-02", today: "2027-02-10" });
  assert.deepEqual(
    steps.flat().filter(({ from }) => from === "2027-02-10"),
    [],
  );
});

test("when only a limit stands in the way, the plan says which move and which limit", () => {
  const school = clash();
  const filler = schoolDays("2027-02-01", "2027-02-26", []).flatMap((date, day) =>
    date === "2027-02-10"
      ? []
      : [0, 1].map((half) => ({
          id: `f${day}${half}`,
          title: `F${day}${half}`,
          course: "Maths",
          type: "test",
          date,
          fixed: true,
        })),
  );
  const full = { ...school, work: [...school.work, ...filler] };
  const options = { month: "2027-02", today: TODAY };
  assert.equal(planMonth(full, options).steps.length, 0);
  const blocked = blockedMove(full, options);
  assert.ok(blocked && blocked.change < 0 && (blocked.heavy > 0 || blocked.overWeek > 0));
  assert.equal(blockedMove({ ...school, work: [] }, options), null);
});
