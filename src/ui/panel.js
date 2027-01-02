// Draws the side panel. It shows one thing at a time, chosen by app.view, and is hidden
// when nothing is open. Each panel is in its own file in panels/.

import { asksPanel } from "./asks.js";
import { dayPanel } from "./panels/day.js";
import { draftPanel, drawAlsoFor, drawDraftResult } from "./panels/draft.js";
import { planPanel } from "./panels/plan.js";
import { skippedPanel } from "./panels/skipped.js";
import { studentPanel } from "./panels/student.js";
import { workPanel } from "./panels/work.js";
import { $, h } from "./dom.js";

/** @typedef {import("../types.js").View} View */
/** @typedef {import("../types.js").App} App */
/** @typedef {import("./dom.js").Child} Child */
/** @typedef {import("../types.js").Report} Report */

/** Each is drawn when its name in the view isn't empty.
 * @type {[keyof View, (app: App, report: Report) => Child[]][]} */
const PANELS = [
  ["asks", asksPanel],
  ["skipped", skippedPanel],
  ["plan", planPanel],
  ["workIds", workPanel],
  ["day", dayPanel],
  ["student", studentPanel],
];

export function drawPanel(/** @type {App} */ app, /** @type {Report} */ report) {
  const { view } = app;
  const panel = $("#panel");
  const open = PANELS.find(([name]) => view[name])?.[1];
  panel.hidden = !open && !view.draft;
  // These are long lists, and the calendar behind them matters less.
  panel.classList.toggle("tall", Boolean(view.plan || view.asks || view.skipped));
  $("#calendar-page > main").classList.toggle("with-panel", !panel.hidden);
  if (panel.hidden) return panel.replaceChildren();
  if (open) return panel.replaceChildren(...h("div", {}, ...open(app, report)).childNodes);
  // A new test is a form someone types in, so it is built once and only its result is redrawn.
  if (!$("#draft-form")) {
    panel.replaceChildren(...draftPanel(app).flat());
    drawAlsoFor(app);
  }
  return drawDraftResult(app);
}
