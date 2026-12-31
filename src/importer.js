// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.
//
// A "layout" says how to read a table:
//   { hasHeader: true, columns: { student: 0, course: 1 } }   (0 is the first column)
// With wide: true, classes fill the course column and every column after it.
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { toCsv } from "./csv.js";
import { isRealDate, isWeekend } from "./dates.js";

// What each table needs, with the headings we recognise.
export const CLASS_LIST_FIELDS = {
  student: ["student", "student id", "student code", "id", "student number"],
  course: ["course", "class", "course name", "class name", "section"],
};
export const WORK_FIELDS = {
  title: ["title", "name", "assessment", "assignment"],
  course: CLASS_LIST_FIELDS.course,
  type: ["type", "kind", "category"],
  date: ["date", "due", "due date"],
  fixed: ["fixed", "locked"], // optional
};

const TYPES = {
  quiz: "quiz",
  project: "project", essay: "project", presentation: "project", lab: "project",
  test: "test", exam: "test",
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Looks for known headings. Without any, it assumes the columns are in our order.
export function guessLayout(rows, fields) {
  const firstRow = (rows[0] ?? []).map((cell) => cell.toLowerCase());
  const found = Object.entries(fields).map(([field, names]) => [field, firstRow.findIndex((cell) => names.includes(cell))]);
  const hasHeader = found.some(([, position]) => position !== -1);
  const columns = Object.fromEntries(found.map(([field, position], index) => {
    if (hasHeader) return [field, position];
    return [field, index < firstRow.length ? index : -1];
  }));
  return { hasHeader, columns };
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

function numberDate(text) { // 2/3/2027, 2-3-2027 or 2.3.27
  const parts = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  return parts && { first: Number(parts[1]), second: Number(parts[2]), year: parts[3].length === 2 ? "20" + parts[3] : parts[3] };
}

// Is 2/3/2027 in February or March? A number above 12 can only be a day,
// so one such date tells us the order for the whole table.
// Returns "day", "month", "unclear", or null if no date is written this way.
export function dateOrder(rows, layout) {
  const dates = dataRows(rows, layout).map(({ cells }) => numberDate(cells[layout.columns.date] ?? "")).filter(Boolean);
  if (dates.length === 0) return null;
  const dayFirst = dates.some(({ first }) => first > 12);
  const monthFirst = dates.some(({ second }) => second > 12);
  if (dayFirst === monthFirst) return "unclear"; // no clue, or clues that disagree
  return dayFirst ? "day" : "month";
}

// Returns a date like "2027-02-14", or the text unchanged if it isn't one we know.
function readDate(text, order) {
  const build = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const numbers = numberDate(text);
  if (numbers) {
    const { first, second, year } = numbers;
    return order === "day" ? build(year, second, first) : build(year, first, second);
  }
  // 14 Feb 2027, or Sunday, February 14, 2027
  const words = text.toLowerCase().replace(/^[a-z]+day,?\s+|^(mon|tue|wed|thu|fri|sat|sun),?\s+/, "");
  const dayFirst = words.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4})$/);
  const monthFirst = words.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  const [day, name, year] = dayFirst ? dayFirst.slice(1) : monthFirst ? [monthFirst[2], monthFirst[1], monthFirst[3]] : [];
  return MONTHS.includes(name) ? build(year, MONTHS.indexOf(name) + 1, day) : text;
}

// "order" is only needed when dateOrder says "unclear".
export function importWork(rows, layout, courses, order = dateOrder(rows, layout)) {
  const courseNames = new Map(Object.keys(courses).map((course) => [course.toLowerCase(), course]));
  const problems = [];
  const work = [];

  for (const { row, cells } of dataRows(rows, layout)) {
    const cell = (field) => cells[layout.columns[field]] ?? "";
    const title = cell("title");
    const course = courseNames.get(cell("course").toLowerCase());
    const typeName = cell("type").toLowerCase();
    const type = Object.hasOwn(TYPES, typeName) ? TYPES[typeName] : null;
    const date = readDate(cell("date"), order);

    let problem = null;
    if (!title) problem = "needs a title.";
    else if (!course) problem = `no class list for "${cell("course")}".`;
    else if (!type) problem = `"${cell("type")}" is not a type. Use quiz, project or test.`;
    else if (order === "unclear" && numberDate(cell("date"))) problem = `"${cell("date")}" could be two different dates.`;
    else if (!isRealDate(date)) problem = `"${cell("date")}" is not a date. Write it like 2027-02-14.`;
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
