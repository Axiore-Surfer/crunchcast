import { h, heading } from "../dom.js";

/** @typedef {import("../../types.js").App} App */

// Rows the loader had to leave out, so they can be added by hand.
export function skippedPanel(/** @type {App} */ app) {
  return [
    heading("Rows left out", app),
    h(
      "p",
      { class: "soft" },
      "These are not counted. Add one by hand, or fix them in your spreadsheet and load it again.",
    ),
    h(
      "ul",
      { class: "plain-list" },
      (app.school.skipped ?? []).map((text) => h("li", {}, text)),
    ),
    h(
      "div",
      { class: "actions" },
      h("button", { id: "add-by-hand", class: "main", onclick: () => app.startDraft() }, "Add one by hand"),
    ),
  ];
}
