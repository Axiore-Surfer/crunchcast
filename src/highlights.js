// The two changes worth showing first: the best single move, which needs one teacher, and the best
// trade, which needs two. Both leave out what students are against.

import { askedIds } from "./asks.js";
import { findSwap, planMoves } from "./plan.js";
import { rateStep } from "./suggest.js";
import { countVotes } from "./votes.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Swap} Swap */
/** @typedef {{ single: { step: import("./types.js").Step, change: number } | null, trade: Swap | null }} Highlights */

/** They are worked out once for each version of the school, which is never changed, only replaced.
 * @type {WeakMap<School, Map<string, Highlights>>} */
const known = new WeakMap();

/**
 * @param {School} school
 * @param {{ month: string, today: string }} options
 * @returns {Highlights}
 */
export function highlights(school, { month, today }) {
  const months = known.get(school) ?? new Map();
  known.set(school, months);
  if (!months.has(month)) {
    const options = { month, today, skip: askedIds(school), unwanted: countVotes(school, today).unwanted };
    const step = planMoves(school, { ...options, maxMoves: 1 });
    const change = rateStep(school, step).change;
    months.set(month, { single: change < 0 ? { step, change } : null, trade: findSwap(school, options) });
  }
  return months.get(month);
}
