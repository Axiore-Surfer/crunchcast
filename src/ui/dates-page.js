// What a teacher sees after opening the link that asks for their dates. They pick a class and a
// date, see who it would overload, and send the list back. It needs nothing but the link.

import { formatDate, isRealDate, isWeekend } from "../dates.js";
import { describeCount, newId, workLink } from "../links.js";
import { withoutSection } from "../load.js";
import { checkDate, lighterDays, NO_LESSON } from "../teacher-dates.js";
import { thisPage } from "./asks.js";
import { $, h, mailLink } from "./dom.js";
import { typeOptions } from "./panels/parts.js";

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../teacher-dates.js").DateSheet} DateSheet */
/** @typedef {import("../teacher-dates.js").PlannedTest} PlannedTest */

const MOST_TESTS = 40;

export function drawDatesPage(/** @type {DateSheet} */ sheet, /** @type {App} */ { copy }) {
  const page = $("#ask-page");
  const id = newId(); // the same for every copy, so sending twice doesn't add anything twice
  /** @type {PlannedTest[]} */
  let tests = [];
  /** @type {PlannedTest} */
  let test = { title: "", type: "test", date: "", courses: [sheet.classes[0]] };

  const change = (/** @type {Partial<PlannedTest>} */ values) => {
    test = { ...test, ...values };
    draw();
  };

  function dateProblem() {
    const { date } = test;
    if (!isRealDate(date)) return "";
    if (date < sheet.days[0]) return "That day has already passed.";
    if (isWeekend(date)) return "That is on a weekend.";
    // The days in the sheet have school, so one that is missing between them doesn't.
    if (date < sheet.days[sheet.days.length - 1] && !sheet.days.includes(date)) return "There is no school that day.";
    const away = checkDate(sheet, test).find(({ hurt }) => hurt === NO_LESSON);
    return away ? `${away.course} doesn't meet that day.` : "";
  }

  function result() {
    if (!test.date) return [];
    const problem = dateProblem();
    if (problem) return [h("p", { class: "bad-news" }, problem), ...lighter()];
    const effects = checkDate(sheet, test);
    if (effects.length === 0)
      return [h("p", { class: "soft" }, "That is too far ahead to check, but you can still add it.")];
    const bad = effects.filter(({ hurt }) => hurt > 0);
    if (bad.length === 0)
      return [
        h("p", { class: "good-news" }, `${formatDate(test.date)} works. Nobody in your class gets an overloaded day.`),
      ];
    return [
      h(
        "p",
        { class: "bad-news" },
        `On ${formatDate(test.date)} this would overload ${bad.map(({ course, hurt }) => `${describeCount(hurt)} in ${course}`).join(" and ")}, because of what else they have due.`,
      ),
      ...lighter(),
    ];
  }

  function lighter() {
    const days = lighterDays(sheet, test);
    if (days.length === 0) return [h("p", {}, "No day within a month of it is better.")];
    return [
      h("p", {}, "Better days:"),
      h(
        "div",
        { class: "actions" },
        days.map(({ date, hurt }) =>
          h(
            "button",
            { type: "button", id: `pick-${date}`, onclick: () => change({ date }) },
            `${formatDate(date)}: overloads ${describeCount(hurt)}`,
          ),
        ),
      ),
    ];
  }

  function add() {
    tests = [...tests, { ...test, title: test.title.trim() }];
    test = { ...test, title: "", date: "" };
    draw();
    $("#plan-title").focus();
  }

  function form() {
    const [first] = test.courses;
    const others = sheet.classes.filter((name) => name !== first && withoutSection(name) === withoutSection(first));
    const toggle = (/** @type {string} */ course, /** @type {boolean} */ isOn) =>
      change({ courses: isOn ? [...test.courses, course] : test.courses.filter((other) => other !== course) });
    return h(
      "form",
      {
        id: "plan-form",
        onsubmit: (event) => {
          event.preventDefault();
          add();
        },
      },
      h(
        "label",
        { class: "field" },
        "Class",
        h(
          "select",
          { id: "plan-course", onchange: (event) => change({ courses: [event.target.value] }) },
          sheet.classes.map((name) => h("option", { value: name, selected: name === first }, name)),
        ),
      ),
      others.length > 0 &&
        h(
          "div",
          {},
          others.map((name) =>
            h(
              "label",
              { class: "tick" },
              h("input", {
                type: "checkbox",
                id: `also-${name}`,
                checked: test.courses.includes(name),
                onchange: (event) => toggle(name, event.target.checked),
              }),
              `Also for ${name}`,
            ),
          ),
        ),
      h(
        "label",
        { class: "field" },
        "Title",
        h("input", {
          id: "plan-title",
          value: test.title,
          maxlength: 100,
          required: true,
          oninput: (event) => (test = { ...test, title: event.target.value }), // without drawing, so typing goes on
        }),
      ),
      h(
        "label",
        { class: "field" },
        "Type",
        h(
          "select",
          { id: "plan-type", onchange: (event) => change({ type: event.target.value }) },
          typeOptions(test.type),
        ),
      ),
      h(
        "label",
        { class: "field" },
        "Date",
        h("input", {
          type: "date",
          id: "plan-date",
          value: test.date,
          required: true,
          onchange: (event) => change({ date: event.target.value }),
        }),
      ),
      h("div", { id: "plan-result", "aria-live": "polite" }, result()),
      h(
        "button",
        {
          class: tests.length ? "" : "main",
          id: "plan-add",
          disabled: tests.length >= MOST_TESTS || dateProblem() !== "",
        },
        "Add to my list",
      ),
    );
  }

  function list() {
    if (tests.length === 0) return [];
    const text = `My dates: ${tests.map(({ title, date, courses }) => `${title} (${courses.join(", ")}) on ${formatDate(date)}`).join("; ")}. ${workLink(thisPage(), { id, share: sheet.share, tests })}`;
    return [
      h("h2", {}, "Your list"),
      h(
        "ul",
        { class: "my-work", id: "plan-list" },
        tests.map((item, index) =>
          h(
            "li",
            {},
            h("span", { class: "soft" }, formatDate(item.date)),
            h(
              "span",
              {},
              h("strong", {}, item.title),
              ` ${item.courses.join(", ")} `,
              h(
                "button",
                {
                  class: "link",
                  id: `plan-remove-${index}`,
                  "aria-label": `Remove ${item.title}`,
                  onclick: () => {
                    tests = tests.filter((other) => other !== item);
                    draw();
                  },
                },
                "Remove",
              ),
            ),
          ),
        ),
      ),
      h("p", {}, "Last step: send this list back to the person who asked."),
      h(
        "div",
        { class: "actions" },
        h("button", { class: "main", id: "copy-dates", onclick: () => copy(text) }, "Copy my dates"),
        h("a", { class: "button", id: "email-dates", href: mailLink("My test dates", text) }, "Email them"),
        navigator.share &&
          h("button", { id: "share-dates", onclick: () => navigator.share({ text }).catch(() => {}) }, "Share"),
      ),
    ];
  }

  function draw() {
    const focused = document.activeElement?.id;
    page.replaceChildren(
      h("h1", {}, "Which tests are you planning?"),
      h(
        "p",
        { class: "soft" },
        "Pick a class and a date, and see at once if it would overload your students. Add as many as you like.",
      ),
      form(),
      ...list(),
      h(
        "p",
        { class: "soft small" },
        "Nothing is sent until you send it. This link has class names and numbers of students, but no student names or codes.",
      ),
    );
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  document.title = "Your test dates. CrunchCast";
  draw();
}
