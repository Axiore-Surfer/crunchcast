// Draws the month. Normally each day is coloured by how many students are
// overloaded. While work is selected, each day shows what moving it there does.

import { formatDate, monthOf, monthRows } from "../dates.js";
import { classNames, groupWork } from "../load.js";
import { busyDays } from "../votes.js";
import { letterDayOf, letterName } from "../timetable.js";
import { $, $$, h, isPhone } from "./dom.js";
import { describeChange, plural } from "../words.js";

/** @typedef {import("../types.js").DateOption} DateOption */
/** @typedef {import("../types.js").Step} Step */
/** @typedef {import("../types.js").App} App */
/** @typedef {import("./dom.js").PageEvent} PageEvent */
/** @typedef {import("../types.js").Report} Report */
/** @typedef {import("../types.js").Work} Work */

// Four shades. The top shade is a quarter or more of the school.
function shade(/** @type {number} */ students, /** @type {number} */ schoolSize) {
  if (students === 0) return 0;
  const share = students / schoolSize;
  return share < 0.05 ? 1 : share < 0.12 ? 2 : share < 0.25 ? 3 : 4;
}

// Work that the open plan would move: id -> its new date.
function plannedDates(/** @type {App} */ { view }) {
  const steps = view.plan ? [...view.plan.chosen] : [];
  return new Map(steps.flat().flatMap((move) => move.ids.map((id) => [id, move.to])));
}

function workButton(/** @type {Work[]} */ items, /** @type {App} */ app, /** @type {Map<string, string>} */ planned) {
  const [first] = items;
  const fixed = items.some((item) => item.fixed);
  const ids = items.map((item) => item.id);
  const classes = classNames(items);
  const goesTo = planned.get(first.id);
  return h(
    "button",
    {
      class: `work${app.view.workIds?.includes(first.id) ? " selected" : ""}`,
      id: `work-${first.id}`,
      draggable: "true",
      title: `${first.title}, ${classes}`,
      onclick: () => app.selectWork(ids),
      ondragstart: (event) => {
        if (fixed) {
          event.preventDefault();
          return app.sayLocked();
        }
        event.dataTransfer.setData("text/plain", ids.join(","));
        event.dataTransfer.effectAllowed = "move";
        return app.startDrag(ids);
      },
      ondragend: () => app.endDrag(),
    },
    h("span", { class: "title" }, first.title),
    h("span", { class: "classes" }, fixed ? `${classes} (locked)` : classes),
    goesTo &&
      h(
        "span",
        { class: "goes-to" },
        `${app.view.plan ? "to" : "trade to"} ${formatDate(goesTo, { weekday: "short" })} ${Number(goesTo.slice(8))}`,
      ),
  );
}

// There is no dragging on a phone. So while a test is open there, tapping a day moves it to that day.
function tapDay(/** @type {string} */ date, /** @type {App} */ app) {
  const items = app.selectedWork();
  if (isPhone() && app.view.draft) return app.updateDraft({ date });
  if (isPhone() && app.view.workIds && !items.some((item) => item.fixed))
    return app.move(
      items.map((item) => item.id),
      date,
    );
  return app.selectDay(date);
}

