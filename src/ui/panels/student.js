// One student's month, opened from the Students tab or from a day.

import { formatDate, monthOf } from "../../dates.js";
import { h, heading } from "../dom.js";
import { plural } from "../../words.js";
import { groupOf } from "./parts.js";

/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../../types.js").Report} Report */
/** @typedef {import("../../types.js").Work} Work */

export function studentPanel(/** @type {App} */ app, /** @type {Report} */ report) {
  const days = (report.daysByStudent.get(app.view.student ?? "") ?? []).filter(
    ({ date }) => monthOf(date) === app.view.month,
  );
  return [
    heading(`Student ${app.view.student}`, app),
    h("p", {}, days.length ? `${plural(days.length, "overloaded day")} this month.` : "No overloaded days this month."),
    days.map((day) =>
      h(
        "section",
        { class: "reason" },
        h("h3", {}, `${formatDate(day.date)}: ${day.load} points`),
        h(
          "ul",
          {},
          day.work.map((item) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  class: "link",
                  id: `open-${day.date}-${item.id}`,
                  onclick: () => app.selectWork(groupOf(item, app.school)),
                },
                `${item.course}, ${item.title}`,
              ),
              item.date === day.date ? "" : " (day before)",
            ),
          ),
        ),
      ),
    ),
  ];
}
