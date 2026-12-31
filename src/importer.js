// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.
//
// A "layout" says how to read a table:
//   { headerRow: 0, columns: { student: 0, course: 1 } }
// Rows and columns count from 0. headerRow is -1 if there are no headings.
// With wide: true, classes fill the course column and every column after it, or only
// the ones listed in classColumns.
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { subjectOf } from "./load.js";
import { toCsv } from "./csv.js";
import { addDays, daysBetween, isRealDate, isWeekend, today } from "./dates.js";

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

// Words that tell us the type, so "Unit Test" and "Lab report" work. The first match wins.
const TYPE_WORDS = [
  ["quiz", /\bquiz/],
  ["project", /\b(project|essay|presentation|lab|report|paper)s?\b/],
  ["test", /\b(test|exam|examination|midterm|final)s?\b/],
];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ROWS_TO_SEARCH = 5; // headings can sit under a title such as "Spring 2027"

const OTHER_HEADINGS = ["first name", "last name", "surname", "email", "grade", "year", "period", "subject", "teacher", "when", "day"];

// Headings we don't know still give themselves away: they are a common heading word,
// or they sit above student codes or dates but have no number in them.
function looksLikeHeadings([first = [], ...others], fields) {
  if (first.some((cell) => OTHER_HEADINGS.includes(cell.toLowerCase()))) return true;
  const column = Object.keys(fields).findIndex((field) => field === "student" || field === "date");
  const below = others.map((row) => row[column]).filter(Boolean);
  return Boolean(first[column]) && !/\d/.test(first[column]) && below.length > 1 && below.every((cell) => /\d/.test(cell));
}

