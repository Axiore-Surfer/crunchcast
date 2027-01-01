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

// The title of the side panel, with its Close button.
export function heading(text, app) {
  return h(
    "div",
    { class: "panel-head" },
    h("h2", { tabindex: "-1" }, text),
    h("button", { id: "close-panel", onclick: () => app.closePanel() }, "Close"),
  );
}
