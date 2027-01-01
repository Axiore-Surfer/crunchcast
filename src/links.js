// Every link CrunchCast makes carries its whole message after the #, so it needs no server.
// Browsers never send that part to a website, so only people with the link can read it.
//
//   #ask=       a question for a teacher: could this test move?
//   #answer=    the teacher's answer
//   #calendar=  the shared calendar for students: tests, dates and the rule
//   #request=   a student asking for a lighter day
//
// Links can hold numbers of students, but never student codes.

import { addDays, daysBetween, isRealDate } from "./dates.js";

const REPLIES = ["yes", "no", "days"];
const FEW = 5; // smaller groups are only called "a few", so nobody can be picked out

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, "0")).join("");
}

// Bytes -> letters that are safe in a link, and back.
function toLetters(bytes) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function toBytes(letters) {
  return Uint8Array.from(atob(letters.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
}

// Works for any language, because text becomes UTF-8 bytes first.
const pack = (value) => toLetters(new TextEncoder().encode(JSON.stringify(value)));
const unpack = (letters) => JSON.parse(new TextDecoder().decode(toBytes(letters)));

// The question as { id, title, classes, from, to, helped, hurt, swap, dates, together, wanted }.
// It is stored as a plain list to keep the link and its QR code small.
export function askLink(page, ask) {
  const { id, title, classes, from, to, helped, hurt, swap, dates, together, wanted = 0 } = ask;
  return `${page}#ask=${pack([id, title, classes, from, to, roughly(helped), roughly(hurt), swap ?? "", dates, together ? 1 : 0, roughly(wanted)])}`;
}

export function answerLink(page, { id, reply, dates = [] }) {
  return `${page}#answer=${pack([id, reply, dates])}`;
}

// A student asking for a lighter day. "share" says which school's calendar it is about.
export function requestLink(page, { id, share, date }) {
  return `${page}#request=${pack([id, share, date])}`;
}

// 0 stays 0, and 1 to 4 become 1, which is shown as "a few".
function roughly(count) {
  return count > 0 && count < FEW ? 1 : count;
}

export function describeCount(count) {
  if (count === 0) return "nobody";
  return count < FEW ? "a few students" : `${count} students`;
}

// Finds an ask, an answer or a request in a link, or in a whole pasted message.
// Anyone can write a link, so everything in it is checked. Returns null if anything is off.
export function readLink(text) {
  const [, type, packed] = text.match(/#(ask|answer|request)=([\w-]{1,3000})/) ?? [];
  if (!type) return null;
  try {
    const list = unpack(packed);
    const isText = (value) => typeof value === "string" && value.length <= 200;
    const isCount = (value) => Number.isInteger(value) && value >= 0;
    const areDates = (value) => Array.isArray(value) && value.length <= 20 && value.every((date) => isText(date) && isRealDate(date));
    if (type === "answer") {
      const [id, reply, dates] = list;
      return isText(id) && REPLIES.includes(reply) && areDates(dates) ? { type, id, reply, dates } : null;
    }
    if (type === "request") {
      const [id, share, date] = list;
      return [id, share].every(isText) && areDates([date]) ? { type, id, share, date } : null;
    }
    const [id, title, classes, from, to, helped, hurt, swap, dates, together = 0, wanted = 0] = list;
    const valid = [id, title, classes, swap].every(isText) && areDates([from, to]) && [helped, hurt, wanted].every(isCount) && areDates(dates);
    return valid ? { type, id, title, classes, from, to, helped, hurt, swap, dates, together: together === 1, wanted } : null;
  } catch {
    return null;
  }
}

// ---- The shared calendar ----

const TYPES = ["quiz", "project", "test"];

// Squeezes bytes smaller, or back again, with the browser's own zip tools.
async function zip(bytes, Stream) {
  const stream = new Blob([bytes]).stream().pipeThrough(new Stream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Each test becomes [title, type, days after the first date, ...class numbers]. Class lists are left out.
export async function calendarLink(page, { shareId, work, courses, closedDays, settings }) {
  const classes = Object.keys(courses).sort();
  const first = work.map((item) => item.date).sort()[0];
  const rows = new Map();
  for (const item of work) {
    const key = JSON.stringify([item.title, item.type, item.date]);
    if (!rows.has(key)) rows.set(key, [item.title, TYPES.indexOf(item.type), daysBetween(first, item.date)]);
    rows.get(key).push(classes.indexOf(item.course));
  }
  const { limit, points, countDayBefore } = settings;
  const message = [shareId, first, classes, [...rows.values()], closedDays, [limit, countDayBefore ? 1 : 0, ...TYPES.map((type) => points[type])]];
  return `${page}#calendar=${toLetters(await zip(new TextEncoder().encode(JSON.stringify(message)), CompressionStream))}`;
}

// Reads it back as { shareId, classes, work, closedDays, settings }, or null if anything is off.
export async function readCalendar(text) {
  const [, packed] = text.match(/#calendar=([\w-]{1,60000})/) ?? [];
  if (!packed) return null;
  try {
    const [shareId, first, classes, rows, closedDays, numbers] = JSON.parse(new TextDecoder().decode(await zip(toBytes(packed), DecompressionStream)));
    const isText = (value) => typeof value === "string" && value.length <= 200;
    const isNumber = (value) => Number.isFinite(value) && value >= 0;
    const valid = [shareId, first, ...classes, ...closedDays].every(isText) && [first, ...closedDays].every(isRealDate) && numbers.length === 5 && numbers.every(isNumber)
      && rows.every(([title, type, days, ...taken]) => isText(title) && TYPES[type] && Number.isInteger(days) && days >= 0 && days < 1000 && taken.every((index) => classes[index]));
    if (!valid) return null;
    const [limit, countDayBefore, ...points] = numbers;
    return {
      shareId, classes, closedDays,
      work: rows.flatMap(([title, type, days, ...taken]) => taken.map((index) => ({ title, type: TYPES[type], date: addDays(first, days), course: classes[index] }))),
      settings: { limit, countDayBefore: countDayBefore === 1, points: Object.fromEntries(TYPES.map((type, index) => [type, points[index]])) },
    };
  } catch {
    return null;
  }
}
