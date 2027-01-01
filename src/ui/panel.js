// Draws the side panel. It shows one thing at a time, chosen by app.view, and is hidden
// when nothing is open. Each panel is in its own file in panels/.

import { asksPanel } from "./asks.js";
import { dayPanel } from "./panels/day.js";
import { draftPanel, drawAlsoFor, drawDraftResult } from "./panels/draft.js";
import { planPanel } from "./panels/plan.js";
import { skippedPanel } from "./panels/skipped.js";
import { studentPanel } from "./panels/student.js";
import { workPanel } from "./panels/work.js";
import { $ } from "./dom.js";

const PANELS = {
  asks: asksPanel,
  skipped: skippedPanel,
  plan: planPanel,
  workIds: workPanel,
  day: dayPanel,
  student: studentPanel,
};

export function drawPanel(app, report) {
  const { view } = app;
  const panel = $("#panel");
  const open = Object.keys(PANELS).find((name) => view[name]);
  panel.hidden = !open && !view.draft;
  $("#calendar-page > main").classList.toggle("with-panel", !panel.hidden);
  if (panel.hidden) return panel.replaceChildren();
  if (open) return panel.replaceChildren(...PANELS[open](app, report).flat(3).filter(Boolean));
  // A new test is a form someone types in, so it is built once and only its result is redrawn.
  if (!$("#draft-form")) {
    panel.replaceChildren(...draftPanel(app).flat());
    drawAlsoFor(app);
  }
  return drawDraftResult(app);
}
