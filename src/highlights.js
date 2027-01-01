// The two changes worth showing first: the best single move, which needs one teacher, and the best
// trade, which needs two. Both leave out what students are against.

import { askedIds } from "./asks.js";
import { findSwap, planMoves } from "./plan.js";
import { rateStep } from "./suggest.js";
import { countVotes, planWithVotes } from "./votes.js";

/** @typedef {{ single: { step: import("./types.js").Step, change: number } | null, trade: import("./types.js").Swap | null, left?: { following: number, ignoring: number } | null }} Highlights */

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
  return { left, single: change < 0 ? { step, change } : null, trade: findSwap(school, options) };
}
