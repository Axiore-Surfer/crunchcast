// Finds better dates by trying them. For each possible date, CrunchCast lifts
// the work out of the calendar, puts it down on that date, and compares.
//
// Moving work can only change four days for a student: the old date, the new
// date, and the day after each. Checking just those, instead of counting the
// whole calendar again, keeps this quick for a school with 1,500 students.

import {
  addDays,
  addMonths,
  daysBetween,
  isRealDate,
  isWeekend,
  monthOf,
  schoolDays,
  schoolDaysBetween,
  weekdayOf,
  WEEKDAYS,
} from "./dates.js";
import { weekChange } from "./weeks.js";
import { isCrunch, pointsAbove, pointsByDate, workByStudent } from "./load.js";

/** @typedef {import("./types.js").DateOption} DateOption */
/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Tally} Tally */
/** @typedef {import("./types.js").Work} Work */

export const SEARCH_DAYS = 7; // look up to a week either side
const NOTICE = 3; // a test never lands less than this many school days from today

// Map of student -> { points: (date -> points due), crunches: how many crunch days they have }.
/**
 * @param {School} school
 * @returns {Map<string, Tally>}
 */
export function pointsByStudent(school) {
  return new Map(
    [...workByStudent(school)].map(([student, work]) => {
      const points = pointsByDate(work, school.settings);
      return [student, { points, crunches: countCrunches(points, school.settings) }];
    }),
  );
}

// Everyone in a class list has a tally, even with nothing due.
/**
 * @param {Map<string, Tally>} everyone
 * @param {string} student
 * @returns {Tally}
 */
export function tallyOf(everyone, student) {
  return everyone.get(student) ?? { points: new Map(), crunches: 0 };
}

/**
 * @param {Map<string, number>} points
 * @param {School["settings"]} settings
 */
export function countCrunches(points, settings) {
  return [...points].filter(([date, due]) => isCrunch(due, points.get(addDays(date, -1)) ?? 0, settings)).length;
}

// What changes if "extra" points are added on a day: { crunches, above }, where crunches
// counts crunch days and above counts points over the limit.
/**
 * @param {Map<string, number>} points
 * @param {{ date: string, dayBefore: string, dayAfter: string }} day
 * @param {number} extra
 * @param {School["settings"]} settings
 */
function effectOfAdding(points, { date, dayBefore, dayAfter }, extra, settings) {
  const before = points.get(dayBefore) ?? 0;
  const due = points.get(date) ?? 0;
  const after = points.get(dayAfter) ?? 0;
  const effect = { crunches: 0, above: 0 };
  const count = (/** @type {number} */ dueNow, /** @type {number} */ sign) => {
    for (const above of [pointsAbove(dueNow, before, settings), pointsAbove(after, dueNow, settings)]) {
      if (above > 0) effect.crunches += sign;
      effect.above += sign * above;
    }
  };
  count(due + extra, 1);
  count(due, -1);
  return effect;
}

const withNeighbours = (/** @type {string} */ date) => ({
  date,
  dayBefore: addDays(date, -1),
  dayAfter: addDays(date, 1),
});

// Tries a list of work on each date. The list is one piece of work, or the same
// test for several classes. All of it must be on the same date now.
// Returns [{ date, change, above, helped, hurt, eased, piled, worst }] where
//   change = crunch days added compared with today's plan (below zero is better)
//   above  = points over the limit added (below zero means the bad days get lighter)
//   helped / hurt = number of students with fewer / more crunch days than now
//   eased  = number of students with fewer points over the limit
//   piled  = students already in a crunch on that date, who would get even more work
//   worst  = crunch days left for the student in these classes who has the most
// Work that isn't in the school yet is compared with not having it at all.
// Pass "everyone" when calling this many times, so the points are only added up once.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string[]} dates
 * @param {Map<string, Tally>} [everyone]
 * @returns {DateOption[]}
 */
export function tryDates(school, items, dates, everyone = pointsByStudent(school)) {
  const { settings } = school;
  const isPlanned = school.work.some((item) => item.id === items[0].id);
  const now = withNeighbours(items[0].date);

  const ownPoints = new Map(); // student -> points this work is worth to them
  for (const item of items) {
    for (const student of school.courses[item.course] ?? []) {
      ownPoints.set(student, (ownPoints.get(student) ?? 0) + settings.points[item.type]);
    }
  }
  const students = [...ownPoints].map(([student, own]) => {
    const { points, crunches } = tallyOf(everyone, student);
    if (!isPlanned) return { own, others: points, crunches, removed: { crunches: 0, above: 0 } };
    const others = new Map(points); // a copy without this work
    others.set(now.date, (others.get(now.date) ?? 0) - own);
    return { own, others, crunches, removed: effectOfAdding(others, now, own, settings) };
  });

  return dates.map(withNeighbours).map((day) => {
    const result = { date: day.date, change: 0, above: 0, helped: 0, hurt: 0, eased: 0, piled: 0, worst: 0 };
    for (const { own, others, crunches, removed } of students) {
      const added = effectOfAdding(others, day, own, settings);
      const change = added.crunches - removed.crunches;
      const above = added.above - removed.above;
      result.change += change;
      result.above += above;
      if (above < 0) result.eased += 1;
      result.worst = Math.max(result.worst, crunches + change);
      if (change < 0) result.helped += 1;
      if (change > 0) result.hurt += 1;
      if (isCrunch(others.get(day.date) ?? 0, others.get(day.dayBefore) ?? 0, settings)) result.piled += 1;
    }
    return result;
  });
}

