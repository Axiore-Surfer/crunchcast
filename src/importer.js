// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.
//
// A "layout" says how to read a table:
//   { hasHeader: true, columns: { student: 0, course: 1 } }   (0 is the first column)
// With wide: true, classes fill the course column and every column after it.
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { toCsv } from "./csv.js";
import { daysBetween, isRealDate, isWeekend, today } from "./dates.js";

// What each table needs, with the headings we recognise, best match first.
export const CLASS_LIST_FIELDS = {
  student: ["student", "student id", "student code", "id", "student number", "code", "student name", "name"],
  course: ["course", "class", "course name", "class name", "section"],
};
export const WORK_FIELDS = {
  title: ["title", "assessment", "assignment", "name"],
  course: CLASS_LIST_FIELDS.course,
  type: ["type", "kind", "category"],
  date: ["date", "due", "due date", "deadline"],
  fixed: ["fixed", "locked"], // optional
};

const TYPES = {
  quiz: "quiz",
  project: "project", essay: "project", presentation: "project", lab: "project",
  test: "test", exam: "test",
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const OTHER_HEADINGS = ["first name", "last name", "surname", "email", "grade", "year", "period", "subject", "teacher", "when", "day"];

// Headings we don't know still give themselves away: they are a common heading word,
// or they sit above student codes or dates but have no number in them.
function looksLikeHeadings(rows, fields) {
  const [first = [], ...others] = rows;
  if (first.some((cell) => OTHER_HEADINGS.includes(cell.toLowerCase()))) return true;
  const column = Object.keys(fields).findIndex((field) => field === "student" || field === "date");
  const below = others.map((row) => row[column]).filter(Boolean);
  return Boolean(first[column]) && !/\d/.test(first[column]) && below.length > 1 && below.every((cell) => /\d/.test(cell));
}

// Looks for known headings. Without any headings, it assumes the columns are in our order.
// A column it can't work out is -1, and the person chooses it on screen.
export function guessLayout(rows, fields) {
  const firstRow = (rows[0] ?? []).map((cell) => cell.toLowerCase());
  const found = Object.entries(fields).map(([field, names]) => {
    const heading = names.find((name) => firstRow.includes(name));
    return [field, firstRow.indexOf(heading)];
  });
  const hasHeader = found.some(([, position]) => position !== -1) || looksLikeHeadings(rows, fields);
  return { hasHeader, columns: hasHeader ? Object.fromEntries(found) : columnsInOrder(rows, fields) };
}

export function columnsInOrder(rows, fields) {
  const width = rows[0]?.length ?? 0;
  return Object.fromEntries(Object.keys(fields).map((field, index) => [field, index < width ? index : -1]));
}

// Gives each usable row as { row, cells }, where row is its number in the spreadsheet.
function dataRows(rows, layout) {
  return rows
    .map((cells, index) => ({ row: index + 1, cells }))
    .slice(layout.hasHeader ? 1 : 0)
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
}

export function importClassLists(rows, layout) {
  const { student: studentColumn, course: courseColumn } = layout.columns;
  const problems = [];
  const lists = new Map();
  for (const { row, cells } of dataRows(rows, layout)) {
    const student = cells[studentColumn] ?? "";
    const courses = cells
      .filter((cell, column) => cell !== "" && (column === courseColumn || (layout.wide && column > courseColumn)));
    if (!student || courses.length === 0) {
      problems.push(`Row ${row}: needs both a student and a class.`);
      continue;
    }
    for (const course of courses) {
      if (!lists.has(course)) lists.set(course, new Set());
      lists.get(course).add(student); // a Set ignores repeated rows
    }
  }
  const courses = Object.fromEntries([...lists].map(([course, students]) => [course, [...students]]));
  return { courses, problems };
}

// Splits 2/3/2027, 2-3-27 or 2.3 into numbers. The year is undefined if it isn't written.
function numberDate(text) {
  const parts = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/);
  return parts && { first: Number(parts[1]), second: Number(parts[2]), year: parts[3] };
}

