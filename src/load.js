// The rule at the heart of CrunchCast.
//
// A student's load on a day = points due that day + points due the day before.
// If something is due and the load is above the limit, that is a "crunch day".
//
// A school looks like this:
// {
//   courses:    { "Maths 8A": ["S001", "S002"] },
//   work:       [{ id, title, course, type, date, fixed }],
//   closedDays: ["2027-02-15"],
//   settings:   { limit: 4, points: { quiz: 1, project: 2, test: 3 } }
// }

import { addDays } from "./dates.js";

export const DEFAULT_SETTINGS = { limit: 4, points: { quiz: 1, project: 2, test: 3 } };

export function allStudents(school) {
  return [...new Set(Object.values(school.courses).flat())].sort();
}

// Map of student -> the list of work that student has to do.
export function workByStudent(school) {
  const result = new Map(allStudents(school).map((student) => [student, []]));
  for (const item of school.work) {
    for (const student of school.courses[item.course] ?? []) {
      result.get(student).push(item);
    }
  }
  return result;
}

// One student's crunch days: [{ date, load, work }].
export function crunchDays(studentWork, settings) {
  const pointsOn = new Map();
  for (const item of studentWork) {
    pointsOn.set(item.date, (pointsOn.get(item.date) ?? 0) + settings.points[item.type]);
  }

  const result = [];
  for (const [date, points] of pointsOn) {
    const dayBefore = addDays(date, -1);
    const load = points + (pointsOn.get(dayBefore) ?? 0);
    if (load > settings.limit) {
      const work = studentWork.filter((item) => item.date === date || item.date === dayBefore);
      result.push({ date, load, work });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

// The whole school at once.
export function crunchReport(school) {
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
