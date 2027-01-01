// Students asking for a lighter day, and voting on how.
//
// The shared calendar comes with "offers": a few changes that would make each bad day
// lighter. A student's own phone works out what each offer does to their days. Their request
// says which one they picked, and which would give them another overloaded day. It never says
// who they are or which classes they take.

import { addDays } from "./dates.js";
import { newId } from "./links.js";
import { allStudents, crunchReport, groupWork } from "./load.js";
import { dayOptions, stepKey } from "./plan.js";
import {
  nearbyDates,
  newlyOverloaded,
  planProblem,
  pointsByStudent,
  rateOneDay,
  rateStep,
  tryDates,
} from "./suggest.js";

/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").Request} Request */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

const DAYS_WITH_OFFERS = 12; // the worst days
const DAYS_IN_A_BIG_SCHOOL = 4; // over 500 students, each day takes a noticeable moment
const DAYS_WITH_TRADES = 4; // looking for a trade is slow, so only the very worst get one
const OFFERS_A_DAY = 5;
const OFFERS_IN_A_BIG_SCHOOL = 3;
const ALL_OPTIONS = 30; // every change that helps a day, to choose the offers from
const MIN_VOTES = 5; // fewer than this is one or two friends, so it doesn't steer the plan
const MOST_OFFERS = 100; // old links still name old offers, so keep those for a while

// The same change keeps the same id every time, so votes from an old link and a new one add up.
/**
 * @param {School} school
 * @param {{ today: string, skip?: string[] }} options
 * @returns {Offer[]}
 */
export function makeOffers(school, { today, skip = [] }) {
  const everyone = pointsByStudent(school);
  const isBig = allStudents(school).length > 500;
  const worst = [...crunchReport(school).studentsByDay]
    .filter(([date]) => date > today)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, isBig ? DAYS_IN_A_BIG_SCHOOL : DAYS_WITH_OFFERS);
  const keyOf = (/** @type {{ date: string, step: import("./types.js").Step }} */ { date, step }) =>
    JSON.stringify([date, step.map(({ ids, to }) => [...ids, to])]);
  const known = new Map((school.offers ?? []).map((offer) => [keyOf(offer), offer.id]));
  return worst.flatMap(([date], index) => {
    const count = isBig ? OFFERS_IN_A_BIG_SCHOOL : ALL_OPTIONS;
    const options = dayOptions(school, date, { today, skip, count, withSwap: index < DAYS_WITH_TRADES });
    return (isBig ? options : somethingForEveryone(school, date, options, everyone)).map(({ step, helped }) => ({
      id: known.get(keyOf({ date, step })) ?? newId().slice(0, 5),
      date,
      step,
      helped,
    }));
  });
}

// Picks a few options so that as many overloaded students as possible have one that clears this
// day for them without a new overloaded day, and then a second one to choose from. The best option for the school always comes first.
/**
 * @template {{ step: import("./types.js").Step }} Option
 * @param {School} school
 * @param {string} date
 * @param {Option[]} options best first
 * @param {Map<string, import("./types.js").Tally>} everyone
 * @returns {Option[]}
 */
function somethingForEveryone(school, date, options, everyone) {
  // How many options each overloaded student still needs. Two make it a real choice.
  const needs = new Map(
    crunchReport(school)
      .studentsByDay.get(date)
      ?.map((student) => [student, 2]),
  );
  const clears = options.map(({ step }) => rateOneDay(school, step, date, everyone).cleared);
  const chosen = new Set();
  while (chosen.size < Math.min(OFFERS_A_DAY, options.length)) {
    const gain = options.map((_, index) =>
      chosen.has(index) ? -1 : clears[index].reduce((total, student) => total + (needs.get(student) ?? 0) ** 2, 0),
    );
    const next = chosen.size === 0 ? 0 : gain.indexOf(Math.max(...gain)); // a tie goes to the better option
    chosen.add(next);
    clears[next].forEach((student) => needs.set(student, Math.max(0, (needs.get(student) ?? 0) - 1)));
  }
  return [...chosen].map((index) => options[index]);
}

// Remembers offers. Old ones are dropped after a while, but never one that somebody voted on.
/**
 * @param {School} school
 * @param {Offer[]} offers
 * @returns {School}
 */
