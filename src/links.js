// Every link CrunchCast makes carries its whole message after the #, so it needs no server.
// Browsers never send that part to a website, so only people with the link can read it.
//
//   #ask=       a question for a teacher: could this test move?
//   #answer=    the teacher's answer
//   #calendar=  the shared calendar for students: tests, dates and the rule
//   #request=   a student asking for a lighter day, and their vote on how
//   #dates=     a question for every teacher: which tests are you planning?
//   #work=      the tests one teacher plans
//
// Links can hold numbers of students, but never student codes.

import { addDays, daysBetween, isRealDate } from "./dates.js";
import { groupWork } from "./load.js";
import { isDayNumber, isRotation } from "./timetable.js";

/** @type {import("./types.js").WorkType[]} */
const TYPES = ["quiz", "project", "test"];
const REPLIES = ["yes", "no", "days"];
const FEW = 5; // smaller groups are only called "a few", so nobody can be picked out

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, "0")).join("");
}

// Bytes -> letters that are safe in a link, and back.
function toLetters(/** @type {Uint8Array} */ bytes) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function toBytes(/** @type {string} */ letters) {
  return Uint8Array.from(atob(letters.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
}

// Works for any language, because text becomes UTF-8 bytes first.
const pack = (/** @type {unknown} */ value) => toLetters(new TextEncoder().encode(JSON.stringify(value)));
const unpack = (/** @type {string} */ letters) => JSON.parse(new TextDecoder().decode(toBytes(letters)));

// A link only takes texts up to a certain length, so long lists of classes are cut short.
const MOST_LETTERS = 180;
function shorten(/** @type {string} */ text) {
  if (text.length <= MOST_LETTERS) return text;
  const start = text.slice(0, MOST_LETTERS);
  return start.includes(", ") ? `${start.slice(0, start.lastIndexOf(", "))}, and more` : `${start}…`;
}

// The question as { id, title, classes, from, to, helped, hurt, swap, dates, together, wanted, picked, near, busy, shifted }.
// It is stored as a plain list to keep the link and its QR code small.
/**
 * @param {string} page
 * @param {Omit<import("./types.js").Ask, "step" | "ids" | "reply" | "replyDates">} ask
 */
export function askLink(page, ask) {
  const {
    id,
    title,
    classes,
    from,
    to,
    helped,
    hurt,
    swap,
    dates,
    together,
    wanted = 0,
    picked = 0,
    near = [],
    busy = 0,
    shifted = 0,
  } = ask;
  return `${page}#ask=${pack([
    id,
    shorten(title),
    shorten(classes),
    from,
    to,
    roughly(helped),
    roughly(hurt),
    shorten(swap ?? ""),
    dates,
    together ? 1 : 0,
    roughly(wanted),
    roughly(picked),
    near.map(([date, name, count]) => [date, shorten(name), roughly(count)]),
    roughly(busy),
    roughly(shifted),
  ])}`;
}

/**
 * @param {string} page
 * @param {{ id: string, reply: string, dates?: string[], meets?: number[] }} answer
 */
export function answerLink(page, { id, reply, dates = [], meets = [] }) {
  return `${page}#answer=${pack([id, reply, dates, meets])}`;
}

// A student asking for a lighter day. "share" says which school's calendar it is about.
/**
 * @param {string} page
 * @param {import("./types.js").Request & { share: string }} request
 */
export function requestLink(page, { id, share, date, pick = "", harms = [], busy = [], own = null }) {
  const idea = own ? [own.title, own.course, own.from, own.to] : [];
  return `${page}#request=${pack([id, share, date, pick, harms, idea, busy])}`;
}

// The tests a teacher plans. See teacher-dates.js.
/**
 * @param {string} page
 * @param {{ id: string, share: string, tests: import("./teacher-dates.js").PlannedTest[] }} message
 */
export function workLink(page, { id, share, tests }) {
  return `${page}#work=${pack([id, share, tests.map(({ number, title, type, date, courses }) => [number, title, TYPES.indexOf(type), date, ...courses])])}`;
}

// 0 stays 0, and 1 to 4 become 1, which is shown as "a few".
function roughly(/** @type {number} */ count) {
  return count > 0 && count < FEW ? 1 : count;
}

export function describeCount(/** @type {number} */ count) {
  if (count === 0) return "nobody";
  return count < FEW ? "a few students" : `${count} students`;
}

// Finds every ask, answer and request in a text: a link, or whole messages pasted together.
// Anyone can write a link, so everything in it is checked. Anything that is off is left out.
export function readLinks(/** @type {string} */ text) {
  return [...text.matchAll(/#(ask|answer|request|work)=([\w-]{1,9000})/g)]
    .map(([, type, packed]) => readMessage(type, packed))
    .filter((message) => message !== null);
}

// These take anything, because a link can hold anything.
const isText = (/** @type {unknown} */ value) => typeof value === "string" && value.length <= 200;
const isCount = (/** @type {unknown} */ value) => Number.isInteger(value) && Number(value) >= 0;
const areDates = (/** @type {unknown} */ value) =>
  Array.isArray(value) && value.length <= 20 && value.every((date) => isText(date) && isRealDate(date));

const areWeekdays = (/** @type {unknown} */ value) =>
  Array.isArray(value) && value.length <= 5 && value.every((day) => [1, 2, 3, 4, 5].includes(day));

// Each one checks a message's pieces, and returns it or null.
/** @type {Record<string, (pieces: any) => any>} */
const READERS = {
  answer([id, reply, dates, meets = []]) {
    const valid = isText(id) && REPLIES.includes(reply) && areDates(dates) && areWeekdays(meets);
    return valid ? { type: "answer", id, reply, dates, meets } : null;
  },
  request([id, share, date, pick = "", harms = [], idea = [], busy = []]) {
    const valid =
      [id, share, pick].every(isText) &&
      areDates([date]) &&
      [harms, busy].every((ids) => Array.isArray(ids) && ids.length <= 20 && ids.every(isText)) &&
      Array.isArray(idea);
    const [title, course, from, to] = idea;
    const own = isText(title) && isText(course) && areDates([from, to]) ? { title, course, from, to } : null;
    return valid ? { type: "request", id, share, date, pick, harms, busy, own } : null;
  },
  work([id, share, tests]) {
    const valid =
      [id, share].every(isText) &&
      Array.isArray(tests) &&
      tests.length > 0 &&
      tests.length <= 40 &&
      tests.every(
        ([number, title, type, date, ...courses]) =>
          isCount(number) &&
          isText(title) &&
          title &&
          TYPES[type] &&
          areDates([date]) &&
          courses.length > 0 &&
          courses.every(isText),
      );
    const unpacked = (
      /** @type {[number, string, number, string, ...string[]]} */ [number, title, type, date, ...courses],
    ) => ({
      number,
      title,
      type: TYPES[type],
      date,
      courses,
    });
    return valid ? { type: "work", id, share, tests: tests.map(unpacked) } : null;
  },
  ask([
    id,
    title,
    classes,
    from,
    to,
    helped,
    hurt,
    swap,
    dates,
    together = 0,
    wanted = 0,
    picked = 0,
    near = [],
    busy = 0,
    shifted = 0,
  ]) {
    const valid =
      [id, title, classes, swap].every(isText) &&
      areDates([from, to]) &&
      [helped, hurt, wanted, picked, busy, shifted].every(isCount) &&
      areDates(dates) &&
      Array.isArray(near) &&
      near.length <= 20 &&
      near.every(([date, name, count]) => areDates([date]) && isText(name) && isCount(count));
    return valid
      ? {
          type: "ask",
          id,
          title,
          classes,
          from,
          to,
          helped,
          hurt,
          swap,
          dates,
          together: together === 1,
          wanted,
          picked,
          near,
          busy,
          shifted,
        }
      : null;
  },
};

function readMessage(/** @type {string} */ type, /** @type {string} */ packed) {
  try {
    return READERS[type](unpack(packed));
  } catch {
    return null;
  }
}

// ---- The shared calendar ----

/** A test, and an offer, as the link holds them. See calendarLink.
 * @typedef {[string, number, number, ...number[]]} PackedTest
 * @typedef {[string, number, [number, number][], number?, number?, number?, number?, number?]} PackedOffer */

// Squeezes bytes smaller, or back again, with the browser's own zip tools.
/**
 * @param {Uint8Array<ArrayBuffer>} bytes
 * @param {typeof CompressionStream | typeof DecompressionStream} Stream
 */
async function zip(bytes, Stream) {
  const stream = new Blob([bytes]).stream().pipeThrough(new Stream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const squeeze = async (/** @type {unknown} */ message) =>
  toLetters(await zip(new TextEncoder().encode(JSON.stringify(message)), CompressionStream));
const unsqueeze = async (/** @type {string} */ letters) =>
  JSON.parse(new TextDecoder().decode(await zip(toBytes(letters), DecompressionStream)));

// Each test becomes [title, type, days after the first date, ...class numbers], and each offer
// [id, its day, [[test number, new day], ...], students it helps, students who picked it, 1 if a
// student thought of it or 2 if its teachers are being asked, students it hurts, students who are busy then]. After those come the moves students may suggest, one list for each test:
// [days later, students it helps, students it hurts, days later, ...], and the classes that don't
// meet every day, as [class number, ...days], and [days in the rotation, an A day] or 0. Class lists are left out.
/**
 * @param {string} page
 * @param {import("./types.js").School} school
 * @param {import("./types.js").Offer[]} [offers]
 * @param {import("./types.js").OpenMove[]} [open] moves students may suggest
 */
export async function calendarLink(page, school, offers = [], open = []) {
  const { shareId, work, courses, closedDays, settings, meets = {}, rotation, isSample } = school;
  const classes = Object.keys(courses).sort();
  const first = [
    ...work.map((item) => item.date),
    ...offers.flatMap((offer) => offer.step.map((move) => move.to)),
  ].sort()[0];
  const tests = groupWork(work, courses);
  const dayOf = (/** @type {string} */ date) => daysBetween(first, date);
  const rows = tests.map(([item, ...others]) => [
    shorten(item.title),
    TYPES.indexOf(item.type),
    dayOf(item.date),
    ...[item, ...others].map(({ course }) => classes.indexOf(course)),
  ]);
  const numberOf = (/** @type {import("./types.js").Move} */ move) =>
    tests.findIndex((items) => items.some((item) => item.id === move.ids[0]));
  const { limit, points, countDayBefore, weekLimit = 0 } = settings;
  const message = [
    shareId,
    first,
    classes,
    rows,
    closedDays,
    [limit, countDayBefore ? 1 : 0, ...TYPES.map((type) => points[type]), weekLimit],
    offers.map(({ id, date, step, helped = 0, hurt = 0, picks = 0, busy = 0, own, asked }) => [
      id,
      dayOf(date),
      step.map((move) => [numberOf(move), dayOf(move.to)]),
      roughly(helped),
      roughly(picks),
      asked ? 2 : own ? 1 : 0,
      roughly(hurt),
      roughly(busy),
    ]),
    isSample ? 1 : 0,
    tests.map(([item]) =>
      open
        .filter((move) => move.id === item.id)
        .flatMap(({ date, helped, hurt }) => [daysBetween(item.date, date), roughly(helped), roughly(hurt)]),
    ),
    Object.entries(meets).map(([course, days]) => [classes.indexOf(course), ...days]),
    rotation ? [rotation.days, rotation.first] : 0,
  ];
  return `${page}#calendar=${await squeeze(message)}`;
}

// Reads it back, or returns null if anything is off. Gives { shareId, classes, work, closedDays,
// settings, offers, ideas, meets, rotation, isSample }, where each piece of work has the number of its "test", and
// offers are [{ id, date, moves: [{ test, to }], helped, hurt, picks }] and ideas are [{ test, to, helped, hurt }].
export async function readCalendar(/** @type {string} */ text) {
  const [, packed] = text.match(/#calendar=([\w-]{1,60000})/) ?? [];
  if (!packed) return null;
  try {
    // What it should look like. Everything in it is checked below.
    /** @type {[string, string, string[], PackedTest[], string[], number[], PackedOffer[]?, number?, number[][]?, number[][]?, ([number, string] | 0)?]} */
    const message = await unsqueeze(packed);
    const [shareId, first, classes, rows, closedDays, numbers, offers = [], isSample = 0, ...others] = message;
    const [open = [], meets = [], turn = 0] = others;
    const isNumber = (/** @type {unknown} */ value) => Number.isFinite(value) && Number(value) >= 0;
    const isDay = (/** @type {unknown} */ value) => isCount(value) && Number(value) < 1000;
    const valid =
      [shareId, first, ...classes, ...closedDays].every(isText) &&
      [first, ...closedDays].every(isRealDate) &&
      [5, 6].includes(numbers.length) && // the weekly limit came later
      numbers.every(isNumber) &&
      rows.every(
        ([title, type, day, ...taken]) =>
          isText(title) && TYPES[type] && isDay(day) && taken.every((index) => classes[index]),
      ) &&
      offers.every(
        ([id, day, moves, helped = 0, picks = 0, , hurt = 0, busy = 0]) =>
          isText(id) &&
          isCount(helped) &&
          isCount(picks) &&
          isCount(hurt) &&
          isCount(busy) &&
          isDay(day) &&
          moves.length > 0 &&
          moves.every(([test, to]) => rows[test] && isDay(to)),
      );
    const areExtrasValid =
      open.length <= rows.length &&
      open.every((list) => list.length % 3 === 0 && list.length <= 60 && list.every(Number.isInteger)) &&
      meets.every(([index, ...days]) => classes[index] && days.every(isDayNumber)) &&
      (turn === 0 || (isRotation({ days: turn[0], first: turn[1] }) && turn.length === 2));
    if (!valid || !areExtrasValid) return null;
    const [limit, countDayBefore, quiz, project, testPoints, weekLimit = 0] = numbers;
    const dateOf = (/** @type {number} */ day) => addDays(first, day);
    return {
      shareId,
      classes,
      closedDays,
      isSample: isSample === 1,
      work: rows.flatMap(([title, type, day, ...taken], test) =>
        taken.map((index) => ({ test, title, type: TYPES[type], date: dateOf(day), course: classes[index] })),
      ),
      settings: {
        limit,
        countDayBefore: countDayBefore === 1,
        points: { quiz, project, test: testPoints },
        weekLimit,
        maxEarlier: 0,
      },
      offers: offers.map(([id, day, moves, helped = 0, picks = 0, own = 0, hurt = 0, busy = 0]) => ({
        id,
        date: dateOf(day),
        moves: moves.map(([test, to]) => ({ test, to: dateOf(to) })),
        helped,
        hurt,
        picks,
        busy,
        own: own === 1,
        asked: own === 2,
      })),
      ideas: open.flatMap((list, test) =>
        list.flatMap((later, index) =>
          index % 3 === 0
            ? [{ test, to: dateOf(rows[test][2] + later), helped: list[index + 1], hurt: list[index + 2] }]
            : [],
        ),
      ),
      meets: Object.fromEntries(meets.map(([index, ...days]) => [classes[index], days])),
      rotation: turn === 0 ? null : { days: turn[0], first: turn[1] },
    };
  } catch {
    return null;
  }
}

// ---- Asking teachers for their dates ----

// See DateSheet in teacher-dates.js.
/**
 * @param {string} page
 * @param {import("./teacher-dates.js").DateSheet} sheet
 */
export async function datesLink(page, { share, today, rule, classes, days, closed, counts }) {
  const { limit, points, countDayBefore } = rule;
  const numbers = [limit, countDayBefore ? 1 : 0, ...TYPES.map((type) => points[type])];
  const rough = counts.map((byDay) => byDay.map((students) => students.map(roughly)));
  return `${page}#dates=${await squeeze([share, today, numbers, classes, days, closed, rough])}`;
}

/** @returns {Promise<import("./teacher-dates.js").DateSheet | null>} */
export async function readDateSheet(/** @type {string} */ text) {
  const [, packed] = text.match(/#dates=([\w-]{1,60000})/) ?? [];
  try {
    const [share, today, numbers, classes, days, closed, counts] = await unsqueeze(packed);
    const [limit, dayBefore, quiz, project, test] = numbers;
    const isRow = (/** @type {unknown} */ row) =>
      Array.isArray(row) && (row.length === 0 || row.length === limit + 2) && row.every(isCount);
    const valid =
      [share, ...classes].every(isText) &&
      classes.length > 0 &&
      [today, ...days, ...closed].every((day) => isText(day) && isRealDate(day)) &&
      numbers.length === 5 &&
      numbers.every(isCount) &&
      counts.length === classes.length &&
      counts.every(
        (/** @type {unknown} */ byDay) => Array.isArray(byDay) && byDay.length === days.length && byDay.every(isRow),
      );
    const rule = { limit, countDayBefore: dayBefore === 1, points: { quiz, project, test } };
    return valid ? { share, today, rule, classes, days, closed, counts } : null;
  } catch {
    return null;
  }
}
