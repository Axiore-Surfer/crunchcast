// Calendar maths. Every date in CrunchCast is a string like "2027-02-14".
// Strings in this form sort in date order and never shift between time zones.

const DAY_MS = 24 * 60 * 60 * 1000;

// The search for better dates works with the same few hundred dates millions of times, so what is
// worked out about a date is kept. That makes a plan for a big school twice as fast.
/** @type {Map<string, number>} */
const times = new Map();
/** @param {string} date */
function toTime(date) {
  const time = times.get(date) ?? Date.parse(date + "T00:00:00Z");
  times.set(date, time);
  return time;
}

/** @param {number} time */
function toText(time) {
  return new Date(time).toISOString().slice(0, 10);
}

/** @param {string} date */
export function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = toTime(date);
  // "2027-02-30" is rejected here: it is invalid, or rolls over into March.
  return !Number.isNaN(time) && toText(time) === date;
}

/** @type {Map<number, Map<string, string>>} */
const daysAdded = new Map(); // count -> (date -> the date that many days later)
/**
 * @param {string} date
 * @param {number} count
 */
export function addDays(date, count) {
  const known = daysAdded.get(count) ?? new Map();
  daysAdded.set(count, known);
  const answer = known.get(date) ?? toText(toTime(date) + count * DAY_MS);
  known.set(date, answer);
  return answer;
}

/**
 * @param {string} from
 * @param {string} to
 */
export function daysBetween(from, to) {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

/** @type {Map<string, number>} */
const weekdays = new Map();
// 1 is Monday and 5 is Friday.
/** @param {string} date */
export function weekdayOf(date) {
  const answer = weekdays.get(date) ?? new Date(toTime(date)).getUTCDay();
  weekdays.set(date, answer);
  return answer;
}

/** @param {string} date */
export function isWeekend(date) {
  return weekdayOf(date) === 0 || weekdayOf(date) === 6;
}

/** @type {Record<number, string>} */
export const WEEKDAYS = { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday" };

// Every date from first to last, without weekends and closed days.
/**
 * @param {string} first
 * @param {string} last
 * @param {string[]} [closedDays]
 */
export function schoolDays(first, last, closedDays = []) {
  const days = [];
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if (!isWeekend(day) && !closedDays.includes(day)) days.push(day);
  }
  return days;
}

// How many school days it takes to get from one date to another.
/**
 * @param {string} from
 * @param {string} to
 * @param {string[]} [closedDays]
 */
export function schoolDaysBetween(from, to, closedDays = []) {
  const [first, last] = [from, to].sort();
  return schoolDays(first, last, closedDays).filter((day) => day !== first).length;
}

/** @param {string} date */
export function monthOf(date) {
  return date.slice(0, 7);
}

/**
 * @param {string} month
 * @param {number} count
 */
export function addMonths(month, count) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

// The Monday-to-Friday rows needed to draw a month.
// Days that belong to the month before or after are included to fill the rows.
/** @param {string} month */
export function monthRows(month) {
  const first = month + "-01";
  const last = addDays(addMonths(month, 1) + "-01", -1);
  const weekday = new Date(toTime(first)).getUTCDay(); // 0 is Sunday
  const rows = [];
  for (let monday = addDays(first, weekday === 0 ? -6 : 1 - weekday); monday <= last; monday = addDays(monday, 7)) {
    const row = [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset));
    if (row.some((day) => monthOf(day) === month)) rows.push(row);
  }
  return rows;
}

/** @type {Intl.DateTimeFormatOptions} */
export const LONG_DATE = { weekday: "long", month: "long", day: "numeric" };

/**
 * @param {string} date
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function formatDate(date, options = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(toTime(date));
}

// Today's date where the person is, not in UTC.
export function today() {
  const now = new Date();
  const two = (/** @type {number} */ number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
