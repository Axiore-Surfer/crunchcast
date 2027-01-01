// When a class has a lesson, because a test can only be on a day the class meets.
//
// Most classes meet every day, and nothing is saved for them. For the others, school.meets holds
// a list of days: 1 to 5 for Monday to Friday, and 11 to 16 for A day to F day.
//
// With rotating days (A, B, A, B, ...), school.rotation says how many there are and one date
// that is an A day: { days: 2, first: "2027-02-01" }. No-school days are skipped, so after a
// holiday the rotation goes on where it was.

import { addDays, isRealDate, isWeekend, weekdayOf, WEEKDAYS } from "./dates.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {Pick<School, "meets" | "rotation" | "closedDays">} Timetable */

const A_DAY = 11;
export const MOST_ROTATING = 6;
export const isLetterDay = (/** @type {number} */ day) => day >= A_DAY;
export const letterNumber = (/** @type {number} */ day) => day - A_DAY + 1; // B day is 2
export const letterName = (/** @type {number} */ day) => String.fromCharCode(65 + day - A_DAY);

export const isDayNumber = (/** @type {unknown} */ day) =>
  [1, 2, 3, 4, 5].includes(Number(day)) || letterDays({ days: MOST_ROTATING, first: "" }).includes(Number(day));
// Checks a rotation from a link or a saved school.
export const isRotation = (/** @type {any} */ rotation) =>
  Number.isInteger(rotation?.days) &&
  rotation.days > 1 &&
  rotation.days <= MOST_ROTATING &&
  typeof rotation.first === "string" &&
  isRealDate(rotation.first);

// The letters of a rotation, as day numbers.
export const letterDays = (/** @type {School["rotation"]} */ rotation) =>
  rotation ? Array.from({ length: rotation.days }, (_, index) => A_DAY + index) : [];

// Which day of the rotation a date is, such as 12 for a B day. Counting takes a while, so the
// answers are kept for each list of no-school days, which is never changed, only replaced.
/** @type {WeakMap<string[], Map<string, number>>} */
const counted = new WeakMap();
/**
 * @param {Timetable} school
 * @param {string} date
 * @returns {number | null}
 */
export function letterDayOf({ rotation, closedDays }, date) {
  if (!rotation || isWeekend(date) || closedDays.includes(date)) return null;
  const known = counted.get(closedDays) ?? new Map();
  counted.set(closedDays, known);
  const key = `${rotation.first} ${date}`;
  if (!known.has(key)) known.set(key, schoolDaysFrom(rotation.first, date, closedDays));
  const { days } = rotation;
  return A_DAY + (((known.get(key) % days) + days) % days);
}

// How many school days from the first date to another one. Below zero if it is earlier.
function schoolDaysFrom(/** @type {string} */ first, /** @type {string} */ date, /** @type {string[]} */ closedDays) {
  const step = date > first ? 1 : -1;
  let count = 0;
  for (let day = first; day !== date;) {
    day = addDays(day, step);
    if (!isWeekend(day) && !closedDays.includes(day)) count += step;
  }
  return count;
}

// Does this class have a lesson on this date? A class can have weekdays, letters, or both.
/**
 * @param {Timetable} school
 * @param {string} course
 * @param {string} date
 */
export function meetsOn(school, course, date) {
  const days = school.meets?.[course];
  if (!days) return true;
  const weekdays = days.filter((day) => !isLetterDay(day));
  const letters = days.filter(isLetterDay);
  const letter = letterDayOf(school, date);
  return (
    (weekdays.length === 0 || weekdays.includes(weekdayOf(date))) &&
    (letters.length === 0 || letter === null || letters.includes(letter))
  );
}

// "a Monday", or "a Monday (B day)".
/**
 * @param {Timetable} school
 * @param {string} date
 */
export function describeDay(school, date) {
  const letter = letterDayOf(school, date);
  return `a ${WEEKDAYS[weekdayOf(date)]}${letter ? ` (${letterName(letter)} day)` : ""}`;
}

// ---- Reading a "Meets" column ----

const WEEKDAY_WORDS = [
  /^(m|mo|mon|monday)$/,
  /^(t|tu|tue|tues|tuesday)$/,
  /^(w|we|wed|wednesday)$/,
  /^(r|h|th|thu|thur|thurs|thursday)$/,
  /^(f|fr|fri|friday)$/,
];
const EVERY_DAY = /^(daily|every ?day|all( days)?|m(on(day)?)? ?(-|to) ?f(ri(day)?)?|)$/;

// "MWF", "Tue/Thu", "A day", "A/B" or "Day 3" as a list of days. Every day is [], and anything
// else is null. "A" is a rotating day, and letters are only weekdays if all of them are.
/**
 * @param {string} text
 * @returns {number[] | null}
 */
export function readMeets(text) {
  const plain = text.toLowerCase().replace(/[()]/g, " ").trim();
  if (EVERY_DAY.test(plain)) return [];
  const isNumbered = /\bdays?\b|^d ?\d/.test(plain);
  const words = plain
    .replace(/\bdays?\b/g, " ")
    .split(/[\s,;/&+.]+|\band\b/)
    .filter(Boolean);
  // "MWF" and "TTh" are written without spaces.
  const parts = words.flatMap((word) => (/^(m|t(?!h)|w|th|r|f){2,5}$/.test(word) ? word.match(/th|[mtwrf]/g) : [word]));
  const weekdays = parts.map((part) => WEEKDAY_WORDS.findIndex((pattern) => pattern.test(part ?? "")) + 1);
  const sorted = (/** @type {number[]} */ days) => [...new Set(days)].sort((a, b) => a - b);
  const isLetters = isNumbered && parts.every((part) => /^[a-f]$/.test(part ?? "")); // "F day" isn't Friday
  if (!isLetters && parts.length > 0 && weekdays.every((day) => day > 0)) return sorted(weekdays);
  const letters = parts.map((part) => {
    if (/^[a-f]$/.test(part ?? "")) return A_DAY + (part ?? "a").charCodeAt(0) - 97;
    const number = isNumbered ? Number((part ?? "").replace(/^d/, "")) : NaN;
    return number >= 1 && number <= MOST_ROTATING ? A_DAY + number - 1 : 0;
  });
  return parts.length > 0 && letters.every((day) => day > 0) ? sorted(letters) : null;
}
