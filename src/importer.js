// Turns a school's two spreadsheets into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.

import { parseCsv, toCsv } from "./csv.js";
import { isRealDate, isWeekend } from "./dates.js";

// Column names we accept, so schools don't have to rename everything.
const COLUMNS = {
  student: ["student", "student id", "student code", "id"],
  course: ["course", "class", "course name", "class name", "section"],
  title: ["title", "name", "assessment", "assignment"],
  type: ["type", "kind", "category"],
  date: ["date", "due", "due date"],
  fixed: ["fixed", "locked"],
};

const TYPES = {
  quiz: "quiz",
  project: "project", essay: "project", presentation: "project", lab: "project",
  test: "test", exam: "test",
};

// Reads CSV text into objects such as { student: "S001", course: "Math 7A", line: 2 }.
function readTable(text, needed) {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((name) => name.toLowerCase());
  const position = {};
  for (const [column, accepted] of Object.entries(COLUMNS)) {
    position[column] = names.findIndex((name) => accepted.includes(name));
  }
  const missing = needed.filter((column) => position[column] === -1);
  if (missing.length > 0) {
    throw new Error(`The first row needs these columns: ${needed.join(", ")}. Missing: ${missing.join(", ")}.`);
  }
  return rows.map((cells, index) => {
    const record = { line: index + 2 }; // line 1 is the header
    for (const column of Object.keys(COLUMNS)) record[column] = cells[position[column]] ?? "";
    return record;
  });
}

export function importClassLists(text) {
  const problems = [];
  const lists = new Map();
  for (const { line, student, course } of readTable(text, ["student", "course"])) {
    if (!student || !course) {
      problems.push(`Line ${line}: needs both a student and a course.`);
      continue;
    }
    if (!lists.has(course)) lists.set(course, new Set());
    lists.get(course).add(student); // a Set ignores repeated rows
  }
  const courses = Object.fromEntries([...lists].map(([course, students]) => [course, [...students]]));
  return { courses, problems };
}

// Spreadsheets often rewrite 2027-02-03 as 3/2/2027 or 2/3/2027. A number above
// 12 can only be a day, so one such date tells us the order for the whole file.
function slashOrder(records) {
  let dayFirst = false;
  let monthFirst = false;
  for (const { date } of records) {
    const parts = date.match(/^(\d{1,2})\/(\d{1,2})\/\d{4}$/);
    if (!parts) continue;
    if (Number(parts[1]) > 12) dayFirst = true;
    if (Number(parts[2]) > 12) monthFirst = true;
  }
  if (dayFirst === monthFirst) return null; // no clue, or clues that disagree
  return dayFirst ? "day first" : "month first";
}

function readDate(text, order) {
  const parts = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!parts) return text;
  if (!order) return null;
  const [day, month] = order === "day first" ? [parts[1], parts[2]] : [parts[2], parts[1]];
  return `${parts[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function importWork(text, courses) {
  const records = readTable(text, ["title", "course", "type", "date"]);
  const order = slashOrder(records);
  const problems = [];
  const work = [];

  for (const { line, title, course, type, date: rawDate, fixed } of records) {
    const date = readDate(rawDate, order);
    const kind = Object.hasOwn(TYPES, type.toLowerCase()) ? TYPES[type.toLowerCase()] : null;
    let problem = null;
    if (!title) problem = "needs a title.";
    else if (!Object.hasOwn(courses, course)) problem = `no class list for "${course}".`;
    else if (!kind) problem = `"${type}" is not a type. Use quiz, project or test.`;
    else if (date === null) problem = `"${rawDate}" could be two different dates. Write it like 2027-02-14.`;
    else if (!isRealDate(date)) problem = `"${rawDate}" is not a date. Write it like 2027-02-14.`;
    else if (isWeekend(date)) problem = `${date} is on a weekend.`;

    if (problem) problems.push(`Line ${line}: ${problem}`);
    else work.push({ id: `w${line}`, title, course, type: kind, date, fixed: /^(yes|true|1|x)$/i.test(fixed) });
  }
  return { work, problems };
}

export function exportWork(work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
