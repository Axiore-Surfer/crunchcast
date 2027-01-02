// The letters in a link: turning values into text that is safe there, and back.

// Links say which version of CrunchCast made them, as in #answer=v2.WyJ... The first version
// didn't, so a link without a number is version 1. Newer links than this can't be read.
export const VERSION = 2;
export const LETTERS = String.raw`(?:v\d+\.)?[\w-]`; // what comes after the =, to use in a pattern

// Splits "v2.WyJ..." into its version and its letters.
export function splitVersion(/** @type {string} */ text) {
  const [, version = "1", letters] = text.match(/^(?:v(\d+)\.)?([\w-]*)$/) ?? ["", "1", ""];
  return { version: Number(version), letters };
}

// Was this link made by a newer CrunchCast than the one that is open?
export function isFromTheFuture(/** @type {string} */ link) {
  return Number(link.match(/#\w+=v(\d+)\./)?.[1] ?? 1) > VERSION;
}

// Bytes -> letters that are safe in a link, and back.
export function toLetters(/** @type {Uint8Array} */ bytes) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function toBytes(/** @type {string} */ letters) {
  return Uint8Array.from(atob(letters.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
}

// A link only takes texts up to a certain length, so long lists of classes are cut short.
const MOST_LETTERS = 180;
export function shorten(/** @type {string} */ text) {
  if (text.length <= MOST_LETTERS) return text;
  const start = text.slice(0, MOST_LETTERS);
  return start.includes(", ") ? `${start.slice(0, start.lastIndexOf(", "))}, and more` : `${start}…`;
}

// Small groups are only called "a few", so nobody can be picked out. 0 stays 0, and 1 to 4 become 1.
export const FEW = 5;
export const roughly = (/** @type {number} */ count) => (count > 0 && count < FEW ? 1 : count);

// Anyone can write a link, so these take anything.
export const isText = (/** @type {unknown} */ value) => typeof value === "string" && value.length <= 200;
export const isCount = (/** @type {unknown} */ value) => Number.isInteger(value) && Number(value) >= 0;
