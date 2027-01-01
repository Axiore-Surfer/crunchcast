// Draws the whole page: the headline, the calendar and the panel, or the Students tab.

import { askedIds, askSteps, movedSince } from "../asks.js";
import { formatDate, isRealDate, monthOf, monthRows } from "../dates.js";
import { allStudents, classNames, crunchReport, TWO_TESTS } from "../load.js";
import { findSwap, planMoves } from "../plan.js";
import { countStudents } from "../requests.js";
import { countVotes, votesForStep } from "../votes.js";
import { studentsOverWeek } from "../weeks.js";
import { nearbyDates, rateStep, suggestDates, tryDates } from "../suggest.js";
import { clearPreview, drawCalendar, showPreview } from "./calendar.js";
import { $, $$, h } from "./dom.js";
import { describeChange, plural } from "../words.js";
import { drawPanel } from "./panel.js";
import { drawStudents } from "./students.js";

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Move} Move */
/** @typedef {import("../types.js").Report} Report */
/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Work} Work */

// Shows what moving this work to each visible day would do.
export function previewFor(/** @type {App} */ app, /** @type {Work[]} */ items) {
  const visible = monthRows(app.view.month)
    .flat()
    .filter((date) => app.dateProblem(date) === null);
  const suggested = suggestDates(app.school, items, app.today).map((option) => option.date);
  const allowed = nearbyDates(app.school, items[0].date, app.today, Boolean(app.view.draft));
  showPreview(tryDates(app.school, items, visible), {
    currentDate: app.view.draft ? null : items[0].date,
    suggested,
    allowed,
  });
}

export function previewSelected(/** @type {App} */ app) {
  const selected = app.view.draft ? app.draftWork() : app.selectedWork();
  if (selected.length > 0 && isRealDate(selected[0].date) && !selected.some((item) => item.fixed))
    previewFor(app, selected);
}

// The best swap this month, for the line under the headline. It is worked out once for each
// version of the school, and not at all for a very big one, where it would slow every click.
const trades = new WeakMap();
function bestTrade(/** @type {App} */ app) {
  const {
    school,
    view: { month },
  } = app;
  if (app.studentCount > 400) return null;
  if (!trades.has(school)) trades.set(school, new Map());
  const found = trades.get(school);
  if (!found.has(month)) {
    const { unwanted } = countVotes(school, app.today);
    found.set(month, findSwap(school, { month, today: app.today, skip: askedIds(school), unwanted }));
  }
  return found.get(month);
}

// The one move that does the most this month, leaving out what students are against.
const singles = new WeakMap();
function bestSingle(/** @type {App} */ { school, today, view: { month } }) {
  if (!singles.has(school)) singles.set(school, new Map());
  const found = singles.get(school);
  if (!found.has(month)) {
    const { unwanted } = countVotes(school, today);
    const [move] = planMoves(school, { month, today, maxMoves: 1, skip: askedIds(school), unwanted });
    const title = move && school.work.find((item) => item.id === move.ids[0])?.title;
    found.set(month, move ? { title, to: move.to, change: rateStep(school, [move]).change } : { change: 0 });
  }
  return found.get(month);
}

function drawHeadline(/** @type {App} */ app, /** @type {Report} */ report) {
  const inMonth = [...report.studentsByDay].filter(([date]) => monthOf(date) === app.view.month);
  const students = new Set(inMonth.flatMap(([, list]) => list)).size;
  const worst = inMonth
    .filter(([date]) => !app.school.closedDays.includes(date))
    .sort((a, b) => b[1].length - a[1].length)[0];
  const skipped = app.school.skipped?.length ?? 0;
  const month = formatDate(app.view.month + "-01", { month: "long" });
  $("#headline").textContent = students
    ? `${students} of ${report.schoolSize} students are overloaded in ${month}`
    : skipped > 0
      ? `${plural(skipped, "row")} didn't load, so ${month} may look too light`
      : `Nobody is overloaded in ${month}`;
  const hasWork = app.school.work.some((item) => monthOf(item.date) === app.view.month);
  const hardest = worst
    ? `${formatDate(worst[0])} is the hardest day, with ${plural(worst[1].length, "student")} over the limit of ${app.school.settings.limit} points in ${app.school.settings.countDayBefore ? "two days" : "a day"}. ${twoTests(app, students)}`
    : "";
  if (!hasWork) $("#headline").textContent = `Nothing is due in ${month} yet`;
  const overWeek = studentsOverWeek(app.school, app.view.month);
  const swap = students > 0 ? bestTrade(app) : null;
  $("#subline").replaceChildren(
    ...[
      !hasWork
        ? app.school.work.length > 0
          ? "Use the arrows to find a month with tests, or add one."
          : "Press Add a test to start, or paste your tests from the School menu."
        : students
          ? `${hardest}${matchMedia("(pointer: coarse)").matches ? "Tap" : "Drag or select"} any test to try another date.`
          : "Every student's load stays within the limit on every day.",
      overWeek > 0 &&
        `${plural(overWeek, "student")} ${overWeek === 1 ? "has" : "have"} more than ${app.school.settings.weekLimit} tests and projects in one week.`,
      skipped > 0 &&
        h(
          "button",
          { class: "link", id: "show-skipped", onclick: () => app.showSkipped() },
          `${plural(skipped, "row")} left out, so these numbers may be too low`,
        ),
    ]
      .filter(Boolean)
      .flatMap((part) => [part, " "]),
  );
  const wanted = swap ? votesForStep(app.school, swap.step, app.today) : 0;
  $("#trade").hidden = !swap;
  if (swap) {
    const single = bestSingle(app);
    const [first, second] = swap.step
      .map((/** @type {Move} */ move) => app.school.work.filter((item) => move.ids.includes(item.id)))
      .map((/** @type {Work[]} */ items) => `${items[0].title} (${classNames(items)})`);
    $("#trade").replaceChildren(
      h("strong", {}, `Trade two dates: ${describeChange(swap.change)}`),
      h(
        "span",
        {},
        `${first} and ${second} swap days.${wanted > 0 ? ` ${plural(wanted, "student")} voted for it.` : ""}`,
      ),
      // A trade needs two teachers, so say so when one could do more.
      single.change <= swap.change &&
        h("span", {}, `One move alone: ${single.title} to ${formatDate(single.to)}, ${describeChange(single.change)}.`),
    );
    $("#trade").onclick = () => app.planTrade(swap);
  }
  $("#month").textContent = formatDate(app.view.month + "-01", { month: "long", year: "numeric" });
  $("#find-moves").hidden = students === 0;
}

