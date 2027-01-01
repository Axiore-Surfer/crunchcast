// Reads a wall calendar, with Monday to Friday across the top, and lines such as "Feb 11 - Biology
// test". Both become the usual list: title, class, type and date. The type stays empty, because
// the importer finds it in the title.

import { findCourses, nameKey, sectionsOf } from "./class-names.js";
import { addDays, daysBetween, today, weekdayOf } from "./dates.js";
import { findType } from "./layout.js";
import { MONTHS } from "./read-dates.js";

/** Where a week starts to be read: each weekday's column and the day of the month there.
 * @typedef {{ marks: { weekday: number, day: number, month: number }[], cells: { weekday: number, text: string }[] }} Week */

const HEADINGS = ["title", "class", "type", "date"];
const WEEKDAY = /^(mon|tue|wed|thu|fri)[a-z]*\.?$/i;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_OFF =
  /^(no (school|classes)\b.*|school closed|holiday|day off|thanksgiving|(labor|memorial|mlk|martin luther king|presidents|veterans|columbus|indigenous peoples)\b.*|.*\b(break|holiday))$/i;
const WEEKS_BACK = 15;
const WEEKS_AHEAD = 52;

const isWeekdayRow = (/** @type {string[]} */ row) => row.filter((cell) => WEEKDAY.test(cell.trim())).length > 2;
const findMonth = (/** @type {string} */ name) =>
  name.length < 3 ? 0 : MONTHS.findIndex((month) => month.startsWith(name.toLowerCase().replace(".", ""))) + 1;

function classFinder(/** @type {string[]} */ courses) {
  const names = new Map(courses.map((course) => [nameKey(course), course]));
  return (/** @type {string} */ part) =>
    part.trim() !== "" && (findCourses(part.toLowerCase(), names).length > 0 || sectionsOf(part, courses).length > 0);
}

// Does it name one of the school's classes anywhere?
function knowsClass(/** @type {string} */ text, /** @type {string[]} */ courses) {
  return classFinder(courses)(splitEntry(text, courses)[1]);
}

// "Biology: Cells test", "Cells test (Biology)" and "Bio test" all say which class it is. What stands
// before the type is the best guess when no class fits, and then the page asks.
function splitEntry(/** @type {string} */ text, /** @type {string[]} */ courses) {
  const isClass = classFinder(courses);
  const inBrackets = text.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (inBrackets && isClass(inBrackets[2])) return [inBrackets[1], inBrackets[2]];
  for (const { index, 0: mark } of text.matchAll(/\s*:\s+|\s+[-–—]\s+/g)) {
    const sides = [text.slice(0, index), text.slice(index + mark.length)];
    if (isClass(sides[0])) return [sides[1], sides[0]];
    if (isClass(sides[1])) return [sides[0], sides[1]];
  }
  const words = text.split(/\s+/);
  for (let count = words.length; count > 0; count -= 1) {
    const [start, end] = [words.slice(0, count), words.slice(-count)].map((part) => part.join(" "));
    if (isClass(start)) return [text, start];
    if (isClass(end)) return [text, end];
  }
  const type = words.findIndex((word) => findType(word) !== null);
  return [text, words.slice(0, Math.max(type, 1)).join(" ")];
}

// "Biology" on one line and "Chapter 5 test" on the next are one test.
function joinClasses(/** @type {string[]} */ entries, /** @type {string[]} */ courses) {
  const isClass = classFinder(courses);
  /** @type {string[]} */
  const joined = [];
  for (const entry of entries) {
    const above = joined.at(-1);
    if (above && isClass(above) && findType(above) === null && !knowsClass(entry, courses))
      joined[joined.length - 1] = `${above}: ${entry}`;
    else joined.push(entry);
  }
  return joined;
}

// A cell such as "11", "Feb 11" or "11 Biology test" -> the day, its month if it says so, and the rest.
function readMark(/** @type {string} */ cell) {
  const [, name, numbers, text] =
    cell.match(/^(?:([a-z]{3,9})\.?\s+)?(\d{1,2}(?:\/\d{1,2})?)(?:st|nd|rd|th)?(?:[.):]?(?:\s+|$))([^]*)$/i) ?? [];
  if (!numbers || (name && findMonth(name) === 0)) return null;
  const [first, second] = numbers.split("/").map(Number);
  const [day, month] = second === undefined ? [first, name ? findMonth(name) : 0] : [second, first];
  return day >= 1 && day <= 31 && month <= 12 ? { day, month, text } : null;
}

