// The slow sums, by name. A big school's run in a background worker, so the page never freezes.
// A small school's run right away. Both use this list, so the answers are always the same.

import { crunchReport } from "./load.js";
import { findSwap, planDay, planMonth } from "./plan.js";
import { countVotes, makeOffers } from "./requests.js";
import { applyStep } from "./suggest.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// The plan for a month, and what following the student votes costs: how many more overloaded days
// it leaves than ignoring them, or null if no votes count yet.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip: string[], withVotes: boolean }} options
 */
function planWithVotes(school, { month, today, skip, withVotes }) {
  const { voted, unwanted } = countVotes(school, today);
  const ignoring = planMonth(school, { month, today, skip });
  if (voted.length + unwanted.size === 0) return { ...ignoring, votesCost: null };
  const following = planMonth(school, { month, today, skip, voted, unwanted });
  const left = (/** @type {{ steps: Step[] }} */ { steps }) => crunchReport(steps.reduce(applyStep, school)).total;
  return { ...(withVotes ? following : ignoring), votesCost: left(following) - left(ignoring) };
}

/** @type {Record<string, (school: School, ...options: any[]) => any>} */
export const JOBS = {
  planMonth: planWithVotes,
  planDay: (school, day, options) => ({ steps: planDay(school, day, options) }),
  makeOffers,
  findSwap,
};
