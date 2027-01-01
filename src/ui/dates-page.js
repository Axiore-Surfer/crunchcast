// What a teacher sees after opening the link that asks for their dates. They pick a class and a
// date, see who it would overload, and send the list back. It needs nothing but the link.

import { formatDate, isRealDate } from "../dates.js";
import { describeCount, newId, readLinks, workLink } from "../links.js";
import { withoutSection } from "../load.js";
import { checkDate, lighterDays, sheetProblem, sheetToday } from "../teacher-dates.js";
import { thisPage } from "./asks.js";
import { $, h, mailLink } from "./dom.js";
import { typeOptions } from "./panels/parts.js";
import { capital } from "../words.js";

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../teacher-dates.js").DateSheet} DateSheet */
/** @typedef {import("../teacher-dates.js").PlannedTest} PlannedTest */

const MOST_TESTS = 40;

// A list that isn't sent yet stays on this device, so it is still there after a reload.
/** @typedef {{ id: string, last: number, tests: PlannedTest[] }} SavedList */
const KEY = "crunchcast-my-dates-";

/** @returns {SavedList} */
function readList(/** @type {string} */ share) {
  try {
    const { id, last, tests } = JSON.parse(localStorage.getItem(KEY + share) ?? "");
    // It has to be a list that the link for the answer could hold.
    const [message] = readLinks(workLink("", { id, share, tests }));
    if (message && Number.isInteger(last)) return { id, last, tests: message.tests };
  } catch {
    // Nothing saved, or nothing that can be read.
  }
  return { id: newId(), last: 0, tests: [] };
}

function saveList(/** @type {string} */ share, /** @type {SavedList} */ list) {
  try {
    localStorage.setItem(KEY + share, JSON.stringify(list));
  } catch {
    // Without storage the page still works, it just forgets the list.
  }
}

export function drawDatesPage(/** @type {DateSheet} */ sheet, /** @type {App} */ { copy }) {
  const page = $("#ask-page");
  const now = sheetToday(sheet);
  const saved = readList(sheet.share);
  // The same for every copy of this list, so sending it twice doesn't add anything twice.
  const { id } = saved;
  let tests = saved.tests.filter(
    ({ courses, date }) => date > now && courses.every((name) => sheet.classes.includes(name)),
  );
  /** @type {PlannedTest} */
  let test = { number: 0, title: "", type: "test", date: "", courses: [sheet.classes[0]] };

  const change = (/** @type {Partial<PlannedTest>} */ values) => {
    test = { ...test, ...values };
    draw();
  };

  const problemOn = () => (isRealDate(test.date) ? sheetProblem(sheet, test, now) : "");

  // What to say about the chosen date: text, and whether it is good news. Null before there is a date.
  function verdict() {
    if (!test.date) return null;
    const problem = problemOn();
    if (problem) return { text: problem, isGood: false };
    const day = formatDate(test.date);
    const effects = checkDate(sheet, test, tests);
    const full = effects.filter(({ all }) => all).map(({ course }) => course);
    if (full.length > 0)
      return {
        text: `With what is on your own list, that is too much for everyone in ${full.join(" and ")}.`,
        isGood: false,
      };
    const describe = (/** @type {"hurt" | "piled"} */ name) =>
      effects
        .filter((effect) => effect[name] > 0)
        .map((effect) => `${describeCount(effect[name])} in ${effect.course}`)
        .join(" and ");
    const [hurt, piled] = [describe("hurt"), describe("piled")];
    const sentences = [
      hurt && `On ${day} this would overload ${hurt}, because of what else they have due.`,
      piled && `${capital(piled)} already have too much around ${day}, and would get even more.`,
    ].filter(Boolean);
    if (sentences.length > 0) return { text: sentences.join(" "), isGood: false };
    if (!sheet.days.includes(test.date))
      return {
        text: `No tests are entered around ${day} yet, so this can't be checked. You can still add it.`,
        isGood: null,
      };
    return { text: `${day} works. Nobody in your class gets an overloaded day.`, isGood: true };
  }

  function result() {
    const found = verdict();
    if (!found) return [];
    const { text, isGood } = found;
    return [
      h("p", { class: isGood === null ? "soft" : isGood ? "good-news" : "bad-news" }, text),
      ...(isGood === false ? lighter() : []),
    ];
  }

  function lighter() {
    const days = lighterDays(sheet, test, tests, now);
    if (days.length === 0) return [h("p", {}, "No day near it is better, looking only at months with tests entered.")];
    const describe = (/** @type {{ hurt: number, piled: number }} */ { hurt, piled }) =>
      hurt + piled === 0 ? "nobody has too much" : `too much for ${describeCount(hurt + piled)}`;
    return [
      h("p", {}, "Better days:"),
      h(
        "div",
        { class: "actions" },
        days.map((day) =>
          h(
            "button",
            { type: "button", id: `pick-${day.date}`, onclick: () => change({ date: day.date }) },
            `${formatDate(day.date)}: ${describe(day)}`,
          ),
        ),
      ),
    ];
  }

  function keep(/** @type {PlannedTest[]} */ next) {
    tests = next;
    saveList(sheet.share, { ...saved, tests });
  }

  function add() {
    saved.last += 1; // a number is never used again, even if its test is removed
    keep([...tests, { ...test, number: saved.last, title: test.title.trim() }]);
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
          disabled: tests.length >= MOST_TESTS || problemOn() !== "",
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
                    keep(tests.filter((other) => other !== item));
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
        `This knows the dates that were in by ${formatDate(sheet.today)}. Other teachers may be choosing too, so a date can still change. Nothing is sent until you send it. This link has class names and numbers of students, but no student names or codes.`,
      ),
    );
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  document.title = "Your test dates. CrunchCast";
  draw();
}
