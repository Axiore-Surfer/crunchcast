// A link that was already sent must keep working, whatever happens here afterwards. This also
// remembers which dates people were last told.

import { askSteps } from "./asks.js";
import { groupWork } from "./load.js";

/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */

// Undo brings back old dates, but never forgets a link, an answer or a request.
/**
 * @param {School} old
 * @param {School} now
 * @returns {School}
 */
export function keepLinks(old, now) {
  const { shareId, requests, offers, told, meets, rotation, formLink, repliesLink, seen } = now;
  const known = new Set((now.asks ?? []).map((ask) => ask.id));
  const askedAgain = new Set((now.asks ?? []).flatMap((ask) => ask.ids));
  const replaced = new Set(
    (old.asks ?? []).filter((ask) => ask.ids.some((id) => askedAgain.has(id))).map((ask) => ask.step),
  );
  const asks = [
    ...(now.asks ?? []),
    ...(old.asks ?? []).filter((ask) => !known.has(ask.id) && !replaced.has(ask.step)),
  ];
  const links = Object.entries({
    shareId,
    requests,
    offers,
    told,
    meets,
    rotation,
    formLink,
    repliesLink,
    seen,
    asks: asks.length > 0 ? asks : undefined,
  });
  return { ...old, ...Object.fromEntries(links.filter(([, value]) => value !== undefined)) };
}

// A corrected spreadsheet gives every test a new id. This finds the same tests again by title,
// class and date, so their links go on working. Returns { school, lost }, where lost counts
// asks whose test is gone. A school with other classes is a different school, and starts fresh. So is
// any school after the sample, because nobody should get its made-up votes.
/**
 * @param {School} old
 * @param {School} next
 * @returns {{ school: School, lost: number }}
 */
export function carryLinks(old, next) {
  const classes = Object.keys(next.courses);
  if (!old || old.isSample || classes.filter((name) => Object.hasOwn(old.courses, name)).length < classes.length / 2)
    return { school: next, lost: 0 };
  const keyOf = (/** @type {import("./types.js").Work} */ item) => JSON.stringify([item.title, item.course, item.date]);
  const fresh = new Map(next.work.map((item) => [keyOf(item), item.id]));
  const ids = new Map(old.work.map((item) => [item.id, fresh.get(keyOf(item))]));
  /** @template {Move} M @param {M} move @returns {M} */
  const findAgain = (move) => ({ ...move, ids: move.ids.map((id) => ids.get(id) ?? "") });
  const isFound = (/** @type {Move} */ move) => move.ids.every(Boolean);
  const steps = askSteps(old).map((asks) => asks.map(findAgain));
  const offers = (old.offers ?? [])
    .map((offer) => ({ ...offer, step: offer.step.map(findAgain) }))
    .filter((offer) => offer.step.every(isFound));
  const told =
    old.told &&
    Object.fromEntries(
      Object.entries(old.told)
        .map(([id, date]) => [ids.get(id), date])
        .filter(([id]) => id),
    );
  // What the new list says about a class counts. For the others, what was set by hand stays.
  const known = Object.entries({ ...old.meets, ...next.meets }).filter(([course]) => next.courses[course]);
  const meets = known.length > 0 ? Object.fromEntries(known) : undefined;
  const rotation = next.rotation ?? old.rotation;
  const openDays = old.openDays?.filter((day) => !next.closedDays.includes(day));
  const links = { ...old, meets, rotation, asks: steps.filter((asks) => asks.every(isFound)).flat(), offers, told };
  return {
    school: keepLinks({ ...next, ...(openDays && { openDays }) }, links),
    lost: steps.filter((asks) => !asks.every(isFound)).length,
  };
}

// ---- Telling people ----
// school.told holds each test's date as people last heard it: { id: date }.

export function datesNow(/** @type {School} */ school) {
  return Object.fromEntries(school.work.map((item) => [item.id, item.date]));
}

// Tests that moved since then: [[work, work]], one list for each test. Empty if nobody was told anything yet.
/**
 * @param {School} school
 * @returns {import("./types.js").Work[][]}
 */
export function movedSince(school) {
  const { told } = school;
  if (!told) return [];
  return groupWork(
    school.work.filter((item) => told[item.id] && told[item.id] !== item.date),
    school.courses,
  );
}
