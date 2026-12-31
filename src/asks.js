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

// The question as { id, title, classes, from, to, helped, hurt, swap, dates }.
// It is stored as a plain list to keep the link and its QR code small.
export function askLink(page, ask) {
  const { id, title, classes, from, to, helped, hurt, swap, dates } = ask;
  return `${page}#ask=${pack([id, title, classes, from, to, roughly(helped), roughly(hurt), swap ?? "", dates])}`;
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
    const [id, title, classes, from, to, helped, hurt, swap, dates] = list;
    const valid = [id, title, classes, swap].every(isText) && areDates([from, to]) && [helped, hurt].every(isCount) && areDates(dates);
    return valid ? { type, id, title, classes, from, to, helped, hurt, swap, dates } : null;
  } catch {
    return null;
  }
}

// ---- Keeping track, in school.asks ----
// Each is { id, step, ids, title, classes, from, to, helped, hurt, swap, dates, reply, replyDates }.
// The two halves of a swap share a step number.

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, "0")).join("");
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
