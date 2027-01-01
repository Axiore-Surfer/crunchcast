// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.
//
// A "layout" says how to read a table:
//   { headerRow: 0, columns: { student: 0, course: 1 } }
// Rows and columns count from 0. headerRow is -1 if there are no headings.
// With wide: true, classes fill the course column and every column after it, or only
// the ones listed in classColumns.
// With a section column, "Math 8" and "A" are read as the class "Math 8 A".
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { EVERYONE, subjectOf, withEveryone } from "./load.js";
import { cleanDate, numberDate, readDate } from "./read-dates.js";
import { toCsv } from "./csv.js";
import { daysBetween, isWeekend, today } from "./dates.js";

// What each table needs, with the headings we recognise, best match first.
export const CLASS_LIST_FIELDS = {
  student: [
    "student",
    "student id",
    "student code",
    "id",
    "student number",
    "student no",
    "code",
    "student name",
    "name",
    "students",
    "student codes",
    "student ids",
    "roster",
  ],
  course: [
    "course",
    "class",
    "course name",
    "class name",
    "course title",
    "class title",
    "course code",
    "class code",
    "section",
  ],
};
export const WORK_FIELDS = {
  title: ["title", "assessment", "assignment", "assignment name", "task", "name"],
  course: CLASS_LIST_FIELDS.course,
  type: ["type", "kind", "category"],
  date: ["date", "due", "due date", "date due", "deadline"],
  fixed: ["fixed", "locked"], // optional
};

// Words that tell us the type, so "Unit Test" and "Lab report" work. The last match wins,
// because an "essay test" is a test and a "final project" is a project.
/** @type {[import("./types.js").WorkType, RegExp][]} */
const TYPE_WORDS = [
  ["quiz", /\bquiz/g],
  ["project", /\b(project|essay|presentation|lab|report|paper|performance task)s?\b/g],
  ["test", /\b(test|exam|examination|midterm|final|assessment|benchmark)s?\b/g],
];
const ROWS_TO_SEARCH = 5; // headings can sit under a title such as "Spring 2027"

const OTHER_HEADINGS = [
  "first name",
  "last name",
  "surname",
  "email",
  "grade",
  "year",
  "period",
  "subject",
  "teacher",
  "when",
  "day",
];

// Headings we don't know still give themselves away: they are a common heading word,
// or they sit above student codes or dates but have no number in them.
function looksLikeHeadings([first = [], ...others], fields) {
  if (first.some((cell) => OTHER_HEADINGS.includes(cell.toLowerCase()))) return true;
  const column = Object.keys(fields).findIndex((field) => field === "student" || field === "date");
  const below = others.map((row) => row[column]).filter(Boolean);
  return (
    Boolean(first[column]) && !/\d/.test(first[column]) && below.length > 1 && below.every((cell) => /\d/.test(cell))
  );
}

// Finds the known headings in one row. A column that isn't there is -1.
// "Period 1, Period 2" means one row per student, with a class under each period.
/** @returns {{ headerRow: number, columns: any, section?: number, wide?: boolean, classColumns?: number[], lastName?: number }} */
function readHeadings(headerRow, row, fields) {
  const cells = row.map((cell) => cell.toLowerCase());
  const columns = Object.fromEntries(
    Object.entries(fields).map(([field, names]) => [field, cells.indexOf(names.find((name) => cells.includes(name)))]),
  );
  const classColumns = [...cells.keys()].filter((index) =>
    /^(p|per|period|block|hour|class|course) ?\d+$/.test(cells[index]),
  );
  if ("student" in fields && columns.course === -1 && classColumns.length > 1) {
    return { headerRow, wide: true, classColumns, columns: { ...columns, course: classColumns[0] } };
  }
  const [first, last] = [cells.indexOf("first name"), cells.indexOf("last name")];
  if (columns.student === -1 && first !== -1 && last !== -1) {
    // two students can share a last name
    return { headerRow, lastName: last, columns: { ...columns, student: first } };
  }
  const section = cells.findIndex((cell) => ["section", "class section", "sec"].includes(cell));
  return section === -1 || columns.course === -1 || section === columns.course
    ? { headerRow, columns }
    : { headerRow, section, columns };
}

// "Math 8" in section "A" is "Math 8 A". Some lists repeat the section in the name already.
function courseIn(cells, { columns, section }) {
  const course = cells[columns.course] ?? "";
  const extra = cells[section] ?? "";
  return course && extra && !nameKey(course).endsWith(nameKey(extra)) ? `${course} ${extra}` : course;
}

// Looks for known headings. Without any headings, it assumes the columns are in our order.
// A column it can't work out is -1, and the person chooses it on screen.
export function guessLayout(rows, fields) {
  const options = rows.slice(0, ROWS_TO_SEARCH).map((row, index) => readHeadings(index, row, fields));
  const known = ({ columns }) => Object.values(columns).filter((position) => position !== -1).length;
  // Below the first row, one matching word could be a coincidence, so ask for two.
  const found = options.find((option) => known(option) >= (option.headerRow === 0 ? 1 : 2));
  if (found) return found;
  if (looksLikeHeadings(rows, fields)) return options[0];
  return { headerRow: -1, columns: columnsInOrder(rows, fields) };
}