// The weeks below one row of weekdays. A line of numbers starts a week, and what stands under it, or
// in the same cell, is due that day.
function readWeeks(/** @type {string[]} */ headings, /** @type {string[][]} */ lines) {
  const monday = headings.findIndex((cell) => /^mon/i.test(cell.trim()));
  const columns = headings.flatMap((cell, column) => {
    const name = cell.trim().slice(0, 3).toLowerCase();
    if (name === "sun") return [{ column, weekday: column < monday ? 0 : 7 }]; // the day before Monday, or after Saturday
    const weekday = WEEKDAYS.indexOf(name) + 1;
    return weekday > 0 ? [{ column, weekday }] : [];
  });
  /** @type {Week[]} */
  const weeks = [];
  for (const line of lines) {
    const cells = columns.map(({ column, weekday }) => ({ weekday, text: (line[column] ?? "").trim() }));
    const filled = cells.filter(({ text }) => text);
    const marks = filled.flatMap(({ weekday, text }) => {
      const mark = readMark(text);
      return mark ? [{ weekday, ...mark }] : [];
    });
    const isInOrder = marks.every(({ weekday, day }, index) => {
      const step = index === 0 ? 0 : day - marks[index - 1].day;
      return index === 0 || step === weekday - marks[index - 1].weekday || step < -20; // 31, then 1
    });
    if (marks.length > filled.length / 2 && isInOrder) weeks.push({ marks, cells: [...marks] });
    else weeks.at(-1)?.cells.push(...filled);
  }
  return weeks;
}

// The Monday of the first week, which is the only thing a calendar doesn't say. The numbers have to fall
// on their weekdays in every week, and that fits few months. The next one that fits is taken.
function findStart(/** @type {Week[]} */ weeks, /** @type {{ month: number, year: string }} */ title, now = today()) {
  const monday = addDays(now, 1 - (weekdayOf(now) || 7));
  const starts = Array.from({ length: WEEKS_BACK + WEEKS_AHEAD }, (_, index) =>
    addDays(monday, 7 * (index - WEEKS_BACK)),
  );
  const fits = starts.filter((start) => {
    const dates = weeks.map(({ marks }, week) =>
      marks.map(({ weekday, day, month }) => ({ day, month, date: addDays(start, week * 7 + weekday - 1) })),
    );
    const inTitle = dates.flat().filter(({ date }) => Number(date.slice(5, 7)) === title.month);
    return (
      dates
        .flat()
        .every(
          ({ day, month, date }) =>
            Number(date.slice(8)) === day && (month === 0 || Number(date.slice(5, 7)) === month),
        ) &&
      (title.month === 0 || inTitle.length >= dates.flat().length / 2) &&
      (title.year === "" || inTitle.some(({ date }) => date.startsWith(title.year)))
    );
  });
  const isOver = (/** @type {string} */ start) => addDays(start, weeks.length * 7) <= now;
  return fits.sort(
    (a, b) => Number(isOver(a)) - Number(isOver(b)) || Math.abs(daysBetween(now, a)) - Math.abs(daysBetween(now, b)),
  )[0];
}

/**
 * @param {string[][]} rows
 * @param {string[]} courses the classes this school has
 * @param {string} [now]
 * @returns {{ rows: string[][], daysOff: string[], guessed: string | null } | null} null if it isn't a wall
 *   calendar that can be read. "guessed" is a date in a month that no title named
 */
