// Finds better dates: which ones a school allows, and which of those are best. What a date does to
// students is worked out in effects.js.

import {
  addDays,
  addMonths,
  daysBetween,
  isRealDate,
  isWeekend,
  monthOf,
  schoolDays,
  schoolDaysBetween,
} from "./dates.js";
import { isBetter, tryDates } from "./effects.js";
import { holidayOn, isUnsure } from "./holidays.js";
import { describeDay, meetsOn } from "./timetable.js";
import { weekChange } from "./weeks.js";

/** @typedef {import("./types.js").DateOption} DateOption */
/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Tally} Tally */
/** @typedef {import("./types.js").Work} Work */

export const SEARCH_DAYS = 7; // look up to a week either side
const NOTICE = 3; // a test never lands less than this many school days from today

// Can a test on one date be brought forward to an earlier one? Students lose time to
// prepare, so a school limits how far, and nobody gets a test with almost no warning.
/**
 * @param {School} school
 * @param {string} from
 * @param {string} to
 * @param {string} today
 * @returns {boolean}
 */
export function canBringForward(school, from, to, today) {
  return (
    schoolDaysBetween(from, to, school.closedDays) <= school.settings.maxEarlier &&
    schoolDaysBetween(today, to, school.closedDays) >= NOTICE
  );
}

// School days near the work's date, with four limits:
// - Work that is still ahead is never moved into the past.
// - Planned work only comes forward a little. A new test can go anywhere.
// - Holidays are left out until somebody says there is school.
// - Months with no work loaded are left out. They would look free only
//   because nobody has entered their work yet.
/**
 * @param {School} school
 * @param {string} date
 * @param {string} today
 * @param {boolean} [isNew]
 * @param {number} [days] how far to look, either side
 * @returns {string[]}
 */
export function nearbyDates(school, date, today, isNew = false, days = SEARCH_DAYS) {
  let [oldest, newest] = [date, date];
  for (const other of school.work) {
    if (other.date < oldest) oldest = other.date;
    if (other.date > newest) newest = other.date;
  }
  const start = monthOf(oldest) + "-01";
  const end = addDays(addMonths(monthOf(newest), 1) + "-01", -1);
  const latest = (/** @type {string[]} */ ...dates) => dates.sort()[dates.length - 1];
  const earliest = (/** @type {string[]} */ ...dates) => dates.sort()[0];
  const first = latest(addDays(date, -days), start, date >= today ? addDays(today, 1) : start); // a test can't move to today
  const last = earliest(addDays(date, days), end);
  return schoolDays(first, last, school.closedDays).filter(
    (day) => !isUnsure(school, day) && (isNew || day >= date || canBringForward(school, date, day, today)),
  );
}

/**
 * @param {string} from
 * @param {{ date: string }} option
 */
export function shift(from, option) {
  return Math.abs(daysBetween(from, option.date));
}

// Best first: fewest crunch days in total. If that's a tie, the date that is kindest to
// the student who has it worst, then the one that leaves bad days lightest, then least piled
// on overloaded students, then closest to the date the teacher wanted, then the later one.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} today
 * @param {Map<string, Tally>} [everyone]
 * @param {number} [days] how far to look, either side
 * @returns {DateOption[]}
 */
export function rankDates(school, items, today, everyone, days) {
  const from = items[0].date;
  const isNew = !school.work.some((item) => item.id === items[0].id);
  const dates = nearbyDates(school, from, today, isNew, days).filter(
    (date) => !classWithoutLesson(school, items, date),
  );
  return tryDates(school, items, dates, everyone).sort(compareDates(from));
}

/**
 * @param {string} from
 * @returns {(a: DateOption, b: DateOption) => number}
 */
export function compareDates(from) {
  return (a, b) =>
    a.change - b.change ||
    a.worst - b.worst ||
    a.above - b.above ||
    a.piled - b.piled ||
    shift(from, a) - shift(from, b) ||
    b.date.localeCompare(a.date);
}

