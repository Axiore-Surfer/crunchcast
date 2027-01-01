// Draws the whole page: the headline, the calendar and the panel, or the Students tab.

import { askSteps } from "../asks.js";
import { formatDate, isRealDate, monthOf, monthRows } from "../dates.js";
import { allStudents, crunchReport } from "../load.js";
import { suggestDates, tryDates } from "../suggest.js";
import { clearPreview, drawCalendar, showPreview } from "./calendar.js";
import { plural } from "./dom.js";
import { drawPanel } from "./panel.js";
import { drawStudents } from "./students.js";

const $ = (selector) => document.querySelector(selector);

// Shows what moving this work to each visible day would do.
export function previewFor(app, items) {
  const visible = monthRows(app.view.month).flat().filter((date) => app.dateProblem(date) === null);
  const suggested = suggestDates(app.school, items, app.today).map((option) => option.date);
  showPreview(tryDates(app.school, items, visible), app.view.draft ? null : items[0].date, suggested);
}

export function previewSelected(app) {
  const selected = app.view.draft ? app.draftWork() : app.selectedWork();
  if (selected.length > 0 && isRealDate(selected[0].date) && !selected.some((item) => item.fixed)) previewFor(app, selected);
}

function drawHeadline(app, report) {
  const inMonth = [...report.studentsByDay].filter(([date]) => monthOf(date) === app.view.month);
  const students = new Set(inMonth.flatMap(([, list]) => list)).size;
  const worst = inMonth.filter(([date]) => !app.school.closedDays.includes(date)).sort((a, b) => b[1].length - a[1].length)[0];
  const month = formatDate(app.view.month + "-01", { month: "long" });
  $("#headline").textContent = students
    ? `${students} of ${report.schoolSize} students are overloaded in ${month}`
    : `Nobody is overloaded in ${month}`;
  const hasWork = app.school.work.some((item) => monthOf(item.date) === app.view.month);
  const hardest = worst ? `${formatDate(worst[0])} is the hardest day, with ${plural(worst[1].length, "student")} overloaded. ` : "";
  if (!hasWork) $("#headline").textContent = `No work is loaded for ${month}`;
  $("#subline").textContent = !hasWork ? "Use the arrows to find a month with tests." : students ? `${hardest}${matchMedia("(pointer: coarse)").matches ? "Tap" : "Drag or select"} any test to try another date.` : "Every student's load stays within the limit.";
  const { skippedRows } = app.school;
  if (skippedRows) $("#subline").textContent += ` ${plural(skippedRows, "row")} could not be read when loading, so ${skippedRows === 1 ? "it is" : "they are"} not counted.`;
  $("#month").textContent = formatDate(app.view.month + "-01", { month: "long", year: "numeric" });
  $("#find-moves").hidden = students === 0;
}

// Redraws with a short fade, and lets moved work glide to its new day.
// Used for one-off changes. Typing uses draw directly, so it never lags.
let transition;
export function drawSmoothly(app, update = () => draw(app)) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || calm) return update();
  nameWork(true);
  const mine = document.startViewTransition(() => { update(); nameWork(true); });
  transition = mine;
  mine.ready.catch(() => {}); // a newer change skipped this one, which is fine
  return mine.finished.finally(() => { if (transition === mine) nameWork(false); });
}

// The browser matches old and new positions by these names.
function nameWork(on) {
  const items = document.querySelectorAll("#calendar-page:not([hidden]) :is(.day, .work)");
  if (items.length > 120) return; // too many moving parts would stutter
  items.forEach((item) => { item.style.viewTransitionName = on ? item.id || `cell-${item.dataset.date}` : ""; });
}

export function draw(app) {
  clearPreview();
  const { school, view } = app;
  // Undo can remove the thing that was open.
  if (view.workIds && app.selectedWork().length === 0) app.forgetOpen();

  const focusedId = document.activeElement?.id;
  const report = { ...crunchReport(school), schoolSize: allStudents(school).length };
  drawHeadline(app, report);
  drawCalendar(app, report);
  drawPanel(app, report);
  previewSelected(app);
  drawRule(app);
  for (const page of ["calendar", "students"]) {
    const isOpen = app.view.page === page;
    $(`#${page}-page`).hidden = !isOpen;
    $(`#tab-${page}`).setAttribute("aria-current", isOpen ? "page" : "false");
  }
  if (app.view.page === "students") drawStudents(app);
  $("#undo").hidden = !app.canUndo;
  const steps = askSteps(app.school);
  const answered = steps.flat().filter((ask) => ask.reply).length;
  $("#open-asks").hidden = steps.length === 0;
  $("#open-asks").textContent = `Answers (${answered} of ${steps.flat().length})`;
  // Redrawing replaces buttons, so put the keyboard back: on the same button, or on
  // whatever opened the panel, or on the month.
  if (focusedId && document.activeElement?.id !== focusedId) {
    const target = [focusedId, app.opener, "find-moves", "previous"].map((id) => document.getElementById(id)).find((element) => element?.offsetParent);
    target?.focus({ preventScroll: true });
  }
}

function drawRule(app) {
  const { limit, points, countDayBefore } = app.school.settings;
  const span = countDayBefore ? "across that day and the day before" : "that day";
  $("#rule").textContent = `${app.school.isSample ? "This is a sample school set in February 2027, and all students are made up. " : ""}The number on a day is how many students have more than ${limit} points due ${span}. Quiz ${points.quiz}, project ${points.project}, test ${points.test}.`;
}
