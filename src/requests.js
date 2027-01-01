// Students asking for a lighter day, and voting on how.
//
// The shared calendar comes with "offers": a few changes that would make each bad day
// lighter. A student's own phone works out what each offer does to their days. Their request
// says which one they picked, and which would give them another overloaded day. It never says
// who they are or which classes they take.

import { addDays } from "./dates.js";
import { newId } from "./links.js";
import { crunchReport } from "./load.js";
import { dayOptions } from "./plan.js";

/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").Request} Request */
/** @typedef {import("./types.js").School} School */

const DAYS_WITH_OFFERS = 4; // the worst days. More would make the link too long for a QR code
const OFFERS_A_DAY = 3;
const MOST_OFFERS = 60; // old links still name old offers, so keep those for a while

/**
 * @param {School} school
 * @param {{ today: string, skip?: string[] }} options
 * @returns {Offer[]}
 */
export function makeOffers(school, { today, skip = [] }) {
  const worst = [...crunchReport(school).studentsByDay].filter(([date]) => date > today)
    .sort((a, b) => b[1].length - a[1].length).slice(0, DAYS_WITH_OFFERS);
  return worst.flatMap(([date]) => dayOptions(school, date, { today, skip, count: OFFERS_A_DAY }).map(({ step }) => ({ id: newId().slice(0, 5), date, step })));
}

export function addOffers(school, offers) {
  return { ...school, offers: [...(school.offers ?? []), ...offers].slice(-MOST_OFFERS) };
}

// The id of a request is random, and only stops one phone from being counted twice.
// Returns null if the request came from another school's calendar.
/**
 * @param {School} school
 * @param {Request & { share: string }} request
 * @returns {School | null}
 */
export function addRequest(school, { id, share, date, pick, harms }) {
  if (!school.shareId || share !== school.shareId) return null;
  const others = (school.requests ?? []).filter((request) => request.id !== id);
  return { ...school, requests: [...others, { id, date, pick, harms }] };
}

// Days students asked about, most wanted first: [{ date, count }].
/**
 * @param {School} school
 * @returns {{ date: string, count: number }[]}
 */
export function requestedDays(school) {
  const counts = new Map();
  for (const { date } of school.requests ?? []) counts.set(date, (counts.get(date) ?? 0) + 1);
  return [...counts].map(([date, count]) => ({ date, count })).sort((a, b) => b.count - a.count || a.date.localeCompare(b.date));
}

// How students voted on the offers for a day, most support first: [{ offer, picks, harms }].
// Offers whose tests have moved since are left out.
/**
 * @param {School} school
 * @param {string} date
 * @returns {{ offer: Offer, picks: number, harms: number }[]}
 */
export function votesFor(school, date) {
  const requests = (school.requests ?? []).filter((request) => request.date === date);
  const dates = new Map(school.work.map((item) => [item.id, item.date]));
  return (school.offers ?? [])
    .filter((offer) => offer.date === date && offer.step.every((move) => move.ids.every((id) => dates.get(id) === move.from)))
    .map((offer) => ({ offer, picks: requests.filter((request) => request.pick === offer.id).length, harms: requests.filter((request) => request.harms?.includes(offer.id)).length }))
    .filter(({ picks, harms }) => picks + harms > 0)
    .sort((a, b) => (b.picks - b.harms) - (a.picks - a.harms) || b.picks - a.picks);
}

// How many students asked about a test on this date. It also weighs on the day after.
/**
 * @param {School} school
 * @param {string} date
 * @returns {number}
 */
export function requestsAbout(school, date) {
  const days = school.settings.countDayBefore ? [date, addDays(date, 1)] : [date];
  return (school.requests ?? []).filter((request) => days.includes(request.date)).length;
}

/**
 * @param {School} school
 * @param {string} date
 * @returns {School}
 */
export function removeRequests(school, date) {
  return { ...school, requests: school.requests.filter((request) => request.date !== date) };
}
