// Schools keep the same facts in tables of different shapes. Each function here turns one shape
// into the usual list, with one row for each student and class, or for each test. Any other
// table is left alone.

import { today } from "./dates.js";
import { CLASS_LIST_FIELDS, possibleClasses, readHeadings, ROWS_TO_SEARCH } from "./layout.js";
import { findCourses, nameKey, sectionsOf } from "./class-names.js";
import { cleanDate, numberDate, readDate } from "./read-dates.js";

const TICK = /^(x|✓|✔|1|y|yes|true)$/i;
const NO_TICK = /^(|-|0|n|no|false)$/i;

// A table with a tick for every class a student takes: "Student, Math 7A, Art 7" over "S001, x, ".
// It becomes the usual two columns. Any other table is left alone.
export function readTicks(/** @type {string[][]} */ rows) {
  const headerRow = rows.slice(0, ROWS_TO_SEARCH).findIndex((row) => row.filter(Boolean).length > 2);
  if (headerRow === -1) return rows;
  const headings = rows[headerRow];
  const below = rows.slice(headerRow + 1);
  const { columns } = readHeadings(headerRow, headings, CLASS_LIST_FIELDS);
  const student = Math.max(columns.student, 0);
  const classes = possibleClasses(headings, student).filter((index) => {
    const cells = below.map((row) => row[index] ?? "");
    return cells.some((cell) => TICK.test(cell)) && cells.every((cell) => TICK.test(cell) || NO_TICK.test(cell));
  });
  if (classes.length < 2 || TICK.test(headings[student])) return rows;
  const pairs = below.flatMap((row) =>
    classes.filter((index) => TICK.test(row[index] ?? "")).map((index) => [row[student], headings[index]]),
  );
  return [["student", "class"], ...pairs];
}

// Some lists have a column for each class, with its students underneath. The giveaway is
// a student from the first column who also appears in another one, or the same kind of code in
// every column, under headings that aren't the usual ones. This turns such a
// list into the usual two columns, and leaves any other list alone.
export function unstackClasses(/** @type {string[][]} */ rows) {
  const [classes = [], ...below] = rows;
  const { columns } = readHeadings(0, classes, CLASS_LIST_FIELDS);
  if (columns.student !== -1 || columns.course !== -1) return rows;
  const firstColumn = new Set(below.map((row) => row[0]).filter(Boolean));
  const isShared = below.some((row) => row.slice(1).some((cell) => firstColumn.has(cell)));
  if (classes.filter(Boolean).length < 2 || !(isShared || isAllCodes(classes, below))) return rows;
  const pairs = below.flatMap((row) => row.map((student, column) => [student, classes[column] ?? ""]));
  return [["student", "class"], ...pairs.filter(([student]) => student !== "")];
}

// Codes written the same way in every column, like S001 or 48213, but not in the headings.
function isAllCodes(/** @type {string[]} */ classes, /** @type {string[][]} */ below) {
  const shape = (/** @type {string} */ text) => text.replace(/\d+/g, "9").replace(/[a-z]+/gi, "a");
  const cells = below.flat().filter(Boolean);
  const shapes = new Set(cells.map(shape));
  const columns = classes.map((_, index) => below.filter((row) => row[index]).length);
  return (
    cells.length > 2 &&
    shapes.size === 1 &&
    /9/.test([...shapes][0]) &&
    columns.every((count) => count > 0) &&
    !classes.some((heading) => shapes.has(shape(heading)))
  );
}

// Some schools keep a grid: a date on every row, a class on every column, and the tests in between.
// This turns it into the usual list. Any other table is left alone.
/**
 * @param {string[][]} rows
 * @param {string[]} courses the classes this school has
 * @param {string} [now]
 */
export function readGrid(rows, courses, now = today()) {
  const isDate = (/** @type {string} */ cell = "") =>
    Boolean(numberDate(cleanDate(cell)) ?? readDate(cleanDate(cell), "month", now));
  const isMostly = (/** @type {string[]} */ cells, /** @type {(cell: string) => boolean} */ matches) => {
    const filled = cells.filter(Boolean);
    return filled.length > 0 && filled.filter(matches).length > filled.length / 2;
  };
  const names = new Map(courses.map((course) => [nameKey(course), course]));
  const isClass = (/** @type {string} */ cell) =>
    findCourses(cell.toLowerCase(), names).length > 0 || sectionsOf(cell, courses).length > 0;
  const top = rows.findIndex((row) => row.filter(Boolean).length > 1);
  if (top === -1) return rows;
  const width = Math.max(...rows.map((row) => row.length));
  const turned = Array.from({ length: width }, (_, column) => rows.slice(top).map((row) => row[column] ?? ""));
  for (const [head, ...lines] of [rows.slice(top), turned]) {
    const classes = head.slice(1);
    const dates = lines.map((line) => line[0] ?? "");
    if (classes.filter(Boolean).length < 2 || !isMostly(classes, isClass) || !isMostly(dates, isDate)) continue;
    const tests = lines.flatMap((line) =>
      classes.flatMap((name, index) =>
        (line[index + 1] ?? "")
          .split(/\s*[;\n]\s*/)
          .filter((title) => name && title)
          .map((title) => [title, name, "", line[0] ?? ""]),
      ),
    );
    return [["title", "class", "type", "date"], ...tests];
  }
  return rows;
}

// A wall calendar has weekdays as headings. It can't be turned into a list, because its cells
// don't say which class a test is for.
export function isWeekGrid(/** @type {string[][]} */ rows) {
  const isWeekday = (/** @type {string} */ cell) => /^(mon|tue|wed|thu|fri)[a-z]*\.?$/i.test(cell.trim());
  return rows.slice(0, ROWS_TO_SEARCH).some((row) => row.filter(isWeekday).length > 2);
}

// "Math 7A: Ana, Ben" on one line. Read as columns, it would say that a class takes a student.
export function isNamedLists(/** @type {string[][]} */ rows) {
  const filled = rows.filter((row) => row[0]?.trim());
  return filled.length > 0 && filled.every((row) => /\S:\s+\S/.test(row[0]));
}
