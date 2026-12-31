// Draws the month. Normally each day is coloured by how many students are in a
// crunch. While a piece of work is selected, each day shows what moving it there does.

import { formatDate, monthOf, monthRows } from "../dates.js";
import { h, plural, pointDots } from "./dom.js";

// Four shades. The top shade is a quarter or more of the school.
function shade(students, schoolSize) {
  if (students === 0) return 0;
  const share = students / schoolSize;
  return share < 0.05 ? 1 : share < 0.12 ? 2 : share < 0.25 ? 3 : 4;
}

function workChip(item, app) {
  const { settings } = app.school;
  return h("button", {
    class: `chip${item.id === app.view.workId ? " selected" : ""}`,
    id: `work-${item.id}`,
    draggable: item.fixed ? "false" : "true",
    title: `${item.course}: ${item.title} (${item.type})${item.fixed ? ", date is fixed" : ""}`,
    onclick: (event) => { event.stopPropagation(); app.selectWork(item.id); },
    ondragstart: (event) => {
      event.dataTransfer.setData("text/plain", item.id);
      event.dataTransfer.effectAllowed = "move";
      app.startDrag(item.id);
    },
    ondragend: () => app.endDrag(),
  }, h("span", { class: "course" }, item.course, item.fixed ? " (fixed)" : ""), h("span", { class: "title" }, item.title), pointDots(settings.points[item.type]));
}

function dayCell(date, app, report) {
  const { school, view } = app;
  const closed = school.closedDays.includes(date);
  const students = (report.studentsByDay.get(date) ?? []).filter((student) => !view.student || student === view.student);
  const work = school.work.filter((item) => item.date === date
    && (!view.student || school.courses[item.course]?.includes(view.student)));
  const level = view.student ? (students.length ? 4 : 0) : shade(students.length, report.schoolSize);
  const label = closed ? "No school" : students.length === 0 ? "" : view.student ? "Crunch day" : plural(students.length, "student");

  const classes = ["day", `heat-${level}`];
  if (monthOf(date) !== view.month) classes.push("outside");
  if (closed) classes.push("closed");
  if (date === view.day) classes.push("open");
  if (work.length === 0) classes.push("empty");

  const allowDrop = (event) => { if (app.canDrop(date)) event.preventDefault(); };
  return h("div", {
    class: classes.join(" "),
    "data-date": date,
    ondragover: allowDrop,
    ondragenter: (event) => { allowDrop(event); event.currentTarget.classList.add("over"); },
    ondragleave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove("over"); },
    ondrop: (event) => { event.preventDefault(); app.drop(event.dataTransfer.getData("text/plain"), date); },
  },
  h("button", { class: "day-head", id: `day-${date}`, onclick: () => app.selectDay(date), "aria-label": `${formatDate(date)}. ${label}` },
    h("span", { class: "number" }, h("span", { class: "weekday" }, formatDate(date, { weekday: "short" }) + " "), String(Number(date.slice(8)))),
    h("span", { class: "count" }, label)),
  work.map((item) => workChip(item, app)));
}

export function drawCalendar(app, report) {
  const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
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
    const text = date === currentDate ? "here now" : change === 0 ? "same" : `${change > 0 ? "+" : "−"}${Math.abs(change)}`;
    cell.classList.add(date === currentDate ? "is-now" : change < 0 ? (suggested.includes(date) ? "best" : "better") : change > 0 ? "worse" : "same");
    cell.querySelector(".day-head").append(h("span", { class: "preview" }, text));
  }
}

export function clearPreview() {
  document.querySelector("#calendar").classList.remove("previewing");
  document.querySelectorAll(".preview").forEach((element) => element.remove());
  document.querySelectorAll(".day").forEach((cell) => cell.classList.remove("best", "better", "worse", "same", "is-now", "over"));
}
