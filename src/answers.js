// What to do once teachers have answered: which steps can go ahead, what a "no" changes, and how
// a new plan keeps what was already agreed.

import { addAsks, askSteps, isOutOfDate, removeStep } from "./asks.js";
import { applyStep, isBetter, pointsByStudent, rateOneDay, rateStep, stepKey } from "./effects.js";
import { stepProblem } from "./suggest.js";
import { addDays } from "./dates.js";
import { newId } from "./links.js";

/** @typedef {import("./types.js").Ask} Ask */
/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// Steps every teacher said yes to, that can still be done and still help. Some only help after
// others, so it goes round until nothing more fits.
/**
 * @param {School} school
 * @param {string} today
 * @returns {Ask[][]}
 */
export function agreedSteps(school, today) {
  const waiting = new Set(
    askSteps(school).filter((asks) => asks.every((ask) => ask.reply === "yes" && !isOutOfDate(school, ask))),
  );
  const agreed = [];
  let plan = school;
  for (let changed = true; changed;) {
    changed = false;
    for (const asks of waiting) {
      if (stepProblem(plan, asks, today) || !isBetter(rateStep(plan, asks))) continue;
      agreed.push(asks);
      waiting.delete(asks);
      plan = applyStep(plan, asks);
      changed = true;
    }
  }
  return agreed;
}

// Carries out a step teachers agreed to, and marks it, so no later plan asks them to move it again.
/**
 * @param {School} school
 * @param {string} number
 * @param {Step} step
 * @returns {School}
 */
export function carryOut(school, number, step) {
  const ids = new Set(step.flatMap((move) => move.ids));
  const moved = removeStep(applyStep(school, step), number);
  return { ...moved, work: moved.work.map((item) => (ids.has(item.id) ? { ...item, agreed: true } : item)) };
}

// Tests a plan leaves alone: a teacher was asked about them, or already agreed to their date.
/**
 * @param {School} school
 * @returns {string[]}
 */
export function askedIds(school) {
  const asked = (school.asks ?? []).filter((ask) => !isOutOfDate(school, ask)).flatMap((ask) => ask.ids);
  const agreed = school.work.filter((item) => item.agreed && !school.closedDays.includes(item.date));
  return [...asked, ...agreed.map((item) => item.id)];
}

// Changes teachers are being asked about, for the days they would make lighter. Students see these
// too, so nobody thinks that nothing is happening.
/**
 * @param {School} school
 * @param {string} today
 * @returns {import("./types.js").Offer[]}
 */
export function pendingOffers(school, today) {
  const everyone = pointsByStudent(school);
  const known = new Map((school.offers ?? []).map((offer) => [offer.date + stepKey(offer.step), offer.id]));
  return askSteps(school)
    .filter((asks) => asks.every((ask) => ["yes", null].includes(ask.reply) && !isOutOfDate(school, ask)))
    .flatMap((asks) => {
      const step = asks.map(({ ids, from, to }) => ({ ids, from, to }));
      const days = step.flatMap(({ from }) => (school.settings.countDayBefore ? [from, addDays(from, 1)] : [from]));
      return [...new Set(days)]
        .filter((date) => date > today && rateOneDay(school, step, date, everyone).left < 0)
        .map((date) => ({
          id: known.get(date + stepKey(step)) ?? newId().slice(0, 5),
          date,
          step,
          ...onlyCounts(rateStep(school, step, everyone)),
          asked: true,
        }));
    });
}

// The calendar if everyone we are still waiting for says yes. Planning again starts here,
// so it only adds new ideas and never throws away what a teacher already agreed to.
/**
 * @param {School} school
 * @returns {School}
 */
export function expectedSchool(school) {
  return askSteps(school)
    .filter((asks) => asks.every((ask) => (ask.reply ?? "yes") === "yes" && !isOutOfDate(school, ask)))
    .reduce(applyStep, school);
}

// Every way to carry out a step with the days the teachers gave, best first:
// [{ step, change, above, helped, hurt, eased }]. In a swap each teacher can give other
// days, so both halves are always rated together. One half may also stay where it is.
// canUse(date) says if a date is allowed. Returns null while an answer is missing.
/**
 * @param {School} school
 * @param {Ask[]} asks
 * @param {(date: string) => boolean} canUse
 * @returns {(Effect & { step: Step })[] | null}
 */
export function stepOptions(school, asks, canUse) {
  if (asks.some((ask) => !ask.reply)) return null;
  const everyone = pointsByStudent(school);
  const agreed = asks.every((ask) => ask.reply === "yes");
  const choices = asks.map((ask) => {
    const days = ask.reply === "yes" ? [ask.to] : ask.replyDates;
    return agreed ? days : [...new Set([...days, ask.from])];
  });
  /** @type {(index: number) => Step[]} */
  const combine = (index) =>
    index === asks.length
      ? [[]]
      : choices[index].flatMap((to) =>
          combine(index + 1).map((rest) => [{ ids: asks[index].ids, from: asks[index].from, to }, ...rest]),
        );
  return combine(0)
    .map((step) => step.filter((move) => move.to !== move.from))
    .filter((step) => step.length > 0 && step.every((move) => canUse(move.to)))
    .map((step) => ({ step, ...rateStep(school, step, everyone) }))
    .sort((a, b) => a.change - b.change || a.above - b.above);
}

// This teacher can't move it, so the date is fixed, students get to hear that, and the step is off. In a swap, if the
// other teacher agreed and their half still helps on its own, it stays as a single move.
/**
 * @param {School} school
 * @param {Ask} ask
 * @returns {School}
 */
export function keepDate(school, ask) {
  const asks = (school.asks ?? []).filter((other) => other.step === ask.step);
  const fixed = {
    ...removeStep(school, ask.step),
    work: school.work.map((item) => (ask.ids.includes(item.id) ? { ...item, fixed: true, kept: true } : item)),
  };
  const kept = asks
    .filter((other) => other !== ask && other.reply === "yes" && isBetter(rateStep(school, [other])))
    .map((other) => ({ ...other, swap: null, ...onlyCounts(rateStep(school, [other])) }));
  return kept.length > 0 ? addAsks(fixed, kept) : fixed;
}

function onlyCounts(/** @type {Effect} */ { helped, hurt, shifted }) {
  return { helped, hurt, shifted };
}