export function addOffers(school, offers) {
  const fresh = new Set(offers.map((offer) => offer.id));
  const named = new Set((school.requests ?? []).flatMap((request) => [request.pick, ...(request.harms ?? [])]));
  const all = [...(school.offers ?? []).filter((offer) => !fresh.has(offer.id)), ...offers];
  return { ...school, offers: all.filter((offer, index) => index >= all.length - MOST_OFFERS || named.has(offer.id)) };
}

// How many phones picked this change, and how many said it would overload them. The same change
// can be offered for two days, so its votes are added up, with every phone counted once.
/**
 * @param {School} school
 * @param {Offer} offer
 * @returns {{ picks: number, harms: number }}
 */
function countVoters(school, offer) {
  const key = stepKey(offer.step);
  const same = new Set((school.offers ?? []).filter(({ step }) => stepKey(step) === key).map(({ id }) => id));
  const phones = (/** @type {(request: Request) => boolean} */ matches) =>
    new Set((school.requests ?? []).filter(matches).map((request) => phoneOf(request.id))).size;
  return {
    picks: phones(({ pick }) => same.has(pick ?? "")),
    harms: phones(({ harms }) => Boolean(harms?.some((id) => same.has(id)))),
  };
}

// A request's id is its phone's random number and the day: "k3f9-2027-02-11".
export const requestId = (/** @type {string} */ phone, /** @type {string} */ about) => `${phone}-${about}`;
const phoneOf = (/** @type {string} */ id) => id.split("-")[0];

// How many students picked this change so far.
/**
 * @param {School} school
 * @param {Offer} offer
 * @returns {number}
 */
export function picksFor(school, offer) {
  return countVoters(school, offer).picks;
}

// How many students asked for a lighter day, and how many wrote at all.
export function countStudents(/** @type {School} */ school) {
  const count = (/** @type {Request[]} */ requests) => new Set(requests.map(({ id }) => phoneOf(id))).size;
  return { asked: count(asksFor(school)), wrote: count(school.requests ?? []) };
}

const MOST_TESTS_OPEN = 150; // keeps the link short enough to send

// Every move the limits allow that helps somebody, so a student can suggest one and see what it
// does to everybody else. The soonest tests come first: [{ id, date, helped, hurt }].
/**
 * @param {School} school
 * @param {{ today: string, skip?: string[] }} options
 * @returns {import("./types.js").OpenMove[]}
 */
export function openMoves(school, { today, skip = [] }) {
  const everyone = pointsByStudent(school);
  return groupWork(school.work, school.courses)
    .filter((items) => items[0].date > today && !items.some((item) => item.fixed || skip.includes(item.id)))
    .sort((a, b) => a[0].date.localeCompare(b[0].date))
    .slice(0, MOST_TESTS_OPEN)
    .flatMap((items) => {
      const ids = items.map((item) => item.id);
      const from = items[0].date;
      return tryDates(school, items, nearbyDates(school, from, today), everyone)
        .filter(({ date, helped }) => date !== from && helped > 0)
        .filter(({ date }) => !planProblem(school, [{ ids, from, to: date }], today))
        .map(({ date, helped, hurt }) => ({ id: ids[0], date, helped, hurt }));
    });
}

// Turns a student's own idea into an offer, so others can vote for it the next time the calendar
// is shared. If that can't be done any more, it returns the reason instead: { offer, problem }.
/**
 * @param {School} school
 * @param {string} date the day they asked about
 * @param {import("./types.js").OwnIdea} idea
 * @param {string} today
 * @returns {{ offer?: Offer, problem?: string }}
 */
function offerFrom(school, date, { title, course, from, to }, today) {
  const sameDay = school.work.filter((item) => item.date === from);
  const steps = groupWork(sameDay, school.courses)
    .filter((items) => items.some((item) => item.title === title && item.course === course))
    .map((items) => [{ ids: items.map((item) => item.id), from, to }]);
  if (steps.length === 0) return { problem: `${title} has moved since.` };
  // A class can have two tests with one name on a day. Then it means the one that can move.
  const step = steps.find((one) => !planProblem(school, one, today));
  if (!step) return { problem: planProblem(school, steps[0], today) ?? "" };
  const same = (school.offers ?? []).find((offer) => offer.date === date && stepKey(offer.step) === stepKey(step));
  return {
    offer: same ?? { id: newId().slice(0, 5), date, step, helped: rateStep(school, step).helped, own: true },
  };
}

const IDEAS_SHARED = 6;

// Students' own ideas that can still be done, most votes first, to share with everybody else.
/**
 * @param {School} school
 * @param {string} today
 * @param {string[]} skip
 * @returns {Offer[]}
 */
