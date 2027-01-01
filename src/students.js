// The list behind the Students tab.

import { crunchReport, EVERYONE } from "./load.js";

/** @typedef {{ student: string, classes: string[], overloaded: number }} Entry */

// [{ student, classes: ["Art 7", "Math 7A"], overloaded: 2 }], where overloaded
// counts crunch days across every loaded date, not just one month.
export function listStudents(/** @type {import("./types.js").School} */ school) {
  const { daysByStudent } = crunchReport(school);
  const classes = new Map();
  for (const [course, students] of Object.entries(school.courses)) {
    for (const student of students) {
      if (!classes.has(student)) classes.set(student, []);
      if (course !== EVERYONE) classes.get(student).push(course); // that one only holds work for the whole school
    }
  }
  return [...classes].map(([student, courses]) => ({
    student,
    classes: courses.sort((/** @type {string} */ a, /** @type {string} */ b) => a.localeCompare(b)),
    overloaded: daysByStudent.get(student)?.length ?? 0,
  }));
}

// Keeps students whose code or any class contains the search text.
export function searchStudents(/** @type {Entry[]} */ list, /** @type {string} */ query) {
  const text = query.trim().toLowerCase();
  return list.filter(({ student, classes }) => [student, ...classes].some((name) => name.toLowerCase().includes(text)));
}

/** @type {Record<string, (entry: Entry) => number>} */
const VALUES = {
  classes: (entry) => entry.classes.length,
  overloaded: (entry) => entry.overloaded,
};

// Sorts by "student", "classes" or "overloaded". Ties are always in student order.
/**
 * @param {Entry[]} list
 * @param {{ by: string, descending: boolean }} order
 */
export function sortStudents(list, { by, descending }) {
  const byCode = (/** @type {Entry} */ a, /** @type {Entry} */ b) =>
    a.student.localeCompare(b.student, undefined, { numeric: true }); // S2 before S10
  const direction = descending ? -1 : 1;
  return [...list].sort((a, b) =>
    by === "student" ? direction * byCode(a, b) : direction * (VALUES[by](a) - VALUES[by](b)) || byCode(a, b),
  );
}
