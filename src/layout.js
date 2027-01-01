// Works out how to read a pasted table: which column is which, and where the headings are.
//
// A "layout" says how to read a table:
//   { headerRow: 0, columns: { student: 0, course: 1 } }
// Rows and columns count from 0. headerRow is -1 if there are no headings.
// With wide: true, classes fill the course column and every column after it, or only
// the ones listed in classColumns.
// With a section or period column, "Math 8" and "A" are read as the class "Math 8 A".
// That suits lists with one row per student. guessLayout makes a layout, and
// the person can correct it on screen.

import { findCourses, nameKey, sectionsOf } from "./class-names.js";
import { today } from "./dates.js";
import { cleanDate, numberDate, readDate } from "./read-dates.js";
import { readMeets } from "./timetable.js";

/** How to read a table, as explained above.
 * @typedef {{ headerRow: number, columns: Record<string, number>, section?: number, meets?: number, fill?: boolean, wide?: boolean, classColumns?: number[], lastName?: number }} Layout */
/** What a table needs: each field with the headings we recognise.
 * @typedef {Record<string, string[]>} Fields */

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
  const nameAt = (/** @type {RegExp} */ words) => cells.findIndex((cell) => words.test(cell));
  const first = nameAt(/^(student )?(first|given)( name)?$/);
  const last = nameAt(/^(student )?(last( name)?|surname|family name)$/);
  // Two students can share a last name, so both parts are used, unless there is a code.
  const names = columns.student === -1 && first !== -1 && last !== -1 ? { lastName: last } : {};
  if (names.lastName !== undefined) columns.student = first;
  if ("student" in fields && columns.course === -1 && classColumns.length > 1)
    return { headerRow, ...names, wide: true, classColumns, columns: { ...columns, course: classColumns[0] } };
  const section = cells.findIndex((cell, index) => SECTION_HEADING.test(cell) && index !== columns.course);
  return section === -1 || columns.course === -1
    ? { headerRow, ...names, columns }
    : { headerRow, ...names, section, columns };
}

export const cellAt = (/** @type {string[]} */ cells, /** @type {number | undefined} */ column) =>
  (column === undefined ? "" : cells[column]) ?? "";

// A code, or a first and last name from two columns.
export const studentIn = (/** @type {string[]} */ cells, /** @type {Layout} */ { columns, lastName }) =>
  [cellAt(cells, columns.student), cellAt(cells, lastName)].filter(Boolean).join(" ");

// "Math 8" in section "A" is "Math 8 A", and "Biology" in period 6 is "Biology (6)", because
// "Biology 6" could be another grade. Some lists repeat the section in the name already.
export function courseIn(/** @type {string[]} */ cells, /** @type {Layout} */ layout) {
  const course = cells[layout.columns.course] ?? "";
  const extra = cellAt(cells, layout.section);
  return !course || !extra || nameKey(course).endsWith(nameKey(extra)) ? course : sectionIn(cells, layout);
}

// Always with the section, for a course that has several. Then "Algebra 2" in period 2 is one of
// them, and the 2 in its name is the grade.
export function sectionIn(/** @type {string[]} */ cells, /** @type {Layout} */ { columns, section }) {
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
export function dataRows(/** @type {string[][]} */ rows, /** @type {Layout} */ layout) {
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

export function findType(/** @type {string} */ text) {
  /** @type {{ type: import("./types.js").WorkType | null, at: number }} */
  let found = { type: null, at: -1 };
  for (const [type, words] of TYPE_WORDS) {
    for (const { index } of text.toLowerCase().matchAll(words)) if (index > found.at) found = { type, at: index };
  }
  return found.type;
}
