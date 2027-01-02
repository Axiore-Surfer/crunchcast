// A calendar link that fits in a QR code. A big school's whole calendar doesn't, but the first few
// weeks with tests may.

import { addDays } from "./dates.js";
import { calendarLink } from "./calendar-link.js";

/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").OpenMove} OpenMove */

export const MOST_IN_A_QR_CODE = 1800; // letters. More than this and a phone can't scan it from a screen

// Returns { link, last, hasVotes }, or null if nothing fits. The changes to vote on matter more than
// more weeks, so those go in first.
/**
 * @param {string} page
 * @param {import("./types.js").School} school
 * @param {{ offers: Offer[], moves: OpenMove[] }} choices
 * @param {string} today
 */
export async function shortLink(page, school, { offers, moves }, today) {
  const ahead = school.work.filter((item) => item.date >= today);
  const first = ahead.map((item) => item.date).sort()[0] ?? today; // next month, if this one is empty
  for (const hasVotes of [true, false]) {
    for (const days of [28, 21, 14, 7, 4]) {
      const last = addDays(first, days);
      const work = ahead.filter((item) => item.date <= last);
      const ids = new Set(work.map((item) => item.id));
      const fits = (/** @type {Offer} */ { step }) => step.every((move) => move.ids.every((id) => ids.has(id)));
      const inRange = hasVotes ? offers.filter(fits) : [];
      if (work.length === 0 || (hasVotes && inRange.length === 0)) continue;
      // The moves students can suggest take the most room, so they are the first to go.
      for (const ideas of hasVotes ? [moves.filter(({ id }) => ids.has(id)), []] : [[]]) {
        const link = await calendarLink(page, { ...school, work }, inRange, ideas);
        if (link.length <= MOST_IN_A_QR_CODE) return { link, last, hasVotes };
      }
    }
  }
  return null;
}
