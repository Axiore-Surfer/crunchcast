// Days when most US schools are closed. CrunchCast only asks about them, because every school
// has its own calendar, and a school somewhere else can ignore the question.

import { addDays, isWeekend } from "./dates.js";

// The first Monday of a month is 1, the third is 3, and the last is -1. Sunday is 0.
/**
 * @param {number} year
 * @param {number} month
 * @param {number} weekday
 * @param {number} nth
 * @returns {string}
 */
function nthWeekday(year, month, weekday, nth) {
  const text = (/** @type {number} */ day) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const firstWeekday = new Date(`${text(1)}T00:00:00Z`).getUTCDay();
  const first = 1 + ((weekday - firstWeekday + 7) % 7);
  if (nth > 0) return text(first + (nth - 1) * 7);
  const next = month === 12 ? nthWeekday(year + 1, 1, weekday, 1) : nthWeekday(year, month + 1, weekday, 1);
  return addDays(next, -7);
}

// The holidays from one date to another that fall on a school day: [{ date, name }].
/**
 * @param {string} first
 * @param {string} last
 * @returns {{ date: string, name: string }[]}
 */
export function holidaysBetween(first, last) {
  const found = [];
  for (let year = Number(first.slice(0, 4)); year <= Number(last.slice(0, 4)); year += 1) {
    const thanksgiving = nthWeekday(year, 11, 4, 4);
    found.push(
      { date: `${year}-01-01`, name: "New Year's Day" },
      { date: nthWeekday(year, 1, 1, 3), name: "Martin Luther King Jr. Day" },
      { date: nthWeekday(year, 2, 1, 3), name: "Presidents' Day" },
      { date: nthWeekday(year, 5, 1, -1), name: "Memorial Day" },
      { date: `${year}-06-19`, name: "Juneteenth" },
      { date: nthWeekday(year, 9, 1, 1), name: "Labor Day" },
      { date: nthWeekday(year, 10, 1, 2), name: "Columbus Day" },
      { date: `${year}-11-11`, name: "Veterans Day" },
      { date: thanksgiving, name: "Thanksgiving" },
      { date: addDays(thanksgiving, 1), name: "Day after Thanksgiving" },
    );
  }
  return found.filter(({ date }) => date >= first && date <= last && !isWeekend(date));
}
