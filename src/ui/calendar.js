// Draws the month. Normally each day is coloured by how many students are in a
// crunch. While work is selected, each day shows what moving it there does.

import { formatDate, monthOf, monthRows } from "../dates.js";
import { h, plural } from "./dom.js";

// Four shades. The top shade is a quarter or more of the school.
function shade(students, schoolSize) {
  if (students === 0) return 0;
  const share = students / schoolSize;
  return share < 0.05 ? 1 : share < 0.12 ? 2 : share < 0.25 ? 3 : 4;
}

// The same test for several classes is shown once: "Ratios quiz, Math 7A, 7B, 7C".
function groupWork(work) {
  const groups = new Map();
  for (const item of work) {
    const key = JSON.stringify([item.title, item.type, item.fixed]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

// ["Math 7A", "Math 7B"] becomes "Math 7A, 7B"
export function classNames(items) {
  let subject = null;
  return items.map(({ course }) => {
    const split = course.lastIndexOf(" ");
    const start = course.slice(0, split);
    if (split > 0 && start === subject) return course.slice(split + 1);
    subject = start;
    return course;
  }).join(", ");
}

function workButton(items, app) {
  const [first] = items;
  const ids = items.map((item) => item.id);
  const classes = classNames(items);
  return h("button", {
    class: `work${app.view.workIds?.includes(first.id) ? " selected" : ""}`,
    id: `work-${first.id}`,
    draggable: first.fixed ? "false" : "true",
    title: `${first.title}, ${classes}`,
    onclick: () => app.selectWork(ids),
    ondragstart: (event) => {
      event.dataTransfer.setData("text/plain", ids.join(","));
      event.dataTransfer.effectAllowed = "move";
      app.startDrag(ids);
    },
    ondragend: () => app.endDrag(),
  }, h("span", { class: "title" }, first.title), h("span", { class: "classes" }, classes));
}

function dayCell(date, app, report) {
  const { school, view } = app;
  const closed = school.closedDays.includes(date);
  const students = (report.studentsByDay.get(date) ?? []).filter((student) => !view.student || student === view.student);
  const work = school.work.filter((item) => item.date === date
    && (!view.student || school.courses[item.course]?.includes(view.student)));
  const level = view.student ? (students.length ? 3 : 0) : shade(students.length, report.schoolSize);

  const classes = ["day", `heat-${level}`];
  if (monthOf(date) !== view.month) classes.push("outside");
  if (closed) classes.push("closed");
  if (date === view.day) classes.push("open");
  if (work.length === 0) classes.push("empty");

  const label = closed ? "No school" : students.length === 0 ? "" : view.student ? "Crunch" : String(students.length);
  const spoken = closed ? "No school" : students.length ? `${plural(students.length, "student")} overloaded` : "Nobody overloaded";
  const allowDrop = (event) => { if (app.canDrop(date)) event.preventDefault(); };
  return h("div", {
    class: classes.join(" "),
    "data-date": date,
    ondragover: allowDrop,
    ondragenter: (event) => { allowDrop(event); event.currentTarget.classList.add("over"); },
    ondragleave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove("over"); },
    ondrop: (event) => { event.preventDefault(); app.drop(event.dataTransfer.getData("text/plain").split(","), date); },
  },
  h("button", { class: "day-head", id: `day-${date}`, onclick: () => app.selectDay(date), "aria-label": `${formatDate(date)}. ${spoken}` },
    h("span", { class: "number" }, h("span", { class: "weekday" }, formatDate(date, { weekday: "short" }) + " "), String(Number(date.slice(8)))),
    h("span", { class: "count" }, label)),
  groupWork(work).map((items) => workButton(items, app)));
}

export function drawCalendar(app, report) {
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  document.querySelector("#calendar").replaceChildren(
    ...weekdays.map((name) => h("div", { class: "weekday-name", "aria-hidden": "true" }, name)),
    ...monthRows(app.view.month).flat().map((date) => dayCell(date, app, report)),
  );
}

// Lays the "what if" answer over each day without redrawing it,
// because redrawing would cancel a drag that is under way.
// Dates in "suggested" get the stronger colour, to match the side panel.
export function showPreview(options, currentDate, suggested) {
  clearPreview();
  document.querySelector("#calendar").classList.add("previewing");
  for (const { date, change } of options) {
    const cell = document.querySelector(`[data-date="${date}"]`);
    if (!cell) continue;
    const text = date === currentDate ? "now" : change === 0 ? "same" : `${change > 0 ? "+" : "−"}${Math.abs(change)}`;
    cell.classList.add(date === currentDate ? "is-now" : change < 0 ? (suggested.includes(date) ? "best" : "better") : change > 0 ? "worse" : "same");
    cell.querySelector(".day-head").append(h("span", { class: "preview" }, text));
  }
}

export function clearPreview() {
  document.querySelector("#calendar").classList.remove("previewing");
  document.querySelectorAll(".preview").forEach((element) => element.remove());
  document.querySelectorAll(".day").forEach((cell) => cell.classList.remove("best", "better", "worse", "same", "is-now", "over"));
}
