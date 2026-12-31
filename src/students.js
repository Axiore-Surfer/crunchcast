// The list behind the Students tab.

import { crunchReport } from "./load.js";

// [{ student, classes: ["Art 7", "Math 7A"], overloaded: 2 }], where overloaded
// counts crunch days across every loaded date, not just one month.
export function listStudents(school) {
  const { daysByStudent } = crunchReport(school);
  const classes = new Map();
  for (const [course, students] of Object.entries(school.courses)) {
    for (const student of students) {
      if (!classes.has(student)) classes.set(student, []);
      classes.get(student).push(course);
    }
  }
  return [...classes].map(([student, courses]) => ({
    student,
    classes: courses.sort((a, b) => a.localeCompare(b)),
    overloaded: daysByStudent.get(student)?.length ?? 0,
  }));
}

// Keeps students whose code or any class contains the search text.
export function searchStudents(list, query) {
  const text = query.trim().toLowerCase();
  return list.filter(({ student, classes }) => [student, ...classes].some((name) => name.toLowerCase().includes(text)));
}

const VALUES = {
  classes: (entry) => entry.classes.length,
  overloaded: (entry) => entry.overloaded,
};

// Sorts by "student", "classes" or "overloaded". Ties are always in student order.
export function sortStudents(list, { by, descending }) {
  const byCode = (a, b) => a.student.localeCompare(b.student, undefined, { numeric: true }); // S2 before S10
  const direction = descending ? -1 : 1;
  return [...list].sort((a, b) => (by === "student"
    ? direction * byCode(a, b)
    : direction * (VALUES[by](a) - VALUES[by](b)) || byCode(a, b)));
}