// Finds the known headings in one row. A column that isn't there is -1.
// "Period 1, Period 2" means one row per student, with a class under each period.
function readHeadings(headerRow, row, fields) {
  const cells = row.map((cell) => cell.toLowerCase());
  const columns = Object.fromEntries(Object.entries(fields)
    .map(([field, names]) => [field, cells.indexOf(names.find((name) => cells.includes(name)))]));
  const classColumns = [...cells.keys()].filter((index) => /^(period|block|class|course) ?\d+$/.test(cells[index]));
  if ("student" in fields && columns.course === -1 && classColumns.length > 1) {
    return { headerRow, wide: true, classColumns, columns: { ...columns, course: classColumns[0] } };
  }
  return { headerRow, columns };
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
// a student from the first column who also appears in another one. This turns such a
// list into the usual two columns, and leaves any other list alone.
export function unstackClasses(rows) {
  const [classes = [], ...below] = rows;
  const firstColumn = new Set(below.map((row) => row[0]).filter(Boolean));
  if (classes.filter(Boolean).length < 2 || !below.some((row) => row.slice(1).some((cell) => firstColumn.has(cell)))) return rows;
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

// "Math 7A", "math 7a" and "Math-7A" are the same class. Student codes work the same way.
function nameKey(name) {
  return name.toLowerCase().replace(/[\s-]+/g, "");
}

// Finds the classes a cell names: "Math 7A", or "Math 7A, 7B". Returns [] if any is unknown.
function findCourses(text, courseNames) {
  const whole = courseNames.get(nameKey(text));
  if (whole) return [whole];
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
  const isClassColumn = (column) => column === courseColumn
    || (layout.wide && (layout.classColumns ? layout.classColumns.includes(column) : column > courseColumn));
  const problems = [];
  const studentNames = new Map(); // student key -> the first spelling
  const lists = new Map(); // class key -> { name, students }, keeping the first spelling
  for (const { row, cells } of dataRows(rows, layout)) {
    const typed = cells[studentColumn] ?? "";
    if (!studentNames.has(nameKey(typed))) studentNames.set(nameKey(typed), typed);
    const student = studentNames.get(nameKey(typed));
    const courses = cells
      .filter((cell, column) => cell !== "" && isClassColumn(column));
    if (!student || courses.length === 0) {
      problems.push(`Row ${row}: needs both a student and a class.`);
      continue;
    }
    for (const course of courses) {
      const key = nameKey(course);
      if (!lists.has(key)) lists.set(key, { name: course, students: new Set() });
      lists.get(key).students.add(student); // a Set ignores repeated rows
    }
  }
  const courses = Object.fromEntries([...lists.values()].map(({ name, students }) => [name, [...students]]));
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
  const dates = dataRows(rows, layout).map(({ cells }) => numberDate(cleanDate(cells[layout.columns.date] ?? ""))).filter(Boolean);
  if (dates.length === 0) return null;
  const dayFirst = dates.some(({ first }) => first > 12);
  const monthFirst = dates.some(({ second }) => second > 12);
  if (dayFirst === monthFirst) return "unclear"; // no clue, or clues that disagree
  return dayFirst ? "day" : "month";
}

// Tidies a date before it is read: "2027-03-02 00:00" and "Tue 2 Mar 9am" lose the time,
// "2 / 3 / 2027" loses its spaces, and 20270302 gets its dashes.
function cleanDate(text) {
  const clean = text.replace(/[T\s]+\d{1,2}(:\d{2}.*| ?[ap]m)$/i, "").replace(/\s*([/.])\s*(?=\d)/g, "$1");
  if (/^20\d{6}$/.test(clean)) return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6)}`;
  // Inside, Excel stores a date as the number of days since the end of 1899.
  if (/^[45]\d{4}$/.test(clean)) return addDays("1899-12-30", Number(clean));
  return clean;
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
    // 14 Feb 2027, 14-Feb-27, Feb 14th, or Sunday, February 14, 2027
    const words = text.toLowerCase()
      .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/, "")
      .replace(/(\d)(st|nd|rd|th)\b/, "$1")
      .replace(" of ", " ");
    const dayFirst = words.match(/^(\d{1,2})[\s-]+([a-z]{3,})\.?(?:,?[\s-]+(\d{4}|\d{2}))?$/);
    const monthFirst = words.match(/^([a-z]{3,})\.?[\s-]+(\d{1,2})(?:,?[\s-]+(\d{4}|\d{2}))?$/);
    let name;
    if (dayFirst) [, day, name, year] = dayFirst;
    else if (monthFirst) [, name, day, year] = monthFirst;
    month = MONTHS.findIndex((full) => name && full.startsWith(name)) + 1; // 0 if there is no such month
  }
  if (year?.length === 2) year = "20" + year;
  const date = toDate(year ?? nearestYear(month, day, now), month, day);
  return isRealDate(date) ? date : null;
}

export function findType(text) {
  return TYPE_WORDS.find(([, words]) => words.test(text.toLowerCase()))?.[0] ?? null;
}

// Options, all optional:
//   order  "day" or "month", needed when dateOrder says "unclear"
//   types  what the person chose for words we don't know, such as { homework: "quiz" }
//   classes  what the person chose for class names we don't know, such as { biology: "Bio" }
//   now    today's date, used when a date has no year
export function importWork(rows, layout, courses, { order = dateOrder(rows, layout), types = {}, classes = {}, now = today() } = {}) {
  const courseNames = new Map(Object.keys(courses).map((course) => [nameKey(course), course]));
  const problems = [];
  const work = [];
  const unknownTypes = new Set();
  const unknownClasses = new Set();
  const seen = new Set();

  for (const { row, cells } of dataRows(rows, layout)) {
    const cell = (field) => cells[layout.columns[field]] ?? "";
    const title = cell("title");
    const className = cell("course").toLowerCase();
    const known = findCourses(className, courseNames);
    const chosen = Object.hasOwn(classes, className) ? classes[className] : null;
    const found = known.length > 0 ? known : [chosen].filter(Boolean);
    if (className && known.length === 0) unknownClasses.add(className);
    const typeName = cell("type").toLowerCase();
    // With no type given, the title often says it: "Ratios test".
    const type = findType(typeName || title) ?? (Object.hasOwn(types, typeName) ? types[typeName] : null);
    const dateText = cleanDate(cell("date"));
    const date = readDate(dateText, order, now);
    if (typeName && !findType(typeName)) unknownTypes.add(typeName);

    let problem = null;
    if (!title) problem = "needs a title.";
    else if (found.length === 0) problem = `no class list for "${cell("course")}".`;
    else if (!type) problem = typeName ? `"${cell("type")}" is not a type we know.` : "needs a type.";
    else if (!dateText) problem = "needs a date.";
    else if (order === "unclear" && numberDate(dateText)) problem = `"${cell("date")}" could be two different dates.`;
    else if (!date) problem = `"${cell("date")}" is not a date. Write it like 2027-02-14.`;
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
      work.push({ id: index === 0 ? `w${row}` : `w${row}-${index}`, title, course, type, date, fixed: /^(yes|true|1|x)$/i.test(cell("fixed")) });
    });
  }
  return { work, problems, unknownTypes: [...unknownTypes], unknownClasses: [...unknownClasses] };
}

// Reads typed no-school days, such as "Jan 18, Feb 15-19, 2027-03-01". Returns { days, problems }.
export function importDays(text, order, now = today()) {
  const days = [];
  const problems = [];
  const read = (part) => (numberDate(part) && order !== "day" && order !== "month" ? null : readDate(part, order, now));
  // Split at commas, but not the one inside "Jan 18, 2027".
  for (const part of text.split(/[;\n]|,(?!\s*\d{4}(?!-))/).map((piece) => piece.trim()).filter(Boolean)) {
    // "Feb 15-19" and "Feb 15 to Feb 19" are the first day and the last day.
    const short = part.match(/^([a-z]+)\.? (\d{1,2}) ?[-–] ?(\d{1,2})(,? \d{4})?$/i);
    const [first, last] = short
      ? [`${short[1]} ${short[2]}${short[4] ?? ""}`, `${short[1]} ${short[3]}${short[4] ?? ""}`].map(read)
      : part.split(/ (?:to|-|–) /).map(read);
    const end = last === undefined ? first : last;
    if (!first || !end || end < first) problems.push(`Can't read "${part}". Write it like Feb 15, or Feb 15-19.`);
    else if (daysBetween(first, end) > 100) problems.push(`"${part}" is longer than 100 days.`);
    else for (let day = first; day <= end; day = addDays(day, 1)) if (!isWeekend(day)) days.push(day);
  }
  return { days: [...new Set(days)], problems };
}

export function exportWork(work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
