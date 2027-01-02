// Draws the whole page: the headline, the calendar and the panel, or the Students tab.

import { tryDates } from "../effects.js";
import { classWithoutLesson, nearbyDates, suggestDates } from "../suggest.js";
import { askSteps } from "../asks.js";
import { movedSince } from "../kept-links.js";
import { formatDate, isRealDate, monthOf, monthRows } from "../dates.js";
import { allStudents, classNames, crunchReport, TWO_TESTS } from "../load.js";
import { findHighlights } from "../highlights.js";
import { countStudents } from "../requests.js";
import { countVotes, isBusyDay, votesForStep } from "../votes.js";
import { studentsOverWeek } from "../weeks.js";
import { runQuietly } from "./background.js";
import { clearPreview, drawCalendar, showPreview } from "./calendar.js";
import { $, $$, drawable, h, isPhone } from "./dom.js";
import { describeChange, plural } from "../words.js";
import { drawPanel } from "./panel.js";
import { drawStudents } from "./students.js";

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Move} Move */
/** @typedef {import("../types.js").Report} Report */
/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Step} Step */
/** @typedef {import("../types.js").Work} Work */

// Shows what moving this work to each visible day would do.
export function previewFor(/** @type {App} */ app, /** @type {Work[]} */ items) {
  const visible = monthRows(app.view.month)
    .flat()
    .filter((date) => app.dateProblem(date) === null);
  const suggested = suggestDates(app.school, items, app.today).map((option) => option.date);
  const noLesson = visible.filter((date) => classWithoutLesson(app.school, items, date));
  const allowed = nearbyDates(app.school, items[0].date, app.today, Boolean(app.view.draft)).filter(
    (date) => !noLesson.includes(date),
  );
  showPreview(tryDates(app.school, items, visible), {
    currentDate: app.view.draft ? null : items[0].date,
    suggested,
    allowed,
    noLesson,
  });
}

export function previewSelected(/** @type {App} */ app) {
  const selected = app.view.draft ? app.draftWork() : app.selectedWork();
  if (selected.length > 0 && isRealDate(selected[0].date) && !selected.some((item) => item.fixed))
    previewFor(app, selected);
}

/** @typedef {import("../highlights.js").Highlights} Highlights */
// Found once for each version of the school, which is never changed, only replaced.
/** @type {WeakMap<School, Map<string, Highlights>>} */
const found = new WeakMap();
const QUICK_TO_FIND = 15000; // students times tests
const NOTHING = { single: null, trade: null };

// The best changes this month. In a big school they take a moment, so a worker finds them and then
// the page is drawn again.
/**
 * @param {App} app
 * @returns {Highlights}
 */
function bestChanges(app) {
  const { school, today, view } = app;
  const { month } = view;
  const months = found.get(school) ?? new Map();
  found.set(school, months);
  const isQuick = app.studentCount * school.work.length <= QUICK_TO_FIND;
  if (!months.has(month)) {
    months.set(month, isQuick ? findHighlights(school, { month, today }) : NOTHING); // until the rest is found
    const withPlans = (school.requests ?? []).length > 0;
    if (isQuick && !withPlans) return months.get(month);
    runQuietly("findHighlights", school, { month, today, withPlans }).then(
      (result) => {
        months.set(month, result);
        if (app.school === school && app.view.month === month) drawHighlights(app);
      },
      () => months.delete(month), // a newer one took its place, so look again next time
    );
  }
  return months.get(month) ?? NOTHING;
}

