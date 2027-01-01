// Teachers sending in the dates they plan. Everybody gets the same link. It holds the class names
// and, for each class and day, how many of its students have room for more work. So a teacher sees a
// clash while choosing a date, before anybody has heard about it.

import { addDays, daysBetween, isWeekend, monthOf, schoolDays, today as realToday } from "./dates.js";
import { isUnsure } from "./holidays.js";
import { addToSchool } from "./importer.js";
import { EVERYONE, isCrunch } from "./load.js";
import { pointsByStudent, tallyOf } from "./suggest.js";
import { meetsOn } from "./timetable.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Settings} Settings */
/** @typedef {import("./types.js").WorkType} WorkType */

/** What the link holds. "days" are the school days in the months that have work, because in any other
 * month every day would look free. "closed" are days off. "counts" has a list for each class and each
 * day: how many of its students are overloaded around that day now, and then how many more would be if 1, 2,
 * 3 and so on more points were due. The list is empty when the class doesn't meet.
 * @typedef {{ share: string, today: string, rule: Pick<Settings, "limit" | "points" | "countDayBefore">, classes: string[],
 *   days: string[], closed: string[], counts: number[][][] }} DateSheet */
/** A test a teacher plans, for one or more of their classes. "number" tells it from the others on the list.
 * @typedef {{ number: number, title: string, type: WorkType, date: string, courses: string[] }} PlannedTest */
/** What a date does to one class: students who would get an overloaded day, and students who have one
 * already and would get even more. "all" means the teacher's own list is too much for everybody in it.
 * @typedef {{ course: string, hurt: number, piled: number, all: boolean }} ClassEffect */

const DAYS_AHEAD = 84; // about a term
const MOST_NUMBERS = 20000; // a school with many classes gets fewer days, so the link stays short enough

/**
 * @param {School} school
 * @param {string} today
 * @returns {DateSheet}
 */
export function makeDateSheet(school, today) {
  const { settings } = school;
  const { limit, points, countDayBefore } = settings;
  const classes = Object.keys(school.courses)
    .filter((course) => course !== EVERYONE)
    .sort();
  const last = addDays(today, DAYS_AHEAD);
  const closed = [...new Set([...school.closedDays, ...holidaysAhead(school, today, last)])].filter(
    (day) => day > today,
  );
  const ahead = school.work.map(({ date }) => date).filter((date) => date > today);
  const months = new Set(ahead.map(monthOf));
  const room = Math.max(5, Math.floor(MOST_NUMBERS / ((limit + 2) * Math.max(1, classes.length))));
  const days = schoolDays(addDays(today, 1), last, closed)
    .filter((day) => months.has(monthOf(day)))
    .slice(0, room);
  const everyone = pointsByStudent(school);
  const counts = classes.map((course) => {
    const tallies = school.courses[course].map((student) => tallyOf(everyone, student).points);
    return days.map((day) => {
      if (!meetsOn(school, course, day)) return [];
      const isOver = (/** @type {number} */ extra) =>
        tallies.filter((due) => {
          const on = (/** @type {number} */ away) => due.get(addDays(day, away)) ?? 0;
          return isCrunch(on(0) + extra, on(-1), settings) || isCrunch(on(1), on(0) + extra, settings);
        }).length;
      const now = isOver(0);
      // More than the limit overloads everybody, so it isn't worth counting any further.
      return [now, ...Array.from({ length: limit + 1 }, (_, index) => isOver(index + 1) - now)];
    });
  });
  return { share: school.shareId ?? "", today, rule: { limit, points, countDayBefore }, classes, days, closed, counts };
}

// Holidays nobody has said anything about yet.
const holidaysAhead = (/** @type {School} */ school, /** @type {string} */ from, /** @type {string} */ to) =>
  schoolDays(from, to, []).filter((day) => isUnsure(school, day));

// What a date would do to each class. "list" is what the teacher has on their own list already. Its points
// count on top of what the sheet knows. On a day the sheet doesn't have, only the list counts.
/**
 * @param {DateSheet} sheet
 * @param {{ courses: string[], type: WorkType, date: string }} test
 * @param {PlannedTest[]} [list]
 * @returns {ClassEffect[]}
 */
export function checkDate({ rule, classes, days, counts }, { courses, type, date }, list = []) {
  return courses.map((course) => {
    const listed = (/** @type {number} */ away) =>
      list
        .filter((other) => other.courses.includes(course) && other.date === addDays(date, away))
        .reduce((sum, other) => sum + rule.points[other.type], 0);
    const onTheDay = listed(0) + rule.points[type];
    const near = rule.countDayBefore ? Math.max(listed(-1), listed(1)) : 0;
    const extra = onTheDay + near;
    const numbers = counts[classes.indexOf(course)]?.[days.indexOf(date)] ?? [];
    return {
      course,
      hurt: numbers[Math.min(extra, rule.limit + 1)] ?? 0,
      piled: numbers[0] ?? 0,
      all: extra > rule.limit && extra > rule.points[type],
    };
  });
}

