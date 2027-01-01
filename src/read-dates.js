// Reads dates the many ways people and spreadsheets write them.
// Every one becomes "2027-02-14", or null if it can't be read.

import { addDays, daysBetween, isRealDate, isWeekend, today } from "./dates.js";

export const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

// Splits 2/3/2027, 2-3-27 or 2.3 into numbers. The year is undefined if it isn't written.
export function numberDate(/** @type {string} */ text) {
  const parts = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/);
  return parts && { first: Number(parts[1]), second: Number(parts[2]), year: parts[3] };
}

// Tidies a date before it is read: "2027-03-02 00:00", "Feb 12 at 11:59pm" and "Tue 2 Mar
// 9am" lose the time and weekday,
// "2 / 3 / 2027" loses its spaces, and 20270302 gets its dashes.
export function cleanDate(/** @type {string} */ text) {
  const clean = text
    .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "")
    .replace(/(,?\s+at\s+|,\s*|[T\s]+)\d{1,2}(:\d{2}.*| ?[ap]m)$/i, "")
    .replace(/(?<=\d)\s*([/.])\s*(?=\d)/g, "$1");
  if (/^20\d{6}$/.test(clean)) return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6)}`;
  // Inside, Excel stores a date as the number of days since the end of 1899.
  if (/^[45]\d{4}$/.test(clean)) return addDays("1899-12-30", Number(clean));
  return clean;
}

// What is left of "Feb 11 @ 11:59pm", "Feb 12 (P3)" and "Feb 9-10" without the extra words. Of a range,
// that is the first day. Only used for a cell that isn't a date as it stands.
export function looseDate(/** @type {string} */ text) {
  const plain = text
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s*@.*$/, "")
    .trim();
  const first = plain.match(/^(.*[a-z]\.? ?\d{1,2}) ?(?:-|–|to) ?\d{1,2}((?:,? \d{4})?)$/i);
  const isRange = first !== null || /\d\s*(–|to|\s-\s)\s*[a-z]*\.?\s*\d/i.test(plain);
  const start = first ? first[1] + first[2] : plain.split(/\s*(?:–|\bto\b|\s-\s)\s*/i)[0];
  return { text: cleanDate(start), isRange };
}

// Excel often leaves the year out, as in "2-Mar". The year that puts the date
// closest to today is right for anything within six months.
/**
 * @param {number | string} month
 * @param {number | string} day
 * @param {string} now
 */
function nearestYear(month, day, now) {
  const thisYear = Number(now.slice(0, 4));
  const distance = (/** @type {number} */ year) => Math.abs(daysBetween(now, toDate(year, month, day)));
  return [thisYear - 1, thisYear, thisYear + 1]
    .filter((year) => isRealDate(toDate(year, month, day)))
    .sort((a, b) => distance(a) - distance(b))[0];
}

/**
 * @param {number | string} year
 * @param {number | string} month
 * @param {number | string} day
 */
function toDate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Returns a date like "2027-02-14", or null if it isn't one we know.
/**
 * @param {string} text
 * @param {string | null} order "day" or "month" first
 * @param {string} now
 * @returns {string | null}
 */
export function readDate(text, order, now) {
  /** @type {string | undefined} */
  let year;
  /** @type {string | number} */
  let month;
  /** @type {string | number} */
  let day;
  const numbers = numberDate(text);
  const yearFirst = text.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/); // 2027-02-14
  if (yearFirst) [, year, month, day] = yearFirst;
  else if (numbers) {
    year = numbers.year;
    [month, day] = order === "day" ? [numbers.second, numbers.first] : [numbers.first, numbers.second];
  } else {
    // 14 Feb 2027, 14-Feb-27, Feb 14th, or February 14, 2027
    const words = text
      .toLowerCase()
      .replace(/(\d)(st|nd|rd|th)\b/, "$1")
      .replace(" of ", " ");
    const dayFirst = words.match(/^(\d{1,2})[\s-]+([a-z]{3,})\.?(?:,?[\s-]+(\d{4}|\d{2}))?$/);
    const monthFirst = words.match(/^([a-z]{3,})\.?[\s-]+(\d{1,2})(?:,?[\s-]+(\d{4}))?$/); // needs all of the year, or "Mar 9-10" would be 2010
    let name = "";
    day = 0;
    if (dayFirst) [, day, name, year] = dayFirst;
    else if (monthFirst) [, name, day, year] = monthFirst;
    month = MONTHS.findIndex((full) => name !== "" && full.startsWith(name)) + 1; // 0 if there is no such month
  }
  if (year?.length === 2) year = "20" + year;
  const date = toDate(year ?? nearestYear(month, day, now), month, day);
  return isRealDate(date) ? date : null;
}

// Reads typed no-school days, such as "Jan 18, Feb 15-19, 2027-03-01". Returns { days, problems }.
/**
 * @param {string} text
 * @param {string | null} order
 * @param {string} [now]
 */
export function importDays(text, order, now = today()) {
  /** @type {string[]} */
  const days = [];
  const problems = [];
  const read = (/** @type {string} */ part) =>
    numberDate(part) && order !== "day" && order !== "month" ? null : readDate(cleanDate(part), order, now);
  // Split at commas, but not the one inside "Jan 18, 2027".
  for (const typed of text
    .split(/[;\n]|,(?!\s*\d{4}(?!-))/)
    .map((piece) => piece.trim())
    .filter(Boolean)) {
    // "Feb 15-19" and "Feb 15 to Feb 19" are the first day and the last day.
    // Names in front are fine: "Spring break Mar 22-26".
    const part = typed.replace(
      /^[a-z' ]*? (?=(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d|\d)/i,
      (words) => (MONTHS.some((month) => month.startsWith(words.trim().toLowerCase())) ? words : ""),
    );
    const short = part.match(/^([a-z]+)\.? (\d{1,2}) ?[-–] ?(\d{1,2})(,? \d{4})?$/i);
    const [first, last] = short
      ? [`${short[1]} ${short[2]}${short[4] ?? ""}`, `${short[1]} ${short[3]}${short[4] ?? ""}`].map(read)
      : part
          .split(/ (?:to|-|–) | ?– ?|(?<=^\d+\/\d+(?:\/\d+)?)-(?=\d+\/\d+(?:\/\d+)?$)|(?<=\d)-(?=[a-z]{3,}\.? \d)/i)
          .map(read);
    const end = last === undefined ? first : last;
    if (!first || !end || end < first) problems.push(`Can't read "${part}". Write it like Feb 15, or Feb 15-19.`);
    else if (daysBetween(first, end) > 100) problems.push(`"${part}" is longer than 100 days.`);
    else for (let day = first; day <= end; day = addDays(day, 1)) if (!isWeekend(day)) days.push(day);
  }
  return { days: [...new Set(days)], problems };
}
