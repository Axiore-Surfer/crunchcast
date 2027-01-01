// The slow sums, by name. They run in a background worker, so the page never freezes. Where workers
// are blocked they run on the page, from this same list, so the answers are always the same.

import { crunchReport } from "./load.js";
import { findSwap, planDay, planMonth, stepKey } from "./plan.js";
import { pendingOffers } from "./asks.js";
import { allWishes, countVotes, datesCounted, goesAgainst, makeOffers, objectionsIn, openMoves } from "./requests.js";
import { applyStep } from "./suggest.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").Wish} Wish */
/** @typedef {import("./types.js").OpenMove} OpenMove */
/** @typedef {keyof typeof JOBS} JobName */
/** What a job needs, and what it gives back.
 * @template {JobName} Name
 * @typedef {Parameters<typeof JOBS[Name]>[1]} JobOptions */
/**
 * @template {JobName} Name
 * @typedef {ReturnType<typeof JOBS[Name]>} JobResult */

// Tests that students kept off a date: [{ ids, from, instead, to, count, why }]. Without them the
// test would go to "instead". Now it goes to "to", or stays if that is null.
/**
 * @param {School} school
 * @param {Wish[]} wishes
 * @param {Step[]} ignoring the steps without the students' wishes
 * @param {Step[]} following the steps with them
 * @returns {import("./types.js").SavedTest[]}
 */
function testsSaved(school, wishes, ignoring, following) {
  const moves = following.flat();
  return ignoring.flat().flatMap((move) => {
    const wish = wishes.find((one) => goesAgainst(school, one, move));
    const now = moves.find(({ ids }) => ids.join() === move.ids.join());
    if (!wish || (now && goesAgainst(school, wish, now))) return [];
    return [
      { ids: move.ids, from: move.from, instead: move.to, to: now?.to ?? null, count: wish.count, why: wish.why },
    ];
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
  const wishes = allWishes(school, today);
  const ignoring = planMonth(school, { month, today, skip });
  if (voted.length + refused.length + wishes.length === 0) return { ...ignoring, choices: null };
  const datesOf = (/** @type {Wish["why"]} */ why) => wishes.filter((wish) => wish.why === why).map(({ date }) => date);

  // An objection says that a move would overload somebody. If the rest of the plan takes that
  // problem away, the move can stay. Otherwise it is left out, and the plan is made again.
  const unwanted = new Set();
  const options = {
    month,
    today,
    skip,
    // A change that many picked can still land on a day when even more have something else.
    voted: voted.filter((step) => {
      const against = wishes.filter((wish) =>
        step.some((move) => wish.why === "busy" && goesAgainst(school, wish, move)),
      );
      return against.every(({ count }) => count < (picks.get(stepKey(step)) ?? 0));
    }),
    unwanted,
    notEarlier: new Set(datesOf("time").flatMap((date) => datesCounted(school, date))),
    keepFree: new Set(datesOf("busy")),
  };
  const stillHurts = (/** @type {Step[]} */ steps) =>
    objectionsIn(school, steps, refused).filter(({ isSolved }) => !isSolved);
  let following = planMonth(school, options);
  for (let broken = stillHurts(following.steps); broken.length > 0; broken = stillHurts(following.steps)) {
    for (const { offer } of broken) unwanted.add(stepKey(offer.step));
    following = planMonth(school, options);
  }

  const sum = (/** @type {number[]} */ counts) => counts.reduce((total, count) => total + count, 0);
  const resultOf = (/** @type {{ steps: Step[] }} */ { steps }) => {
    const keys = new Set(steps.map(stepKey));
    const isBroken = (/** @type {Wish} */ wish) => steps.flat().some((move) => goesAgainst(school, wish, move));
    const votes = [...picks].filter(([key]) => keys.has(key)).map(([, count]) => count);
    return {
      left: crunchReport(steps.reduce(applyStep, school)).total,
      granted: sum([...votes, ...wishes.filter((wish) => !isBroken(wish)).map(({ count }) => count)]),
      overruled: sum([
        ...stillHurts(steps).map(({ harms }) => harms),
        ...wishes.filter(isBroken).map(({ count }) => count),
      ]),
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
