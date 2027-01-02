// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.

import { codeKey, findCourses, nameKey, sectionsOf } from "./class-names.js";
import { cellAt, courseIn, dataRows, findType, sectionIn, studentIn } from "./layout.js";
import { looseDate, cleanDate, numberDate, readDate } from "./read-dates.js";
/** @typedef {import("./layout.js").Layout} Layout */
/** @typedef {import("./class-names.js").CourseNames} CourseNames */
import { readMeets } from "./timetable.js";
import { formatDate, daysBetween, isWeekend, today } from "./dates.js";

// "A1, A2, A3" in one cell is three students, but "Smith, John" is one. Codes have numbers in them.
function splitStudents(/** @type {string} */ text) {
  const parts = text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 && parts.every((part) => /\d/.test(part)) ? parts : [text];
}

export const ALL_SECTIONS = "all sections"; // what the person can choose for a name like "Math 7"
export const TWO_DATES = "could be two different dates"; // like 2/3, until somebody says which comes first
export const UNTYPED = "no type: "; // in front of a title with an empty type cell
export const SKIP = "(skip)"; // or for rows they want left out

const MOST_LETTERS = 150; // a longer title or class name wouldn't fit in a link
const MANY = 0.25; // of a course's students

// The courses that need their section or period in the name, because they have more than one.
// If many of its students are in two of them, a period is only the time the class meets. One
// student with a double lesson, or a study hall, doesn't change that for anyone else.
// Returns { split, merged }: names of courses to split, and courses kept whole with periods in them.
function coursesWithSections(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  /** @type {Map<string, { name: string, periods: Set<string>, students: Map<string, Set<string>> }>} */
  const lists = new Map(); // course -> { name, periods, students: student -> their periods }
  for (const { cells } of dataRows(rows, layout)) {
    const name = cells[layout.columns.course] ?? "";
    const period = cellAt(cells, layout.section);
    const student = codeKey(studentIn(cells, layout));
    const list = lists.get(nameKey(name)) ?? { name, periods: new Set(), students: new Map() };
    lists.set(nameKey(name), list);
    const { periods, students } = list;
    periods.add(period);
    students.set(student, (students.get(student) ?? new Set()).add(period));
  }
  const several = [...lists].filter(([, { periods }]) => periods.size > 1);
  const isOnlyTimes = (/** @type {{ students: Map<string, Set<string>> }} */ { students }) =>
    [...students.values()].filter((periods) => periods.size > 1).length > students.size * MANY;
  return {
    split: new Set(several.filter(([, list]) => !isOnlyTimes(list)).map(([key]) => key)),
    merged: several
      .filter(([, list]) => isOnlyTimes(list))
      .map(([, { name, periods }]) => `${name} (${periods.size} periods)`),
  };
}

// The classes one row of work is for. It tries the course with its section, then the course
// alone, because a class list doesn't always have sections. "Math 7" with "all" is every section.
function findClasses(
  /** @type {string[]} */ cells,
  /** @type {Layout} */ layout,
  /** @type {CourseNames} */ courseNames,
) {
  const course = (cells[layout.columns.course] ?? "").toLowerCase();
  const section = cellAt(cells, layout.section).toLowerCase();
  const isAll = /^(all|all (sections|periods|classes))$/;
  const all = isAll.test(section)
    ? course
    : course
        .match(/^all (.+)$|^(.+?),? all( sections| periods)?$/)
        ?.slice(1, 3)
        .find(Boolean);
  const sections = all ? sectionsOf(all, [...courseNames.values()]) : [];
  if (sections.length > 0) return sections;
  const names = [sectionIn(cells, layout).toLowerCase(), courseIn(cells, layout).toLowerCase(), course];
  return names.map((name) => findCourses(name, courseNames)).find((found) => found.length > 0) ?? [];
}

// "Math 7A, Art" in one cell is two classes if the list has one row per student and most rows look
// like that. Otherwise the comma is part of a name, such as "English, Honors".
function splitsClasses(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  const all = dataRows(rows, layout).map(({ cells }) => cells);
  const cells = all.map((row) => cellAt(row, layout.columns.course)).filter(Boolean);
  const students = new Set(all.map((row) => nameKey(studentIn(row, layout))));
  const lists = cells.filter((cell) => CLASS_SEPARATOR.test(cell)).length;
  return !layout.wide && students.size === all.length && lists > cells.length / 2;
}
// The last row of a report often counts the others.
const TOTAL = /^(grand |sub)?totals?( students)?:?$|^(count|students|enrolled|records):$|^(total|count)[: ]+\d+$/i;
const CLASS_SEPARATOR = /\s*[,;|\n]\s*/;

