// The link students open. It carries the whole calendar: tests, dates, the rule and the changes to
// vote on. Class lists are left out.

import { addDays, daysBetween, isRealDate } from "./dates.js";
import { isFormLink } from "./form.js";
import { isCount, isText, LETTERS, roughly, shorten, splitVersion, toBytes, toLetters, VERSION } from "./letters.js";
import { groupWork } from "./load.js";
import { isDayNumber, isRotation } from "./timetable.js";

/** @typedef {import("./types.js").Move} Move */
/** @typedef {import("./types.js").Offer} Offer */
/** @typedef {import("./types.js").OpenMove} OpenMove */
/** @typedef {import("./types.js").School} School */

/** @type {import("./types.js").WorkType[]} */
const TYPES = ["quiz", "project", "test"];

/** What the link holds. Days are counted from "first", and classes and tests are numbers in their lists,
 * which keeps the link small.
 * @typedef {object} Packed
 * @property {string} shareId
 * @property {string} first the first date
 * @property {string[]} classes
 * @property {[string, number, number, ...number[]][]} tests [title, type, day, ...classes]
 * @property {string[]} closedDays
 * @property {number[]} rule [limit, 1 if the day before counts, quiz, project, test, weekly limit]
 * @property {[string, number, [number, number][], number?, number?, number?, number?, number?][]} offers
 *   [id, day, [[test, new day], ...], helps, picked, 1 if a student's idea or 2 if teachers are being asked, hurts, busy]
 * @property {number} isSample 1 or 0
 * @property {number[][]} ideas for each test, the moves students may suggest: [days later, helps, hurts, days later, ...]
 * @property {number[][]} meets [class, ...days], for classes that don't meet every day
 * @property {[number, string] | 0} rotation [days in the rotation, an A day]
 * @property {string} form the form that collects requests, or ""
 * @property {number[]} kept tests whose teacher was asked and kept the date
 */

// The order of the pieces in a link, and what an older link without one means. New ones go at the end.
/** @type {[keyof Packed, unknown?][]} */
const PIECES = [
  ["shareId"],
  ["first"],
  ["classes"],
  ["tests"],
  ["closedDays"],
  ["rule"],
  ["offers", []],
  ["isSample", 0],
  ["ideas", []],
  ["meets", []],
  ["rotation", 0],
  ["form", ""],
  ["kept", []],
];

// Squeezes bytes smaller, or back again, with the browser's own zip tools.
/**
 * @param {Uint8Array<ArrayBuffer>} bytes
 * @param {typeof CompressionStream | typeof DecompressionStream} Stream
 */