// Some lists have a column for each class, with its students underneath. The giveaway is
// a student from the first column who also appears in another one, under headings
// that aren't the usual ones. This turns such a
// list into the usual two columns, and leaves any other list alone.
export function unstackClasses(rows) {
  const [classes = [], ...below] = rows;
  const { columns } = readHeadings(0, classes, CLASS_LIST_FIELDS);
  if (columns.student !== -1 || columns.course !== -1) return rows;
  const firstColumn = new Set(below.map((row) => row[0]).filter(Boolean));
  if (classes.filter(Boolean).length < 2 || !below.some((row) => row.slice(1).some((cell) => firstColumn.has(cell))))
    return rows;
  const pairs = below.flatMap((row) => row.map((student, column) => [student, classes[column] ?? ""]));
  return [["student", "class"], ...pairs.filter(([student]) => student !== "")];
}

export function columnsInOrder(rows, fields) {
  const width = rows[0]?.length ?? 0;
  return Object.fromEntries(Object.keys(fields).map((field, index) => [field, index < width ? index : -1]));
}

// Gives each usable row as { row, cells }, where row is its number in the spreadsheet.
function dataRows(rows, layout) {
  return rows
    .map((cells, index) => ({ row: index + 1, cells }))
    .slice(layout.headerRow + 1)
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
}

// "A1, A2, A3" in one cell is three students, but "Smith, John" is one. Codes have numbers in them.
function splitStudents(text) {
  const parts = text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 && parts.every((part) => /\d/.test(part)) ? parts : [text];
}

// "Math 7A", "math 7a" and "Math-7A" are the same class. Student codes work the same way.
function nameKey(name) {
  return name
    .toLowerCase()
    .replace(/(?<=\d)[\s-]+(?=\d)/g, "-") // 1-12 and 11-2 are different, so keep that dash
    .replace(/[\s-]+(?!\d)|(?<!\d)[\s-]+/g, "");
}

// Finds the classes a cell names: "Math 7A", or "Math 7A, 7B". Returns [] if any is unknown.
function findCourses(text, courseNames) {
  const whole = courseNames.get(nameKey(text));
  if (whole) return [whole];
  if (/^(all|everyone|all (classes|students|courses)|(the )?whole school|school[ -]?wide)$/.test(text))
    return [EVERYONE];
  let subject = "";
  const found = text.split(/\s*(?:[,;/&+]| and )\s*/).map((part) => {
    const course = courseNames.get(nameKey(part)) ?? courseNames.get(nameKey(`${subject} ${part}`));
    if (course) subject = subjectOf(course);
    return course;
  });
  return found.every(Boolean) ? [...new Set(found)] : [];
}

export function importClassLists(rows, layout) {
  const { student: studentColumn, course: courseColumn } = layout.columns;
  const isClassColumn = (column) =>
    column === courseColumn ||
    (layout.wide && (layout.classColumns ? layout.classColumns.includes(column) : column > courseColumn));
  const problems = [];
  const studentNames = new Map(); // student key -> the first spelling
  const lists = new Map(); // class key -> { name, students }, keeping the first spelling
  for (const { row, cells } of dataRows(rows, layout)) {
    const typed = [cells[studentColumn], cells[layout.lastName]].filter(Boolean).join(" ");
    const students = splitStudents(typed)
      .filter(Boolean)
      .map((code) => {
        if (!studentNames.has(nameKey(code))) studentNames.set(nameKey(code), code);
        return studentNames.get(nameKey(code));
      });
    const courses =
      layout.section === undefined
        ? cells.filter((cell, column) => cell !== "" && isClassColumn(column))
        : [courseIn(cells, layout)].filter(Boolean);
    if (students.length === 0 || courses.length === 0) {
      problems.push(`Row ${row}: needs both a student and a class.`);
      continue;
    }
    for (const course of courses) {
      const key = nameKey(course);
      if (!lists.has(key)) lists.set(key, { name: course, students: new Set() });
      students.forEach((student) => lists.get(key).students.add(student)); // a Set ignores repeated rows
    }
  }
  const courses = Object.fromEntries([...lists.values()].map(({ name, students }) => [name, [...students]]));
  return { courses, problems };
}

// Is 2/3/2027 in February or March? A number above 12 can only be a day,
// so one such date tells us the order for the whole table.
// Returns "day", "month", "unclear", or null if no date is written this way.
export function dateOrder(rows, layout) {
  const dates = dataRows(rows, layout)
    .map(({ cells }) => numberDate(cleanDate(cells[layout.columns.date] ?? "")))
    .filter(Boolean);
  if (dates.length === 0) return null;
  const dayFirst = dates.some(({ first }) => first > 12);
  const monthFirst = dates.some(({ second }) => second > 12);
  if (dayFirst === monthFirst) return "unclear"; // no clue, or clues that disagree
  return dayFirst ? "day" : "month";
}

