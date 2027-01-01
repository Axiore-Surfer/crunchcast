// Plans: which moves and swaps to ask for, out of everything suggest.js can try.

import { addDays, daysBetween, monthOf } from "./dates.js";
import { allStudents, crunchReport, groupWork } from "./load.js";
import {
  applyStep,
  bestAlone,
  canBringForward,
  classWithoutLesson,
  countCrunches,
  fitsWeek,
  isBetter,
  moveWork,
  mustMove,
  planProblem,
  pointsByStudent,
  rankDates,
  rateOneDay,
  rateMoves,
  rateStep,
  SEARCH_DAYS,
  shift,
  tallyOf,
} from "./suggest.js";
import { isUnsure } from "./holidays.js";
import { weekChange } from "./weeks.js";

/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Tally} Tally */
/** A trade, and the best each half could do on its own.
 * @typedef {{ step: Step, change: number, alone: number[] }} Swap */
/** @typedef {{ items: import("./types.js").Work[], urgent: boolean, change: number, above: number, to: string, shift: number }} BestMove */

// ---- Single moves ----

// Finds a few moves that help the most: [{ ids, from, to }].
// This is a "greedy" search: take the single best move, apply it, look again.
// It is quick and easy to follow, but it does not promise the perfect plan.
// Moves stay inside the month, so the problem isn't just pushed into the next one.
// Work in "skip" is left alone, such as tests a teacher has already been asked about.
/**
 * @param {School} school
 * @param {{ month: string, today: string, maxMoves?: number, skip?: string[], unwanted?: Set<string>, urgentFirst?: boolean }} options
 * @returns {Move[]}
 */
