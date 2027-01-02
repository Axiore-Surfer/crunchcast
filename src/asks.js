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

import { applyStep, isBetter, pointsByStudent, rateStep } from "./effects.js";
import { nearbyDates, planProblem } from "./suggest.js";
import { addDays } from "./dates.js";
import { classNames, groupWork } from "./load.js";
import { newId } from "./links.js";
import { requestsAbout } from "./requests.js";
import { isLetterDay } from "./timetable.js";

/** @typedef {import("./types.js").Ask} Ask */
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
