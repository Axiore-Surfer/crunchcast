// Asking a teacher to move a test, without a server or accounts.
//
// 1. The planner makes an "ask". Its link carries the question itself, after the #.
//    Browsers never send that part to a website, so the question stays private.
// 2. The teacher opens it, answers, and sends back a second link with the answer.
// 3. Opening or pasting the answer shows it next to the plan. Nothing moves until
//    the planner agrees.
//
// Students can start this too: they ask for a lighter day, and the planner turns that into
// asks for the teachers. See requests below. The links themselves are in links.js.

import { addDays } from "./dates.js";
import { newId } from "./links.js";
import { applyStep, isBetter, nearbyDates, pointsByStudent, rateStep } from "./suggest.js";

/** @typedef {import("./types.js").Ask} Ask */
/** @typedef {import("./types.js").Effect} Effect */
/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Step} Step */

// ---- Keeping track, in school.asks ----
// Each is { id, step, ids, title, classes, from, to, helped, hurt, swap, dates, together,
// wanted, reply, replyDates }, where wanted is how many students asked for a lighter day.
// The two halves of a swap share a step number. None of these functions change the
// school they are given. They return a new one.

// Turns planned steps into asks. The numbers in an ask must be true even if every other
// teacher says no, so each step is rated on its own against the calendar as it is now.
// If a step only helps after the ones before it, "together" makes the link say so.
/**
 * @param {School} school
 * @param {Step[]} steps
 * @param {string} today
 * @param {(move: Move) => { title: string, classes: string }} describe
 * @returns {Ask[]}
 */
export function makeAsks(school, steps, today, describe) {
  let planned = school;
  const now = pointsByStudent(school); // added up once, because there can be 1,500 students
  return steps.flatMap((step) => {
    const alone = rateStep(school, step, now);
    const together = !isBetter(alone);
    const { helped, hurt } = together ? rateStep(planned, step) : alone;
    const base = together ? planned : school;
    const everyone = together ? pointsByStudent(planned) : now;
    planned = applyStep(planned, step);
    const number = newId();
    return step.map((move, index) => {
      const { title, classes } = describe(move);
      const other = step.length > 1 ? describe(step[1 - index]) : null;
      return { id: newId(), step: number, ...move, title, classes, helped, hurt, together,
        swap: other && `${other.title} (${other.classes})`, dates: otherDates(base, step, index, today, everyone),
        wanted: wantedBy(school, move.from), reply: null, replyDates: [] };
    });
  });
}

const OFFERED = 5;

// Other dates that would help if this teacher can't do the one we ask for.
function otherDates(school, step, index, today, everyone) {
  const { from, to } = step[index];
  return nearbyDates(school, from, today).filter((date) => date !== from && date !== to)
    .map((date) => ({ date, ...rateStep(school, step.map((move, other) => (other === index ? { ...move, to: date } : move)), everyone) }))
    .filter(isBetter)
    .sort((a, b) => a.change - b.change || a.above - b.above)
    .slice(0, OFFERED).map(({ date }) => date).sort();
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
 * @param {{ id: string, reply: "yes" | "no" | "days", dates: string[] }} answer
 * @returns {School | null}
 */
export function addAnswer(school, answer) {
  if (!school.asks?.some((ask) => ask.id === answer.id)) return null;
  return { ...school, asks: school.asks.map((ask) => (ask.id === answer.id ? { ...ask, reply: answer.reply, replyDates: answer.dates } : ask)) };
}

/**
 * @param {School} school
 * @param {string} step
 * @returns {School}
 */
export function removeStep(school, step) {
  return { ...school, asks: school.asks.filter((ask) => ask.step !== step) };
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

// Has the test been moved or deleted since the teacher was asked?
/**
 * @param {School} school
 * @param {Ask} ask
 * @returns {boolean}
 */
export function isOutOfDate(school, ask) {
  const items = school.work.filter((item) => ask.ids.includes(item.id));
  return items.length !== ask.ids.length || items.some((item) => item.date !== ask.from);
}

// ---- Deciding what to do with the answers ----

// The ids of every test a teacher has been asked about.
/**
 * @param {School} school
 * @returns {string[]}
 */
export function askedIds(school) {
  return (school.asks ?? []).filter((ask) => !isOutOfDate(school, ask)).flatMap((ask) => ask.ids);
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
  const combine = (index) => (index === asks.length ? [[]]
    : choices[index].flatMap((to) => combine(index + 1).map((rest) => [{ ids: asks[index].ids, from: asks[index].from, to }, ...rest])));
  return combine(0)
    .map((step) => step.filter((move) => move.to !== move.from))
    .filter((step) => step.length > 0 && step.every((move) => canUse(move.to)))
    .map((step) => ({ step, ...rateStep(school, step, everyone) }))
    .sort((a, b) => a.change - b.change || a.above - b.above);
}

// This teacher can't move it, so the date is fixed and the step is off. In a swap, if the
// other teacher agreed and their half still helps on its own, it stays as a single move.
/**
 * @param {School} school
 * @param {Ask} ask
 * @returns {School}
 */
export function keepDate(school, ask) {
  const asks = school.asks.filter((other) => other.step === ask.step);
  const fixed = { ...removeStep(school, ask.step), work: school.work.map((item) => (ask.ids.includes(item.id) ? { ...item, fixed: true } : item)) };
  const kept = asks.filter((other) => other !== ask && other.reply === "yes" && isBetter(rateStep(school, [other])))
    .map((other) => ({ ...other, swap: null, ...onlyCounts(rateStep(school, [other])) }));
  return kept.length > 0 ? addAsks(fixed, kept) : fixed;
}

function onlyCounts({ helped, hurt }) {
  return { helped, hurt };
}

// ---- Requests from students, in school.requests ----
// Each is { id, date }. The id is random and only stops one phone from being counted twice.
// A request never says who sent it or which classes they take.

// Returns null if the request came from another school's calendar.
/**
 * @param {School} school
 * @param {{ id: string, share: string, date: string }} request
 * @returns {School | null}
 */
export function addRequest(school, { id, share, date }) {
  if (!school.shareId || share !== school.shareId) return null;
  const others = (school.requests ?? []).filter((request) => request.id !== id);
  return { ...school, requests: [...others, { id, date }] };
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

// How many students asked about a test on this date. It also weighs on the day after.
function wantedBy(school, date) {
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
