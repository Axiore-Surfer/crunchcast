// Teachers sending in the dates they plan. Everybody gets the same link. It holds the class names
// and, for each class and day, how many of its students a quiz, project or test would overload.
// So a teacher sees a clash while choosing a date, before anybody has heard about it.

import { addDays, daysBetween, isWeekend, schoolDays } from "./dates.js";
import { isUnsure } from "./holidays.js";
import { addToSchool } from "./importer.js";
import { EVERYONE } from "./load.js";
import { pointsByStudent, tryDates } from "./suggest.js";
import { meetsOn } from "./timetable.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").WorkType} WorkType */

/** What the link holds. "counts" has a list for each class, with three numbers for each day: the students
 * a quiz, a project and a test would overload, or NO_LESSON.
 * @typedef {{ share: string, classes: string[], days: string[], counts: number[][] }} DateSheet */
/** A test a teacher plans, for one or more of their classes.
 * @typedef {{ title: string, type: WorkType, date: string, courses: string[] }} PlannedTest */

/** @type {WorkType[]} */
const TYPES = ["quiz", "project", "test"];
export const NO_LESSON = -1;
const DAYS_AHEAD = 84; // about a term
const MOST_NUMBERS = 9000; // a school with many classes gets fewer days, so the link stays short enough

/**
 * @param {School} school
 * @param {string} today
 * @returns {DateSheet}
 */
export function makeDateSheet(school, today) {
  const classes = Object.keys(school.courses)
    .filter((course) => course !== EVERYONE)
    .sort();
  const room = Math.floor(MOST_NUMBERS / (TYPES.length * Math.max(1, classes.length)));
  const days = schoolDays(addDays(today, 1), addDays(today, DAYS_AHEAD), school.closedDays)
    .filter((day) => !isUnsure(school, day))
    .slice(0, room);
  const everyone = pointsByStudent(school);
  const counts = classes.map((course) => {
    const byType = TYPES.map((type) =>
      tryDates(school, [{ id: "", title: "", course, type, date: days[0] }], days, everyone),
    );
    return days.flatMap((day, index) =>
      byType.map((options) => (meetsOn(school, course, day) ? options[index].hurt : NO_LESSON)),
    );
  });
  return { share: school.shareId ?? "", classes, days, counts };
}

// What a date would do to each class: [{ course, hurt }], or [] if the sheet doesn't go that far.
/**
 * @param {DateSheet} sheet
 * @param {{ courses: string[], type: WorkType, date: string }} test
 */
export function checkDate({ classes, days, counts }, { courses, type, date }) {
  const day = days.indexOf(date);
  if (day === -1) return [];
  const place = day * TYPES.length + TYPES.indexOf(type);
  return courses.map((course) => ({ course, hurt: counts[classes.indexOf(course)][place] }));
}

// Days that would overload fewer students, best first. It looks a week either side, or a month if
// that week has no day that is fine.
/**
 * @param {DateSheet} sheet
 * @param {{ courses: string[], type: WorkType, date: string }} test
 * @returns {{ date: string, hurt: number }[]}
 */
export function lighterDays(sheet, test) {
  const total = (/** @type {string} */ date) => {
    const effects = checkDate(sheet, { ...test, date }).map(({ hurt }) => hurt);
    return effects.includes(NO_LESSON) ? Infinity : effects.reduce((sum, hurt) => sum + hurt, 0);
  };
  const now = total(test.date);
  const away = (/** @type {string} */ date) => Math.abs(daysBetween(date, test.date));
  const within = (/** @type {number} */ days) =>
    sheet.days
      .filter((date) => away(date) <= days)
      .map((date) => ({ date, hurt: total(date) }))
      .filter(({ hurt }) => hurt < now)
      .sort((a, b) => a.hurt - b.hurt || away(a.date) - away(b.date))
      .slice(0, 3);
  const near = within(7);
  return near.some(({ hurt }) => hurt === 0) ? near : within(31);
}

// Puts what a teacher sent on the calendar: { school, added, moved, left }, or null if it belongs to
// another school. A test that is there already, on another date, moves. "left" counts what can't be
// used: a class that is gone, or a date that has passed.
/**
 * @param {School} school
 * @param {{ id: string, share: string, tests: PlannedTest[] }} message
 * @param {string} today
 */
export function addTeacherDates(school, { id, share, tests }, today) {
  if (!school.shareId || share !== school.shareId) return null;
  const all = tests.flatMap(({ courses, ...test }, index) =>
    courses.map((course) => ({ ...test, course, id: `${index}-${course}` })),
  );
  const work = all.filter(
    ({ course, date }) => Object.hasOwn(school.courses, course) && date > today && !isWeekend(date),
  );
  const { courses, skipped = [] } = school;
  const result = addToSchool(school, { courses, work, closedDays: [], skipped }, id, { updateDates: true });
  return { school: result.school, added: result.added, moved: result.moved, left: all.length - work.length };
}
