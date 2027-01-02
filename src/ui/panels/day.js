// One day: who is overloaded, and what can be done about it.

import { formatDate, LONG_DATE } from "../../dates.js";
import { classNames, groupWork } from "../../load.js";
import { requestedDays } from "../../requests.js";
import { holidayQuestions } from "./parts.js";
import { h, heading } from "../dom.js";
import { plural } from "../../words.js";

/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../../types.js").Report} Report */
/** @typedef {import("../../types.js").Work} Work */

export function dayPanel(/** @type {App} */ app, /** @type {Report} */ report) {
  const day = app.view.day ?? "";
  const students = report.studentsByDay.get(day) ?? [];
  const closed = app.school.closedDays.includes(day);
  const wanted = requestedDays(app.school).find((entry) => entry.date === day)?.count ?? 0;
  const due = groupWork(
    app.school.work.filter((item) => item.date === day),
    app.school.courses,
  );
  const stranded = closed ? due : [];
  return [
    heading(formatDate(day, LONG_DATE), app),
    h(
      "p",
      {},
      students.length
        ? `${plural(students.length, "student")} overloaded${app.school.settings.countDayBefore ? ", counting work due this day and the day before" : ""}.`
        : "Nobody is overloaded on this day.",
    ),
    !closed &&
      due.length > 0 &&
      h(
        "div",
        { class: "phone-only" }, // elsewhere, the calendar itself has room for these
        h(
          "div",
          { class: "options" },
          due.map((items) =>
            h(
              "button",
              { class: "due", id: `due-${items[0].id}`, onclick: () => app.selectWork(items.map((item) => item.id)) },
              h("strong", {}, items[0].title),
              h("small", {}, classNames(items)),
            ),
          ),
        ),
      ),
    wanted > 0 && h("p", { class: "good-news" }, `${plural(wanted, "student")} asked for a lighter day.`),
    students.length > 0 &&
      h(
        "div",
        { class: "actions" },
        h("button", { id: "lighten-day", class: "main", onclick: () => app.lightenDay(day) }, "Make this day lighter"),
      ),
    holidayQuestions([day], app.school, app.confirmDay),
    stranded.length > 0 &&
      h(
        "section",
        { class: "reason" },
        h("h3", {}, "No school, so these need a new date"),
        h(
          "ul",
          {},
          stranded.map((items) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  class: "link",
                  id: `open-${items[0].id}`,
                  onclick: () => app.selectWork(items.map((item) => item.id)),
                },
                `${items[0].title}, ${classNames(items)}`,
              ),
            ),
          ),
        ),
      ),
    h(
      "div",
      { class: "codes" },
      students.map((student) =>
        h("button", { id: `code-${student}`, onclick: () => app.selectStudent(student) }, student),
      ),
    ),
    h(
      "div",
      { class: "actions" },
      !closed &&
        h(
          "button",
          { id: "try-here", class: students.length ? "" : "main", onclick: () => app.startDraft(day) },
          "Add a test here",
        ),
      h(
        "button",
        { id: "toggle-closed", onclick: () => app.toggleClosed(day) },
        closed ? "Mark as a school day" : "Mark as no school",
      ),
    ),
  ];
}
