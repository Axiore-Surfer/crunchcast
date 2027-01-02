// Class days: weekdays, A and B days, and holidays nobody has confirmed.

import { planMonth } from "../src/plan.js";
import { nearbyDates, planProblem } from "../src/suggest.js";
import test from "node:test";
import assert from "node:assert/strict";
import { addAnswer, setMeetingDays } from "../src/asks.js";
import { carryLinks } from "../src/kept-links.js";
import { parseTable } from "../src/csv.js";
import { holidayOn, isUnsure } from "../src/holidays.js";
import { CLASS_LIST_FIELDS, findSpareSection, guessLayout } from "../src/layout.js";
import { importClassLists, importWork } from "../src/importer.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { repair } from "../src/store.js";
import { letterDayOf, meetsOn, readMeets } from "../src/timetable.js";

const TODAY = "2027-01-04";
const rotation = { days: 2, first: "2027-02-01" };

function readLists(text) {
  const rows = parseTable(text);
  const layout = guessLayout(rows, CLASS_LIST_FIELDS);
  return { rows, layout, ...importClassLists(rows, layout) };
}

test("a Meets column is read in the ways schools write it", () => {
  const cases = {
    MWF: [1, 3, 5],
    TTh: [2, 4],
    "Mon/Wed": [1, 3],
    "A day": [11],
    "A/B": [11, 12],
    "Day 3": [13],
    "F day": [16],
    F: [5],
    Daily: [],
    "M-F": [],
  };
  for (const [text, days] of Object.entries(cases)) assert.deepEqual(readMeets(text), days, text);
  for (const text of ["Room 4", "1,3", "Smith"]) assert.equal(readMeets(text), null, text);
});

test("A and B days take turns, and go on where they were after a day off", () => {
  const school = { rotation, closedDays: ["2027-02-03"], meets: { Art: [12] } };
  const letters = ["2027-01-29", "2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-08"];
  assert.deepEqual(
    letters.map((date) => letterDayOf(school, date)),
    [12, 11, 12, null, 11, 12, 11],
  );
  assert.equal(meetsOn(school, "Art", "2027-02-05"), true);
  assert.equal(meetsOn(school, "Art", "2027-02-04"), false);
  assert.equal(meetsOn(school, "Math", "2027-02-04"), true); // nothing saved means every day
});

