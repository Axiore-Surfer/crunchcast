// Asking a teacher to move a test, without a server or accounts.
//
// 1. The planner makes an "ask". Its link carries the question itself, after the #.
//    Browsers never send that part to a website, so the question stays private.
// 2. The teacher opens it, answers, and sends back a second link with the answer.
// 3. Opening or pasting the answer shows it next to the plan. Nothing moves until
//    the planner agrees.
//
// Students can start this too: they ask for a lighter day, and the planner turns that into
// asks for the teachers. See requests.js. The links themselves are in links.js.

import { addDays } from "./dates.js";
import { classNames, groupWork } from "./load.js";
import { newId } from "./links.js";
import { stepKey } from "./plan.js";
import { requestsAbout } from "./requests.js";
import { isLetterDay } from "./timetable.js";
import {
  applyStep,
  isBetter,
  nearbyDates,
  planProblem,
  pointsByStudent,
  rateOneDay,
  rateStep,
  stepProblem,
} from "./suggest.js";

/** @typedef {import("./types.js").Ask} Ask */
/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// ---- Keeping track, in school.asks ----
// Each is { id, step, ids, title, classes, from, to, helped, hurt, swap, dates, together,
// wanted, picked, near, reply, replyDates }, where wanted is how many students asked for a lighter
// day, and picked is how many chose this very change, and near is what else these students have due around both dates.
// The two halves of a swap share a step number. None of these functions change the
// school they are given. They return a new one.

// Turns planned steps into asks. The numbers in an ask must be true even if every other
// teacher says no, so each step is rated on its own against the calendar as it is now.
// If a step only helps after the ones before it, "together" makes the link say so.
/**
 * @param {School} school
 * @param {Step[]} steps
 * @param {string} today
 * @param {(move: Move) => { title: string, classes: string, type?: import("./types.js").WorkType }} describe
 * @param {(step: Step) => { picks: number, busy: number }} [votesOf] how many students chose this very step, and how many are busy then
 * @returns {Ask[]}
 */
export function makeAsks(school, steps, today, describe, votesOf = () => ({ picks: 0, busy: 0 })) {
  let planned = school;
  const now = pointsByStudent(school); // added up once, because there can be 1,500 students
  return steps.flatMap((step) => {
    const alone = rateStep(school, step, now);
    const together = !isBetter(alone);
    const { helped, hurt, shifted } = together ? rateStep(planned, step) : alone;
    const base = together ? planned : school;
    const everyone = together ? pointsByStudent(planned) : now;
    planned = applyStep(planned, step);
    const number = newId();
    const { picks, busy } = votesOf(step);
    return step.map((move, index) => {
      const { title, classes, type } = describe(move);
      const other = step.length > 1 ? describe(step[1 - index]) : null;
      return {
        id: newId(),
        step: number,
        ...move,
        title,
        classes,
        type,
        helped,
        hurt,
        shifted,
        together,
        swap: other && `${other.title} (${other.classes})`,
        dates: otherDates(base, step, index, today, everyone),
        wanted: requestsAbout(school, move.from),
        picked: picks,
        busy,
        near: dueNearby(base, step, move),
        reply: null,
        replyDates: [],
      };
    });
  });
}

const MOST_NEARBY = 8; // keeps the link short enough for a QR code

// What else the same students have due around the old date and the new one, so a teacher can see
// the clash: [[date, "Ratios test, Math 7A, 7B", students]], biggest overlaps first.
/**
 * @param {School} school
 * @param {Step} step
 * @param {Move} move
 * @returns {import("./types.js").Due[]}
 */
function dueNearby(school, step, move) {
  const moving = new Set(step.flatMap(({ ids }) => ids));
  const classes = school.work.filter((item) => move.ids.includes(item.id)).map((item) => item.course);
  const students = new Set(classes.flatMap((course) => school.courses[course] ?? []));
  const days = school.settings.countDayBefore ? [-1, 0, 1] : [0];
  const dates = new Set([move.from, move.to].flatMap((date) => days.map((day) => addDays(date, day))));
  return groupWork(
    school.work.filter((item) => dates.has(item.date) && !moving.has(item.id)),
    school.courses,
  )
    .map((items) => {
      const taking = new Set(items.flatMap((item) => school.courses[item.course] ?? []));
      return /** @type {import("./types.js").Due} */ ([
        items[0].date,
        `${items[0].title}, ${classNames(items)}`,
        [...taking].filter((student) => students.has(student)).length,
      ]);
    })
    .filter(([, , count]) => count > 0)
    .sort((a, b) => b[2] - a[2])
    .slice(0, MOST_NEARBY);
}

const OFFERED = 5;

