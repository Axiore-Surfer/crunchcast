// The slow sums, by name. A big school's run in a background worker, so the page never freezes.
// A small school's run right away. Both use this list, so the answers are always the same.

import { crunchReport } from "./load.js";
import { findSwap, planDay, planMonth, stepKey } from "./plan.js";
import { countVotes, makeOffers, openMoves } from "./requests.js";
import { applyStep } from "./suggest.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// The plan for a month. If students voted, it also says what each choice leads to, so the planner
// can compare them: { following, ignoring }, each { left, granted, overruled }, or null without votes.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip: string[], withVotes: boolean }} options
 */
function planWithVotes(school, { month, today, skip, withVotes }) {
  const { voted, unwanted, picks, refused } = countVotes(school, today);
  const ignoring = planMonth(school, { month, today, skip });
  if (voted.length + unwanted.size === 0) return { ...ignoring, choices: null };
  const following = planMonth(school, { month, today, skip, voted, unwanted });
  const resultOf = (/** @type {{ steps: Step[] }} */ { steps }) => {
    const keys = new Set(steps.map(stepKey));
    const add = (/** @type {number} */ total, /** @type {number} */ count) => total + count;
    return {
      left: crunchReport(steps.reduce(applyStep, school)).total,
      granted: [...picks].map(([key, count]) => (keys.has(key) ? count : 0)).reduce(add, 0),
      overruled: refused.map(({ offer, harms }) => (keys.has(stepKey(offer.step)) ? harms : 0)).reduce(add, 0),
    };
  };
  return {
    ...(withVotes ? following : ignoring),
    choices: { following: resultOf(following), ignoring: resultOf(ignoring) },
  };
}

/** @type {Record<string, (school: School, ...options: any[]) => any>} */
export const JOBS = {
  planMonth: planWithVotes,
  planDay: (school, day, options) => ({ steps: planDay(school, day, options) }),
  makeShare: (school, options) => ({ offers: makeOffers(school, options), moves: openMoves(school, options) }),
  findSwap,
};
