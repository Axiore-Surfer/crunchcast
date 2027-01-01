// Small helpers for building the page.

import { WEEKDAYS } from "../dates.js";

/** @typedef {import("../types.js").App} App */

// Finds one element, or every element, that matches. They can be any kind of element, so the
// type checker is told not to guess.
/** @type {(selector: string) => any} */
export const $ = (selector) => document.querySelector(selector);
/** @type {(selector: string) => any[]} */
export const $$ = (selector) => [...document.querySelectorAll(selector)];

/** Something a person did. What it happened to can be any kind of element.
 * @typedef {Event & { target: any, currentTarget: any, relatedTarget: any, dataTransfer: any }} PageEvent */
/** @typedef {(event: PageEvent) => unknown} Listener */
/** @typedef {{ [name: string]: any, onclick?: Listener, onchange?: Listener, oninput?: Listener, onsubmit?: Listener,
 *   ondragstart?: Listener, ondragend?: Listener, ondragover?: Listener, ondragenter?: Listener, ondragleave?: Listener,
 *   ondrop?: Listener }} Options */
/** Anything left out with "condition && element" is skipped.
 * @typedef {Node | string | false | null | undefined | 0 | Child[]} Child */

// h("button", { class: "main", onclick: save }, "Save") makes that element.
// Text is always added as text, never as HTML, so imported files can't inject code.
/**
 * @param {string} tag
 * @param {Options} [options]
 * @param {...Child} children
 * @returns {HTMLElement}
 */
export function h(tag, options = {}, ...children) {
  const element = /** @type {any} */ (document.createElement(tag));
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "value") element.value = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...children.flat(5).filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

// Opens the person's own mail app with the message written. They add who it is for.
export const mailLink = (/** @type {string} */ subject, /** @type {string} */ text) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

const MONDAY_TO_FRIDAY = Object.entries(WEEKDAYS).map(([number, day]) => ({ day: Number(number), label: day }));

// A row of ticks, Monday to Friday or other days. onChange gets the days that are ticked, as numbers.
/**
 * @param {string} name
 * @param {number[]} days
 * @param {(days: number[]) => void} onChange
 * @param {{ day: number, label: string }[]} [choices]
 */
export function dayTicks(name, days, onChange, choices = MONDAY_TO_FRIDAY) {
  return h(
    "div",
    { class: "weekday-ticks" },
    choices.map(({ day, label }) =>
      h(
        "label",
        { class: "tick" },
        h("input", {
          type: "checkbox",
          id: `${name}-${day}`,
          "aria-label": label,
          checked: days.includes(day),
          onchange: (event) => onChange(event.target.checked ? [...days, day] : days.filter((other) => other !== day)),
        }),
        label.slice(0, 3),
      ),
    ),
  );
}

// The title of the side panel, with its Close button.
export function heading(/** @type {string} */ text, /** @type {App} */ app) {
  return h(
    "div",
    { class: "panel-head" },
    h("h2", { tabindex: "-1" }, text),
    h("button", { id: "close-panel", onclick: () => app.closePanel() }, "Close"),
  );
}

// Saves a text as a file on this computer.
export function download(/** @type {string} */ name, /** @type {string} */ type, /** @type {string} */ text) {
  const link = /** @type {HTMLAnchorElement} */ (
    h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name })
  );
  link.click();
  URL.revokeObjectURL(link.href);
}
