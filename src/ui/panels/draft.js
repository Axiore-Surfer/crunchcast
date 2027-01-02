// "Add a test": rates a test that isn't on the calendar yet.

import { tryDates } from "../../effects.js";
import { rankDates, shift } from "../../suggest.js";
import { formatDate } from "../../dates.js";
import { withoutSection } from "../../load.js";
import { newlyOverWeek } from "../../weeks.js";
import { $, element, h, heading } from "../dom.js";
import { plural } from "../../words.js";
import { dateButtons, holidayQuestions, typeOptions } from "./parts.js";

/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../dom.js").PageEvent} PageEvent */
/** @typedef {import("../../types.js").DateOption} DateOption */
/** @typedef {import("../../types.js").Work} Work */

const SUGGESTIONS = 3;

// The form is built once and then left alone, so typing is never interrupted.
export function draftPanel(/** @type {App} */ app) {
  const draft = app.openedDraft();
  const set = (/** @type {string} */ name) => (/** @type {PageEvent} */ event) =>
    app.updateDraft({ [name]: event.target.value });
  return [
    heading("Add a test", app),
    h(
      "form",
      {
        id: "draft-form",
        onsubmit: (event) => {
          event.preventDefault();
          app.addDraft();
        },
      },
      h(
        "label",
        { class: "field" },
        "Title",
        h("input", {
          id: "draft-title",
          value: draft.title,
          oninput: (event) => app.nameDraft(event.target.value),
          required: true,
        }),
      ),
      h(
        "label",
        { class: "field" },
        "Class",
        h(
          "select",
          {
            id: "draft-course",
            onchange: (event) => {
              app.updateDraft({ courses: [event.target.value] });
              drawAlsoFor(app);
            },
          },
          Object.keys(app.school.courses)
            .sort()
            .map((course) => h("option", { value: course, selected: draft.courses[0] === course }, course)),
        ),
      ),
      h("div", { id: "draft-also" }),
      h(
        "label",
        { class: "field" },
        "Type",
        h("select", { id: "draft-type", onchange: set("type") }, typeOptions(draft.type)),
      ),
      h(
        "label",
        { class: "field" },
        "Date",
        h("input", { type: "date", id: "draft-date", value: draft.date, onchange: set("date"), required: true }),
      ),
      h("div", { id: "draft-result", "aria-live": "polite" }),
      h("button", { class: "main", id: "add-draft" }, "Add to calendar"),
    ),
  ];
}

// Classes in the same subject often sit the same test, so offer to add them.
export function drawAlsoFor(/** @type {App} */ app) {
  const [first] = app.openedDraft().courses;
  const others = Object.keys(app.school.courses)
    .sort()
    .filter((course) => course !== first && withoutSection(course) === withoutSection(first));
  const toggle = (/** @type {string} */ course) => (/** @type {PageEvent} */ event) =>
    app.updateDraft({
      courses: event.target.checked
        ? [...app.openedDraft().courses, course]
        : app.openedDraft().courses.filter((other) => other !== course),
    });
  $("#draft-also").replaceChildren(
    ...others.map((course) =>
      h("label", { class: "tick" }, h("input", { type: "checkbox", onchange: toggle(course) }), `Also for ${course}`),
    ),
  );
}

const A_MONTH = 31;

// Dates that beat the chosen one, looking this many days either side.
/**
 * @param {App} app
 * @param {Work[]} items
 * @param {DateOption} chosen
 * @param {number} [days]
 */
function betterDates(app, items, chosen, days) {
  const overWeek = (/** @type {string} */ date) =>
    newlyOverWeek(
      app.school,
      items.map((item) => ({ ...item, date })),
    );
  const tooMany = overWeek(chosen.date);
  return rankDates(app.school, items, app.today, undefined, days)
    .filter(({ heavy }) => heavy === 0)
    .filter(({ change, piled }) => change < chosen.change || (change === chosen.change && piled < chosen.piled))
    .map((option) => ({ ...option, over: overWeek(option.date) }))
    .filter(({ over }) => over <= tooMany) // often every week is full for somebody
    .sort((a, b) => a.change - b.change || a.over - b.over || shift(chosen.date, a) - shift(chosen.date, b))
    .slice(0, SUGGESTIONS);
}

export function drawDraftResult(/** @type {App} */ app) {
  const draft = app.openedDraft();
  const target = $("#draft-result");
  const problem = app.dateProblem(draft.date);
  element("input", "#draft-date").value = draft.date;
  element("button", "#add-draft").disabled = Boolean(problem);
  if (problem) return target.replaceChildren(h("p", { class: "bad-news" }, problem));

  const items = app.draftWork();
  const tooMany = newlyOverWeek(app.school, items);
  const [chosen] = tryDates(app.school, items, [draft.date]);
  const near = betterDates(app, items, chosen);
  // When every day that week is bad too, a good date can still be a little further away.
  const isFar = chosen.change > 0 && !near.some(({ change }) => change === 0);
  const better = (isFar ? betterDates(app, items, chosen, A_MONTH) : near).map(({ over, ...option }) => ({
    ...option,
    text: option.change === 0 ? "no new overloaded days" : `${plural(option.change, "new overloaded day")}`,
    warning: over > 0 ? `${plural(over, "student")} would go over ${app.school.settings.weekLimit} a week` : undefined,
  }));
  target.replaceChildren(
    h(
      "p",
      { class: chosen.hurt || chosen.piled ? "bad-news" : "good-news" },
      chosen.hurt
        ? `On ${formatDate(draft.date)}, ${plural(chosen.hurt, "student")} would get a new overloaded day.`
        : `${formatDate(draft.date)} works. Nobody gets a new overloaded day.`,
    ),
    ...(chosen.piled
      ? [
          h(
            "p",
            {},
            `${plural(chosen.piled, "student")} ${items.length > 1 ? "in these classes" : "in this class"} would already be overloaded that day, and would get even more.`,
          ),
        ]
      : []),
    ...(tooMany > 0
      ? [
          h(
            "p",
            { class: "bad-news" },
            `${plural(tooMany, "student")} would go over ${app.school.settings.weekLimit} tests and projects that week.`,
          ),
        ]
      : []),
    ...holidayQuestions([draft.date], app.school, app.confirmDay),
    ...(better.length
      ? [
          h("h3", {}, isFar ? "Better dates within a month" : "Better dates within a week"),
          dateButtons(better, (date) => app.updateDraft({ date })),
        ]
      : chosen.change > 0
        ? [h("p", {}, "No date within a month is better, looking only at months with work loaded.")]
        : []),
  );
}
