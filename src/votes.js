// What the student votes do to a plan. Every rule about them is here:
// 1. A change counts from five votes up. Fewer is one or two friends.
// 2. What more students want than not goes into the plan first, as long as it still helps.
// 3. What more of them are against than for is left out. They can be against a change because it
//    would overload them, or because they have a game, show or trip then. If the rest of the plan
//    takes the overload away, the change can stay. Nothing in a plan takes a game away.

import { applyStep, moveKey, newlyOverloaded, pointsByStudent, stepKey } from "./effects.js";
import { blockedMove, planMonth } from "./plan.js";
import { allStudents, crunchReport } from "./load.js";
import { offeredDays, phoneOf, votesFor } from "./requests.js";

/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */
/** @typedef {import("./types.js").Vote} Vote */

const MIN_VOTES = 5;
const QUICK_TO_PLAN = 200000; // students times tests

// What the votes mean for a plan: { voted, unwanted, picks, refused }. "voted" lists the steps more
// students want than not, most votes first, "unwanted" names steps that more students
// are against, and "picks" says how many picked each voted step, by stepKey. Both need a few votes.
/**
 * @param {School} school
 * @param {string} today
 */
export function countVotes(school, today) {
  const all = offeredDays(school).flatMap((date) => votesFor(school, date, today));
  const votes = [...new Map(all.map((vote) => [stepKey(vote.offer.step), vote])).values()]; // each change once
  const score = (/** @type {Vote} */ { picks, against }) => picks - against;
  const wanted = votes.filter((vote) => score(vote) > 0 && vote.picks >= MIN_VOTES).sort((a, b) => score(b) - score(a));
  const refused = votes.filter((vote) => score(vote) < 0 && vote.against >= MIN_VOTES);
  return {
    refused,
    voted: wanted.map(({ offer }) => offer.step),
    picks: new Map(wanted.map(({ offer, picks }) => [stepKey(offer.step), picks])),
    unwanted: new Set(refused.map(({ offer }) => stepKey(offer.step))),
  };
}

// Is all of this change somewhere in the plan? It can also be one half of a trade.
export function includesChange(/** @type {Step[]} */ steps, /** @type {Step} */ change) {
  const moves = new Set(steps.flat().map(({ ids, to }) => moveKey(ids, to)));
  return change.every(({ ids, to }) => moves.has(moveKey(ids, to)));
}

// So many are busy then that the change would be left out for that reason alone.
export const isBusyDay = (/** @type {Vote} */ { picks, busy }) => busy >= MIN_VOTES && busy > picks;

// Days when enough students said they have a game, show or trip: day -> how many.
/**
 * @param {School} school
 * @returns {Map<string, number>}
 */
export function busyDays(school) {
  /** @type {Map<string, Set<string>>} */
  const days = new Map();
  for (const { id, days: said = [] } of school.requests ?? [])
    for (const day of said) days.set(day, (days.get(day) ?? new Set()).add(phoneOf(id)));
  const counts = [...days].map(([day, phones]) => /** @type {[string, number]} */ ([day, phones.size]));
  return new Map(counts.filter(([, count]) => count >= MIN_VOTES));
}

// The changes in a plan that students objected to. isSolved says that the other steps take the
// problem away: nobody that change would overload on its own gets a new overloaded day.
/**
 * @param {School} school
 * @param {Step[]} steps
 * @param {Vote[]} refused from countVotes
 * @returns {(Vote & { isSolved: boolean })[]}
 */
export function objectionsIn(school, steps, refused) {
  const used = refused.filter(({ offer }) => includesChange(steps, offer.step));
  if (used.length === 0) return [];
  const everyone = pointsByStudent(school);
  const hurt = newlyOverloaded(school, steps.flat(), everyone);
  return used.map((objection) => {
    const alone = newlyOverloaded(school, objection.offer.step, everyone);
    return { ...objection, isSolved: !isBusyDay(objection) && ![...alone].some((student) => hurt.has(student)) };
  });
}

// What students said about this very change, wherever it was found.
/**
 * @param {School} school
 * @param {Step} step
 * @param {string} today
 * @returns {Vote | undefined}
 */
export function votesAbout(school, step, today) {
  const key = stepKey(step);
  return offeredDays(school)
    .flatMap((date) => votesFor(school, date, today))
    .find(({ offer }) => stepKey(offer.step) === key);
}

// How many students voted for this very change, if that is enough to count.
/**
 * @param {School} school
 * @param {import("./types.js").Step} step
 * @param {string} today
 * @returns {number}
 */
export function votesForStep(school, step, today) {
  return countVotes(school, today).picks.get(stepKey(step)) ?? 0;
}

// The plan for a month. If students voted, it also says what each choice leads to, so the planner
// can switch between them at once: { following, ignoring }, each { plan, left, granted, overruled }, or
// null without votes.
/**
 * @param {School} school
 * @param {{ month: string, today: string, skip: string[], withVotes: boolean }} options
 */
export function planWithVotes(school, { month, today, skip, withVotes }) {
  const { voted, picks, refused } = countVotes(school, today);
  const ignoring = planMonth(school, { month, today, skip });
  const blocked = ignoring.steps.length === 0 ? blockedMove(school, { month, today, skip }) : null;
  if (voted.length + refused.length === 0) return { ...ignoring, blocked, choices: null };

  const stillHurts = (/** @type {Step[]} */ steps) =>
    objectionsIn(school, steps, refused).filter(({ isSolved }) => !isSolved);
  /** @type {Set<string>} */
  const unwanted = new Set(); // moves, because a change can come back as part of a trade
  const isFine = (/** @type {Step} */ step) => !step.some(({ ids, to }) => unwanted.has(moveKey(ids, to)));
  const planAgain = () => planMonth(school, { month, today, skip, voted: voted.filter(isFine), unwanted });
  const ruleOut = (/** @type {{ offer: Offer }[]} */ votes) => {
    for (const { ids, to } of votes.flatMap(({ offer }) => offer.step)) unwanted.add(moveKey(ids, to));
  };
  // Each new plan can run into another objection, and in a big school that would take long. So
  // there, everything students voted down is left out from the start, and elsewhere after two tries.
  if (allStudents(school).length * school.work.length > QUICK_TO_PLAN) ruleOut(refused);
  let following = planAgain();
  let plans = 1;
  for (let broken = stillHurts(following.steps); broken.length > 0; broken = stillHurts(following.steps)) {
    ruleOut(plans < 2 ? broken : refused);
    following = planAgain();
    plans += 1;
  }

  const resultOf = (/** @type {ReturnType<typeof planMonth>} */ { swap, steps }) => ({
    plan: { swap, steps },
    left: crunchReport(steps.reduce(applyStep, school)).total,
    granted: steps.reduce((total, step) => total + (picks.get(stepKey(step)) ?? 0), 0),
    overruled: stillHurts(steps).reduce((total, { against }) => total + against, 0),
  });
  return {
    ...(withVotes ? following : ignoring),
    tradeSaves: ignoring.tradeSaves,
    blocked,
    choices: { following: resultOf(following), ignoring: resultOf(ignoring) },
  };
}
