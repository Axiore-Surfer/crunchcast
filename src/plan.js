// Plans: which moves and swaps to ask for, out of everything suggest.js can try.

import { addDays, daysBetween, monthOf } from "./dates.js";
import { allStudents, crunchReport, groupWork } from "./load.js";
import {
  applyStep,
  canBringForward,
  countCrunches,
  isBetter,
  moveWork,
  mustMove,
  pointsByStudent,
  rankDates,
  rateMoves,
  rateStep,
  SEARCH_DAYS,
  shift,
} from "./suggest.js";

/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {{ items: import("./types.js").Work[], urgent: boolean, change: number, above: number, to: string, shift: number }} BestMove */

// ---- Single moves ----

// Finds a few moves that help the most: [{ ids, from, to }].
// This is a "greedy" search: take the single best move, apply it, look again.
// It is quick and easy to follow, but it does not promise the perfect plan.
// Moves stay inside the month, so the problem isn't just pushed into the next one.
// Work in "skip" is left alone, such as tests a teacher has already been asked about.
/**
 * @param {School} school
 * @param {{ month: string, today: string, maxMoves?: number, skip?: string[] }} options
 * @returns {Move[]}
 */
export function planMoves(school, { month, today, maxMoves = 5, skip = [] }) {
  const moves = [];
  const movable = new Set(
    groupWork(school.work, school.courses).filter(
      (items) =>
        items[0].date.startsWith(month) &&
        items[0].date >= today &&
        !items.some((item) => item.fixed || skip.includes(item.id)),
    ),
  );
  const everyone = pointsByStudent(school);
  const found = new Map(); // work -> its best move, kept until something near it changes
  let plan = school;

  while (moves.length < maxMoves) {
    /** @type {BestMove | null} */
    let best = null;
    for (const items of movable) {
      if (!found.has(items)) found.set(items, bestMove(plan, items, { month, today, everyone }));
      const move = found.get(items);
      if (move && (!best || isBetterMove(move, best))) best = move;
    }
    if (!best) break;
    const { items, to } = /** @type {BestMove} */ (best);
    const ids = items.map((item) => item.id);
    moves.push({ ids, from: items[0].date, to });
    movable.delete(items); // each test moves once at most
    plan = moveWork(plan, ids, to);
    // Only students in these classes changed, so only tests they take need another look.
    const changed = shiftPoints(everyone, school, items, to);
    const touched = new Set(
      Object.keys(school.courses).filter((course) => school.courses[course].some((student) => changed.has(student))),
    );
    for (const other of movable) if (other.some((item) => touched.has(item.course))) found.delete(other);
  }
  return moves;
}

// The best move for one test, or null if moving it doesn't help.
function bestMove(school, items, { month, today, everyone }) {
  const from = items[0].date;
  const urgent = mustMove(school, items);
  const option = rankDates(school, items, today, everyone).find(
    (choice) => choice.date.startsWith(month) && (urgent || isBetter(choice)),
  );
  return option
    ? { items, urgent, change: option.change, above: option.above, to: option.date, shift: shift(from, option) }
    : null;
}

// Moves these points in everyone's totals. Returns the students it changed.
function shiftPoints(everyone, { courses, settings }, items, to) {
  const changed = new Set();
  for (const item of items) {
    for (const student of courses[item.course] ?? []) {
      const { points } = everyone.get(student);
      points.set(item.date, points.get(item.date) - settings.points[item.type]);
      points.set(to, (points.get(to) ?? 0) + settings.points[item.type]);
      changed.add(student);
    }
  }
  for (const student of changed) everyone.get(student).crunches = countCrunches(everyone.get(student).points, settings);
  return changed;
}

// Work on no-school days first, then the biggest drop, then the shortest move.
export function isBetterMove(a, b) {
  if (a.urgent !== b.urgent) return a.urgent;
  return (a.change - b.change || a.above - b.above || a.shift - b.shift) < 0;
}

// ---- Swaps ----

