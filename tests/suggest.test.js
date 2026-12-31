import test from "node:test";
import assert from "node:assert/strict";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import { moveWork, planMoves, rankDates, tryDates } from "../src/suggest.js";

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
  assert.equal(best.date, "2027-02-08"); // two days away, like the 12th, but earlier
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
  assert.deepEqual(moves.map((move) => move.id), ["h"]);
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
