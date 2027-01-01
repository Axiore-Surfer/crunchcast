// Asking a teacher to move a test, without a server or accounts.
//
// 1. The planner makes an "ask". Its link carries the question itself, after the #.
//    Browsers never send that part to a website, so the question stays private.
// 2. The teacher opens it, answers, and sends back a second link with the answer.
// 3. Opening or pasting the answer shows it next to the plan. Nothing moves until
//    the planner agrees.
//
// Links hold numbers of students, never student codes.

import { isRealDate } from "./dates.js";
import { applyStep, isBetter, nearbyDates, rateStep } from "./suggest.js";

const TYPES = ["ask", "answer"];
const REPLIES = ["yes", "no", "days"];
const FEW = 5; // smaller groups are only called "a few", so nobody can be picked out

// ---- Links ----

// Text -> letters that are safe in a link. Works for any language.
function pack(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function unpack(text) {
  const letters = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(letters, (letter) => letter.charCodeAt(0))));
}

// The question as { id, title, classes, from, to, helped, hurt, swap, dates, together }.
// It is stored as a plain list to keep the link and its QR code small.
export function askLink(page, ask) {
  const { id, title, classes, from, to, helped, hurt, swap, dates, together } = ask;
  return `${page}#ask=${pack([id, title, classes, from, to, roughly(helped), roughly(hurt), swap ?? "", dates, together ? 1 : 0])}`;
}

export function answerLink(page, { id, reply, dates = [] }) {
  return `${page}#answer=${pack([id, reply, dates])}`;
}

// 0 stays 0, and 1 to 4 become 1, which is shown as "a few".
function roughly(count) {
  return count > 0 && count < FEW ? 1 : count;
}

export function describeCount(count) {
  if (count === 0) return "nobody";
  return count < FEW ? "a few students" : `${count} students`;
}

// Finds an ask or an answer in a link, or in a whole pasted message.
// Anyone can write a link, so everything in it is checked. Returns null if anything is off.
export function readLink(text) {
  const [, type, packed] = text.match(/#(ask|answer)=([\w-]{1,3000})/) ?? [];
  if (!TYPES.includes(type)) return null;
  try {
    const list = unpack(packed);
    const isText = (value) => typeof value === "string" && value.length <= 200;
    const isCount = (value) => Number.isInteger(value) && value >= 0;
    const areDates = (value) => Array.isArray(value) && value.length <= 20 && value.every((date) => isText(date) && isRealDate(date));
    if (type === "answer") {
      const [id, reply, dates] = list;
      return isText(id) && REPLIES.includes(reply) && areDates(dates) ? { type, id, reply, dates } : null;
    }
    const [id, title, classes, from, to, helped, hurt, swap, dates, together = 0] = list;
    const valid = [id, title, classes, swap].every(isText) && areDates([from, to]) && [helped, hurt].every(isCount) && areDates(dates);
    return valid ? { type, id, title, classes, from, to, helped, hurt, swap, dates, together: together === 1 } : null;
  } catch {
    return null;
  }
}

// ---- Keeping track, in school.asks ----
// Each is { id, step, ids, title, classes, from, to, helped, hurt, swap, dates, together, reply, replyDates }.
// The two halves of a swap share a step number. None of these functions change the
// school they are given. They return a new one.

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, "0")).join("");
}

// Turns planned steps into asks. The numbers in an ask must be true even if every other
// teacher says no, so each step is rated on its own against the calendar as it is now.
// If a step only helps after the ones before it, "together" makes the link say so.
export function makeAsks(school, steps, today, describe) {
  let planned = school;
  return steps.flatMap((step) => {
    const alone = rateStep(school, step);
    const together = !isBetter(alone);
    const { helped, hurt } = together ? rateStep(planned, step) : alone;
    const base = together ? planned : school;
    planned = applyStep(planned, step);
    const number = newId();
    return step.map((move, index) => {
      const { title, classes } = describe(move);
      const other = step.length > 1 ? describe(step[1 - index]) : null;
      return { id: newId(), step: number, ...move, title, classes, helped, hurt, together,
        swap: other && `${other.title} (${other.classes})`, dates: otherDates(base, step, index, today), reply: null, replyDates: [] };
    });
  });
}

const OFFERED = 5;

// Other dates that would help if this teacher can't do the one we ask for.
function otherDates(school, step, index, today) {
  const { from, to } = step[index];
  return nearbyDates(school, from, today).filter((date) => date !== from && date !== to)
    .map((date) => ({ date, ...rateStep(school, step.map((move, other) => (other === index ? { ...move, to: date } : move))) }))
    .filter(isBetter)
    .sort((a, b) => a.change - b.change || a.above - b.above)
    .slice(0, OFFERED).map(({ date }) => date).sort();
}

export function addAsks(school, asks) {
  // Asking again replaces the old ask, together with the other half if it was a swap.
  const ids = new Set(asks.flatMap((ask) => ask.ids));
  const old = new Set((school.asks ?? []).filter((ask) => ask.ids.some((id) => ids.has(id))).map((ask) => ask.step));
  const kept = (school.asks ?? []).filter((ask) => !old.has(ask.step));
  return { ...school, asks: [...kept, ...asks] };
}

// Writes an answer next to its ask. Returns null if this school never made that ask.
export function addAnswer(school, answer) {
  if (!school.asks?.some((ask) => ask.id === answer.id)) return null;
  return { ...school, asks: school.asks.map((ask) => (ask.id === answer.id ? { ...ask, reply: answer.reply, replyDates: answer.dates } : ask)) };
}

export function removeStep(school, step) {
  return { ...school, asks: school.asks.filter((ask) => ask.step !== step) };
}

// Asks grouped by step: [[ask], [ask, ask]].
export function askSteps(school) {
  const steps = new Map();
  for (const ask of school.asks ?? []) steps.set(ask.step, [...(steps.get(ask.step) ?? []), ask]);
  return [...steps.values()];
}

// Has the test been moved or deleted since the teacher was asked?
export function isOutOfDate(school, ask) {
  const items = school.work.filter((item) => ask.ids.includes(item.id));
  return items.length !== ask.ids.length || items.some((item) => item.date !== ask.from);
}

// ---- Deciding what to do with the answers ----

// The ids of every test a teacher has been asked about.
export function askedIds(school) {
  return (school.asks ?? []).filter((ask) => !isOutOfDate(school, ask)).flatMap((ask) => ask.ids);
}

// The calendar if everyone we are still waiting for says yes. Planning again starts here,
// so it only adds new ideas and never throws away what a teacher already agreed to.
export function expectedSchool(school) {
  return askSteps(school)
    .filter((asks) => asks.every((ask) => (ask.reply ?? "yes") === "yes" && !isOutOfDate(school, ask)))
    .reduce(applyStep, school);
}

// Every way to carry out a step with the days the teachers gave, best first:
// [{ step, change, above, helped, hurt, eased }]. In a swap each teacher can give other
// days, so both halves are always rated together. One half may also stay where it is.
// canUse(date) says if a date is allowed. Returns null while an answer is missing.
export function stepOptions(school, asks, canUse) {
  if (asks.some((ask) => !ask.reply)) return null;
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
    .map((step) => ({ step, ...rateStep(school, step) }))
    .sort((a, b) => a.change - b.change || a.above - b.above);
}

// This teacher can't move it, so the date is fixed and the step is off. In a swap, if the
// other teacher agreed and their half still helps on its own, it stays as a single move.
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
