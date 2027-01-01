// The slow sums, by name. A big school's run in a background worker, so the page never freezes.
// A small school's run right away. Both use this list, so the answers are always the same.

import { crunchReport } from "./load.js";
import { findSwap, planDay, planMonth, stepKey } from "./plan.js";
import { pendingOffers } from "./asks.js";
import { countVotes, datesCounted, makeOffers, objectionsIn, openMoves, timeToStudy } from "./requests.js";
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
  const { voted, picks, refused } = countVotes(school, today);
  const wishes = timeToStudy(school, today);
  const ignoring = planMonth(school, { month, today, skip });
  if (voted.length + refused.length + wishes.length === 0) return { ...ignoring, choices: null };
  const notEarlier = new Set(wishes.flatMap(({ date }) => datesCounted(school, date)));

  // An objection says that a move would overload somebody. If the rest of the plan takes that
  // problem away, the move can stay. Otherwise it is left out, and the plan is made again.
  const unwanted = new Set();
  const options = { month, today, skip, voted, unwanted, notEarlier };
  const stillHurts = (/** @type {Step[]} */ steps) =>
    objectionsIn(school, steps, refused).filter(({ isSolved }) => !isSolved);
  let following = planMonth(school, options);
  for (let broken = stillHurts(following.steps); broken.length > 0; broken = stillHurts(following.steps)) {
    for (const { offer } of broken) unwanted.add(stepKey(offer.step));
    following = planMonth(school, options);
  }

  const resultOf = (/** @type {{ steps: Step[] }} */ { steps }) => {
    const keys = new Set(steps.map(stepKey));
    const add = (/** @type {number} */ total, /** @type {number} */ count) => total + count;
    const moves = steps.flat();
    const isRushed = (/** @type {{ date: string }} */ { date }) =>
      moves.some(({ from, to }) => to < from && datesCounted(school, date).includes(from));
    const sum = (/** @type {{ count: number }[]} */ list) => list.map(({ count }) => count).reduce(add, 0);
    return {
      left: crunchReport(steps.reduce(applyStep, school)).total,
      granted:
        [...picks].map(([key, count]) => (keys.has(key) ? count : 0)).reduce(add, 0) +
        sum(wishes.filter((wish) => !isRushed(wish))),
      overruled:
        stillHurts(steps)
          .map(({ harms }) => harms)
          .reduce(add, 0) + sum(wishes.filter(isRushed)),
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
  makeShare: (school, options) => ({
    offers: [...pendingOffers(school, options.today), ...makeOffers(school, options)],
    moves: openMoves(school, options),
  }),
  findSwap,
};
