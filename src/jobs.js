// The slow sums, by name. They run in a background worker, so the page never freezes. Where workers
// are blocked they run on the page, from this same list, so the answers are always the same.

import { planDay } from "./plan.js";
import { findSwap } from "./trades.js";
import { findHighlights } from "./highlights.js";
import { pendingOffers } from "./answers.js";
import { makeOffers, openMoves, votedOffers } from "./requests.js";
import { planWithVotes } from "./votes.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").OpenMove} OpenMove */
/** @typedef {keyof typeof JOBS} JobName */
/** What a job needs, and what it gives back.
 * @template {JobName} Name
 * @typedef {Parameters<typeof JOBS[Name]>[1]} JobOptions */
/**
 * @template {JobName} Name
 * @typedef {ReturnType<typeof JOBS[Name]>} JobResult */

// Each job takes the school and its options. "JobName" and the types below come from this list, so
// a wrong name or option is an error in the type check.
export const JOBS = {
  planMonth: planWithVotes,
  /** @type {(school: School, options: { day: string, today: string, skip: string[] }) => { steps: Step[] }} */
  planDay: (school, { day, ...options }) => ({ steps: planDay(school, day, options) }),
  /** @type {(school: School, options: { today: string, skip?: string[] }) => { offers: Offer[], moves: OpenMove[] }} */
  makeShare: (school, options) => ({
    offers: [...pendingOffers(school, options.today), ...votedOffers(school, options), ...makeOffers(school, options)],
    moves: openMoves(school, options),
  }),
  findSwap,
  findHighlights,
};

/**
 * @template {JobName} Name
 * @param {Name} name
 * @param {School} school
 * @param {JobOptions<Name>} options
 * @returns {JobResult<Name>}
 */
export function runJob(name, school, options) {
  const job = /** @type {(school: School, options: JobOptions<Name>) => JobResult<Name>} */ (JOBS[name]);
  return job(school, options);
}
