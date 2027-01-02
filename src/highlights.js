// The two changes worth showing first: the best single move, which needs one teacher, and the best
// trade, which needs two. Both leave out what students are against. And the question worth asking students:
// which of two good changes they would pick for the hardest day.

import { rateStep } from "./effects.js";
import { dayOptions, planMoves } from "./plan.js";
import { findSwap } from "./trades.js";
import { askedIds } from "./answers.js";
import { crunchReport } from "./load.js";
import { countVotes, planWithVotes } from "./votes.js";

/** @typedef {{ date: string, students: number, tests: string[] }} Question */
/** @typedef {{ question?: Question | null, single: { step: import("./types.js").Step, change: number } | null, trade: import("./types.js").Swap | null, left?: { following: number, ignoring: number } | null }} Highlights */

const DAYS_TO_TRY = 3;

/**
 * @param {import("./types.js").School} school
 * @param {{ month: string, today: string, withPlans?: boolean }} options withPlans also works out what the votes cost
 * @returns {Highlights}
 */
export function findHighlights(school, { month, today, withPlans = false }) {
  const options = { month, today, skip: askedIds(school), unwanted: countVotes(school, today).unwanted };
  // A test on a no-school day has to move whatever happens, but that doesn't make it the best move.
  const step = planMoves(school, { ...options, maxMoves: 1, urgentFirst: false });
  const { change } = rateStep(school, step);
  const choices = withPlans
    ? planWithVotes(school, { month, today, skip: options.skip, withVotes: true }).choices
    : null;
  const left = choices && { following: choices.following.left, ignoring: choices.ignoring.left };
  const question = (school.requests ?? []).length === 0 ? bestQuestion(school, options) : null; // they weren't asked yet
  return { question, left, single: change < 0 ? { step, change } : null, trade: findSwap(school, options) };
}

// The hardest day this month that two different tests could make lighter. If there is no real choice,
// there is nothing to ask.
/**
 * @param {import("./types.js").School} school
 * @param {{ month: string, today: string, skip: string[] }} options
 * @returns {Question | null}
 */
function bestQuestion(school, { month, today, skip }) {
  const days = [...crunchReport(school).studentsByDay]
    .filter(([date]) => date.startsWith(month) && date > today && !school.closedDays.includes(date))
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, DAYS_TO_TRY);
  for (const [date, students] of days) {
    const titles = dayOptions(school, date, { today, skip, count: 99, withSwap: false }).map(
      ({ step }) => school.work.find((item) => item.id === step[0].ids[0])?.title ?? "",
    );
    const tests = [...new Set(titles)].slice(0, 2);
    if (tests.length === 2) return { date, students: students.length, tests };
  }
  return null;
}
