// Turns a school's two tables into CrunchCast data.
// Rows that can't be used are skipped, and each one gets a plain explanation.
//
// A "layout" says how to read a table:
//   { headerRow: 0, columns: { student: 0, course: 1 } }
// Rows and columns count from 0. headerRow is -1 if there are no headings.
// With wide: true, classes fill the course column and every column after it, or only
// the ones listed in classColumns.
// With a section or period column, "Math 8" and "A" are read as the class "Math 8 A".
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { EVERYONE, subjectOf, withEveryone } from "./load.js";
import { looseDate, cleanDate, numberDate, readDate } from "./read-dates.js";
import { toCsv } from "./csv.js";
import { readMeets } from "./timetable.js";
import { formatDate, daysBetween, isWeekend, today } from "./dates.js";

/** How to read a table, as explained above.
 * @typedef {{ headerRow: number, columns: Record<string, number>, section?: number, meets?: number, fill?: boolean, wide?: boolean, classColumns?: number[], lastName?: number }} Layout */
/** What a table needs: each field with the headings we recognise.
 * @typedef {Record<string, string[]>} Fields */
/** @typedef {Map<string, string>} CourseNames how a class is written -> its name */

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
    "classes",
    "courses",
    "schedule",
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
// "Section", "Pd", "Class Period(s)", "Sec. Number" and other ways to say which group of a course it is.
const SECTION_HEADING =
  /^((class|course|student|meeting) )?(section|sect?|period|per|p[dr]|prd|block|blk|hour|hr|mod|group|slot)s?( (number|num|no|id|code|name))?$/;
// Columns that say on which days a class meets.
const MEETS_HEADING =
  /^((class|meeting|lesson) )?(meets|days?|days met|meeting pattern|pattern|rotation|cycle|cycle days?|a b( days?)?)( on)?$/;
export const ROWS_TO_SEARCH = 5; // headings can sit under a title such as "Spring 2027"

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
// Columns that describe a student, so they never hold a class.
const ABOUT_STUDENTS =
  /^(name|.*\bname|surname|.*e-?mail|grade( level)?|year|age|gender|sex|birth.*|dob|homeroom|advisor|advisory|counsell?or|teacher|phone|notes?|status|house|form|tutor.*|parent.*|id|.*\b(id|number|code))$/;