export function ideasToShare(school, today, skip) {
  return (school.offers ?? [])
    .filter((offer) => offer.own && !offer.step.some((move) => move.ids.some((id) => skip.includes(id))))
    .filter((offer) => !planProblem(school, offer.step, today))
    .sort((a, b) => picksFor(school, b) - picksFor(school, a))
    .slice(0, IDEAS_SHARED);
}

// The id of a request is random, and only stops one phone from being counted twice.
// Returns null if the request came from another school's calendar.
/**
 * @param {School} school
 * @param {Request & { share: string }} request
 * @param {string} [today] needed for a student's own idea
 * @returns {School | null}
 */
export function addRequest(school, { id, share, date, pick, harms, own, later, busy }, today = "") {
  if (!school.shareId || share !== school.shareId) return null;
  const others = (school.requests ?? []).filter((request) => request.id !== id);
  const { offer } = own && today ? offerFrom(school, date, own, today) : {};
  const next = offer ? addOffers(school, [offer]) : school;
  const request = { id, date, pick: offer?.id ?? pick, harms, ...(later && { later }), ...(busy && { busy }) };
  return { ...next, requests: [...others, request] };
}

// Why a student's own idea can't be used, or null. Their request still counts without it.
/**
 * @param {School} school
 * @param {Request} request
 * @param {string} today
 * @returns {string | null}
 */
export function ideaProblem(school, { date, own }, today) {
  return own ? (offerFrom(school, date, own, today).problem ?? null) : null;
}

// A student whose days are fine now can still object to a change that would overload them.
export const OBJECTION = "-";
const isObjection = (/** @type {Request} */ request) => request.pick === OBJECTION;
const asksFor = (/** @type {School} */ school) => (school.requests ?? []).filter((request) => !isObjection(request));

// Days students asked about, most wanted first: [{ date, count }].
/**
 * @param {School} school
 * @returns {{ date: string, count: number }[]}
 */
export function requestedDays(school) {
  const counts = new Map();
  for (const { date } of asksFor(school)) counts.set(date, (counts.get(date) ?? 0) + 1);
  return [...counts]
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date));
}

// How students voted on the offers for a day, most support first: [{ offer, picks, harms }].
// Offers that can't be done any more are left out.
/**
 * @param {School} school
 * @param {string} date
 * @param {string} today
 * @returns {{ offer: Offer, picks: number, harms: number }[]}
 */
export function votesFor(school, date, today) {
  return (school.offers ?? [])
    .filter((offer) => offer.date === date && !planProblem(school, offer.step, today))
    .map((offer) => ({ offer, ...countVoters(school, offer) }))
    .filter(({ picks, harms }) => picks + harms > 0)
    .sort((a, b) => b.picks - b.harms - (a.picks - a.harms) || b.picks - a.picks);
}

// How many students asked about a test on this date. It also weighs on the day after.
/**
 * @param {School} school
 * @param {string} date
 * @returns {number}
 */
export function requestsAbout(school, date) {
  const days = school.settings.countDayBefore ? [date, addDays(date, 1)] : [date];
  return asksFor(school).filter((request) => days.includes(request.date)).length;
}

// Objections stay, because they are about changes on any day.
/**
 * @param {School} school
 * @param {string} date
 * @returns {School}
 */
export function removeRequests(school, date) {
  return {
    ...school,
    requests: (school.requests ?? []).filter((request) => request.date !== date || isObjection(request)),
  };
}

// Changes that only got objections, for days nobody asked about: [{ offer, picks, harms }].
/**
 * @param {School} school
 * @param {string} today
 */
export function objectionsOnly(school, today) {
  const asked = new Set(requestedDays(school).map(({ date }) => date));
  const shown = new Set(
    [...asked].flatMap((date) => votesFor(school, date, today).map((vote) => stepKey(vote.offer.step))),
  );
  return offeredDays(school)
    .filter((date) => !asked.has(date))
    .flatMap((date) => votesFor(school, date, today))
    .filter(({ offer, harms }) => harms > 0 && !shown.has(stepKey(offer.step)));
}

const offeredDays = (/** @type {School} */ school) => [...new Set((school.offers ?? []).map((offer) => offer.date))];

// Days whose students need the time to study, so nothing on them should move earlier:
// [{ date, count }]. It takes the usual few votes, and most of those who asked about that day.
/**
 * @param {School} school
 * @param {string} today
 */