// The first class that has no lesson on this date, or undefined if they all do.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} date
 * @returns {string | undefined}
 */
export function classWithoutLesson(school, items, date) {
  return items.map((item) => item.course).find((course) => !meetsOn(school, course, date));
}

// Work on a no-school day has to go somewhere, even if no date is better.
/**
 * @param {School} school
 * @param {Work[]} items
 */
export function mustMove(school, items) {
  return school.closedDays.includes(items[0].date);
}

// Does this date keep students within the weekly limit?
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} date
 */
export function fitsWeek(school, items, date) {
  return weekChange(school, [{ ids: items.map((item) => item.id), from: items[0].date, to: date }]) <= 0;
}

// The best change this work can make by moving on its own, to a date that keeps every limit. 0 if none does.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} today
 * @param {Map<string, Tally>} [everyone]
 */
export function bestAlone(school, items, today, everyone) {
  const option = rankDates(school, items, today, everyone).find(
    ({ date, heavy, change }) => change >= 0 || (heavy === 0 && fitsWeek(school, items, date)),
  );
  return Math.min(0, option?.change ?? 0);
}

// The few dates worth showing: the best ones that beat the current date.
// Work that has already happened gets none.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} today
 * @param {number} [count]
 * @returns {DateOption[]}
 */
export function suggestDates(school, items, today, count = 3) {
  if (items[0].date < today) return [];
  return rankDates(school, items, today)
    .filter((option) => (isBetter(option) && option.heavy === 0) || mustMove(school, items))
    .filter((option) => fitsWeek(school, items, option.date) || mustMove(school, items))
    .slice(0, count);
}

// ---- Is it allowed? ----

// Why work can't go on this date, or null if it can.
/**
 * @param {School} school
 * @param {string} date
 * @param {string} today
 * @returns {string | null}
 */
export function dateProblem(school, date, today) {
  if (!isRealDate(date)) return "Choose a date.";
  if (date < today) return "That date has already passed.";
  if (isWeekend(date)) return "That date is on a weekend.";
  if (school.closedDays.includes(date)) return "There is no school on that date.";
  return null;
}

// Why a step can't be carried out any more, or null if it can. A step may be days old by the
// time somebody agrees to it, so every move CrunchCast makes is checked here first.
/**
 * @param {School} school
 * @param {Step} step
 * @param {string} today
 * @returns {string | null}
 */
export function stepProblem(school, step, today) {
  for (const { ids, from, to } of step) {
    const items = school.work.filter((item) => ids.includes(item.id));
    if (items.length !== ids.length || items.some((item) => item.date !== from)) return "That test has changed since.";
    if (items.some((item) => item.fixed)) return `${items[0].title} can't move.`;
    const problem = dateProblem(school, to, today);
    if (problem) return problem;
  }
  return null;
}

// Why CrunchCast shouldn't suggest a step, or null if it can. A suggestion also has to leave
// students enough time to prepare, keep to the weekly limit, and fall on a day the class meets. A teacher who already said yes only needs stepProblem.
/**
 * @param {School} school
 * @param {Step} step
 * @param {string} today
 * @returns {string | null}
 */
export function planProblem(school, step, today) {
  const isTooSoon = step.some(({ from, to }) => to < from && !canBringForward(school, from, to, today));
  return (
    dayProblem(school, step) ??
    stepProblem(school, step, today) ??
    (isTooSoon ? "That is too early for this test." : null) ??
    (weekChange(school, step) > 0 ? "That gives students too many tests in one week." : null)
  );
}

// Is there a lesson on the new days? Says why not, or null.
/**
 * @param {School} school
 * @param {Step} step
 * @returns {string | null}
 */
export function dayProblem(school, step) {
  for (const { ids, to } of step) {
    const items = school.work.filter((item) => ids.includes(item.id));
    const away = classWithoutLesson(school, items, to);
    if (away) return `${away} doesn't meet on ${describeDay(school, to)}.`;
    if (isUnsure(school, to)) return `That may be a day off: ${holidayOn(to)}.`;
  }
  return null;
}
