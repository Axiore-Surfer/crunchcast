// The weekly limit: how many tests and projects one student may have from Monday to Friday.
// Quizzes don't count. It is separate from the daily rule, and a limit of 0 switches it off.
// Overloaded days are what a plan brings down. The weekly limit is a line it may not cross.

import { addDays, daysBetween, monthOf } from "./dates.js";
import { workByStudent } from "./load.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

const isMajor = (/** @type {{ type: string }} */ item) => item.type !== "quiz";
const A_MONDAY = "2027-02-01";

// The Monday of a date's week.
export const weekOf = (/** @type {string} */ date) => addDays(date, -(((daysBetween(A_MONDAY, date) % 7) + 7) % 7));

// One list of work as Map of Monday -> how many tests and projects.
export function countWeeks(/** @type {{ date: string, type: string }[]} */ work) {
  const weeks = new Map();
  for (const item of work.filter(isMajor)) weeks.set(weekOf(item.date), (weeks.get(weekOf(item.date)) ?? 0) + 1);
  return weeks;
}

/** @type {WeakMap<School, Map<string, Map<string, number>>>} */
const counted = new WeakMap(); // a school object never changes, so its answer can be kept
function weeksByStudent(/** @type {School} */ school) {
  const known = counted.get(school);
  if (known) return known;
  const weeks = new Map([...workByStudent(school)].map(([student, work]) => [student, countWeeks(work)]));
  counted.set(school, weeks);
  return weeks;
}

// How many students have at least one week over the limit in this month.
/**
 * @param {School} school
 * @param {string} month
 * @returns {number}
 */
export function studentsOverWeek(school, month) {
  const { weekLimit } = school.settings;
  if (!weekLimit) return 0;
  const touches = (/** @type {string} */ monday) => [monday, addDays(monday, 4)].some((day) => monthOf(day) === month);
  return [...weeksByStudent(school).values()].filter((weeks) =>
    [...weeks].some(([monday, count]) => count > weekLimit && touches(monday)),
  ).length;
}

// What a step does to weeks: how many more students go over the weekly limit than come back under
// it. Above zero means the step makes weeks worse.
/**
 * @param {School} school
 * @param {Step} step
 * @returns {number}
 */
export function weekChange(school, step) {
  const { weekLimit } = school.settings;
  if (!weekLimit || step.every(({ from, to }) => weekOf(from) === weekOf(to))) return 0;
  const shifts = new Map(); // student -> (Monday -> tests gained or lost)
  for (const { ids, from, to } of step) {
    for (const item of school.work) {
      if (!ids.includes(item.id) || !isMajor(item)) continue;
      for (const student of school.courses[item.course] ?? []) {
        const shift = shifts.get(student) ?? new Map();
        shifts.set(student, shift);
        shift.set(weekOf(from), (shift.get(weekOf(from)) ?? 0) - 1);
        shift.set(weekOf(to), (shift.get(weekOf(to)) ?? 0) + 1);
      }
    }
  }
  const everyone = weeksByStudent(school);
  let change = 0;
  for (const [student, shift] of shifts) {
    for (const [monday, added] of shift) {
      const before = everyone.get(student)?.get(monday) ?? 0;
      change += Number(before + added > weekLimit) - Number(before > weekLimit);
    }
  }
  return change;
}

// How many students new work would put over the weekly limit.
/**
 * @param {School} school
 * @param {import("./types.js").Work[]} items
 * @returns {number}
 */
export function newlyOverWeek(school, items) {
  const { weekLimit } = school.settings;
  if (!weekLimit || !isMajor(items[0])) return 0;
  const monday = weekOf(items[0].date);
  const students = new Set(items.flatMap((item) => school.courses[item.course] ?? []));
  return [...students].filter((student) => (weeksByStudent(school).get(student)?.get(monday) ?? 0) === weekLimit)
    .length;
}