// The best single move, and the best trade for when one move isn't enough. Select one to open it.
function drawHighlights(/** @type {App} */ app) {
  const { single, trade, left, question } = bestChanges(app);
  const nameOf = (/** @type {Move} */ move) => {
    const items = app.school.work.filter((item) => move.ids.includes(item.id));
    return `${items[0].title} (${classNames(items)})`;
  };
  const votes = (/** @type {Step} */ step) => {
    const count = votesForStep(app.school, step, app.today);
    return count > 0 ? ` ${plural(count, "student")} voted for it.` : "";
  };
  const most = Math.abs(Math.min(...(trade?.alone ?? [0])));
  const alone = most > 0 ? `On its own, neither saves more than ${most}.` : "On its own, neither helps.";
  const { asked } = countStudents(app.school);
  const { voted, refused } = countVotes(app.school, app.today);
  const busy = Math.max(0, ...refused.filter(isBusyDay).map((vote) => vote.busy));
  const reason = busy > 0 ? ` It skips a date when ${plural(busy, "student")} have a game, show or trip.` : "";
  const isAsking = (app.school.asks ?? []).length > 0; // those tests are left out of a new plan, so its numbers would mislead
  const cost =
    !left || isAsking
      ? "See the plan that follows their votes, and what ignoring them would change."
      : left.following === left.ignoring
        ? `Following their votes costs nothing. With or without them, ${plural(left.following, "overloaded day")} would be left.`
        : `Following their votes leaves ${plural(left.following, "overloaded day")}. Ignoring them leaves ${left.ignoring}.`;
  const isEmpty = !app.school.work.some((item) => item.date.startsWith(app.view.month));
  const hasVotes = voted.length + refused.length > 0 && !isEmpty;
  const plan =
    hasVotes &&
    h(
      "button",
      { id: "student-plan", onclick: () => app.showPlan() },
      h("strong", {}, `${plural(asked, "student")} asked for better dates`),
      h("span", {}, `${cost}${reason}`),
    );
  const move =
    !hasVotes &&
    single &&
    h(
      "button",
      { id: "best-move", onclick: () => app.planSteps([single.step]) },
      h("strong", {}, `Move one test: ${describeChange(single.change)}`),
      h("span", {}, `${nameOf(single.step[0])} to ${formatDate(single.step[0].to)}.${votes(single.step)}`),
    );
  const swap =
    trade &&
    h(
      "button",
      { id: "trade", onclick: () => app.planTrade(trade) },
      h("strong", {}, `Trade two dates: ${describeChange(trade.change)}`),
      h(
        "span",
        { class: "swap" },
        trade.step.map((half) => h("span", {}, h("b", {}, formatDate(half.from)), ` ${nameOf(half)}`)),
      ),
      h("span", {}, `${alone}${votes(trade.step)}`),
    );
  const noTrade =
    !hasVotes &&
    !trade &&
    single &&
    h(
      "p",
      { class: "soft", id: "no-trade" },
      "No trade found that beats moving single tests, so one teacher is enough.",
    );
  const isTradeBest = trade && single && trade.change < single.change;
  const cards = [plan, ...(isTradeBest ? [swap, move] : [move, swap]), noTrade];
  $("#highlights").replaceChildren(...cards.filter((card) => card instanceof Node));
  // Nobody knows yet that students can have a say, so a new calendar offers it.
  $("#ask-students").textContent = question
    ? `Ask the ${plural(question.students, "student")} overloaded on ${formatDate(question.date)}: move ${question.tests.join(" or ")}?`
    : "Let students vote on what moves";
  $("#ask-students").hidden = (app.school.requests ?? []).length > 0 || app.school.work.length === 0;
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
    ? `${formatDate(worst[0])} is the hardest day, with ${plural(worst[1].length, "student")} over the limit of ${app.school.settings.limit} points in ${app.school.settings.countDayBefore ? "two days" : "a day"}.`
    : "";
  if (!hasWork) $("#headline").textContent = `Nothing is due in ${month} yet`;
  const overWeek = studentsOverWeek(app.school, app.view.month);
  $("#subline").replaceChildren(
    ...drawable([
      !hasWork
        ? app.school.work.length > 0
          ? "Use the arrows to find a month with tests, or add one."
          : "Press Add a test to start, or paste your tests from the School menu."
        : students
          ? hardest
          : "Every student's load stays within the limit on every day.",
      // A phone has room for the first sentence only.
      hasWork &&
        students > 0 &&
        h("span", { class: "extra" }, `${twoTests(app, students)}Drag or select any test to try another date.`),
      overWeek > 0 &&
        `${plural(overWeek, "student")} ${overWeek === 1 ? "has" : "have"} more than ${app.school.settings.weekLimit} tests and projects in one week.`,
      skipped > 0 &&
        h(
          "button",
          { class: "link", id: "show-skipped", onclick: () => app.showSkipped() },
          `${plural(skipped, "row")} left out, so these numbers may be too low`,
        ),
    ]).flatMap((part) => [part, " "]),
  );
  drawHighlights(app);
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

const firstShown = (/** @type {string[]} */ ids) =>
  ids.map((id) => document.getElementById(id)).find((element) => element?.checkVisibility());

// Opening the panel moves the keyboard to it. Closing it goes back to where you were.
export function showPanel(/** @type {App} */ app) {
  const panel = $("#panel");
  if (panel.hidden) app.opener = document.activeElement?.id ?? "";
  drawSmoothly(app, () => {
    draw(app);
    if (panel.hidden) firstShown([app.opener, "find-moves", "previous"])?.focus({ preventScroll: true });
    else panel.querySelector("h2")?.focus({ preventScroll: true });
    // On a phone the month moves up, so it can be seen above the sheet. On a laptop, what a button at
    // the top of the page opened would otherwise start near the bottom of the screen.
    const { workIds, draft: added, day, plan, asks } = app.view;
    const isLow = !panel.hidden && panel.getBoundingClientRect().top > innerHeight / 4;
    if (isPhone() ? workIds || added || day : isLow && (plan || asks || added)) $(".month-bar").scrollIntoView();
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
  drawCalendar(app, report, isIdle ? (bestChanges(app).trade?.step ?? null) : null);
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
    firstShown([focusedId, app.opener, "find-moves", "previous"])?.focus({ preventScroll: true });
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
  if (students >= overloaded) return "";
  return `A "two tests a day" rule would ${students === 0 ? "catch none" : students < overloaded / 2 ? `only catch ${students}` : `catch ${students}`} of the ${overloaded}. `;
}