const SWAP_STARTS = 20; // a swap must fix a bad day, so start from the work with the most overloaded students

// Finds the best swap: two tests that trade dates, and together do more than either
// could alone. Moving one test at a time never finds these.
// Returns { step, change, alone: [best change for each on its own] }, or null.
// Pass "ids" to only look at swaps for that work. Work in "skip" is left alone.
// One half has to be in the month. The other can be just across its edge.
/**
 * @param {School} school
 * @param {{ month: string, today: string, ids?: string[] | null, skip?: string[] }} options
 * @returns {{ step: Step, change: number, alone: number[] } | null}
 */
export function findSwap(school, { month, today, ids = null, skip = [] }) {
  const everyone = pointsByStudent(school);
  const { studentsByDay } = crunchReport(school);
  const overloaded = (items) => {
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
    .slice(0, SWAP_STARTS);

  const swaps = [];
  for (const first of starts) {
    for (const second of groups) {
      const [a, b] = [first[0].date, second[0].date];
      if (a === b || Math.abs(daysBetween(a, b)) > SEARCH_DAYS) continue;
      const [sooner, later] = [a, b].sort();
      if (!canBringForward(school, later, sooner, today)) continue; // one half always comes forward
      const { change } = rateMoves(
        school,
        [
          { items: first, from: a, to: b },
          { items: second, from: b, to: a },
        ],
        everyone,
      );
      if (change < 0) swaps.push({ change, pair: [first, second] });
    }
  }
  swaps.sort((a, b) => a.change - b.change);
  for (const { change, pair } of swaps) {
    const alone = pair.map((items) => Math.min(0, rankDates(school, items, today, everyone)[0]?.change ?? 0));
    const step = pair.map((items, index) => ({
      ids: items.map((item) => item.id),
      from: items[0].date,
      to: pair[1 - index][0].date,
    }));
    if (change < Math.min(...alone)) return { step, change, alone };
  }
  return null;
}

// ---- Whole plans ----

const MOST_TESTS = 7; // every test that moves means asking a teacher
const SMALL = 500; // students. Above this, going over a plan again would take several seconds

// A plan for the month. It makes one plan with single moves only, and one that starts with
// the best swap, each moving up to seven tests. It keeps the one that leaves fewer crunch days.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip?: string[] }} options
 * @returns {{ swap: { step: Step, change: number, alone: number[] } | null, steps: Step[] }}
 */
export function planMonth(school, { month, today, skip = [] }) {
  const planFrom = (swap) => {
    const first = swap?.step ?? [];
    const start = applyStep(school, first);
    const options = { month, today, skip: [...skip, ...idsOf(first)] };
    const greedy = planMoves(start, { ...options, maxMoves: MOST_TESTS - first.length });
    const moves = allStudents(school).length <= SMALL ? improve(start, greedy, options) : greedy;
    return {
      swap,
      steps: [...(swap ? [first] : []), ...moves.map((move) => [move])],
      left: crunchReport(applyStep(start, moves)).total,
    };
  };
  const swap = findSwap(school, { month, today, skip });
  const plans = [planFrom(null), ...(swap ? [planFrom(swap)] : [])];
  const tests = (plan) => plan.steps.flat().length;
  const [best] = plans.sort((a, b) => a.left - b.left || tests(a) - tests(b));
  return { swap: best.swap, steps: allStudents(school).length <= SMALL ? bestFirst(school, best.steps) : best.steps };
}

// Puts the steps that do the most at the front, so a planner can stop after any of them.
function bestFirst(school, steps) {
  const waiting = [...steps];
  const sorted = [];
  for (let plan = school; waiting.length > 0;) {
    const everyone = pointsByStudent(plan);
    const rated = waiting
      .map((step) => ({ step, ...rateStep(plan, step, everyone) }))
      .sort((a, b) => a.change - b.change || a.above - b.above);
    const [{ step }] = rated;
    waiting.splice(waiting.indexOf(step), 1);
    sorted.push(step);
    plan = applyStep(plan, step);
  }
  return sorted;
}

const idsOf = (step) => step.flatMap((move) => move.ids);

// Goes over a finished plan again. It takes each move out and looks for a better one to put
// in its place, now that the others are known, until nothing gets better.
function improve(school, moves, { month, today, skip }) {
  let plan = moves;
  let left = crunchReport(applyStep(school, plan)).total;
  for (let changed = true; changed;) {
    changed = false;
    for (const move of plan) {
      const others = plan.filter((other) => other !== move);
      const without = applyStep(school, others);
      const [better] = planMoves(without, { month, today, maxMoves: 1, skip: [...skip, ...idsOf(others)] });
      const total = better ? crunchReport(applyStep(without, [better])).total : Infinity;
      if (total >= left) continue;
      plan = [...others, better];
      left = total;
      changed = true;
      break; // start again with the new plan
    }
  }
  return plan;
}

// Ways to make one day lighter, best first: [{ step, ...effect }]. Each works on its own.
// Only work that counts toward that day can help.
/**
 * @param {School} school
 * @param {string} date
 * @param {{ today: string, skip?: string[], count?: number, withSwap?: boolean }} options
 * @returns {(Effect & { step: Step })[]}
 */
export function dayOptions(school, date, { today, skip = [], count = 3, withSwap = true }) {
  const counts = (item) => item.date === date || (school.settings.countDayBefore && item.date === addDays(date, -1));
  const groups = groupWork(school.work.filter(counts), school.courses).filter(
    (items) => items[0].date > today && !items.some((item) => item.fixed || skip.includes(item.id)),
  );
  const everyone = pointsByStudent(school);
  const steps = groups
    .map((items) => bestMove(school, items, { month: monthOf(items[0].date), today, everyone }))
    .filter((move) => move !== null)
    .map(({ items, to }) => [{ ids: items.map((item) => item.id), from: items[0].date, to }]);
  const swap = withSwap
    ? findSwap(school, { month: monthOf(date), today, ids: groups.flat().map((item) => item.id), skip })
    : null;
  const options = [...steps, ...(swap ? [swap.step] : [])]
    .map((step) => ({ step, ...rateStep(school, step, everyone) }))
    .filter((option) => option.above < 0)
    .sort((a, b) => a.change - b.change || a.above - b.above);
  const now = overloadedOn(school, date);
  const useful = [];
  for (const option of options) {
    // counting the whole school again is slow, so stop when there are enough
    if (useful.length < count && overloadedOn(applyStep(school, option.step), date) < now + Number(option.change < 0))
      useful.push(option);
  }
  return useful;
}

const overloadedOn = (school, date) => crunchReport(school).studentsByDay.get(date)?.length ?? 0;

// Several steps that make one day lighter together, each on top of the ones before it.
/**
 * @param {School} school
 * @param {string} date
 * @param {{ today: string, skip?: string[], maxSteps?: number }} options
 * @returns {Step[]}
 */
export function planDay(school, date, { today, skip = [], maxSteps = 3 }) {
  const steps = [];
  let plan = school;
  while (steps.length < maxSteps && overloadedOn(plan, date) > 0) {
    // One trade is enough to ask for, and looking for more is slow in a big school.
    const [best] = dayOptions(plan, date, {
      today,
      skip: [...skip, ...idsOf(steps.flat())],
      count: 1,
      withSwap: steps.length === 0,
    });
    if (!best) break;
    steps.push(best.step);
    plan = applyStep(plan, best.step);
  }
  return steps;
}

// What the chosen steps of a plan do, made one at a time: { school, effects }, where
// effects says what each step adds to the ones before it.
/**
 * @param {School} school
 * @param {Step[]} steps
 * @returns {{ school: School, effects: Map<Step, Effect> }}
 */
export function followPlan(school, steps) {
  const effects = new Map();
  let plan = school;
  for (const step of steps) {
    effects.set(step, rateStep(plan, step));
    plan = applyStep(plan, step);
  }
  return { school: plan, effects };
}