// Other dates that would help if this teacher can't do the one we ask for.
/**
 * @param {School} school
 * @param {Step} step
 * @param {number} index which move of the step
 * @param {string} today
 * @param {Map<string, import("./types.js").Tally>} everyone
 */
function otherDates(school, step, index, today, everyone) {
  const { from, to } = step[index];
  const replaceMove = (/** @type {string} */ date) =>
    step.map((move, other) => (other === index ? { ...move, to: date } : move));
  return nearbyDates(school, from, today)
    .filter((date) => date !== from && date !== to)
    .map((date) => ({
      date,
      ...rateStep(school, replaceMove(date), everyone),
    }))
    .filter((option) => isBetter(option) && option.heavy === 0)
    .filter((option) => !planProblem(school, replaceMove(option.date), today))
    .sort((a, b) => a.change - b.change || a.above - b.above)
    .slice(0, OFFERED)
    .map(({ date }) => date)
    .sort();
}

/**
 * @param {School} school
 * @param {Ask[]} asks
 * @returns {School}
 */
export function addAsks(school, asks) {
  // Asking again replaces the old ask, together with the other half if it was a swap.
  const ids = new Set(asks.flatMap((ask) => ask.ids));
  const old = new Set((school.asks ?? []).filter((ask) => ask.ids.some((id) => ids.has(id))).map((ask) => ask.step));
  const kept = (school.asks ?? []).filter((ask) => !old.has(ask.step));
  return { ...school, asks: [...kept, ...asks] };
}

// Writes an answer next to its ask. Returns null if this school never made that ask.
/**
 * @param {School} school
 * @param {{ id: string, reply: "yes" | "no" | "days", dates: string[], meets?: number[] }} answer
 * @returns {School | null}
 */
export function addAnswer(school, answer) {
  const asked = school.asks?.find((ask) => ask.id === answer.id);
  if (!asked) return null;
  const courses = school.work.filter((item) => asked.ids.includes(item.id)).map((item) => item.course);
  const { meets } = answer.meets?.length ? setMeetingDays(school, courses, answer.meets, "weekdays") : school;
  return {
    ...school,
    ...(meets && { meets }),
    asks: (school.asks ?? []).map((ask) =>
      ask.id === answer.id ? { ...ask, reply: answer.reply, replyDates: answer.dates } : ask,
    ),
  };
}

// Says on which days these classes meet, either the weekdays or the letters of a rotation. Every
// day is the usual case, so that isn't kept.
/**
 * @param {School} school
 * @param {string[]} courses
 * @param {number[]} days
 * @param {"weekdays" | "letters"} kind
 * @returns {School}
 */
export function setMeetingDays(school, courses, days, kind) {
  const all = kind === "letters" ? (school.rotation?.days ?? 0) : 5;
  const isOther = (/** @type {number} */ day) => isLetterDay(day) !== (kind === "letters");
  const meets = { ...school.meets };
  for (const course of courses) {
    const list = [...(meets[course] ?? []).filter(isOther), ...(days.length < all ? days : [])];
    delete meets[course];
    if (list.length > 0) meets[course] = list.sort((a, b) => a - b);
  }
  return { ...school, meets };
}

/**
 * @param {School} school
 * @param {string} step
 * @returns {School}
 */
export function removeStep(school, step) {
  return { ...school, asks: (school.asks ?? []).filter((ask) => ask.step !== step) };
}

// Asks grouped by step: [[ask], [ask, ask]].
/**
 * @param {School} school
 * @returns {Ask[][]}
 */
export function askSteps(school) {
  const steps = new Map();
  for (const ask of school.asks ?? []) steps.set(ask.step, [...(steps.get(ask.step) ?? []), ask]);
  return [...steps.values()];
}

// Has the test been moved, fixed, edited or deleted since the teacher was asked?
/**
 * @param {School} school
 * @param {Ask} ask
 * @returns {boolean}
 */
export function isOutOfDate(school, ask) {
  const items = school.work.filter((item) => ask.ids.includes(item.id));
  const isSame = (/** @type {import("./types.js").Work} */ item) =>
    item.date === ask.from && !item.fixed && item.title === ask.title && item.type === (ask.type ?? item.type);
  return items.length !== ask.ids.length || !items.every(isSame);
}

// The other teacher of this swap said no, so nobody needs to answer this one any more.
export const isCalledOff = (/** @type {School} */ school, /** @type {Ask} */ ask) =>
  !ask.reply && (school.asks ?? []).some((other) => other.step === ask.step && other.reply === "no");

// ---- Deciding what to do with the answers ----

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

// ---- Keeping links alive ----
// A link that was already sent must keep working, whatever happens here afterwards.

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
