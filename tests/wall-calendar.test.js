import test from "node:test";
import assert from "node:assert/strict";
import { isShortFor, sectionsOf } from "../src/class-names.js";
import { addDays, weekdayOf } from "../src/dates.js";
import { parseTable } from "../src/csv.js";
import { readLines, readWall } from "../src/wall-calendar.js";

const NOW = "2027-01-20";
const COURSES = ["Biology", "Math 7A", "Math 7B", "World History", "Art"];
const WEEK = "Mon\tTue\tWed\tThu\tFri";
const read = (text, now = NOW) => readWall(parseTable(text), COURSES, now);

test("a wall calendar becomes a list, with numbers above the tests or in the same cell", () => {
  const above = `February 2027\n${WEEK}\n1\t2\t3\t4\t5\n\tBio test\t\tMath 7A: Ratios quiz\t\n\t\t\tArt poster project\t\n8\t9\t10\t11\t12\nCells exam (Biology)\t\t\t\t`;
  const inside = `February 2027\n${WEEK}\n1\t2 Bio test\t3\t"4\nMath 7A: Ratios quiz\nArt poster project"\t5\n"8\nCells exam (Biology)"\t9\t10\t11\t12`;
  const expected = [
    ["Bio test", "Bio", "", "2027-02-02"],
    ["Ratios quiz", "Math 7A", "", "2027-02-04"],
    ["Art poster project", "Art", "", "2027-02-04"],
    ["Cells exam", "Biology", "", "2027-02-08"],
  ];
  for (const text of [above, inside]) {
    const wall = read(text);
    assert.deepEqual(wall?.rows.slice(1), expected);
    assert.equal(wall?.guessed, null);
  }
});

test("a calendar without a title is read as the next month that fits, and says so", () => {
  const wall = read(`${WEEK}\n1\t2\t3\t4\t5\n\tBio test\t\t\t`);
  assert.equal(wall?.rows[1][3], "2027-02-02"); // March 2027 starts on a Monday too
  assert.ok(wall?.guessed?.startsWith("2027-02"));
  assert.equal(read(`March\n${WEEK}\n1\t2\t3\t4\t5\n\tBio test\t\t\t`)?.rows[1][3], "2027-03-02");
  assert.equal(read(`April 2027\n${WEEK}\n1\t2\t3\t4\t5\n\tBio test\t\t\t`), null); // April starts on a Thursday
});

test("days of the month before, two months in one paste and days off are understood", () => {
  const text = `March 2027\n${WEEK}\n1\t2\t3\t4\t5\n\t\t\tBio test\t\n\nMay 2027\nMonday\tTuesday\tWednesday\tThursday\tFriday\n26\t27\t28\t29\t30\n3\t4\t5\t6\t7\nNo school\tArt quiz\t\t\t`;
  const wall = read(text);
  assert.deepEqual(
    wall?.rows.slice(1).map((row) => row[3]),
    ["2027-03-04", "2027-05-04"],
  );
  assert.deepEqual(wall?.daysOff, ["2027-05-03"]);
});

test("every month of a year comes back with the dates it was written with", () => {
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October"];
  for (const [index, name] of names.entries()) {
    const month = `2027-${String(index + 1).padStart(2, "0")}`;
    const first = `${month}-01`;
    const weeks = Array.from({ length: 6 }, (_, week) =>
      Array.from({ length: 5 }, (_cell, day) => addDays(first, week * 7 + day + 1 - (weekdayOf(first) || 7))),
    ).filter((week) => week.some((date) => date.startsWith(month)));
    const tests = [];
    const lines = weeks.flatMap((week) => [
      week.map((date) => (date.startsWith(month) ? String(Number(date.slice(8))) : "")),
      week.map((date) => (date.startsWith(month) ? (tests.push(date), "Art quiz") : "")),
    ]);
    const wall = readWall([[`${name} 2027`], WEEK.split("\t"), ...lines], COURSES, NOW);
    assert.deepEqual(
      wall?.rows.slice(1).map((row) => row[3]),
      tests,
      name,
    );
  }
});

test("a class nobody has is kept as written, so the page can ask", () => {
  assert.deepEqual(read(`February\n${WEEK}\n1\t2\t3\t4\t5\n\tGeometry unit test\t\t\t`)?.rows[1], [
    "Geometry unit test",
    "Geometry unit",
    "",
    "2027-02-02",
  ]);
});

test("lines with a date in front are read, and other tables are left alone", () => {
  assert.deepEqual(readLines(parseTable("Feb 11 - Biology test\n2/12: Ratios quiz (Math 7A)"), COURSES).slice(1), [
    ["Biology test", "Biology", "", "Feb 11"],
    ["Ratios quiz", "Math 7A", "", "2/12"],
  ]);
  const table = [
    ["Title", "Class"],
    ["Exam", "Art"],
  ];
  assert.equal(readLines(table, COURSES), table);
});

test("short class names are recognised, and doubtful ones are not", () => {
  for (const [name, course] of [
    ["world hist", "World History"],
    ["wrld hist", "World History"],
    ["bio", "Biology"],
    ["bio", "Biology - Lee"],
    ["eng 9", "English 9"],
    ["algebra 1 h", "Algebra 1 Honors"],
    ["pe", "Physical Education"],
    ["alg 1", "Algebra I"],
  ])
    assert.ok(isShortFor(name, course), `${name} ${course}`);
  for (const [name, course] of [
    ["art", "Art History"],
    ["hist 8", "History 7"],
    ["math", "Math 7"],
    ["eng", "Spanish"],
    ["bio", "AP Biology"],
  ])
    assert.ok(!isShortFor(name, course), `${name} ${course}`);
  assert.deepEqual(sectionsOf("eng 9", ["English 9A", "English 9B", "English 10A"]), ["English 9A", "English 9B"]);
});

test("a dated line is read however it is written, and none goes missing", () => {
  const lines = [
    "2/11 Biology test",
    "Biology test - Feb 11",
    "- Feb 11 - Biology test",
    "Feb 11-Biology test",
    "Thursday, February 11 - Biology test",
    "Feb 11, 2027 - Biology test",
    "Biology test (due 2/11)",
  ];
  for (const line of lines) {
    const [, [title, course, , date], ...others] = readLines(parseTable(line), COURSES);
    assert.deepEqual([title, course, others.length], ["Biology test", "Biology", 0], line);
    assert.match(date, /11/, line);
  }
  const mixed = readLines(
    parseTable("Feb 11 - Biology test\nFeb 30 - Art quiz\nArt poster, sometime\nFeb 12: Art quiz, Biology test"),
    COURSES,
  );
  assert.deepEqual(
    mixed.slice(1).map((row) => [row[1], row[3]]),
    [
      ["Biology", "Feb 11"],
      ["Art", "Feb 30"],
      ["Art", ""],
      ["Art", "Feb 12"],
      ["Biology", "Feb 12"],
    ],
  );
  const plain = parseTable("Feb 9,Biology,test\nFeb 10,Art,quiz");
  assert.equal(readLines(plain, COURSES), plain); // a table without headings
});

test("a class and its test on two lines of a cell are one, and weekend work is kept", () => {
  const text = `February 2027\nSun\tMon\tTue\tWed\tThu\tFri\tSat\n\t1\t2\t3\t4\t5\t6\n\t"Biology\nCh 5 test"\t\t\t\t\tArt project\n7\t8\t9\t10\t11\t12\t13`;
  assert.deepEqual(read(text)?.rows.slice(1), [
    ["Ch 5 test", "Biology", "", "2027-02-01"],
    ["Art project", "Art", "", "2027-02-06"],
  ]);
});