// "Section_Number", "Sec #" and "Student Last Name" are ways to write "section" and "last name".
function headingKey(/** @type {string} */ cell) {
  return cell
    .toLowerCase()
    .replace(/\(s\)/g, "s")
    .replace(/[_#.:/?]+/g, " ")
    .replace(/^\s*(what|which) (is|are) your /, "") // a question in a form
    .replace(/^\s*(what|which) (classes|courses|subjects) (do|are) you .*$/, "classes")
    .replace(/^\s*your /, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Headings we don't know still give themselves away: they are a common heading word,
// or they sit above student codes or dates but have no number in them.
function looksLikeHeadings(/** @type {string[][]} */ [first = [], ...others], /** @type {Fields} */ fields) {
  if (first.some((cell) => OTHER_HEADINGS.includes(headingKey(cell)))) return true;
  const column = Object.keys(fields).findIndex((field) => field === "student" || field === "date");
  const below = others.map((row) => row[column]).filter(Boolean);
  return (
    Boolean(first[column]) && !/\d/.test(first[column]) && below.length > 1 && below.every((cell) => /\d/.test(cell))
  );
}

// Finds the known headings in one row. A column that isn't there is -1.
// "Period 1, Period 2" means one row per student, with a class under each period.
/**
 * @param {number} headerRow
 * @param {string[]} row
 * @param {Fields} fields
 * @returns {Layout}
 */
export function readHeadings(headerRow, row, fields) {
  const cells = row.map(headingKey);
  const columns = Object.fromEntries(
    Object.entries(fields).map(([field, names]) => [
      field,
      cells.indexOf(names.find((name) => cells.includes(name)) ?? "no such heading"),
    ]),
  );
  const classColumns = [...cells.keys()].filter((index) =>
    /^(p|per|period|block|hour|class|course) ?\d+$/.test(cells[index]),
  );
  if ("student" in fields && columns.course === -1 && classColumns.length > 1) {
    return { headerRow, wide: true, classColumns, columns: { ...columns, course: classColumns[0] } };
  }
  const nameAt = (/** @type {RegExp} */ words) => cells.findIndex((cell) => words.test(cell));
  const first = nameAt(/^(student )?(first|given)( name)?$/);
  const last = nameAt(/^(student )?(last( name)?|surname|family name)$/);
  // Two students can share a last name, so both parts are used, unless there is a code.
  const names = columns.student === -1 && first !== -1 && last !== -1 ? { lastName: last } : {};
  if (names.lastName !== undefined) columns.student = first;
  const section = cells.findIndex((cell, index) => SECTION_HEADING.test(cell) && index !== columns.course);
  return section === -1 || columns.course === -1
    ? { headerRow, ...names, columns }
    : { headerRow, ...names, section, columns };
}

const cellAt = (/** @type {string[]} */ cells, /** @type {number | undefined} */ column) =>
  (column === undefined ? "" : cells[column]) ?? "";

// A code, or a first and last name from two columns.
const studentIn = (/** @type {string[]} */ cells, /** @type {Layout} */ { columns, lastName }) =>
  [cellAt(cells, columns.student), cellAt(cells, lastName)].filter(Boolean).join(" ");

// "Math 8" in section "A" is "Math 8 A", and "Biology" in period 6 is "Biology (6)", because
// "Biology 6" could be another grade. Some lists repeat the section in the name already.
function courseIn(/** @type {string[]} */ cells, /** @type {Layout} */ layout) {
  const course = cells[layout.columns.course] ?? "";
  const extra = cellAt(cells, layout.section);
  return !course || !extra || nameKey(course).endsWith(nameKey(extra)) ? course : sectionIn(cells, layout);
}

// Always with the section, for a course that has several. Then "Algebra 2" in period 2 is one of
// them, and the 2 in its name is the grade.
function sectionIn(/** @type {string[]} */ cells, /** @type {Layout} */ { columns, section }) {
  const course = cells[columns.course] ?? "";
  const extra = cellAt(cells, section);
  if (!extra) return course;
  return /^[a-z]$/i.test(extra) ? `${course} ${extra}` : `${course} (${extra})`;
}

// Looks for known headings. Without any headings, it assumes the columns are in our order.
// A column it can't work out is -1, and the person chooses it on screen.
export function guessLayout(/** @type {string[][]} */ rows, /** @type {Fields} */ fields) {
  const options = rows.slice(0, ROWS_TO_SEARCH).map((row, index) => readHeadings(index, row, fields));
  const known = (/** @type {Layout} */ { columns }) =>
    Object.values(columns).filter((position) => position !== -1).length;
  // Below the first row, one matching word could be a coincidence, so ask for two.
  const found = options.find((option) => known(option) >= (option.headerRow === 0 ? 1 : 2));
  if (found && !("student" in fields)) return found;
  if (found) return withDetails(rows, found.columns.course === -1 ? withSubjects(rows, found) : found);
  if (looksLikeHeadings(rows, fields)) return options[0];
  return { headerRow: -1, columns: columnsInOrder(rows, fields) };
}

// Was a heading read as a student? Nobody else has anything from the first row, though the others
// share their classes.
export function mayBeHeadings(/** @type {string[][]} */ rows, /** @type {Layout} */ { headerRow, columns }) {
  if (headerRow !== -1 || rows.length < 4) return false;
  const classesIn = (/** @type {string[]} */ row) => row.filter((cell, index) => cell && index !== columns.student);
  const counts = new Map();
  for (const cell of rows.slice(1).flatMap(classesIn)) counts.set(cell, (counts.get(cell) ?? 0) + 1);
  const isShared = [...counts.values()].filter((count) => count > 1).length > counts.size / 2;
  return isShared && !classesIn(rows[0]).some((cell) => counts.has(cell));
}

// Gives a table headings we know in place of its own. Classes that come up in more than one
// column mean one row for each student, with a class under each period.
export function withKnownHeadings(/** @type {string[][]} */ [first, ...rows]) {
  const cellsIn = (/** @type {number} */ column) => new Set(rows.map((row) => row[column]).filter(Boolean));
  const isWide = first.length > 2 && [...cellsIn(2)].some((cell) => cellsIn(1).has(cell));
  const headings = first.map((cell, index) =>
    index === 0 ? "Student" : isWide ? `Period ${index}` : index === 1 ? "Class" : cell,
  );
  return [headings, ...rows];
}

// The columns of a table of tests. Headings alone aren't enough, because "Class, Test, Date" and
// "Subject, What, Due" mean the same. So it looks at what is in the columns too: dates are dates,
// the school's own classes are classes, and the title is the text that is left.
/**
 * @param {string[][]} rows
 * @param {string[]} courses the classes this school has
 * @param {string} [now]
 * @returns {Layout}
 */
export function guessWorkLayout(rows, courses, now = today()) {
  const names = new Map(courses.map((course) => [nameKey(course), course]));
  /** @type {Record<string, (cell: string) => boolean>} */
  const looksLike = {
    date: (cell) => Boolean(numberDate(cleanDate(cell)) ?? readDate(cleanDate(cell), "month", now)),
    course: (cell) =>
      findCourses(cell.toLowerCase(), names).length > 0 || (cell.length > 2 && sectionsOf(cell, courses).length > 0),
    type: (cell) => /^[a-z]+( [a-z]+)?$/i.test(cell) && findType(cell) !== null,
  };
  const guess = guessLayout(rows, WORK_FIELDS);
  // Without headings we know, the first row is a heading if it has no date and the others do.
  const hasDate = (/** @type {string[]} */ row = []) => row.some((cell) => cell !== "" && looksLike.date(cell));
  const headerRow = guess.headerRow !== -1 ? guess.headerRow : hasDate(rows[1]) && !hasDate(rows[0]) ? 0 : -1;
  const below = rows.slice(headerRow + 1).filter((row) => row.some(Boolean));
  const width = Math.max(0, ...below.map((row) => row.length));
  const everything = Array.from({ length: width }, (_, index) => index);
  const cellsIn = (/** @type {number} */ column) => below.map((row) => row[column] ?? "").filter(Boolean);
  const share = (/** @type {number} */ column, /** @type {(cell: string) => boolean} */ matches) =>
    cellsIn(column).filter(matches).length / Math.max(1, cellsIn(column).length);

  const lettersIn = (/** @type {number} */ column) => cellsIn(column).join("").length;

  const known = guess.headerRow === -1 ? {} : guess.columns;
  const columns = /** @type {Record<string, number>} */ ({
    title: -1,
    course: -1,
    type: -1,
    date: -1,
    fixed: -1,
    ...known,
  });
  for (const field of ["date", "course", "type"]) {
    const isLike = looksLike[field];
    if (columns[field] !== -1 && (field === "type" || share(columns[field], isLike) > 0.2)) continue;
    const taken = Object.values(columns);
    const [best] = everything
      .filter((column) => !taken.includes(column) || (field === "course" && column === columns.title))
      .sort((a, b) => share(b, isLike) - share(a, isLike) || lettersIn(a) - lettersIn(b)); // "test", not "Ratios test"
    if (best === undefined || share(best, isLike) <= 0.5) continue;
    if (best === columns.title) columns.title = -1; // "Name" can sit above the classes
    columns[field] = best;
  }
  if (columns.title === -1) {
    const isFree = (/** @type {number} */ column) =>
      !Object.values(columns).includes(column) && column !== guess.section;
    const variety = (/** @type {number} */ column) =>
      new Set(cellsIn(column).filter((cell) => /[a-z]/i.test(cell))).size;
    const [best] = everything.filter(isFree).sort((a, b) => variety(b) - variety(a));
    if (best !== undefined && variety(best) > 0) columns.title = best;
    // "Class, Test, Date": what looked like a type is the only name these tests have.
    else if (known.title === undefined || known.title === -1) {
      columns.title = columns.type;
      columns.type = -1;
    }
  }
  return { ...guess, headerRow, columns };
}

const MANY_BLANKS = 0.2;

// Two more things a class list can show: a column with the days a class meets, and merged cells.
function withDetails(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  const below = dataRows(rows, layout).map(({ cells }) => cells);
  const meets = rows[layout.headerRow].findIndex(
    (heading, column) =>
      MEETS_HEADING.test(headingKey(heading)) &&
      below.some((cells) => cells[column]) &&
      below.every((cells) => readMeets(cells[column] ?? "") !== null),
  );
  const blanks = countBlanks(rows, layout);
  const fill = blanks > 1 && blanks > below.length * MANY_BLANKS; // one on its own is a mistake
  return { ...layout, ...(meets !== -1 && !layout.wide && { meets }), ...(fill && { fill }) };
}

// The columns that could hold classes: everything with a heading that isn't about the student.
export function possibleClasses(/** @type {string[]} */ headings, /** @type {number} */ student) {
  return [...headings.keys()].filter(
    (index) => index !== student && headings[index] && !ABOUT_STUDENTS.test(headingKey(headings[index])),
  );
}

// "Student, Math, Science" with the classes in the cells is one row per student too. Different
// students share a class, so a column where nothing ever repeats is something else.
function withSubjects(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  const below = rows.slice(layout.headerRow + 1);
  const classColumns = possibleClasses(rows[layout.headerRow], layout.columns.student).filter((index) => {
    const cells = below.map((row) => row[index]).filter(Boolean);
    return (
      cells.length > 0 &&
      cells.every((cell) => /[a-z]/i.test(cell)) &&
      (cells.length < 4 || new Set(cells).size < cells.length)
    );
  });
  if (classColumns.length < 2) return layout;
  return { ...layout, wide: true, classColumns, columns: { ...layout.columns, course: classColumns[0] } };
}

export function columnsInOrder(/** @type {string[][]} */ rows, /** @type {Fields} */ fields) {
  const width = rows[0]?.length ?? 0;
  return Object.fromEntries(Object.keys(fields).map((field, index) => [field, index < width ? index : -1]));
}

// Gives each usable row as { row, cells }, where row is its number in the spreadsheet. With
// layout.fill, an empty student, class or date means "the same as above", the way it looks when
// cells were merged.
function dataRows(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  const used = rows
    .map((cells, index) => ({ row: index + 1, cells }))
    .slice(layout.headerRow + 1)
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
  if (!layout.fill) return used;
  /** @type {string[]} */
  let above = [];
  return used.map(({ row, cells }) => {
    const filled = [...cells];
    for (const column of repeatingColumns(layout)) filled[column] ||= above[column] ?? "";
    above = filled;
    return { row, cells: filled };
  });
}

// The columns that merged cells can leave empty: who, which class and when, but never the title.
const repeatingColumns = (/** @type {Layout} */ { columns, lastName = -1 }) =>
  [columns.student ?? -1, lastName, columns.course, columns.date ?? -1].filter((column) => column !== -1);

// How many rows have an empty cell that the row above could fill.
export function countBlanks(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  if (layout.wide) return 0;
  const [first, ...others] = dataRows(rows, { ...layout, fill: false });
  const columns = repeatingColumns(layout).filter((column) => first?.cells[column]);
  const isUseful = (/** @type {string[]} */ cells) =>
    layout.columns.title === undefined ? columns.some((column) => cells[column]) : cells[layout.columns.title];
  return others.filter(({ cells }) => isUseful(cells) && columns.some((column) => !cells[column])).length;
}

// The heading of a column nobody reads that may still matter: it splits a course into groups of
// students, and the same student has different ones. That is what a period does, whatever it is
// called. Returns the column, or -1.
export function findSpareSection(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
  if (layout.wide || layout.section !== undefined || layout.headerRow === -1) return -1;
  const taken = [layout.columns.student, layout.columns.course, layout.lastName, layout.meets];
  const below = dataRows(rows, layout).map(({ cells }) => cells);
  return rows[layout.headerRow].findIndex((heading, column) => {
    if (!heading || taken.includes(column)) return false;
    /** @type {Map<string, Set<string>>} */
    const byStudent = new Map();
    /** @type {Map<string, Map<string, number>>} */
    const byCourse = new Map();
    for (const cells of below) {
      const [student, course, value = ""] = [studentIn(cells, layout), cells[layout.columns.course], cells[column]];
      if (!value) return false; // a period is never empty
      byStudent.set(student, (byStudent.get(student) ?? new Set()).add(value));
      const groups = byCourse.get(course) ?? new Map();
      byCourse.set(course, groups.set(value, (groups.get(value) ?? 0) + 1));
    }
    const isShared = (/** @type {Map<string, number>} */ groups) =>
      [...groups.values()].filter((count) => count > 1).length > 1;
    return [...byStudent.values()].some((values) => values.size > 1) && [...byCourse.values()].some(isShared);
  });
}

// "A1, A2, A3" in one cell is three students, but "Smith, John" is one. Codes have numbers in them.
function splitStudents(/** @type {string} */ text) {
  const parts = text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 && parts.every((part) => /\d/.test(part)) ? parts : [text];
}

// Class names are compared like codes, and "U.S. History" is "US History", and period "01" is "1".
export function nameKey(/** @type {string} */ name) {
  return codeKey(name.replace(/(?<!\d)\.|\.(?!\d)/g, "").replace(/(?<![\d.])0+(?=\d)/g, ""));
}

// "S-001" and "s 001" are the same code.
function codeKey(/** @type {string} */ name) {
  return name
    .toLowerCase()
    .replace(/[()]/g, " ") // "Math 7 (1)" and "Math 7 1" are the same class
    .trim()
    .replace(/(?<=\d)[\s-]+(?=\d)/g, "-") // 1-12 and 11-2 are different, so keep that dash
    .replace(/[\s-]+(?!\d)|(?<!\d)[\s-]+/g, "");
}

const NUMERALS = ["i", "ii", "iii", "iv", "v"];
export const withDigits = (/** @type {string} */ name) =>
  nameKey(name.toLowerCase().replace(/(?<=\s)(i{1,3}|iv|v)$/, (numeral) => String(NUMERALS.indexOf(numeral) + 1)));

// Every section of a course: "Math 7" gives "Math 7 - Jones" and "Math 7 - Park", but not "Math 70".
/**
 * @param {string} name
 * @param {string[]} courses
 * @returns {string[]}
 */
export function sectionsOf(name, courses) {
  const key = nameKey(name);
  // "Spanish 2" is "Spanish II" too.
  const same = courses.filter((course) => withDigits(course) === withDigits(name));
  if (same.length === 1 && nameKey(same[0]) !== key) return same;
  return courses.filter((course) => {
    const rest = nameKey(course).slice(key.length);
    return key !== "" && nameKey(course).startsWith(key) && rest !== "" && !(/\d$/.test(key) && /^\d/.test(rest));
  });
}

export const ALL_SECTIONS = "all sections"; // what the person can choose for a name like "Math 7"
export const TWO_DATES = "could be two different dates"; // like 2/3, until somebody says which comes first
export const UNTYPED = "no type: "; // in front of a title with an empty type cell
export const SKIP = "(skip)"; // or for rows they want left out

const MOST_LETTERS = 150; // a longer title wouldn't fit in a link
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

// Finds the classes a cell names: "Math 7A", or "Math 7A, 7B". Returns [] if any is unknown.
export function findCourses(/** @type {string} */ text, /** @type {CourseNames} */ courseNames) {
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
  const known = found.filter((course) => course !== undefined);
  return known.length === found.length ? [...new Set(known)] : []; // one unknown name, and a person should look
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

export function findType(/** @type {string} */ text) {
  /** @type {{ type: import("./types.js").WorkType | null, at: number }} */
  let found = { type: null, at: -1 };
  for (const [type, words] of TYPE_WORDS) {
    for (const { index } of text.toLowerCase().matchAll(words)) if (index > found.at) found = { type, at: index };
  }
  return found.type;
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
    else if (order === "unclear" && ["day", "month"].some((first) => readDate(dateText, first, now)))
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

// Puts new dates, and new class lists if there are any, into a school that is already loaded.
// Everything else stays: other months, no-school days, and questions to teachers. "stamp"
// goes in front of the new ids, so they can't clash with old ones.
// With "updateDates", a test that is loaded already moves to its new date, instead of being
// added a second time. See changedDates.
// Returns { school, added, moved, repeats, dropped }, where dropped counts work whose class is gone.
/**
 * @param {import("./types.js").School} old
 * @param {{ courses: Record<string, string[]>, work: import("./types.js").Work[], closedDays: string[], skipped?: string[], settings?: import("./types.js").Settings, dateOrder?: "day" | "month", meets?: Record<string, number[]>, rotation?: import("./types.js").Rotation | null }} loaded
 * @param {string} stamp
 * @param {{ updateDates?: boolean }} [options]
 */
export function addToSchool(
  old,
  {
    courses,
    work,
    closedDays,
    skipped,
    settings = old.settings,
    meets,
    rotation = old.rotation,
    dateOrder: written = old.dateOrder,
  },
  stamp,
  { updateDates = false } = {},
) {
  const keyOf = (/** @type {import("./types.js").Work} */ item) =>
    JSON.stringify([item.title.toLowerCase(), item.course, item.type, item.date]);
  const kept = old.work.filter((item) => item.course === EVERYONE || Object.hasOwn(courses, item.course));
  const known = new Set(kept.map(keyOf));
  const changed = updateDates ? changedDates(old, work) : new Map();
  const replaced = new Set(changed.values());
  const added = work
    .filter((item) => !known.has(keyOf(item)) && !replaced.has(item))
    .map((item) => ({ ...item, id: `${stamp}-${item.id}` }));
  const updated = kept.map((item) =>
    changed.has(item.id) ? { ...item, date: changed.get(item.id).date, agreed: false } : item,
  );
  const all = [...updated, ...added];
  const school = {
    ...old,
    settings,
    rotation,
    ...(written && { dateOrder: written }),
    ...((old.meets || meets) && { meets: { ...old.meets, ...meets } }),
    courses: withEveryone(courses, all),
    work: all,
    closedDays: [...new Set([...old.closedDays, ...closedDays])],
    skipped,
  };
  const moved = changed.size;
  const repeats = work.length - added.length - moved;
  return { school, added: added.length, moved, repeats, dropped: old.work.length - kept.length };
}

// Tests in a new table that are loaded already, but on another date: a map of the old id to the
// new work. Only clear cases count, where a title is there once before and once now, and not
// locked.
/**
 * @param {import("./types.js").School} old
 * @param {import("./types.js").Work[]} work
 * @returns {Map<string, import("./types.js").Work>}
 */
export function changedDates(old, work) {
  const keyOf = (/** @type {import("./types.js").Work} */ item) =>
    JSON.stringify([item.title.toLowerCase(), item.course, item.type]);
  const byKey = (/** @type {import("./types.js").Work[]} */ list) => {
    const groups = new Map();
    for (const item of list) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
    return groups;
  };
  const before = byKey(old.work);
  const pairs = [...byKey(work)].map(([key, now]) => [before.get(key) ?? [], now]);
  const clear = pairs.filter(
    ([then, now]) => then.length === 1 && now.length === 1 && then[0].date !== now[0].date && !then[0].fixed,
  );
  return new Map(clear.map(([[then], [now]]) => [then.id, now]));
}

export function exportWork(/** @type {import("./types.js").Work[]} */ work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
