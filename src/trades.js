// Trades: two tests that swap dates, and together help more than either could alone.

import { daysBetween } from "./dates.js";
import { pointsByStudent, rateMoves, stepKey } from "./effects.js";
import { isUnsure } from "./holidays.js";
import { allStudents, crunchReport, groupWork } from "./load.js";
import { SEARCH_DAYS, bestAlone, canBringForward, classWithoutLesson } from "./suggest.js";
import { weekChange } from "./weeks.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// A school's size is its students times its tests. From here on, searches look at less, so nobody waits long.
export const BIG = 60000;
export const sizeOf = (/** @type {School} */ school) => allStudents(school).length * school.work.length;

const SWAP_STARTS = 100; // in a big school, start from the work with the most overloaded students only

// Finds the best swap: two tests that trade dates, and together do more than either
// could alone. Moving one test at a time never finds these.
// Returns { step, change, alone: [best change for each on its own] }, or null.
// Pass "ids" to only look at swaps for that work. Work in "skip" is left alone.
// One half has to be in the month. The other can be just across its edge.
/**
 * @param {School} school
 * @param {{ month: string, today: string, ids?: string[] | null, skip?: string[], unwanted?: Set<string> }} options
 * @returns {{ step: Step, change: number, alone: number[] } | null}
 */
export function findSwap(school, { month, today, ids = null, skip = [], unwanted = new Set() }) {
  const everyone = pointsByStudent(school);
  const { studentsByDay } = crunchReport(school);
  const overloaded = (/** @type {import("./types.js").Work[]} */ items) => {
    const students = new Set(items.flatMap((item) => school.courses[item.course] ?? []));
    return (studentsByDay.get(items[0].date) ?? []).filter((student) => students.has(student)).length;
  };
  const groups = groupWork(school.work, school.courses).filter(
    (items) =>
      items[0].date > today &&
      !school.closedDays.includes(items[0].date) &&
      !items.some((item) => item.fixed || skip.includes(item.id)),
  );
  const starts = groups
    .filter((items) => items[0].date.startsWith(month) && (!ids || items.some((item) => ids.includes(item.id))))
    .sort((a, b) => overloaded(b) - overloaded(a))
    .slice(0, sizeOf(school) > BIG ? SWAP_STARTS : Infinity);

  const swaps = [];
  for (const first of starts) {
    for (const second of groups) {
      const [a, b] = [first[0].date, second[0].date];
      if (a === b || Math.abs(daysBetween(a, b)) > SEARCH_DAYS) continue;
      const [sooner, later] = [a, b].sort();
      if (!canBringForward(school, later, sooner, today)) continue; // one half always comes forward
      if (classWithoutLesson(school, first, b) || classWithoutLesson(school, second, a)) continue;
      if (isUnsure(school, a) || isUnsure(school, b)) continue;
      const { change, heavy } = rateMoves(
        school,
        [
          { items: first, from: a, to: b },
          { items: second, from: b, to: a },
        ],
        everyone,
      );
      if (change < 0 && heavy === 0) swaps.push({ change, pair: [first, second] });
    }
  }
  swaps.sort((a, b) => a.change - b.change);
  for (const { change, pair } of swaps) {
    const alone = pair.map((items) => bestAlone(school, items, today, everyone));
    const step = pair.map((items, index) => ({
      ids: items.map((item) => item.id),
      from: items[0].date,
      to: pair[1 - index][0].date,
    }));
    const isUnwanted = unwanted.has(stepKey(step)) || step.some((move) => unwanted.has(stepKey([move])));
    if (!isUnwanted && weekChange(school, step) <= 0 && change < Math.min(...alone)) return { step, change, alone };
  }
  return null;
}
