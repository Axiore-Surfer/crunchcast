// The slow sums, by name. They run in a background worker, so the page never freezes. Where workers
// are blocked they run on the page, from this same list, so the answers are always the same.

import { crunchReport } from "./load.js";
import { findSwap, planDay, planMonth, stepKey } from "./plan.js";
import { pendingOffers } from "./asks.js";
import { countVotes, datesCounted, makeOffers, objectionsIn, openMoves, timeToStudy } from "./requests.js";
import { applyStep } from "./suggest.js";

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

// Tests that would have come forward without the students who need the time to study, and where
// they go now: [{ ids, from, instead, to, count }], where "to" is null if they stay.
/**
 * @param {School} school
 * @param {{ date: string, count: number }[]} wishes
 * @param {Step[]} ignoring the steps without the votes
 * @param {Step[]} following the steps with them
 * @returns {import("./types.js").SavedTest[]}
 */
function testsSaved(school, wishes, ignoring, following) {
  const moves = following.flat();
  return ignoring.flat().flatMap(({ ids, from, to: instead }) => {
    const wish = wishes.find(({ date }) => instead < from && datesCounted(school, date).includes(from));
    const now = moves.find((move) => move.ids.join() === ids.join());
    if (!wish || (now && now.to < from)) return [];
    return [{ ids, from, instead, to: now?.to ?? null, count: wish.count }];
  });
}

// The plan for a month. If students voted, it also says what each choice leads to, so the planner
// can compare them: { following, ignoring, saved }, or null without votes. The first two are
// { left, granted, overruled }, and "saved" comes from testsSaved.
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
  const result = { following: resultOf(following), ignoring: resultOf(ignoring) };
  return {
    ...(withVotes ? following : ignoring),
    choices: { ...result, saved: testsSaved(school, wishes, ignoring.steps, following.steps) },
  };
}

// Each job takes the school and its options. "JobName" and the types below come from this list, so
// a wrong name or option is an error in the type check.
export const JOBS = {
  planMonth: planWithVotes,
  /** @type {(school: School, options: { day: string, today: string, skip: string[] }) => { steps: Step[] }} */
  planDay: (school, { day, ...options }) => ({ steps: planDay(school, day, options) }),
  /** @type {(school: School, options: { today: string, skip?: string[] }) => { offers: Offer[], moves: OpenMove[] }} */
  makeShare: (school, options) => ({
    offers: [...pendingOffers(school, options.today), ...makeOffers(school, options)],
    moves: openMoves(school, options),
  }),
  findSwap,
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
