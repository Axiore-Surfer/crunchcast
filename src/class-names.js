// How schools write class names, and which ones mean the same class.

import { EVERYONE, subjectOf, withoutSection } from "./load.js";

/** @typedef {Map<string, string>} CourseNames how a class is written -> its name */

// Class names are compared like codes, and "U.S. History" is "US History", and period "01" is "1".
export function nameKey(/** @type {string} */ name) {
  return codeKey(name.replace(/(?<!\d)\.|\.(?!\d)/g, "").replace(/(?<![\d.])0+(?=\d)/g, ""));
}

// "S-001" and "s 001" are the same code.
export function codeKey(/** @type {string} */ name) {
  return name
    .toLowerCase()
    .replace(/[()]/g, " ") // "Math 7 (1)" and "Math 7 1" are the same class
    .trim()
    .replace(/(?<=\d)[\s-]+(?=\d)/g, "-") // 1-12 and 11-2 are different, so keep that dash
    .replace(/[\s-]+(?!\d)|(?<!\d)[\s-]+/g, "");
}

const NUMERALS = ["i", "ii", "iii", "iv", "v"];
export const withDigits = (/** @type {string} */ name) =>
  nameKey(name.toLowerCase().replace(/(?<=\s)(i{1,3}|iv|v)$/, (numeral) => String(NUMERALS.indexOf(numeral) + 1)));

const wordsOf = (/** @type {string} */ name) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean)
    .map((word, index) => (index > 0 && NUMERALS.includes(word) ? String(NUMERALS.indexOf(word) + 1) : word));

// "World Hist", "Wrld History", "ENG 9" and "PE" are short for a class when every word stands for one of
// its words, in order. So "Art" is not short for "Art History", and "Hist 8" is not "History 7".
export function isShortFor(/** @type {string} */ name, /** @type {string} */ course) {
  const short = wordsOf(name);
  const fits = (/** @type {string} */ part, /** @type {string} */ word) => {
    if (part === word) return true;
    if (/\d/.test(part + word) || part[0] !== word[0]) return false;
    let at = -1; // each letter comes after the one before it, as in "wrld"
    return [...part].every((letter) => (at = word.indexOf(letter, at + 1)) !== -1);
  };
  return [withoutSection(course), course].some((whole) => {
    const words = wordsOf(whole);
    if (short.length === 1 && words.length > 1) return short[0] === words.map((word) => word[0]).join("");
    const isClear = short.some((part) => part.length > 2 && !/\d/.test(part)); // not just "a 1"
    return isClear && short.length === words.length && short.every((part, index) => fits(part, words[index]));
  });
}

// Every section of a course: "Math 7" gives "Math 7 - Jones" and "Math 7 - Park", but not "Math 70".
/**
 * @param {string} name
 * @param {string[]} courses
 * @returns {string[]}
 */
export function sectionsOf(name, courses) {
  const key = nameKey(name);
  // "Spanish 2" is "Spanish II" too.
  const same = courses.filter((course) => withDigits(course) === withDigits(name));
  if (same.length === 1 && nameKey(same[0]) !== key) return same;
  const found = courses.filter((course) => {
    const rest = nameKey(course).slice(key.length);
    return key !== "" && nameKey(course).startsWith(key) && rest !== "" && !(/\d$/.test(key) && /^\d/.test(rest));
  });
  return found.length > 0 ? found : courses.filter((course) => isShortFor(name, course) || isShortFor(course, name));
}

// Finds the classes a cell names: "Math 7A", or "Math 7A, 7B". Returns [] if any is unknown.
export function findCourses(/** @type {string} */ text, /** @type {CourseNames} */ courseNames) {
  const whole = courseNames.get(nameKey(text));
  if (whole) return [whole];
  if (/^(all|everyone|all (classes|students|courses)|(the )?whole school|school[ -]?wide)$/.test(text))
    return [EVERYONE];
  let subject = "";
  const found = text.split(/\s*(?:[,;/&+]| and )\s*/).map((part) => {
    const course = courseNames.get(nameKey(part)) ?? courseNames.get(nameKey(`${subject} ${part}`));
    if (course) subject = subjectOf(course);
    return course;
  });
  const known = found.filter((course) => course !== undefined);
  return known.length === found.length ? [...new Set(known)] : []; // one unknown name, and a person should look
}