function dayCell(
  /** @type {string} */ date,
  /** @type {App} */ app,
  /** @type {Report} */ report,
  /** @type {Map<string, string>} */ planned,
  /** @type {number | undefined} */ busy,
) {
  const { school, view } = app;
  const closed = school.closedDays.includes(date);
  const letter = letterDayOf(school, date);
  const students = (report.studentsByDay.get(date) ?? []).filter(
    (student) => !view.student || student === view.student,
  );
  // A student's month still shows whole groups, so their class never moves without the others.
  const work = groupWork(
    school.work.filter((item) => item.date === date),
    school.courses,
  ).filter((items) => !view.student || items.some((item) => school.courses[item.course]?.includes(view.student ?? "")));
  const level = view.student ? (students.length ? 3 : 0) : shade(students.length, report.schoolSize);

  const classes = ["day", `heat-${level}`];
  if (monthOf(date) !== view.month) classes.push("outside");
  if (closed) classes.push("closed");
  if (date === view.day) classes.push("open");
  if (work.length === 0) classes.push("empty");

  const label = closed
    ? work.length
      ? "Move these"
      : "No school"
    : students.length === 0
      ? ""
      : view.student
        ? "Too much"
        : String(students.length);
  const spoken = closed
    ? "No school"
    : students.length
      ? `${plural(students.length, "student")} overloaded`
      : "Nobody overloaded";
  const allowDrop = (/** @type {PageEvent} */ event) => event.preventDefault(); // app.move explains any date that won't work
  return h(
    "div",
    {
      class: classes.join(" "),
      "data-date": date,
      ondragover: allowDrop,
      ondragenter: (event) => {
        allowDrop(event);
        event.currentTarget.classList.add("over");
      },
      ondragleave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove("over");
      },
      ondrop: (event) => {
        event.preventDefault();
        app.drop(event.dataTransfer.getData("text/plain").split(","), date);
      },
    },
    h(
      "button",
      {
        class: "day-head",
        id: `day-${date}`,
        onclick: () => tapDay(date, app),
        "aria-label": `${formatDate(date)}${letter === null ? "" : `, ${letterName(letter)} day`}. ${spoken}`,
      },
      h(
        "span",
        { class: "number" },
        h("span", { class: "weekday" }, formatDate(date, { weekday: "short" }) + " "),
        String(Number(date.slice(8))),
        letter !== null && h("small", {}, ` ${letterName(letter)}`),
      ),
      h("span", { class: "count" }, label),
    ),
    busy &&
      h(
        "p",
        { class: "busy-note" },
        h("b", {}, `${busy} `, h("span", {}, "students "), "busy"),
        h("span", {}, "Game, show or trip"),
      ),
    work.map((items) => workButton(items, app, planned)),
  );
}

// "trade" is the step to mark when no plan is open.
export function drawCalendar(/** @type {App} */ app, /** @type {Report} */ report, /** @type {Step | null} */ trade) {
  const planned = plannedDates(app);
  for (const { ids, to } of trade ?? []) for (const id of ids) planned.set(id, to);
  $("#calendar").classList.toggle("trading", Boolean(trade));
  const busy = busyDays(app.school);
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  $("#calendar").replaceChildren(
    ...weekdays.map((name) => h("div", { class: "weekday-name", "aria-hidden": "true" }, name)),
    ...monthRows(app.view.month)
      .flat()
      .map((date) => dayCell(date, app, report, planned, busy.get(date))),
  );
}

// Lays the "what if" answer over each day without redrawing it,
// because redrawing would cancel a drag that is under way.
// Dates in "suggested" get the stronger colour, to match the side panel.
// Dates outside "allowed" show their number, but aren't coloured as a good idea.
/**
 * @param {DateOption[]} options
 * @param {{ currentDate: string | null, suggested: string[], allowed: string[], noLesson: string[] }} dates
 */
export function showPreview(options, { currentDate, suggested, allowed, noLesson }) {
  clearPreview();
  $("#calendar").classList.add("previewing");
  for (const { date, change, above } of options) {
    const cell = $(`[data-date="${date}"]`);
    if (!cell) continue;
    const lighter = change === 0 && above < 0;
    const text =
      date === currentDate
        ? "now"
        : noLesson.includes(date)
          ? "no class"
          : lighter
            ? "lighter"
            : change === 0
              ? "same"
              : `${change > 0 ? "+" : "−"}${Math.abs(change)}`;
    cell.classList.add(
      date === currentDate
        ? "is-now"
        : !allowed.includes(date) && change <= 0
          ? "same"
          : change < 0 || lighter
            ? suggested.includes(date)
              ? "best"
              : "better"
            : change > 0
              ? "worse"
              : "same",
    );
    const head = cell.querySelector(".day-head");
    if (!head) continue;
    head.append(h("span", { class: "preview" }, text));
    head.setAttribute(
      "aria-label",
      `${formatDate(date)}. ${date === currentDate ? "Current date" : `Moving here: ${lighter ? "lighter, but not clear yet" : describeChange(change)}${noLesson.includes(date) ? ", but the class doesn't meet" : ""}`}`,
    );
  }
}

export function clearPreview() {
  $("#calendar").classList.remove("previewing");
  $$(".preview").forEach((element) => element.remove());
  $$(".day").forEach((cell) => cell.classList.remove("best", "better", "worse", "same", "is-now", "over"));
}