// Is 2/3/2027 in February or March? A number above 12 can only be a day,
// so one such date tells us the order for the whole table.
// Returns "day", "month", "unclear", or null if no date is written this way.
export function dateOrder(rows, layout) {
  const dates = dataRows(rows, layout).map(({ cells }) => numberDate(withoutTime(cells[layout.columns.date] ?? ""))).filter(Boolean);
  if (dates.length === 0) return null;
  const dayFirst = dates.some(({ first }) => first > 12);
  const monthFirst = dates.some(({ second }) => second > 12);
  if (dayFirst === monthFirst) return "unclear"; // no clue, or clues that disagree
  return dayFirst ? "day" : "month";
}

// Excel can write a date as "2027-03-02 00:00" or "3/2/2027 9:00 AM".
function withoutTime(text) {
  return text.replace(/[T\s]+\d{1,2}:\d{2}.*$/, "");
}

// Excel often leaves the year out, as in "2-Mar". The year that puts the date
// closest to today is right for anything within six months.
function nearestYear(month, day, now) {
  const thisYear = Number(now.slice(0, 4));
  const distance = (year) => Math.abs(daysBetween(now, toDate(year, month, day)));
  return [thisYear - 1, thisYear, thisYear + 1]
    .filter((year) => isRealDate(toDate(year, month, day)))
    .sort((a, b) => distance(a) - distance(b))[0];
}

function toDate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Returns a date like "2027-02-14", or null if it isn't one we know.
function readDate(text, order, now) {
  let year;
  let month;
  let day;
  const numbers = numberDate(text);
  const yearFirst = text.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/); // 2027-02-14
  if (yearFirst) [, year, month, day] = yearFirst;
  else if (numbers) {
    year = numbers.year;
    [month, day] = order === "day" ? [numbers.second, numbers.first] : [numbers.first, numbers.second];
  } else {
    // 14 Feb 2027, 14-Feb-27, Feb 14, or Sunday, February 14, 2027
    const words = text.toLowerCase().replace(/^[a-z]+day,?\s+|^(mon|tue|wed|thu|fri|sat|sun),?\s+/, "");
    const dayFirst = words.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?(?:,?[\s-]+(\d{4}|\d{2}))?$/);
    const monthFirst = words.match(/^([a-z]{3})[a-z]*\.?[\s-]+(\d{1,2})(?:,?[\s-]+(\d{4}|\d{2}))?$/);
    let name;
    if (dayFirst) [, day, name, year] = dayFirst;
    else if (monthFirst) [, name, day, year] = monthFirst;
    month = MONTHS.indexOf(name) + 1; // 0 if there is no such month
  }
  if (year?.length === 2) year = "20" + year;
  const date = toDate(year ?? nearestYear(month, day, now), month, day);
  return isRealDate(date) ? date : null;
}

// "order" is only needed when dateOrder says "unclear".
export function importWork(rows, layout, courses, order = dateOrder(rows, layout), now = today()) {
  const courseNames = new Map(Object.keys(courses).map((course) => [course.toLowerCase(), course]));
  const problems = [];
  const work = [];

  for (const { row, cells } of dataRows(rows, layout)) {
    const cell = (field) => cells[layout.columns[field]] ?? "";
    const title = cell("title");
    const course = courseNames.get(cell("course").toLowerCase());
    const typeName = cell("type").toLowerCase();
    const type = Object.hasOwn(TYPES, typeName) ? TYPES[typeName] : null;
    const dateText = withoutTime(cell("date"));
    const date = readDate(dateText, order, now);

    let problem = null;
    if (!title) problem = "needs a title.";
    else if (!course) problem = `no class list for "${cell("course")}".`;
    else if (!type) problem = `"${cell("type")}" is not a type. Use quiz, project or test.`;
    else if (!dateText) problem = "needs a date.";
    else if (order === "unclear" && numberDate(dateText)) problem = `"${cell("date")}" could be two different dates.`;
    else if (!date) problem = `"${cell("date")}" is not a date. Write it like 2027-02-14.`;
    else if (isWeekend(date)) problem = `${date} is on a weekend.`;

    if (problem) problems.push(`Row ${row}: ${problem}`);
    else work.push({ id: `w${row}`, title, course, type, date, fixed: /^(yes|true|1|x)$/i.test(cell("fixed")) });
  }
  return { work, problems };
}

export function exportWork(work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
