// The rule at the heart of CrunchCast.
//
// A student's load on a day = points due that day + points due the day before.
// If something is due and the load is above the limit, that is a "crunch day".
// Only the calendar day before counts, so Friday never adds to Monday: the
// weekend is time to catch up. A school can also switch the day before off.
//
// A school looks like this:
// {
//   courses:    { "Maths 8A": ["S001", "S002"] },
//   work:       [{ id, title, course, type, date, fixed }],
//   closedDays: ["2027-02-15"],
//   settings:   { limit: 4, points: { quiz: 1, project: 2, test: 3 }, countDayBefore: true, maxEarlier: 3, weekLimit: 4 }
// }

import { addDays } from "./dates.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Settings} Settings */
/** @typedef {import("./types.js").Work} Work */

// maxEarlier is how many school days sooner a suggestion may put a test, because moving it
// sooner takes away time to prepare. weekLimit is how many tests and projects a student may have in
// one week, or 0 for no limit. See weeks.js.
export const DEFAULT_SETTINGS = {
  limit: 4,
  points: { quiz: 1, project: 2, test: 3 },
  countDayBefore: true,
  maxEarlier: 3,
  weekLimit: 4,
};

// "At most two tests a day", which some schools use. Any mix heavier than two tests goes over 6.
export const TWO_TESTS = { limit: 6, points: { quiz: 1, project: 2, test: 3 }, countDayBefore: false };

/** @param {School} school */
export function allStudents(school) {
  return [...new Set(Object.values(school.courses).flat())].sort();
}

// Map of student -> the list of work that student has to do.
/**
 * @param {School} school
 * @returns {Map<string, Work[]>}
 */
export function workByStudent(school) {
  /** @type {Map<string, Work[]>} */
  const result = new Map(allStudents(school).map((student) => [student, []]));
  for (const item of school.work) {
    for (const student of school.courses[item.course] ?? []) {
      result.get(student)?.push(item);
    }
  }
  return result;
}

// The rule itself. Both numbers are points: due that day, and due the day before.
// Returns how many points above the limit the day is, or 0 if it is fine.
/**
 * @param {number} due
 * @param {number} dueDayBefore
 * @param {Settings} settings
 * @returns {number}
 */
export function pointsAbove(due, dueDayBefore, settings) {
  if (due === 0) return 0;
  return Math.max(0, due + (settings.countDayBefore ? dueDayBefore : 0) - settings.limit);
}

/**
 * @param {number} due
 * @param {number} dueDayBefore
 * @param {Settings} settings
 */
export function isCrunch(due, dueDayBefore, settings) {
  return pointsAbove(due, dueDayBefore, settings) > 0;
}

// Map of date -> points due, for one student's work.
/**
 * @param {Pick<Work, "date" | "type">[]} studentWork
 * @param {Settings} settings
 * @returns {Map<string, number>}
 */
export function pointsByDate(studentWork, settings) {
  const points = new Map();
  for (const item of studentWork) {
    points.set(item.date, (points.get(item.date) ?? 0) + settings.points[item.type]);
  }
  return points;
}

// One student's crunch days: [{ date, load, work }].
/**
 * @template {Pick<Work, "date" | "type">} Item
 * @param {Item[]} studentWork
 * @param {Settings} settings
 * @returns {{ date: string, load: number, work: Item[] }[]}
 */