// Why this date can't be used, or "".
/**
 * @param {DateSheet} sheet
 * @param {{ courses: string[], date: string }} test
 * @param {string} now
 */
export function sheetProblem({ classes, days, closed, counts }, { courses, date }, now) {
  if (isWeekend(date)) return "That is on a weekend.";
  if (date <= now) return date === now ? "That is today. Pick a later day." : "That day has already passed.";
  if (closed.includes(date)) return "There is no school that day.";
  const day = days.indexOf(date);
  const away = day !== -1 && courses.find((course) => counts[classes.indexOf(course)][day].length === 0);
  return away ? `${away} doesn't meet that day.` : "";
}

// The day to judge dates by. A link can be used again weeks later. The sample is always in the future.
export const sheetToday = (/** @type {DateSheet} */ { today }, now = realToday()) => (today > now ? today : now);

// Days that are better for these students, best first. It looks a week either side, or a month if
// that week has no day that is fine. Only days the sheet knows about can be called better.
/**
 * @param {DateSheet} sheet
 * @param {{ courses: string[], type: WorkType, date: string }} test
 * @param {PlannedTest[]} list
 * @param {string} now
 * @returns {{ date: string, hurt: number, piled: number }[]}
 */
export function lighterDays(sheet, test, list, now) {
  const rate = (/** @type {string} */ date) => {
    const effects = checkDate(sheet, { ...test, date }, list);
    const sum = (/** @type {"hurt" | "piled"} */ name) => effects.reduce((total, effect) => total + effect[name], 0);
    return { date, hurt: sum("hurt"), piled: sum("piled"), all: effects.some(({ all }) => all) };
  };
  const total = (/** @type {{ hurt: number, piled: number }} */ { hurt, piled }) => hurt + piled;
  const chosen = rate(test.date);
  const isOff = sheetProblem(sheet, test, now) !== "" || chosen.all;
  const away = (/** @type {string} */ date) => Math.abs(daysBetween(date, test.date));
  const within = (/** @type {number} */ most) =>
    sheet.days
      .filter((date) => away(date) <= most && date !== test.date && !sheetProblem(sheet, { ...test, date }, now))
      .map(rate)
      .filter((day) => !day.all && (isOff || total(day) < total(chosen)))
      .sort((a, b) => total(a) - total(b) || away(a.date) - away(b.date))
      .slice(0, 3)
      .map(({ date, hurt, piled }) => ({ date, hurt, piled }));
  const near = within(7);
  return near.some((day) => total(day) === 0) ? near : within(31);
}

// Puts what a teacher sent on the calendar: { school, added, repeats, left, gone, twins }, or null if it
// belongs to another school. It only ever adds. "left" counts what can't be used: a class that is gone, a
// date that has passed or a day off. "gone" names tests from an earlier copy of the list that this one
// doesn't have, and "twins" tests that were there already with another date. Both are for a person to decide.
/**
 * @param {School} school
 * @param {{ id: string, share: string, tests: PlannedTest[] }} message
 * @param {string} today
 */
export function addTeacherDates(school, { id, share, tests }, today) {
  if (!school.shareId || share !== school.shareId) return null;
  const all = tests.flatMap(({ courses, number, ...test }) =>
    [...new Set(courses)].map((course) => ({ ...test, course, id: `${number}-${course}` })),
  );
  const fits = all.filter(
    ({ course, date }) =>
      Object.hasOwn(school.courses, course) && date > today && !isWeekend(date) && !school.closedDays.includes(date),
  );
  const start = `${id}-`; // of every test that came with an earlier copy of this list
  const old = new Map(school.work.map((item) => [item.id, item]));
  const work = fits.filter((item) => !old.has(start + item.id));
  const { courses, skipped = [] } = school;
  const result = addToSchool(school, { courses, work, closedDays: [], skipped }, id);
  const sent = new Set(all.map((item) => start + item.id));
  const nameOf = (/** @type {{ title: string, course: string, date: string }} */ { title, course }) =>
    `${title} (${course})`;
  const added = result.school.work.filter((item) => !old.has(item.id));
  const twins = added.filter((item) =>
    school.work.some(
      (other) =>
        other.date > today &&
        other.date !== item.date &&
        other.course === item.course &&
        other.title.toLowerCase() === item.title.toLowerCase(),
    ),
  );
  return {
    school: result.school,
    added: added.length,
    repeats: fits.length - added.length,
    left: all.length - fits.length,
    first: added.map(({ date }) => date).sort()[0],
    gone: school.work.filter((item) => item.id.startsWith(start) && !sent.has(item.id)).map(nameOf),
    twins: twins.map(nameOf),
  };
}