const EVERY_DAY = 0; // for a row that doesn't say, or says every day

export function importClassLists(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  const { course: courseColumn } = layout.columns;
  const isClassColumn = (/** @type {number} */ column) =>
    column === courseColumn ||
    (layout.wide && (layout.classColumns ? layout.classColumns.includes(column) : column > courseColumn));
  const { split, merged } =
    layout.section === undefined ? { split: new Set(), merged: [] } : coursesWithSections(rows, layout);
  const isListed = splitsClasses(rows, layout);
  const problems = [];
  const studentNames = new Map(); // student key -> the first spelling
  const lists = new Map(); // class key -> { name, students, days }, keeping the first spelling
  for (const { row, cells } of dataRows(rows, layout)) {
    const typed = studentIn(cells, layout);
    if (TOTAL.test(typed)) {
      problems.push(`Row ${row}: "${typed}" looks like a count, not a student.`);
      continue;
    }
    const students = splitStudents(typed)
      .filter(Boolean)
      .map((code) => {
        if (!studentNames.has(codeKey(code))) studentNames.set(codeKey(code), code);
        return studentNames.get(codeKey(code));
      });
    const courses = split.has(nameKey(cells[courseColumn] ?? ""))
      ? [sectionIn(cells, layout)]
      : cells
          .filter((_, column) => isClassColumn(column))
          .flatMap((cell) => (isListed ? cell.split(CLASS_SEPARATOR) : [cell]))
          .filter(Boolean);
    courses.forEach((course, index) => (courses[index] = course.slice(0, MOST_LETTERS)));
    if (students.length === 0 || courses.length === 0) {
      problems.push(`Row ${row}: needs both a student and a class.`);
      continue;
    }
    for (const course of courses) {
      const key = nameKey(course);
      if (!lists.has(key)) lists.set(key, { name: course, students: new Set(), days: new Set() });
      const { students: list, days } = lists.get(key);
      students.forEach((student) => list.add(student)); // a Set ignores repeated rows
      const meetsOn = readMeets(cellAt(cells, layout.meets)) ?? [];
      (meetsOn.length > 0 ? meetsOn : [EVERY_DAY]).forEach((day) => days.add(day));
    }
  }
  const courses = Object.fromEntries([...lists.values()].map(({ name, students }) => [name, [...students]]));
  const meets = Object.fromEntries(
    [...lists.values()]
      .filter(({ days }) => !days.has(EVERY_DAY))
      .map(({ name, days }) => [name, [...days].sort((a, b) => a - b)]),
  );
  return { courses, problems, merged, meets };
}

// Is 2/3/2027 in February or March? A number above 12 can only be a day,
// so one such date tells us the order for the whole table.
// A weekday in front, as in "Thu 2/11", tells us too when only one of the two dates falls on it.
// Returns "day", "month", "unclear", or null if no date is written this way.
export function dateOrder(/** @type {string[][]} */ rows, /** @type {Layout} */ layout, now = today()) {
  const texts = dataRows(rows, layout)
    .map(({ cells }) => cells[layout.columns.date] ?? "")
    .filter((text) => numberDate(cleanDate(text)));
  if (texts.length === 0) return null;
  const fits = (/** @type {string} */ text, /** @type {string} */ order) => {
    const date = readDate(cleanDate(text), order, now);
    const name = text.match(/^(mon|tue|wed|thu|fri|sat|sun)/i)?.[0].toLowerCase();
    return date !== null && (!name || formatDate(date).toLowerCase().startsWith(name));
  };
  const dayFirst = texts.some((text) => fits(text, "day") && !fits(text, "month"));
  const monthFirst = texts.some((text) => fits(text, "month") && !fits(text, "day"));
  if (dayFirst === monthFirst) return "unclear"; // no clue, or clues that disagree
  return dayFirst ? "day" : "month";
}