export function readWall(rows, courses, now = today()) {
  const headings = rows.flatMap((row, index) => (isWeekdayRow(row) ? [index] : []));
  const list = [HEADINGS];
  /** @type {string[]} */
  const daysOff = [];
  let guessed = null;
  for (const [block, top] of headings.entries()) {
    const above = rows.slice(block === 0 ? 0 : headings[block - 1] + 1, top).flat();
    const title = { month: 0, year: "" };
    for (const cell of above) {
      const [, name, year = ""] = cell.trim().match(/^([a-z]{3,9})\.?,?(?:\s+(20\d\d))?$/i) ?? [];
      if (name && findMonth(name) > 0) Object.assign(title, { month: findMonth(name), year });
    }
    const weeks = readWeeks(rows[top], rows.slice(top + 1, headings[block + 1]));
    const start = weeks.length > 0 ? findStart(weeks, title, now) : undefined;
    if (!start) return null;
    if (title.month === 0 && weeks.every(({ marks }) => marks.every(({ month }) => month === 0)))
      guessed ??= addDays(start, 7 * Math.floor(weeks.length / 2));
    for (const [week, { cells }] of weeks.entries())
      for (const { weekday, text } of cells) {
        const date = addDays(start, week * 7 + weekday - 1);
        for (const entry of joinClasses(text.split(/\s*[;\n]\s*/).filter(Boolean), courses)) {
          const [name, course] = splitEntry(entry, courses);
          if (DAY_OFF.test(entry) && findType(entry) === null) daysOff.push(date);
          else if (!/^[a-z]{3,9}\.? 20\d\d$/i.test(entry)) list.push([name, course, "", date]);
        }
      }
  }
  return list.length > 1 ? { rows: list, daysOff: [...new Set(daysOff)], guessed } : null;
}

// A date in a line of text: "Thu, Feb 11, 2027", "11 February", "2/11" or "2027-02-11".
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const DATE = `(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?(?:${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+20\\d\\d)?|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+20\\d\\d)?|20\\d\\d-\\d{1,2}-\\d{1,2}|\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?)`;
const WHOLE_DATE = new RegExp(`^${DATE}$`, "i");
const DATE_FIRST = new RegExp(`^(${DATE})(?![\\w/])[\\s:,–—-]*(.+)$`, "i");
const DATE_LAST = new RegExp(`^(.+?)[\\s:,(–—-]+(?:(?:on|due)\\s+)?(${DATE})\\)?$`, "i");

// "Biology test, Chemistry quiz" is two tests, but "Novel essay, part 2" is one.
function splitTests(/** @type {string} */ text, /** @type {string[]} */ courses) {
  const parts = text.split(/\s*(?:[;,&]|\band\b)\s*/i).filter(Boolean);
  const isWhole = (/** @type {string} */ part) => findType(part) !== null && knowsClass(part, courses);
  return parts.length > 1 && parts.every(isWhole) ? parts : text.split(/\s*;\s*/).filter(Boolean);
}

// One test on each line, as in an email: "Feb 11 - Biology test", "Ratios test (Math 7A) 2/11". A line
// that can't be read stays in the list without a date, so the page says that it is left out. Any other
// table is left alone.
export function readLines(/** @type {string[][]} */ rows, /** @type {string[]} */ courses) {
  // A comma can split a line too, but a cell that is a date and nothing else means a table.
  const isLine = (/** @type {string[]} */ row) => {
    const cells = row.filter(Boolean);
    return (
      cells.length < 2 ||
      /^(mon|tue|wed|thu|fri)[a-z]*$/i.test(cells[0]) ||
      /^20\d\d\b/.test(cells[1]) ||
      !cells.some((cell) => WHOLE_DATE.test(cell))
    );
  };
  const lines = rows.map((row) =>
    row
      .filter(Boolean)
      .join(", ")
      .replace(/^[-•*–]\s*/, ""),
  );
  const read = lines.map((line) => {
    const [, date, text] = line.match(DATE_FIRST) ?? [];
    const [, before, last] = date ? [] : (line.match(DATE_LAST) ?? []);
    return date ? { date, text } : last ? { date: last, text: before } : { date: "", text: line };
  });
  const dated = read.filter(({ date }) => date).length;
  if (!rows.every(isLine) || dated === 0 || dated < lines.filter(Boolean).length / 2) return rows;
  return [
    HEADINGS,
    ...read.flatMap(({ date, text }) => {
      if (!date) return text ? [[text, knowsClass(text, courses) ? splitEntry(text, courses)[1] : "", "", ""]] : [];
      return splitTests(text, courses).map((entry) => [...splitEntry(entry, courses), "", date]);
    }),
  ];
}
