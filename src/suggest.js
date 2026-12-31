// Finds better dates by trying them. For each possible date, CrunchCast lifts
// the work out of the calendar, puts it down on that date, and compares.
//
// Moving work can only change four days for a student: the old date, the new
// date, and the day after each. Checking just those, instead of counting the
// whole calendar again, keeps this quick for a school with 1,500 students.

import { addDays, addMonths, daysBetween, monthOf, schoolDays } from "./dates.js";
import { crunchReport, groupWork, isCrunch, pointsByDate, workByStudent } from "./load.js";

export const SEARCH_DAYS = 7; // look up to a week either side

// Map of student -> { points: (date -> points due), crunches: how many crunch days they have }.
function pointsByStudent(school) {
  return new Map([...workByStudent(school)].map(([student, work]) => {
    const points = pointsByDate(work, school.settings);
    const crunches = [...points].filter(([date, due]) => isCrunch(due, points.get(addDays(date, -1)) ?? 0, school.settings)).length;
    return [student, { points, crunches }];
  }));
}

// How many crunch days appear if "extra" points are added on a day?
function crunchesAdded(points, { date, dayBefore, dayAfter }, extra, settings) {
  const before = points.get(dayBefore) ?? 0;
  const due = points.get(date) ?? 0;
  const after = points.get(dayAfter) ?? 0;
  const count = (dueNow) => Number(isCrunch(dueNow, before, settings)) + Number(isCrunch(after, dueNow, settings));
  return count(due + extra) - count(due);
}

const withNeighbours = (date) => ({ date, dayBefore: addDays(date, -1), dayAfter: addDays(date, 1) });

// Tries a list of work on each date. The list is one piece of work, or the same
// test for several classes. All of it must be on the same date now.
// Returns [{ date, change, helped, hurt, piled, worst }] where
//   change = crunch days added compared with today's plan (below zero is better)
//   helped / hurt = number of students with fewer / more crunch days than now
//   piled  = students already in a crunch on that date, who would get even more work
//   worst  = crunch days left for the student in these classes who has the most
// Work that isn't in the school yet is compared with not having it at all.
// Pass "everyone" when calling this many times, so the points are only added up once.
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
    const { points, crunches } = everyone.get(student);
    if (!isPlanned) return { own, others: points, crunches, removed: 0 };
    const others = new Map(points); // a copy without this work
    others.set(now.date, others.get(now.date) - own);
    return { own, others, crunches, removed: crunchesAdded(others, now, own, settings) };
  });

  return dates.map(withNeighbours).map((day) => {
    const result = { date: day.date, change: 0, helped: 0, hurt: 0, piled: 0, worst: 0 };
    for (const { own, others, crunches, removed } of students) {
      const change = crunchesAdded(others, day, own, settings) - removed;
      result.change += change;
      result.worst = Math.max(result.worst, crunches + change);
      if (change < 0) result.helped += 1;
      if (change > 0) result.hurt += 1;
      if (isCrunch(others.get(day.date) ?? 0, others.get(day.dayBefore) ?? 0, settings)) result.piled += 1;
    }
    return result;
  });
}

// School days near the work's date, with two limits:
// - Work that is still ahead is never moved into the past.
// - Months with no work loaded are left out. They would look free only
//   because nobody has entered their work yet.
export function nearbyDates(school, date, today) {
  const loaded = [date, ...school.work.map((other) => other.date)].sort();
  const start = monthOf(loaded[0]) + "-01";
  const end = addDays(addMonths(monthOf(loaded.at(-1)), 1) + "-01", -1);
  const latest = (...dates) => dates.sort().at(-1);
  const earliest = (...dates) => dates.sort()[0];
  const first = latest(addDays(date, -SEARCH_DAYS), start, date >= today ? addDays(today, 1) : start); // a test can't move to today
  const last = earliest(addDays(date, SEARCH_DAYS), end);
  return schoolDays(first, last, school.closedDays);
}

function shift(from, option) {
  return Math.abs(daysBetween(from, option.date));
}

// Best first: fewest crunch days in total. If that's a tie, the date that is kindest to
// the student who has it worst, then least piled on overloaded students, then closest to the date the teacher wanted, then the later one.
export function rankDates(school, items, today, everyone) {
  const from = items[0].date;
  return tryDates(school, items, nearbyDates(school, from, today), everyone)
    .sort((a, b) => a.change - b.change || a.worst - b.worst || a.piled - b.piled || shift(from, a) - shift(from, b) || b.date.localeCompare(a.date));
}

// Work on a no-school day has to go somewhere, even if no date is better.
function mustMove(school, items) {
  return school.closedDays.includes(items[0].date);
}

// The few dates worth showing: the best ones that beat the current date.
// Work that has already happened gets none.
export function suggestDates(school, items, today, count = 3) {
  if (items[0].date < today) return [];
  return rankDates(school, items, today)
    .filter((option) => option.change < 0 || mustMove(school, items))
    .slice(0, count);
}

export function moveWork(school, ids, date) {
  return { ...school, work: school.work.map((item) => (ids.includes(item.id) ? { ...item, date } : item)) };
}

