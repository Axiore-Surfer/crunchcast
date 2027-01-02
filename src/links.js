// Every link CrunchCast makes carries its whole message after the #, so it needs no server.
// Browsers never send that part to a website, so only people with the link can read it.
//
//   #ask=       a question for a teacher: could this test move?
//   #answer=    the teacher's answer
//   #request=   a student asking for a lighter day, and their vote on how
//   #calendar=  the shared calendar for students, see calendar-link.js
//
// Links can hold numbers of students, but never student codes.

import { isRealDate } from "./dates.js";
import { isFormLink } from "./form.js";
import {
  FEW,
  isCount,
  isText,
  LETTERS,
  roughly,
  shorten,
  splitVersion,
  toBytes,
  toLetters,
  VERSION,
} from "./letters.js";

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, "0")).join("");
}

export function describeCount(/** @type {number} */ count) {
  if (count === 0) return "nobody";
  return count < FEW ? "a few students" : `${count} students`;
}

// ---- What a message is made of ----
// Each kind of piece says what it must look like, how it is written in a link and how it is read
// back. "empty" is its value in an older link that didn't have it yet. Without one, it has to be there.

/** @typedef {{ isGood: (value: any) => boolean, write?: (value: any) => unknown, read?: (value: any) => unknown, empty?: unknown }} Piece */

const isListOf =
  (/** @type {(value: any) => boolean} */ isGood, most = 20) =>
  (/** @type {unknown} */ value) =>
    Array.isArray(value) && value.length <= most && value.every(isGood);
const isDate = (/** @type {unknown} */ value) => isText(value) && isRealDate(String(value));
const isDue = (/** @type {any} */ [date, name, count]) => isDate(date) && isText(name) && isCount(count);
const isIdea = (/** @type {any} */ [title, course, from, to]) =>
  [title, course].every(isText) && [from, to].every(isDate);

/** @satisfies {Record<string, Piece>} */
const PIECE = {
  text: { isGood: isText, write: shorten },
  date: { isGood: isDate },
  dates: { isGood: isListOf(isDate) },
  ids: { isGood: isListOf(isText) },
  count: { isGood: isCount, write: roughly },
  flag: { isGood: isCount, write: Number, read: (value) => value === 1 },
};

// The pieces of each message, in the order they have in a link. New ones go at the end, with an "empty".
/** @type {Record<"ask" | "answer" | "request", Record<string, Piece>>} */
const MESSAGES = {
  ask: {
    id: PIECE.text,
    title: PIECE.text,
    classes: PIECE.text,
    from: PIECE.date,
    to: PIECE.date,
    helped: PIECE.count,
    hurt: PIECE.count,
    swap: { ...PIECE.text, write: (value) => shorten(value ?? "") },
    dates: PIECE.dates,
    together: { ...PIECE.flag, empty: 0 },
    wanted: { ...PIECE.count, empty: 0 },
    picked: { ...PIECE.count, empty: 0 },
    near: {
      isGood: isListOf(isDue),
      write: (dues) => dues.map((/** @type {any} */ [date, name, count]) => [date, shorten(name), roughly(count)]),
      empty: [],
    },
    busy: { ...PIECE.count, empty: 0 },
    shifted: { ...PIECE.count, empty: 0 },
    form: { isGood: () => true, read: (value) => (isFormLink(value) ? value : undefined), empty: "" },
  },
  answer: {
    id: PIECE.text,
    reply: { isGood: (value) => ["yes", "no", "days"].includes(value) },
    dates: { ...PIECE.dates, empty: [] },
    meets: { isGood: isListOf((day) => [1, 2, 3, 4, 5].includes(day), 5), empty: [] },
  },
  request: {
    id: PIECE.text,
    share: PIECE.text,
    date: PIECE.date,
    pick: { ...PIECE.text, empty: "" },
    harms: { ...PIECE.ids, empty: [] },
    own: {
      isGood: Array.isArray,
      write: (idea) => (idea ? [idea.title, idea.course, idea.from, idea.to] : []),
      read: (idea) => (isIdea(idea) ? { title: idea[0], course: idea[1], from: idea[2], to: idea[3] } : null),
      empty: [],
    },
    busy: { ...PIECE.ids, empty: [] },
    days: { ...PIECE.dates, empty: [] },
  },
};

// ---- Writing a link ----

/**
 * @param {string} page
 * @param {keyof typeof MESSAGES} type
 * @param {Record<string, any>} message
 */
function writeLink(page, type, message) {
  const pieces = Object.entries(MESSAGES[type]).map(([name, { write, empty }]) => {
    const value = message[name] ?? (name === "own" ? null : empty);
    return write ? write(value) : value;
  });
  // Works for any language, because text becomes UTF-8 bytes first.
  return `${page}#${type}=v${VERSION}.${toLetters(new TextEncoder().encode(JSON.stringify(pieces)))}`;
}

/**
 * @param {string} page
 * @param {Omit<import("./types.js").Ask, "step" | "ids" | "reply" | "replyDates">} ask
 */
export const askLink = (page, ask) => writeLink(page, "ask", ask);

/**
 * @param {string} page
 * @param {{ id: string, reply: string, dates?: string[], meets?: number[] }} answer
 */
export const answerLink = (page, answer) => writeLink(page, "answer", answer);

// A student asking for a lighter day. "share" says which school's calendar it is about.
/**
 * @param {string} page
 * @param {import("./types.js").Request & { share: string }} request
 */
export const requestLink = (page, request) => writeLink(page, "request", request);

// ---- Reading links ----

// Anyone can write a link, so everything in it is checked. Gives the message, or null if anything is off.
function readMessage(/** @type {string} */ type, /** @type {string} */ text) {
  const { version, letters } = splitVersion(text);
  if (version > VERSION) return null;
  try {
    const values = JSON.parse(new TextDecoder().decode(toBytes(letters)));
    /** @type {Record<string, any>} */
    const message = { type };
    for (const [index, [name, piece]] of Object.entries(
      MESSAGES[/** @type {keyof typeof MESSAGES} */ (type)],
    ).entries()) {
      const value = values[index] ?? piece.empty;
      if (!piece.isGood(value)) return null;
      const read = piece.read ? piece.read(value) : value;
      if (read !== undefined) message[name] = read;
    }
    return /** @type {any} */ (message);
  } catch {
    return null;
  }
}

// Finds every ask, answer and request in a text: a link, or whole messages pasted together.
export function readLinks(/** @type {string} */ text) {
  return [...text.matchAll(new RegExp(`#(ask|answer|request)=(${LETTERS}{1,9000})`, "g"))]
    .map(([, type, letters]) => readMessage(type, letters))
    .filter((message) => message !== null);
}

// The lines with an answer or a request that was cut short on the way, so it can't be read.
export function damagedLines(/** @type {string} */ text) {
  return text.split("\n").filter((line) => {
    const links = line.match(/#(answer|request)=/g) ?? [];
    return links.length > readLinks(line).filter(({ type }) => type !== "ask").length;
  });
}