export function timeToStudy(school, today) {
  return requestedDays(school)
    .map(({ date, count }) => ({
      date,
      asked: count,
      count: asksFor(school).filter((request) => request.date === date && request.later).length,
    }))
    .filter(({ date, asked, count }) => date > today && count >= MIN_VOTES && count > asked / 2)
    .map(({ date, count }) => ({ date, count }));
}

// Days on which enough students have something else, such as a game or a show, soonest first:
// [{ date, count }]. Nothing in a class list could say so. A phone counts once for each day.
/**
 * @param {School} school
 * @param {string} today
 * @returns {{ date: string, count: number }[]}
 */
export function busyDays(school, today) {
  /** @type {Map<string, Set<string>>} */
  const phones = new Map();
  for (const { id, busy } of asksFor(school)) {
    if (busy) phones.set(busy, (phones.get(busy) ?? new Set()).add(phoneOf(id)));
  }
  return [...phones]
    .map(([date, { size }]) => ({ date, count: size }))
    .filter(({ date, count }) => date > today && count >= MIN_VOTES)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Everything students told us that a plan should respect: see Wish in types.js.
/**
 * @param {School} school
 * @param {string} today
 * @returns {import("./types.js").Wish[]}
 */
export function allWishes(school, today) {
  return [
    ...timeToStudy(school, today).map((wish) => ({ ...wish, why: /** @type {const} */ ("time") })),
    ...busyDays(school, today).map((wish) => ({ ...wish, why: /** @type {const} */ ("busy") })),
  ];
}

// Does this move go against what those students said?
/**
 * @param {School} school
 * @param {import("./types.js").Wish} wish
 * @param {{ from: string, to: string }} move
 */
export function goesAgainst(school, { why, date }, { from, to }) {
  return why === "busy" ? to === date : to < from && datesCounted(school, date).includes(from);
}

// Work due on a day counts toward it, and so does work due the day before.
export const datesCounted = (/** @type {School} */ school, /** @type {string} */ date) =>
  school.settings.countDayBefore ? [addDays(date, -1), date] : [date];

// What the votes mean for a plan: { voted, unwanted, picks, refused }. "voted" lists the steps more
// students want than not, most votes first, "unwanted" names steps that more students
// would be hurt by, and "picks" says how many picked each voted step, by stepKey. Both need a few votes.
/**
 * @param {School} school
 * @param {string} today
 */
export function countVotes(school, today) {
  const all = offeredDays(school).flatMap((date) => votesFor(school, date, today));
  const votes = [...new Map(all.map((vote) => [stepKey(vote.offer.step), vote])).values()]; // each change once
  const score = (/** @type {{ picks: number, harms: number }} */ { picks, harms }) => picks - harms;
  const wanted = votes.filter((vote) => score(vote) > 0 && vote.picks >= MIN_VOTES).sort((a, b) => score(b) - score(a));
  const refused = votes.filter((vote) => score(vote) < 0 && vote.harms >= MIN_VOTES);
  return {
    refused,
    voted: wanted.map(({ offer }) => offer.step),
    picks: new Map(wanted.map(({ offer, picks }) => [stepKey(offer.step), picks])),
    unwanted: new Set(refused.map(({ offer }) => stepKey(offer.step))),
  };
}

// The changes in a plan that students objected to. isSolved says that the other steps take the
// problem away: nobody that change would overload on its own gets a new overloaded day.
/**
 * @template {{ offer: Offer }} Objection
 * @param {School} school
 * @param {Step[]} steps
 * @param {Objection[]} refused from countVotes
 * @returns {(Objection & { isSolved: boolean })[]}
 */
export function objectionsIn(school, steps, refused) {
  const keys = new Set(steps.map(stepKey));
  const used = refused.filter(({ offer }) => keys.has(stepKey(offer.step)));
  if (used.length === 0) return [];
  const everyone = pointsByStudent(school);
  const hurt = newlyOverloaded(school, steps.flat(), everyone);
  return used.map((objection) => {
    const alone = newlyOverloaded(school, objection.offer.step, everyone);
    return { ...objection, isSolved: ![...alone].some((student) => hurt.has(student)) };
  });
}

// How many students voted for this very change, wherever it was found.
/**
 * @param {School} school
 * @param {import("./types.js").Step} step
 * @param {string} today
 * @returns {number}
 */
export function votesForStep(school, step, today) {
  return countVotes(school, today).picks.get(stepKey(step)) ?? 0;
}