// Redraws with a short fade, and lets moved work glide to its new day.
// Used for one-off changes. Typing uses draw directly, so it never lags.
/** @type {ViewTransition | undefined} */
let transition;
export function drawSmoothly(/** @type {App} */ app, update = () => draw(app)) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || calm) return update();
  nameWork(true);
  const mine = document.startViewTransition(() => {
    update();
    nameWork(true);
  });
  transition = mine;
  mine.ready.catch(() => {}); // a newer change skipped this one, which is fine
  return mine.finished.finally(() => {
    if (transition === mine) nameWork(false);
  });
}

// The browser matches old and new positions by these names.
function nameWork(/** @type {boolean} */ on) {
  const items = $$("#calendar-page:not([hidden]) :is(.day, .work)");
  if (items.length > 120) return; // too many moving parts would stutter
  items.forEach((item) => {
    item.style.viewTransitionName = on ? item.id || `cell-${item.dataset.date}` : "";
  });
}

// Opening the panel moves the keyboard to it. Closing it goes back to where you were.
export function showPanel(/** @type {App} */ app) {
  const panel = $("#panel");
  if (panel.hidden) app.opener = document.activeElement?.id ?? "";
  drawSmoothly(app, () => {
    draw(app);
    if (panel.hidden) document.getElementById(app.opener)?.focus({ preventScroll: true });
    else panel.querySelector("h2").focus({ preventScroll: true });
  });
}

// With nothing open, the calendar marks the two tests that should trade.
const PARTS = /** @type {const} */ (["workIds", "day", "student", "draft", "plan", "asks"]);

export function draw(/** @type {App} */ app) {
  clearPreview();
  const { school, view } = app;
  // Undo can remove the thing that was open.
  if (view.workIds && app.selectedWork().length === 0) app.forgetOpen();

  const focusedId = document.activeElement?.id;
  const report = { ...crunchReport(school), schoolSize: allStudents(school).length };
  drawHeadline(app, report);
  const isIdle = !PARTS.some((name) => view[name]);
  drawCalendar(app, report, isIdle ? (bestTrade(app)?.step ?? null) : null);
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
  drawInboxButton(app.school);
  // Redrawing replaces buttons, so put the keyboard back: on the same button, or on
  // whatever opened the panel, or on the month.
  if (focusedId && document.activeElement?.id !== focusedId) {
    const target = [focusedId, app.opener, "find-moves", "previous"]
      .map((id) => document.getElementById(id))
      .find((element) => element?.offsetParent);
    target?.focus({ preventScroll: true });
  }
}

// "Answers (2 of 7)" once teachers were asked, or "3 requests" from students.
function drawInboxButton(/** @type {School} */ school) {
  const asks = askSteps(school).flat();
  const { asked, wrote } = countStudents(school);
  const moved = movedSince(school).length;
  $("#open-asks").hidden = asks.length + wrote + moved === 0 && !school.shareId; // once shared, requests can come
  $("#open-asks").textContent = [
    asks.length > 0 && `Answers (${asks.filter((ask) => ask.reply).length} of ${asks.length})`,
    wrote > 0 && (asked > 0 ? `${plural(asked, "student")} asked` : `${plural(wrote, "student")} objected`),
    asks.length + wrote === 0 && (moved > 0 ? `Tell people (${moved})` : "Add answers"),
  ]
    .filter(Boolean)
    .join(", ");
}

function drawRule(/** @type {App} */ app) {
  const { limit, points, countDayBefore } = app.school.settings;
  const span = countDayBefore ? "across that day and the day before" : "that day";
  $("#rule").textContent =
    `The number on a day is how many students have more than ${limit} points due ${span}. Quiz ${points.quiz}, project ${points.project}, test ${points.test}.`;
  $("#sample-note").hidden = !app.school.isSample;
}

// How many students a plain "two tests a day" rule would catch, to show why the day before counts.
const looser = new WeakMap();
function twoTests(/** @type {App} */ { school, view: { month } }, /** @type {number} */ overloaded) {
  if (!school.settings.countDayBefore) return "";
  if (!looser.has(school))
    looser.set(school, crunchReport({ ...school, settings: { ...school.settings, ...TWO_TESTS } }));
  const days = [...looser.get(school).studentsByDay].filter(([date]) => monthOf(date) === month);
  const students = new Set(days.flatMap(([, list]) => list)).size;
  return `A "two tests a day" rule would only catch ${students || "none"} of the ${overloaded}. `;
}
