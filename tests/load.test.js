import test from "node:test";
import assert from "node:assert/strict";
import { crunchDays, crunchReport, DEFAULT_SETTINGS, subjectOf } from "../src/load.js";

let nextId = 0;
const work = (type, date, course = "Maths") => ({ id: String(nextId++), title: type, course, type, date });
const daysOf = (...items) => crunchDays(items, DEFAULT_SETTINGS).map((day) => day.date);

test("two tests on one day are one crunch day", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-03"), work("test", "2027-02-03")), ["2027-02-03"]);
});

test("tests on back-to-back days crunch the second day", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-03"), work("test", "2027-02-04")), ["2027-02-04"]);
});

test("a day's gap clears the crunch", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-03"), work("test", "2027-02-05")), []);
});

test("a load exactly at the limit is allowed", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-03"), work("quiz", "2027-02-03")), []);
});

test("the day before is found across a month end", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-28"), work("test", "2027-03-01")), ["2027-03-01"]);
});

test("the report counts only students who take both courses", () => {
  const report = crunchReport({
    courses: { Maths: ["S1", "S2"], History: ["S2", "S3"] },
    work: [work("test", "2027-02-03", "Maths"), work("test", "2027-02-03", "History")],
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(report.total, 1);
  assert.deepEqual(report.studentsByDay.get("2027-02-03"), ["S2"]);
});

test("Friday does not add to Monday, because the weekend is between them", () => {
  assert.deepEqual(daysOf(work("test", "2027-02-05"), work("test", "2027-02-08")), []);
});

test("a school can stop counting the day before", () => {
  const items = [work("test", "2027-02-03"), work("test", "2027-02-04")];
  assert.deepEqual(crunchDays(items, { ...DEFAULT_SETTINGS, countDayBefore: false }), []);
});

test("a subject is the class name without its section", () => {
  assert.deepEqual(["Math 7A", "Math-7B", "Art 8", "Biology B", "AP Biology", "PE"].map(subjectOf), [
    "Math",
    "Math",
    "Art",
    "Biology",
    "AP Biology",
    "PE",
  ]);
});