// Is this worth doing? Fewer crunch days always is. If three tests share a day, moving
// one of them clears nothing yet, but the day gets lighter, and that is progress too.
/**
 * @param {{ change: number, above: number }} effect
 * @returns {boolean}
 */
export function isBetter({ change, above }) {
  return change < 0 || (change === 0 && above < 0);
}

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

// School days near the work's date, with three limits:
// - Work that is still ahead is never moved into the past.
// - Planned work only comes forward a little. A new test can go anywhere.
// - Months with no work loaded are left out. They would look free only
//   because nobody has entered their work yet.
/**
 * @param {School} school
 * @param {string} date
 * @param {string} today
 * @param {boolean} [isNew]
 * @returns {string[]}
 */
export function nearbyDates(school, date, today, isNew = false) {
  let [oldest, newest] = [date, date];
  for (const other of school.work) {
    if (other.date < oldest) oldest = other.date;
    if (other.date > newest) newest = other.date;
  }
  const start = monthOf(oldest) + "-01";
  const end = addDays(addMonths(monthOf(newest), 1) + "-01", -1);
  const latest = (/** @type {string[]} */ ...dates) => dates.sort()[dates.length - 1];
  const earliest = (/** @type {string[]} */ ...dates) => dates.sort()[0];
  const first = latest(addDays(date, -SEARCH_DAYS), start, date >= today ? addDays(today, 1) : start); // a test can't move to today
  const last = earliest(addDays(date, SEARCH_DAYS), end);
  return schoolDays(first, last, school.closedDays).filter(
    (day) => isNew || day >= date || canBringForward(school, date, day, today),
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
 * @returns {DateOption[]}
 */
export function rankDates(school, items, today, everyone) {
  const from = items[0].date;
  const isNew = !school.work.some((item) => item.id === items[0].id);
  const dates = nearbyDates(school, from, today, isNew).filter((date) => !classWithoutLesson(school, items, date));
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

// The first class that doesn't meet on this weekday, or undefined if they all do. A school only
// fills this in for classes that don't meet every day.
/**
 * @param {School} school
 * @param {Work[]} items
 * @param {string} date
 * @returns {string | undefined}
 */
export function classWithoutLesson({ meets = {} }, items, date) {
  return items.map((item) => item.course).find((course) => meets[course] && !meets[course].includes(weekdayOf(date)));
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
    .filter((option) => isBetter(option) || mustMove(school, items))
    .filter((option) => fitsWeek(school, items, option.date) || mustMove(school, items))
    .slice(0, count);
}

/**
 * @param {School} school
 * @param {string[]} ids
 * @param {string} date
 * @returns {School}
 */
export function moveWork(school, ids, date) {
  return { ...school, work: school.work.map((item) => (ids.includes(item.id) ? { ...item, date } : item)) };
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
  for (const { ids, to } of step) {
    const items = school.work.filter((item) => ids.includes(item.id));
    const away = classWithoutLesson(school, items, to);
    if (away) return `${away} doesn't meet on a ${WEEKDAYS[weekdayOf(to)]}.`;
  }
  const isTooSoon = step.some(({ from, to }) => to < from && !canBringForward(school, from, to, today));
  return (
    stepProblem(school, step, today) ??
    (isTooSoon ? "That is too early for this test." : null) ??
    (weekChange(school, step) > 0 ? "That gives students too many tests in one week." : null)
  );
}

// ---- Steps ----
// A "step" is a list of moves that only make sense together: one move, or the two
// halves of a swap. Each move is { ids, from, to }.

/**
 * @param {School} school
 * @param {Step} step
 * @returns {School}
 */
export function applyStep(school, step) {
  return step.reduce((result, move) => moveWork(result, move.ids, move.to), school);
}

// What a whole step does: { change, above, helped, hurt, eased }, as in tryDates.
/**
 * @param {School} school
 * @param {Step} step
 * @param {Map<string, Tally>} [everyone]
 * @returns {Effect}
 */
export function rateStep(school, step, everyone = pointsByStudent(school)) {
  const moves = step.map((move) => ({ ...move, items: school.work.filter((item) => move.ids.includes(item.id)) }));
  return rateMoves(school, moves, everyone);
}

// Like rateStep, for moves that already hold their work as "items". Swaps try thousands of these.
/**
 * @param {School} school
 * @param {(Omit<Move, "ids"> & { items: Work[] })[]} moves
 * @param {Map<string, Tally>} everyone
 * @returns {Effect}
 */
export function rateMoves({ courses, settings }, moves, everyone) {
  const { shifts, days } = shiftsOf({ courses, settings }, moves);
  const result = { change: 0, above: 0, helped: 0, hurt: 0, eased: 0 };
  for (const [student, delta] of shifts) {
    const { points } = tallyOf(everyone, student);
    const before = (/** @type {string} */ date) => points.get(date) ?? 0;
    const after = (/** @type {string} */ date) => before(date) + (delta.get(date) ?? 0);
    let change = 0;
    let above = 0;
    for (const { date, dayBefore } of days) {
      const [old, now] = [before, after].map((due) => pointsAbove(due(date), due(dayBefore), settings));
      change += Number(now > 0) - Number(old > 0);
      above += now - old;
    }
    result.change += change;
    result.above += above;
    if (above < 0) result.eased += 1;
    if (change < 0) result.helped += 1;
    if (change > 0) result.hurt += 1;
  }
  return result;
}

// What moves do to everyone's points: { shifts: student -> (date -> points gained or lost), days },
// where days are the only dates that can become, or stop being, overloaded.
/**
 * @param {Pick<School, "courses" | "settings">} school
 * @param {{ items: Work[], from: string, to: string }[]} moves
 */
function shiftsOf({ courses, settings }, moves) {
  /** @type {Map<string, Map<string, number>>} */
  const shifts = new Map();
  for (const { items, from, to } of moves) {
    for (const item of items) {
      const points = settings.points[item.type];
      for (const student of courses[item.course] ?? []) {
        const delta = shifts.get(student) ?? new Map();
        shifts.set(student, delta);
        delta.set(from, (delta.get(from) ?? 0) - points);
        delta.set(to, (delta.get(to) ?? 0) + points);
      }
    }
  }
  const dates = new Set(moves.flatMap(({ from, to }) => [from, addDays(from, 1), to, addDays(to, 1)]));
  return { shifts, days: [...dates].map(withNeighbours) };
}

// The students a step gives an overloaded day they don't have now.
/**
 * @param {School} school
 * @param {Step} step
 * @param {Map<string, Tally>} everyone
 * @returns {Set<string>}
 */
export function newlyOverloaded(school, step, everyone = pointsByStudent(school)) {
  const moves = step.map((move) => ({ ...move, items: school.work.filter((item) => move.ids.includes(item.id)) }));
  const { shifts, days } = shiftsOf(school, moves);
  const students = new Set();
  for (const [student, delta] of shifts) {
    const { points } = tallyOf(everyone, student);
    const before = (/** @type {string} */ day) => points.get(day) ?? 0;
    const after = (/** @type {string} */ day) => before(day) + (delta.get(day) ?? 0);
    const isNew = days.some(
      ({ date, dayBefore }) =>
        isCrunch(after(date), after(dayBefore), school.settings) &&
        !isCrunch(before(date), before(dayBefore), school.settings),
    );
    if (isNew) students.add(student);
  }
  return students;
}

// What a step does to one day: { left, cleared }. "left" says how many more or fewer students are
// overloaded on it, and "cleared" lists those it clears without giving them another bad day.
/**
 * @param {School} school
 * @param {Step} step
 * @param {string} date
 * @param {Map<string, Tally>} everyone
 * @returns {{ left: number, cleared: string[] }}
 */
export function rateOneDay(school, step, date, everyone) {
  const { settings } = school;
  const moves = step.map((move) => ({ ...move, items: school.work.filter((item) => move.ids.includes(item.id)) }));
  const { shifts, days } = shiftsOf(school, moves);
  let left = 0;
  const cleared = [];
  for (const [student, delta] of shifts) {
    const { points } = tallyOf(everyone, student);
    const before = (/** @type {string} */ day) => points.get(day) ?? 0;
    const after = (/** @type {string} */ day) => before(day) + (delta.get(day) ?? 0);
    const changes = days.map((day) => ({
      date: day.date,
      was: isCrunch(before(day.date), before(day.dayBefore), settings),
      is: isCrunch(after(day.date), after(day.dayBefore), settings),
    }));
    const that = changes.find((day) => day.date === date);
    if (!that || that.was === that.is) continue;
    left += that.is ? 1 : -1;
    if (that.was && !changes.some(({ was, is }) => is && !was)) cleared.push(student);
  }
  return { left, cleared };
}
