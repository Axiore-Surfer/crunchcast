// Small helpers for building the page.

// Finds one element, or every element, that matches. They can be any kind of element, so the
// type checker is told not to guess.
/** @type {(selector: string) => any} */
export const $ = (selector) => document.querySelector(selector);
/** @type {(selector: string) => any[]} */
export const $$ = (selector) => [...document.querySelectorAll(selector)];

// h("button", { class: "main", onclick: save }, "Save") makes that element.
// Text is always added as text, never as HTML, so imported files can't inject code.
export function h(tag, options = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "value") element.value = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export function plural(count, word) {
  const ending = count === 1 ? "" : /(s|x|ch|sh)$/.test(word) ? "es" : "s";
  return `${count} ${word}${ending}`;
}

// "12 fewer overloaded days", "3 more overloaded days" or "no change"
export function describeChange(change) {
  if (change === 0) return "no change";
  return `${Math.abs(change)} ${change < 0 ? "fewer" : "more"} overloaded day${Math.abs(change) === 1 ? "" : "s"}`;
}

// What a move does, as { change, above, eased }. A day with three tests can get lighter
// before it is clear, so that counts as something too.
export function describeEffect({ change, above, eased }) {
  return change === 0 && above < 0 ? `a lighter day for ${plural(eased, "student")}` : describeChange(change);
}

// Who it helps, as { helped, hurt }.
export function whoIsAffected({ helped, hurt }) {
  if (helped) return `Better for ${plural(helped, "student")}, worse for ${hurt || "nobody"}`;
  return hurt ? `Worse for ${plural(hurt, "student")}` : "Nobody gets more overloaded days";
}

// The title of the side panel, with its Close button.
export function heading(text, app) {
  return h(
    "div",
    { class: "panel-head" },
    h("h2", { tabindex: "-1" }, text),
    h("button", { id: "close-panel", onclick: () => app.closePanel() }, "Close"),
  );
}