async function zip(bytes, Stream) {
  const stream = new Blob([bytes]).stream().pipeThrough(new Stream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * @param {string} page
 * @param {School} school
 * @param {Offer[]} [offers]
 * @param {OpenMove[]} [open] moves students may suggest
 */
export async function calendarLink(page, school, offers = [], open = []) {
  const packed = packCalendar(school, offers, open);
  const text = JSON.stringify(PIECES.map(([name]) => packed[name]));
  return `${page}#calendar=v${VERSION}.${toLetters(await zip(new TextEncoder().encode(text), CompressionStream))}`;
}

/**
 * @param {School} school
 * @param {Offer[]} offers
 * @param {OpenMove[]} open
 * @returns {Packed}
 */
function packCalendar(school, offers, open) {
  const { shareId = "", work, courses, closedDays, settings, meets = {}, rotation, isSample, formLink = "" } = school;
  const { limit, points, countDayBefore, weekLimit = 0 } = settings;
  const classes = Object.keys(courses).sort();
  const dates = [...work.map(({ date }) => date), ...offers.flatMap(({ step }) => step.map(({ to }) => to))];
  const first = dates.sort()[0];
  const tests = groupWork(work, courses);
  const dayOf = (/** @type {string} */ date) => daysBetween(first, date);
  const numberOf = (/** @type {Move} */ move) =>
    tests.findIndex((items) => items.some((item) => item.id === move.ids[0]));
  return {
    shareId,
    first,
    classes,
    tests: tests.map((items) => [
      shorten(items[0].title),
      TYPES.indexOf(items[0].type),
      dayOf(items[0].date),
      ...items.map(({ course }) => classes.indexOf(course)),
    ]),
    closedDays,
    rule: [limit, countDayBefore ? 1 : 0, ...TYPES.map((type) => points[type]), weekLimit],
    offers: offers.map(({ id, date, step, helped = 0, hurt = 0, picks = 0, busy = 0, own, asked }) => [
      id,
      dayOf(date),
      step.map((move) => [numberOf(move), dayOf(move.to)]),
      roughly(helped),
      roughly(picks),
      asked ? 2 : own ? 1 : 0,
      roughly(hurt),
      roughly(busy),
    ]),
    isSample: isSample ? 1 : 0,
    ideas: tests.map(([item]) =>
      open
        .filter((move) => move.id === item.id)
        .flatMap(({ date, helped, hurt }) => [daysBetween(item.date, date), roughly(helped), roughly(hurt)]),
    ),
    meets: Object.entries(meets).map(([course, days]) => [classes.indexOf(course), ...days]),
    rotation: rotation ? [rotation.days, rotation.first] : 0,
    form: formLink,
    kept: tests.flatMap((items, index) => (items.some((item) => item.kept) ? [index] : [])),
  };
}

// Anyone can write a link, so every piece is checked. Something of another shape altogether throws, which counts as bad too.
function isGood(/** @type {Packed} */ { shareId, first, classes, closedDays, rule, tests, ...extras }) {
  const isNumber = (/** @type {unknown} */ value) => Number.isFinite(value) && Number(value) >= 0;
  const isDay = (/** @type {unknown} */ value) => isCount(value) && Number(value) < 1000;
  const isClass = (/** @type {number} */ index) => Boolean(classes[index]);
  const isTest = (/** @type {number} */ index) => Boolean(tests[index]);
  const { offers, ideas, meets, rotation, kept } = extras;
  return (
    [shareId, first, ...classes, ...closedDays].every(isText) &&
    [first, ...closedDays].every(isRealDate) &&
    [5, 6].includes(rule.length) && // the weekly limit came later
    rule.every(isNumber) &&
    tests.every(([title, type, day, ...taken]) => isText(title) && TYPES[type] && isDay(day) && taken.every(isClass)) &&
    offers.every(
      ([id, day, moves, helped = 0, picks = 0, , hurt = 0, busy = 0]) =>
        isText(id) &&
        [helped, picks, hurt, busy].every(isCount) &&
        isDay(day) &&
        moves.length > 0 &&
        moves.every(([test, to]) => isTest(test) && isDay(to)),
    ) &&
    ideas.length <= tests.length &&
    ideas.every((list) => list.length % 3 === 0 && list.length <= 60 && list.every(Number.isInteger)) &&
    meets.every(([index, ...days]) => isClass(index) && days.every(isDayNumber)) &&
    (rotation === 0 || (isRotation({ days: rotation[0], first: rotation[1] }) && rotation.length === 2)) &&
    kept.every(isTest)
  );
}

// Reads a link back into { shareId, classes, work, closedDays, settings, offers, ideas, meets, rotation,
// form, isSample }, or null if anything is off. Each piece of work has the number of its "test".
export async function readCalendar(/** @type {string} */ text) {
  const { version, letters } = splitVersion(text.match(new RegExp(`#calendar=(${LETTERS}{1,60000})`))?.[1] ?? "");
  if (!letters || version > VERSION) return null;
  try {
    const list = JSON.parse(new TextDecoder().decode(await zip(toBytes(letters), DecompressionStream)));
    const packed = Object.fromEntries(PIECES.map(([name, empty], index) => [name, list[index] ?? empty]));
    return isGood(/** @type {any} */ (packed)) ? unpackCalendar(/** @type {any} */ (packed)) : null;
  } catch {
    return null;
  }
}

function unpackCalendar(/** @type {Packed} */ { shareId, first, classes, tests, closedDays, rule, ...extras }) {
  const { offers, isSample, ideas, meets, rotation, form, kept } = extras;
  const [limit, countDayBefore, quiz, project, testPoints, weekLimit = 0] = rule;
  const dateOf = (/** @type {number} */ day) => addDays(first, day);
  return {
    shareId,
    classes,
    closedDays,
    isSample: isSample === 1,
    work: tests.flatMap(([title, type, day, ...taken], test) =>
      taken.map((index) => ({
        test,
        title,
        type: TYPES[type],
        date: dateOf(day),
        course: classes[index],
        kept: kept.includes(test),
      })),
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
    ideas: ideas.flatMap((list, test) =>
      list.flatMap((later, index) =>
        index % 3 === 0
          ? [{ test, to: dateOf(tests[test][2] + later), helped: list[index + 1], hurt: list[index + 2] }]
          : [],
      ),
    ),
    meets: Object.fromEntries(meets.map(([index, ...days]) => [classes[index], days])),
    form: isFormLink(form) ? form : "",
    rotation: rotation === 0 ? null : { days: rotation[0], first: rotation[1] },
  };
}
