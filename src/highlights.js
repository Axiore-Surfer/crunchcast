// The two changes worth showing first: the best single move, which needs one teacher, and the best
// trade, which needs two. Both leave out what students are against.

import { askedIds } from "./asks.js";
import { findSwap, planMoves } from "./plan.js";
import { rateStep } from "./suggest.js";
import { countVotes } from "./votes.js";

/** @typedef {{ single: { step: import("./types.js").Step, change: number } | null, trade: import("./types.js").Swap | null }} Highlights */

/**
 * @param {import("./types.js").School} school
 * @param {{ month: string, today: string }} options
 * @returns {Highlights}
 */
export function findHighlights(school, { month, today }) {
  const options = { month, today, skip: askedIds(school), unwanted: countVotes(school, today).unwanted };
  // A test on a no-school day has to move whatever happens, but that doesn't make it the best move.
  const step = planMoves(school, { ...options, maxMoves: 1, urgentFirst: false });
  const { change } = rateStep(school, step);
  return { single: change < 0 ? { step, change } : null, trade: findSwap(school, options) };
}