// Options, all optional:
//   order  "day" or "month", needed when dateOrder says "unclear"
//   types  what the person chose for words we don't know, such as { homework: "quiz" }, or SKIP
//   classes  what the person chose for class names we don't know, such as { biology: "Bio" }
//   now    today's date, used when a date has no year
/**
 * @param {string[][]} rows
 * @param {Layout} layout
 * @param {Record<string, string[]>} courses
 * @param {{ order?: string | null, types?: Record<string, string | null>, classes?: Record<string, string | null>, now?: string }} [options]
 */
export function importWork(
  rows,
  layout,
  courses,
  { now = today(), order = dateOrder(rows, layout, now), types = {}, classes = {} } = {},
) {
  const courseNames = new Map(Object.keys(courses).map((course) => [nameKey(course), course]));
  const problems = [];
  /** @type {import("./types.js").Work[]} */
  const work = [];
  const unknownTypes = new Set();
  const unknownClasses = new Set();
  const unanswered = new Set(); // types no title explains, and nobody chose yet
  const seen = new Set();
  /** @type {string[]} */
  const ranges = []; // work on more than one day, which counts on the first

  for (const { row, cells } of dataRows(rows, layout)) {
    const cell = (/** @type {string} */ field) => cells[layout.columns[field]] ?? "";
    const title = cell("title").slice(0, MOST_LETTERS);
    const className = courseIn(cells, layout).toLowerCase();
    const known = findClasses(cells, layout, courseNames);
    const answer = Object.hasOwn(classes, className) ? classes[className] : null;
    const chosen = answer === SKIP ? null : answer;
    const picked = chosen === ALL_SECTIONS ? sectionsOf(className, Object.keys(courses)) : chosen ? [chosen] : [];
    const found = known.length > 0 ? known : picked;
    if (className && known.length === 0) unknownClasses.add(className);
    // The type column comes first, then what the person chose for it, and then the title, which
    // often says it too: "Ratios test".
    const typeName = cell("type").toLowerCase();
    const byTitle = findType(title);
    // A blank cell says nothing, so each title that doesn't say it either gets its own answer.
    const typeKey = typeName || UNTYPED + title;
    const choice = Object.hasOwn(types, typeKey) ? types[typeKey] : null;
    const answered = choice === SKIP ? null : (choice ?? byTitle);
    const type = /** @type {import("./types.js").WorkType | null} */ (findType(typeName) ?? answered);
    const exact = cleanDate(cell("date"));
    const loose = looseDate(cell("date"));
    const isLoose = exact !== "" && !numberDate(exact) && !readDate(exact, order, now);
    const dateText = isLoose ? loose.text : exact;
    const date = readDate(dateText, order, now);
    if (title && !findType(typeName) && (typeName || !byTitle)) {
      unknownTypes.add(typeKey);
      if (!choice && !byTitle) unanswered.add(typeKey);
    }

    let problem = "";
    if (!title) problem = "needs a title.";
    else if (found.length === 0) problem = `no class list for "${courseIn(cells, layout)}".`;
    else if (!type) problem = typeName ? `"${cell("type")}" is not a type we know.` : "needs a type.";
    else if (!dateText) problem = "needs a date.";
    else if (order === "unclear" && readDate(dateText, "day", now) !== readDate(dateText, "month", now))
      problem = `"${cell("date")}" ${TWO_DATES}.`;
    else if (!date) problem = `"${cell("date")}" is not a date. Write it like 2027-02-14.`;
    else if (Math.abs(daysBetween(now, date)) > 400) problem = `${date} is more than a year away. Check the year.`;
    else if (isWeekend(date)) problem = `${date} is on a weekend.`;

    const key = (/** @type {string} */ course) => JSON.stringify([title.toLowerCase(), course, type, date]);
    const fresh = found.filter((course) => !seen.has(key(course)));
    if (!problem && fresh.length === 0) problem = "is a repeat of an earlier row.";

    if (problem || !type || !date) {
      problems.push(`Row ${row}: ${problem}`);
      continue;
    }
    if (isLoose && loose.isRange) ranges.push(`${title} (${cell("date")})`);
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
  return {
    work,
    problems,
    ranges,
    unknownTypes: [...unknownTypes],
    unknownClasses: [...unknownClasses],
    unanswered: {
      types: [...unanswered],
      classes: [...unknownClasses].filter((name) => !(Object.hasOwn(classes, name) && classes[name])),
    },
  };
}
