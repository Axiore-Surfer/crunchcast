// Finds better dates by trying them. For each possible date, CrunchCast moves
// the work there, counts crunch days again, and compares.

import { addDays, daysBetween, schoolDays } from "./dates.js";
import { crunchDays, workByStudent } from "./load.js";

export const SEARCH_DAYS = 7; // look up to a week either side

// Tries one piece of work on each date.
// Only students on that course can be affected, so only they are counted.
// Returns [{ date, crunches, change, helped, hurt }] where
//   crunches = crunch days for this course's students if the work is on that date
//   change   = crunches compared with today's plan (below zero is better)
//   helped / hurt = number of students with fewer / more crunch days than now
// Pass "everyone" when calling this many times, so the lists are only built once.
export function tryDates(school, item, dates, everyone = workByStudent(school)) {
  const classmates = (school.courses[item.course] ?? []).map((student) => {
    const otherWork = everyone.get(student).filter((other) => other.id !== item.id);
    const alreadyPlanned = school.work.some((other) => other.id === item.id);
    const now = alreadyPlanned ? [...otherWork, item] : otherWork;
    return { otherWork, before: crunchDays(now, school.settings).length };
  });

  return dates.map((date) => {
    const result = { date, crunches: 0, change: 0, helped: 0, hurt: 0 };
    for (const { otherWork, before } of classmates) {
      const after = crunchDays([...otherWork, { ...item, date }], school.settings).length;
      result.crunches += after;
      result.change += after - before;
      if (after < before) result.helped += 1;
      if (after > before) result.hurt += 1;
    }
    return result;
  });
}

// School days near the work's date, with two limits:
// - Work that is still ahead is never moved into the past.
// - Dates outside the loaded calendar are left out. They would look free only
//   because nobody has entered their work yet.
export function nearbyDates(school, item, today) {
  const loaded = [item.date, ...school.work.map((other) => other.date)].sort();
  const latest = (...dates) => dates.sort().at(-1);
  const earliest = (...dates) => dates.sort()[0];
  const first = latest(addDays(item.date, -SEARCH_DAYS), loaded[0], item.date >= today ? today : loaded[0]);
  const last = earliest(addDays(item.date, SEARCH_DAYS), loaded.at(-1));
  return schoolDays(first, last, school.closedDays);
}

function shift(item, option) {
  return Math.abs(daysBetween(item.date, option.date));
}

// Best first: fewest crunch days, then closest to the date the teacher wanted.
export function rankDates(school, item, today, everyone) {
  return tryDates(school, item, nearbyDates(school, item, today), everyone)
    .sort((a, b) => a.crunches - b.crunches || shift(item, a) - shift(item, b) || a.date.localeCompare(b.date));
}

// The few dates worth showing: the best ones that beat the current date.
export function suggestDates(school, item, today, count = 3) {
  return rankDates(school, item, today).filter((option) => option.change < 0).slice(0, count);
}

export function moveWork(school, id, date) {
  return { ...school, work: school.work.map((item) => (item.id === id ? { ...item, date } : item)) };
}

// Finds a few moves that help the most.
// This is a "greedy" search: take the single best move, apply it, look again.
// It is quick and easy to follow, but it does not promise the perfect plan.
// Moves stay inside the month, so the problem isn't just pushed into the next one.
export function planMoves(school, { month, today, maxMoves = 5 }) {
  const moves = [];
  let plan = school;

  while (moves.length < maxMoves) {
    const everyone = workByStudent(plan);
    let best = null;
    for (const item of plan.work) {
      const alreadyMoved = moves.some((move) => move.id === item.id);
      if (item.fixed || alreadyMoved || !item.date.startsWith(month)) continue;

      const option = rankDates(plan, item, today, everyone).find((choice) => choice.date.startsWith(month));
      if (!option || option.change >= 0) continue;
      const better = !best || option.change < best.change
        || (option.change === best.change && shift(item, option) < best.shift);
      if (better) best = { ...option, id: item.id, from: item.date, to: option.date, shift: shift(item, option) };
    }
    if (!best) break;
    moves.push(best);
    plan = moveWork(plan, best.id, best.to);
  }
  return moves;
}
