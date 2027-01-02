// The questions about names in a table that CrunchCast doesn't know: what type of work is this, and
// which class is that?

import { ALL_SECTIONS, SKIP, UNTYPED } from "../../importer.js";
import { isShortFor, sectionsOf, withDigits } from "../../class-names.js";
import { EVERYONE, withoutSection } from "../../load.js";
import { h } from "../dom.js";
import { drawResult } from "./result.js";
import { readLists, state } from "./state.js";

/** @typedef {import("../dom.js").PageEvent} PageEvent */

// "Homework" could be any size, so the person says what it counts as.
export function typePicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const label = name.startsWith(UNTYPED)
    ? `"${name.slice(UNTYPED.length)}" has no type. Count it as`
    : `Count "${name}" as`;
  // If every title says what it is, like "Ratios test", there is nothing left to ask.
  const isClear = !choices[name] && !state.result.unanswered?.types.includes(name);
  return picker(label, name, choices, ["quiz", "project", "test"], isClear ? "What the title says" : "Choose one");
}

// With many tests and no types at all, one answer can do for all of them.
export function allTypesPicker(/** @type {string[]} */ names, /** @type {Record<string, string | null>} */ choices) {
  const untyped = names.filter((name) => name.startsWith(UNTYPED));
  if (untyped.length < 3) return null;
  const setAll = (/** @type {PageEvent} */ event) => {
    for (const name of untyped) choices[name] = event.target.value || null;
    drawResult();
  };
  return h(
    "label",
    { class: "field" },
    `${untyped.length} have no type. Count all of them as`,
    h(
      "select",
      { id: "all-types", onchange: setAll },
      h("option", { value: "" }, "Choose, or answer each one below"),
      ["quiz", "project", "test"].map((type) => h("option", { value: type }, type)),
    ),
  );
}

// "Algebra" when the list has "Algebra (1)" and "Algebra (2)" almost always means both, so that is
// filled in, and the person can change it.
export function fillSections(/** @type {string[]} */ names, /** @type {Record<string, string | null>} */ choices) {
  const courses = Object.keys(readLists().courses);
  const isPeriodOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    / \([^()]*\)$/.test(course) &&
    (withoutSection(course).toLowerCase() === name || isShortFor(name, withoutSection(course)));
  // "Bio" is "Bio - Lee" when no other class starts that way. "Art" is not "Art History".
  const isMoreOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    course.toLowerCase().startsWith(name) && /^\s*[-–—(:,/]/.test(course.slice(name.length));
  const isSameOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    withDigits(course) === withDigits(name);
  let found = false;
  for (const name of names.filter((one) => !Object.hasOwn(choices, one))) {
    const sections = sectionsOf(name, courses);
    if (
      sections.length === 1 &&
      (isMoreOf(sections[0], name) ||
        isSameOf(sections[0], name) ||
        isShortFor(name, sections[0]) ||
        isShortFor(sections[0], name))
    )
      [choices[name], found] = [sections[0], true];
    if (
      sections.length > 1 &&
      new Set(sections.map(withoutSection)).size === 1 &&
      sections.every((course) => isPeriodOf(course, name))
    )
      [choices[name], found] = [ALL_SECTIONS, true];
  }
  return found;
}

export function classPicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const courses = Object.keys(readLists().courses)
    .filter((course) => course !== EVERYONE)
    .sort();
  const sections = sectionsOf(name, courses);
  const all = sections.length > 1 ? [[ALL_SECTIONS, `All ${sections.length}: ${sections.join(", ")}`]] : [];
  return picker(`"${name}" is the class`, name, choices, [...all, EVERYONE, ...courses]);
}

// Every name needs an answer before anything is loaded, so no row goes missing unnoticed.
/**
 * @param {string} label
 * @param {string} name
 * @param {Record<string, string | null>} choices
 * @param {(string | string[])[]} options a value, or a value with its text
 * @param {string} [placeholder]
 */
function picker(label, name, choices, options, placeholder = "Choose one") {
  return h(
    "label",
    { class: "field" },
    label,
    h(
      "select",
      {
        onchange: (event) => {
          choices[name] = event.target.value || null;
          drawResult();
        },
      },
      h("option", { value: "" }, placeholder),
      options.map((option) => {
        const [value, text] = Array.isArray(option) ? option : [option, option];
        return h("option", { value, selected: choices[name] === value }, text);
      }),
      h("option", { value: SKIP, selected: choices[name] === SKIP }, "Leave these out"),
    ),
  );
}