export function planMoves(school, { month, today, maxMoves = 5, skip = [], unwanted, urgentFirst = true }) {
  const moves = [];
  const movable = new Set(
    groupWork(school.work, school.courses).filter(
      (items) =>
        items[0].date.startsWith(month) &&
        items[0].date > today && // what is due today can't be asked about any more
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
      if (!found.has(items)) found.set(items, bestMove(plan, items, { month, today, everyone, unwanted }));
      const move = found.get(items);
      if (move && (!best || isBetterMove(move, best, urgentFirst))) best = move;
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
/**
 * @param {School} school
 * @param {import("./types.js").Work[]} items
 * @param {{ month: string, today: string, everyone: Map<string, Tally>, unwanted?: Set<string> }} options
 * @returns {BestMove | null}
 */
function bestMove(school, items, { month, today, everyone, unwanted = new Set() }) {
  const from = items[0].date;
  const urgent = mustMove(school, items);
  const options = rankDates(school, items, today, everyone).filter(
    (choice) =>
      choice.date.startsWith(month) &&
      (urgent || (isBetter(choice) && choice.heavy === 0)) && // a light day isn't worth a terrible one
      !unwanted.has(
        moveKey(
          items.map((item) => item.id),
          choice.date,
        ),
      ),
  );
  // Work on a no-school day has to go somewhere, even if the week is full.
  const option = options.find((choice) => fitsWeek(school, items, choice.date)) ?? (urgent ? options[0] : undefined);
  return option
    ? { items, urgent, change: option.change, above: option.above, to: option.date, shift: shift(from, option) }
    : null;
}

// Names a move, or a whole step, to look it up in a list of changes students voted against.
export const moveKey = (/** @type {string[]} */ ids, /** @type {string} */ to) => JSON.stringify([[...ids].sort(), to]);
export const stepKey = (/** @type {Step} */ step) =>
  step
    .map(({ ids, to }) => moveKey(ids, to))
    .sort()
    .join();

// Moves these points in everyone's totals. Returns the students it changed.
/**
 * @param {Map<string, Tally>} everyone
 * @param {School} school
 * @param {import("./types.js").Work[]} items
 * @param {string} to
 */
function shiftPoints(everyone, { courses, settings }, items, to) {
  const changed = new Set();
  for (const item of items) {
    for (const student of courses[item.course] ?? []) {
      const { points } = tallyOf(everyone, student);
      points.set(item.date, (points.get(item.date) ?? 0) - settings.points[item.type]);
      points.set(to, (points.get(to) ?? 0) + settings.points[item.type]);
      changed.add(student);
    }
  }
  for (const student of changed) {
    const tally = tallyOf(everyone, student);
    tally.crunches = countCrunches(tally.points, settings);
  }
  return changed;
}

// Work on no-school days first, then the biggest drop, then the shortest move.
/**
 * @param {BestMove} a
 * @param {BestMove} b
 * @param {boolean} [urgentFirst]
 */
export function isBetterMove(a, b, urgentFirst = true) {
  if (urgentFirst && a.urgent !== b.urgent) return a.urgent;
  return (a.change - b.change || a.above - b.above || a.shift - b.shift) < 0;
}

// ---- Swaps ----

const SWAP_STARTS = 20; // in a big school, start from the work with the most overloaded students only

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
    .slice(0, sizeOf(school) > WORK_FOR_RESTARTS ? SWAP_STARTS : Infinity);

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

// ---- Whole plans ----

export const MOST_TESTS = 7; // every test that moves means asking a teacher
const MOST_RESTARTS = 7;
const WORK_FOR_RESTARTS = 60000; // a bigger school gets fewer, so nobody waits long
const sizeOf = (/** @type {School} */ school) => allStudents(school).length * school.work.length;

// A plan for the month, up to seven tests. What students voted for goes in first, as long as it
// still helps. The rest is planned around it, twice: with single moves only, and starting with
// the best swap. The plan that leaves fewer crunch days wins.
// "voted" lists the steps students picked, most votes first. "unwanted" names moves that more
// students voted against than for, so those are left out.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip?: string[], voted?: Step[], unwanted?: Set<string> }} options
 * @returns {{ swap: Swap | null, steps: Step[], tradeSaves: number }} tradeSaves: how many more days a plan without the swap leaves
 */
export function planMonth(school, { month, today, skip = [], voted = [], unwanted = new Set() }) {
  const picks = stepsToKeep(school, voted, { month, today, skip });
  const start = picks.reduce(applyStep, school);
  const room = MOST_TESTS - picks.flat().length;
  const taken = [...skip, ...idsOf(picks.flat())];
  const planFrom = (/** @type {Swap | null} */ swap) => {
    const first = swap?.step ?? [];
    const options = { month, today, unwanted, skip: [...taken, ...idsOf(first)] };
    const finish = (/** @type {Move[]} */ moves) => {
      const steps = inOrder(school, picks, [...(swap ? [first] : []), ...moves.map((move) => [move])]);
      const after = steps.reduce(applyStep, school);
      const stranded = strandedWork(after, { month, today }).length;
      return { moves, steps, stranded, left: crunchReport(after).total };
    };
    const plan = searchMoves(applyStep(start, first), { ...options, maxMoves: room - first.length }, finish);
    return { ...plan, swap: plan.steps.includes(first) ? swap : null };
  };
  const swap = room < 2 ? null : findSwap(start, { month, today, skip: taken, unwanted });
  const single = planFrom(null);
  const plans = [single, ...(swap ? [planFrom(swap)] : [])];
  const tests = (/** @type {{ steps: Step[] }} */ plan) => plan.steps.flat().length;
  const [best] = plans.sort((a, b) => comparePlans(a, b) || tests(a) - tests(b));
  return { swap: best.swap, steps: best.steps, tradeSaves: single.left - best.left };
}

/** A plan in order, the tests it leaves on a no-school day, and the overloaded days it leaves.
 * @typedef {{ moves: Move[], steps: Step[], stranded: number, left: number }} Finished */
/** @typedef {{ month: string, today: string, skip: string[], unwanted: Set<string>, maxMoves: number }} SearchOptions */

// Tests this month that are still on a no-school day and could be moved.
/**
 * @param {School} school
 * @param {{ month: string, today: string }} options
 */
export function strandedWork(school, { month, today }) {
  const onDaysOff = school.work.filter((item) => school.closedDays.includes(item.date) && monthOf(item.date) === month);
  return groupWork(onDaysOff, school.courses).filter(
    (items) => items[0].date > today && !items.some((item) => item.fixed),
  );
}

// A test on a no-school day can't happen at all, so getting it off there counts before anything else.
const comparePlans = (/** @type {Finished} */ a, /** @type {Finished} */ b) =>
  a.stranded - b.stranded || a.left - b.left;

// Always taking the best next move can lead to a dead end. So this starts again a few times, each
// time without one of the moves it took first, and keeps the best plan of all. "finish" puts a
// list of moves in order and counts what they leave.
/**
 * @param {School} school
 * @param {SearchOptions} options
 * @param {(moves: Move[]) => Finished} finish
 * @returns {Finished}
 */
function searchMoves(school, options, finish) {
  const first = planMoves(school, options);
  const restarts = Math.min(MOST_RESTARTS, Math.floor(WORK_FOR_RESTARTS / sizeOf(school)));
  let best = improve(school, finish(first), options, finish);
  for (const { ids, to } of first.slice(0, restarts)) {
    if (best.left === 0 && best.stranded === 0) break;
    const others = { ...options, unwanted: new Set([...options.unwanted, moveKey(ids, to)]) };
    const next = improve(school, finish(planMoves(school, others)), others, finish);
    if (comparePlans(next, best) < 0) best = next;
  }
  return best;
}

// What students picked comes first, in the order it was checked. Then tests on a no-school day, which
// have to move whatever happens, and then the rest, best first.
/**
 * @param {School} school
 * @param {Step[]} picks
 * @param {Step[]} others
 */
function inOrder(school, picks, others) {
  const mustGo = (/** @type {Step} */ step) => step.some((move) => school.closedDays.includes(move.from));
  const isFree = (/** @type {Step} */ step) => !mustGo(step);
  const begin = [...picks, ...others.filter(mustGo)];
  return [...begin, ...bestFirst(begin.reduce(applyStep, school), others.filter(isFree))];
}

// The voted steps that still help, one after the other, and never the same test twice.
/**
 * @param {School} school
 * @param {Step[]} voted
 * @param {{ month: string, today: string, skip: string[] }} options
 */
function stepsToKeep(school, voted, { month, today, skip }) {
  /** @type {Step[]} */
  const kept = [];
  let plan = school;
  for (const step of voted) {
    const busy = new Set([...skip, ...idsOf(kept.flat())]);
    if (idsOf(step).some((id) => busy.has(id)) || planProblem(plan, step, today)) continue;
    // Votes don't take the room that tests on a no-school day need.
    const urgent = strandedWork(applyStep(plan, step), { month, today }).length;
    if (kept.flat().length + step.length + urgent > MOST_TESTS) continue;
    const effect = rateStep(plan, step);
    if (!step.some((move) => move.from.startsWith(month)) || !isBetter(effect) || effect.heavy > 0) continue;
    kept.push(step);
    plan = applyStep(plan, step);
  }
  return kept;
}

// Puts the steps that do the most at the front, so a planner can stop after any of them.
/**
 * @param {School} school
 * @param {Step[]} steps
 */
function bestFirst(school, steps) {
  const waiting = [...steps];
  const sorted = [];
  for (let plan = school; waiting.length > 0;) {
    const everyone = pointsByStudent(plan);
    const rated = waiting
      .map((step) => ({ step, ...rateStep(plan, step, everyone) }))
      .map((option) => ({ ...option, full: option.heavy > 0 || weekChange(plan, option.step) > 0 }))
      // a move into a full week or day has to wait for the one that makes room
      .sort((a, b) => Number(a.full) - Number(b.full) || a.change - b.change || a.above - b.above);
    const [{ step, full, change, above }] = rated;
    // What is left would break a limit, or does nothing now that the others moved.
    if (full || !isBetter({ change, above })) break;
    waiting.splice(waiting.indexOf(step), 1);
    sorted.push(step);
    plan = applyStep(plan, step);
  }
  return sorted;
}

const idsOf = (/** @type {Step} */ step) => step.flatMap((move) => move.ids);

// Goes over a finished plan again. It takes each move out and fills the gap with something else,
// now that the other moves are known, until nothing gets better.
/**
 * @param {School} school
 * @param {Finished} plan
 * @param {SearchOptions} options
 * @param {(moves: Move[]) => Finished} finish
 * @returns {Finished}
 */
function improve(school, plan, options, finish) {
  for (const move of plan.moves) {
    const others = plan.moves.filter((other) => other !== move);
    const more = planMoves(applyStep(school, others), {
      ...options,
      skip: [...options.skip, ...idsOf(others)],
      unwanted: new Set([...options.unwanted, moveKey(move.ids, move.to)]),
      maxMoves: options.maxMoves - others.length,
    });
    const next = finish([...others, ...more]);
    if (comparePlans(next, plan) < 0) return improve(school, next, options, finish); // go over the new plan
  }
  return plan;
}

// When nothing helps within the limits: the move that would do the most if they didn't count, and which
// limit it breaks. Null if no move would help at all.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip?: string[] }} options
 * @returns {{ step: Step, change: number, heavy: number, overWeek: number } | null}
 */
export function blockedMove(school, { month, today, skip = [] }) {
  const everyone = pointsByStudent(school);
  const options = groupWork(school.work, school.courses)
    .filter(
      (items) =>
        items[0].date.startsWith(month) &&
        items[0].date > today &&
        !items.some((item) => item.fixed || skip.includes(item.id)),
    )
    .map((items) => ({
      items,
      best: rankDates(school, items, today, everyone).find(({ date }) => date.startsWith(month)),
    }))
    .filter(({ best }) => best && best.change < 0)
    .sort((a, b) => (a.best?.change ?? 0) - (b.best?.change ?? 0));
  const [{ items, best } = { items: [], best: null }] = options;
  if (!best) return null;
  const step = [{ ids: items.map((item) => item.id), from: items[0].date, to: best.date }];
  return { step, change: best.change, heavy: best.heavy, overWeek: weekChange(school, step) };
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
  const counts = (/** @type {import("./types.js").Work} */ item) =>
    item.date === date || (school.settings.countDayBefore && item.date === addDays(date, -1));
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
  // It has to help this day, or at least leave it alone and help another.
  const isUseful = (/** @type {Effect & { step: Step }} */ { step, change }) =>
    rateOneDay(school, step, date, everyone).left < Number(change < 0);
  return options.filter(isUseful).slice(0, count);
}

const overloadedOn = (/** @type {School} */ school, /** @type {string} */ date) =>
  crunchReport(school).studentsByDay.get(date)?.length ?? 0;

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