export function crunchDays(studentWork, settings) {
  const points = pointsByDate(studentWork, settings);
  /** @type {{ date: string, load: number, work: Item[] }[]} */
  const result = [];
  for (const [date, due] of points) {
    const dayBefore = addDays(date, -1);
    const dueDayBefore = points.get(dayBefore) ?? 0;
    if (!isCrunch(due, dueDayBefore, settings)) continue;
    const counts = (/** @type {Item} */ item) =>
      item.date === date || (settings.countDayBefore && item.date === dayBefore);
    result.push({ date, load: due + (settings.countDayBefore ? dueDayBefore : 0), work: studentWork.filter(counts) });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

// A section or period that came from its own column, as in "Biology (6)". See courseIn in importer.js.
const PERIOD = / \((\w{1,2}|[^()]*\d[^()]*)\)$/;

// "Algebra P1", "Algebra Per. 2" and "Algebra Period 3" are three periods of one course.
const NAMED_PERIOD = /[\s-]+(?:p|per|pd|period|block|sec|section|hour)[.\s]*\d{1,2}$/i;

// "Biology - Lee" and "Biology - Mr. Ortiz" are one course with two teachers, but "English - Honors" is a
// course of its own.
const TEACHER = /^(.*\S)\s+[-–—]\s+((?:(?:mr|mrs|ms|mx|dr)\.?\s+)?\p{Lu}[\p{L}'’.-]+(?:\s\p{Lu}[\p{L}'’.-]+)?)$/iu;
const LEVEL =
  /\b(honou?rs|ap|ib|cp|hl|sl|regular|advanced|accelerated|academic|standard|support|college|core|extended|foundation|higher|intensive|lab|seminar)\b/i;

// "Math 7A" and "Math-7B" are both the subject "Math". Only an ending that looks like a
// section counts, one with a number or a single letter, so "AP Biology" stays whole.
/** @param {string} course */
export function subjectOf(course) {
  if (PERIOD.test(course)) return course.replace(PERIOD, "");
  if (NAMED_PERIOD.test(course)) return course.replace(NAMED_PERIOD, "");
  return course.replace(/[\s-]+([a-z]?\d+[a-z]?|[a-z])$/i, "");
}

// The course without its section, for classes that could sit the very same test: "Math 7A"
// and "Math 7B" are both "Math 7". A number on its own means another course or grade, so
// "Algebra 1" and "Algebra 2" stay apart, and so do "English 7" and "English 8". The same goes for
// "Spanish I" and "Spanish V", and for "AP Physics B" and "AP Physics C".
/** @param {string} course */
export function withoutSection(course) {
  const named = course.match(TEACHER);
  if (named && !LEVEL.test(named[2])) return withoutSection(named[1]);
  if (PERIOD.test(course)) return course.replace(PERIOD, "");
  if (NAMED_PERIOD.test(course)) return course.replace(NAMED_PERIOD, "");
  return (
    course.match(/^(.*\d)[\s-]?[a-z]$/i)?.[1] ??
    course.match(/^(.*\d)-\d+$/)?.[1] ??
    course.match(/^(?!AP )(.*\S)[\s-]+[a-hj-uwyz]$/i)?.[1] ??
    course
  );
}

// The same test for several classes on one day is one group, and moves together.
// Two classes that share a student can't be sitting the same test, so a "Unit 3 test"
// in each of them is two different tests. If any class in a group is fixed, all of it stays.
/**
 * @param {Work[]} work
 * @param {Record<string, string[]>} courses
 * @returns {Work[][]}
 */
export function groupWork(work, courses) {
  /** @type {{ key: string, items: Work[], students: Set<string> }[]} */
  const groups = [];
  for (const item of work) {
    const key = JSON.stringify([item.title, item.type, item.date, withoutSection(item.course)]);
    const students = courses[item.course] ?? [];
    const group = groups.find((other) => other.key === key && !students.some((student) => other.students.has(student)));
    if (group) {
      group.items.push(item);
      students.forEach((student) => group.students.add(student));
    } else groups.push({ key, items: [item], students: new Set(students) });
  }
  return groups.map((group) => group.items);
}

// The whole school at once. A school object is never changed, only replaced, so the answer
// can be kept and given again.
const reports = new WeakMap();
/**
 * @param {School} school
 * @returns {{ studentsByDay: Map<string, string[]>, daysByStudent: Map<string, { date: string, load: number, work: Work[] }[]>, total: number }}
 */
export function crunchReport(school) {
  if (!reports.has(school)) reports.set(school, countEverything(school));
  return reports.get(school);
}

/** @param {School} school */
function countEverything(school) {
  const studentsByDay = new Map(); // date -> students in a crunch that day
  const daysByStudent = new Map(); // student -> their crunch days (only if they have any)
  let total = 0;

  for (const [student, work] of workByStudent(school)) {
    const days = crunchDays(work, school.settings);
    if (days.length === 0) continue;
    daysByStudent.set(student, days);
    total += days.length;
    for (const { date } of days) {
      if (!studentsByDay.has(date)) studentsByDay.set(date, []);
      studentsByDay.get(date).push(student);
    }
  }
  return { studentsByDay, daysByStudent, total };
}

// ["Math 7A", "Math 7B"] becomes "Math 7A, 7B"
/** @param {{ course: string }[]} items */
export function classNames(items) {
  let subject = "";
  return items
    .map(({ course }) => {
      const repeated = subjectOf(course) === subject && course !== subject;
      subject = subjectOf(course);
      return repeated ? course.slice(subject.length + 1) : course;
    })
    .join(", ");
}

// ---- Work for the whole school ----

export const EVERYONE = "Everyone";

// Adds a class that holds every student, if any work is for the whole school. One class counts
// that work once for each student, however many classes they take.
/**
 * @param {Record<string, string[]>} courses
 * @param {Work[]} work
 * @returns {Record<string, string[]>}
 */
export function withEveryone(courses, work) {
  const others = Object.entries(courses).filter(([name]) => name !== EVERYONE);
  const everyone = [EVERYONE, [...new Set(others.flatMap(([, students]) => students))]];
  return Object.fromEntries(work.some((item) => item.course === EVERYONE) ? [...others, everyone] : others);
}