export function findType(text) {
  /** @type {{ type: import("./types.js").WorkType | null, at: number }} */
  let found = { type: null, at: -1 };
  for (const [type, words] of TYPE_WORDS) {
    for (const { index } of text.toLowerCase().matchAll(words)) if (index > found.at) found = { type, at: index };
  }
  return found.type;
}

// Options, all optional:
//   order  "day" or "month", needed when dateOrder says "unclear"
//   types  what the person chose for words we don't know, such as { homework: "quiz" }
//   classes  what the person chose for class names we don't know, such as { biology: "Bio" }
//   now    today's date, used when a date has no year
export function importWork(
  rows,
  layout,
  courses,
  { order = dateOrder(rows, layout), types = {}, classes = {}, now = today() } = {},
) {
  const courseNames = new Map(Object.keys(courses).map((course) => [nameKey(course), course]));
  const problems = [];
  const work = [];
  const unknownTypes = new Set();
  const unknownClasses = new Set();
  const seen = new Set();

  for (const { row, cells } of dataRows(rows, layout)) {
    const cell = (field) => cells[layout.columns[field]] ?? "";
    const title = cell("title");
    const className = courseIn(cells, layout).toLowerCase();
    const known = findCourses(className, courseNames);
    const chosen = Object.hasOwn(classes, className) ? classes[className] : null;
    const found = known.length > 0 ? known : [chosen].filter(Boolean);
    if (className && known.length === 0) unknownClasses.add(className);
    const typeName = cell("type").toLowerCase();
    // With no type given, the title often says it: "Ratios test".
    const type = findType(typeName || title) ?? (Object.hasOwn(types, typeName) ? types[typeName] : null);
    const dateText = cleanDate(cell("date"));
    const date = readDate(dateText, order, now);
    if (!findType(typeName || title) && title) unknownTypes.add(typeName); // "" when the cell is blank

    let problem = "";
    if (!title) problem = "needs a title.";
    else if (found.length === 0) problem = `no class list for "${courseIn(cells, layout)}".`;
    else if (!type) problem = typeName ? `"${cell("type")}" is not a type we know.` : "needs a type.";
    else if (!dateText) problem = "needs a date.";
    else if (order === "unclear" && numberDate(dateText)) problem = `"${cell("date")}" could be two different dates.`;
    else if (!date) problem = `"${cell("date")}" is not a date. Write it like 2027-02-14.`;
    else if (Math.abs(daysBetween(now, date)) > 400) problem = `${date} is more than a year away. Check the year.`;
    else if (isWeekend(date)) problem = `${date} is on a weekend.`;

    const key = (course) => JSON.stringify([title.toLowerCase(), course, type, date]);
    const fresh = found.filter((course) => !seen.has(key(course)));
    if (!problem && fresh.length === 0) problem = "is a repeat of an earlier row.";

    if (problem) {
      problems.push(`Row ${row}: ${problem}`);
      continue;
    }
    fresh.forEach((course, index) => {
      seen.add(key(course));
      work.push({
        id: index === 0 ? `w${row}` : `w${row}-${index}`,
        title,
        course,
        type,
        date,
        fixed: /^(yes|true|1|x)$/i.test(cell("fixed")),
      });
    });
  }
  return { work, problems, unknownTypes: [...unknownTypes], unknownClasses: [...unknownClasses] };
}

// Puts new dates, and new class lists if there are any, into a school that is already loaded.
// Everything else stays: other months, no-school days, and questions to teachers. "stamp"
// goes in front of the new ids, so they can't clash with old ones.
// Returns { school, added, repeats, dropped }, where dropped counts work whose class is gone.
/**
 * @param {import("./types.js").School} old
 * @param {{ courses: Record<string, string[]>, work: import("./types.js").Work[], closedDays: string[], skipped?: string[] }} loaded
 * @param {string} stamp
 */
export function addToSchool(old, { courses, work, closedDays, skipped }, stamp) {
  const keyOf = (item) => JSON.stringify([item.title.toLowerCase(), item.course, item.type, item.date]);
  const kept = old.work.filter((item) => item.course === EVERYONE || Object.hasOwn(courses, item.course));
  const known = new Set(kept.map(keyOf));
  const added = work.filter((item) => !known.has(keyOf(item))).map((item) => ({ ...item, id: `${stamp}-${item.id}` }));
  const all = [...kept, ...added];
  const school = {
    ...old,
    courses: withEveryone(courses, all),
    work: all,
    closedDays: [...new Set([...old.closedDays, ...closedDays])],
    skipped,
  };
  return { school, added: added.length, repeats: work.length - added.length, dropped: old.work.length - kept.length };
}

export function exportWork(work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