test("no test is suggested for an A day class on a B day", () => {
  const courses = { Math: ["S1", "S2"], Art: ["S1", "S2"] };
  const work = ["Math", "Art"].map((course) => ({
    id: course,
    title: course,
    course,
    type: /** @type {const} */ ("test"),
    date: "2027-02-10",
  }));
  const school = {
    courses,
    work,
    closedDays: ["2027-02-15"],
    settings: DEFAULT_SETTINGS,
    rotation,
    meets: { Math: [12], Art: [12] },
  };
  const { steps } = planMonth(school, { month: "2027-02", today: TODAY });
  assert.equal(steps.length, 1);
  assert.equal(letterDayOf(school, steps[0][0].to), 12);
  const wrong = [{ ids: ["Art"], from: "2027-02-10", to: "2027-02-11" }];
  assert.match(planProblem(school, wrong, TODAY) ?? "", /Art doesn't meet on a Thursday \(A day\)/);
});

test("a class list can say when each class meets", () => {
  const { meets, courses } = readLists(
    "Student,Class,Meets\nS1,Math,A day\nS1,Art,B day\nS1,Gym,A/B\nS2,Math,A day\nS2,Lab,",
  );
  assert.deepEqual(Object.keys(courses), ["Math", "Art", "Gym", "Lab"]);
  assert.deepEqual(meets, { Math: [11], Art: [12], Gym: [11, 12] });
});

test("the days travel in the students' link, and survive saving and a corrected list", async () => {
  const school = {
    shareId: "abc",
    courses: { Math: ["S1"], Art: ["S1"] },
    work: [{ id: "1", title: "T", course: "Math", type: /** @type {const} */ ("test"), date: "2027-02-10" }],
    closedDays: [],
    openDays: ["2027-02-15"],
    settings: DEFAULT_SETTINGS,
    rotation,
    meets: { Math: [1, 12] },
  };
  const calendar = await readCalendar(await calendarLink("http://x/", school));
  assert.deepEqual([calendar?.meets, calendar?.rotation], [school.meets, rotation]);
  assert.deepEqual(repair(JSON.parse(JSON.stringify(school)))?.school, school);
  assert.equal(repair({ ...school, rotation: { days: 99, first: "x" } })?.school.rotation, undefined);
  const { school: next } = carryLinks(school, {
    ...school,
    meets: { Art: [11] },
    rotation: undefined,
    openDays: undefined,
  });
  assert.deepEqual(next.meets, { Math: [1, 12], Art: [11] });
  assert.deepEqual([next.rotation, next.openDays], [rotation, ["2027-02-15"]]);
});

test("a teacher's weekdays don't wipe out the A and B days", () => {
  /** @type {import("../src/types.js").School} */
  const school = {
    courses: { Art: ["S1"] },
    work: [],
    closedDays: [],
    settings: DEFAULT_SETTINGS,
    rotation,
    meets: { Art: [12] },
  };
  assert.deepEqual(setMeetingDays(school, ["Art"], [1, 3], "weekdays").meets, { Art: [1, 3, 12] });
  assert.deepEqual(setMeetingDays(school, ["Art"], [11, 12], "letters").meets, {});
  assert.equal(addAnswer(school, { id: "none", reply: "yes", dates: [] }), null);
});

test("nothing is suggested on a holiday until somebody says there is school", () => {
  const day = "2027-02-15";
  const item = { id: "1", title: "T", course: "Art", type: /** @type {const} */ ("test"), date: "2027-02-12" };
  const school = { courses: { Art: ["S1"] }, work: [item], closedDays: [], settings: DEFAULT_SETTINGS };
  assert.equal(holidayOn(day), "Presidents' Day");
  assert.ok(!nearbyDates(school, item.date, TODAY).includes(day));
  assert.match(planProblem(school, [{ ids: ["1"], from: item.date, to: day }], TODAY) ?? "", /may be a day off/);
  const open = { ...school, openDays: [day] };
  assert.equal(isUnsure(open, day), false);
  assert.ok(nearbyDates(open, item.date, TODAY).includes(day));
});

test("the period column is found however its heading is written", () => {
  for (const heading of ["Pd", "Mod", "Period(s)", "Course Section", "Class Period(s)", "Per.", "Sect #", "Hr"]) {
    const { courses } = readLists(`Student,Course,${heading}\nS1,Algebra,1\nS2,Algebra,1\nS3,Algebra,2\nS4,Algebra,2`);
    assert.deepEqual(Object.keys(courses), ["Algebra (1)", "Algebra (2)"], heading);
  }
});

test("an unknown column that splits a course into groups is asked about", () => {
  const list = (heading) =>
    readLists(
      `Student,Course,Grade,${heading}\nS1,Algebra,8,Red\nS2,Algebra,8,Red\nS3,Algebra,8,Blue\nS4,Algebra,8,Blue\nS1,Art,8,Blue\nS3,Art,8,Blue`,
    );
  const { rows, layout } = list("Track");
  assert.equal(findSpareSection(rows, layout), 3);
  assert.equal(findSpareSection(rows, { ...layout, section: 3 }), -1);
  const oneEach = parseTable("Student,Course,Team\nS1,Algebra,Red\nS1,Art,Red\nS2,Algebra,Blue\nS2,Art,Blue");
  assert.equal(findSpareSection(oneEach, guessLayout(oneEach, CLASS_LIST_FIELDS)), -1); // it is about the student
});

test("empty cells under a merged one mean the same as above", () => {
  const merged = readLists("Student,Class\nS1,Math\n,Art\n,Gym\nS2,Math\n,Art");
  assert.equal(merged.layout.fill, true);
  assert.deepEqual(merged.courses, { Math: ["S1", "S2"], Art: ["S1", "S2"], Gym: ["S1"] });
  const byClass = readLists("Class,Student\nMath,S1\n,S2\nArt,S1\n,S2");
  assert.deepEqual(byClass.courses, { Math: ["S1", "S2"], Art: ["S1", "S2"] });
  // A test without a date may not have one yet, so dates are only filled when the person says so.
  const rows = parseTable("Title,Class,Type,Date\nA,Math,test,2027-02-09\nB,Math,test,\nC,Math,test,");
  const layout = { headerRow: 0, columns: { title: 0, course: 1, type: 2, date: 3 } };
  const count = (fill) => importWork(rows, { ...layout, fill }, { Math: ["S1"] }, { now: TODAY }).work.length;
  assert.deepEqual([count(false), count(true)], [1, 3]);
});