// Finds a few moves that help the most: [{ ids, from, to }].
// This is a "greedy" search: take the single best move, apply it, look again.
// It is quick and easy to follow, but it does not promise the perfect plan.
// With laterOnly, no test comes sooner than planned, so nobody loses time to prepare.
// Moves stay inside the month, so the problem isn't just pushed into the next one.
export function planMoves(school, { month, today, laterOnly = false, maxMoves = 5 }) {
  const moves = [];
  const movable = groupWork(school.work, school.courses)
    .filter((items) => items[0].date.startsWith(month) && items[0].date >= today && !items.some((item) => item.fixed));
  let plan = school;

  while (moves.length < maxMoves) {
    const everyone = pointsByStudent(plan);
    let best = null;
    for (const items of movable) {
      const urgent = mustMove(school, items);
      const option = rankDates(plan, items, today, everyone)
        .find((choice) => choice.date.startsWith(month) && !(laterOnly && choice.date < items[0].date));
      if (!option || (option.change >= 0 && !urgent)) continue;
      const move = { items, urgent, change: option.change, to: option.date, shift: shift(items[0].date, option) };
      if (!best || isBetterMove(move, best)) best = move;
    }
    if (!best) break;
    const ids = best.items.map((item) => item.id);
    moves.push({ ids, from: best.items[0].date, to: best.to });
    movable.splice(movable.indexOf(best.items), 1); // each test moves once at most
    plan = moveWork(plan, ids, best.to);
  }
  return moves;
}

// Work on no-school days first, then the biggest drop, then the shortest move.
function isBetterMove(a, b) {
  if (a.urgent !== b.urgent) return a.urgent;
  return a.change < b.change || (a.change === b.change && a.shift < b.shift);
}

// ---- Swaps ----
// A "step" is a list of moves that only make sense together: one move, or the two
// halves of a swap. Each move is { ids, from, to }.

export function applyStep(school, step) {
  return step.reduce((result, move) => moveWork(result, move.ids, move.to), school);
}

// What a whole step does: { change, helped, hurt }, as in tryDates.
export function rateStep(school, step, everyone = pointsByStudent(school)) {
  const { settings } = school;
  const shifts = new Map(); // student -> (date -> points gained or lost)
  for (const { ids, from, to } of step) {
    for (const item of school.work.filter((other) => ids.includes(other.id))) {
      const points = settings.points[item.type];
      for (const student of school.courses[item.course] ?? []) {
        if (!shifts.has(student)) shifts.set(student, new Map());
        const shift = shifts.get(student);
        shift.set(from, (shift.get(from) ?? 0) - points);
        shift.set(to, (shift.get(to) ?? 0) + points);
      }
    }
  }
  // Only these dates can become, or stop being, a crunch day.
  const dates = new Set(step.flatMap(({ from, to }) => [from, addDays(from, 1), to, addDays(to, 1)]));
  const days = [...dates].map(withNeighbours);
  const result = { change: 0, helped: 0, hurt: 0 };
  for (const [student, shift] of shifts) {
    const { points } = everyone.get(student);
    const before = (date) => points.get(date) ?? 0;
    const after = (date) => before(date) + (shift.get(date) ?? 0);
    const count = (due) => days.filter(({ date, dayBefore }) => isCrunch(due(date), due(dayBefore), settings)).length;
    const change = count(after) - count(before);
    result.change += change;
    if (change < 0) result.helped += 1;
    if (change > 0) result.hurt += 1;
  }
  return result;
}

const SWAP_STARTS = 20; // a swap must fix a bad day, so start from the work with the most overloaded students

// Finds the best swap: two tests that trade dates, and together do more than either
// could alone. Moving one test at a time never finds these.
// Returns { step, change, alone: [best change for each on its own] }, or null.
// Pass "ids" to only look at swaps for that work. Work in "skip" is left alone.
export function findSwap(school, { month, today, ids = null, skip = [] }) {
  const everyone = pointsByStudent(school);
  const { studentsByDay } = crunchReport(school);
  const overloaded = (items) => {
    const students = new Set(items.flatMap((item) => school.courses[item.course] ?? []));
    return (studentsByDay.get(items[0].date) ?? []).filter((student) => students.has(student)).length;
  };
  const groups = groupWork(school.work, school.courses).filter((items) => items[0].date.startsWith(month)
    && items[0].date > today && !school.closedDays.includes(items[0].date)
    && !items.some((item) => item.fixed || skip.includes(item.id)));
  const starts = ids
    ? groups.filter((items) => items.some((item) => ids.includes(item.id)))
    : [...groups].sort((a, b) => overloaded(b) - overloaded(a)).slice(0, SWAP_STARTS);

  const swaps = [];
  for (const first of starts) {
    for (const second of groups) {
      const [a, b] = [first[0].date, second[0].date];
      if (a === b || Math.abs(daysBetween(a, b)) > SEARCH_DAYS) continue;
      const step = [
        { ids: first.map((item) => item.id), from: a, to: b },
        { ids: second.map((item) => item.id), from: b, to: a },
      ];
      const { change } = rateStep(school, step, everyone);
      if (change < 0) swaps.push({ step, change, groups: [first, second] });
    }
  }
  swaps.sort((a, b) => a.change - b.change);
  for (const { step, change, groups: pair } of swaps) {
    const alone = pair.map((items) => Math.min(0, rankDates(school, items, today, everyone)[0]?.change ?? 0));
    if (change < Math.min(...alone)) return { step, change, alone };
  }
  return null;
}
