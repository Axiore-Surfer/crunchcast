// What a student sees after opening the shared calendar. They pick their own classes, which
// stay on their device, and the same rule the school uses finds their overloaded days.

import { formatDate, monthOf, today, LONG_DATE } from "../dates.js";
import { crunchDays, EVERYONE } from "../load.js";
import { whatHappened } from "../my-days.js";
import { calendarFile } from "../calendar-file.js";
import { $, download, drawable, h } from "./dom.js";
import { createAsking } from "./student-asking.js";
import { readMine, saveMine } from "./student-memory.js";
import { countWeeks } from "../weeks.js";
import { plural } from "../words.js";

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Move} Move */
/** @typedef {import("../types.js").Offer} Offer */
/** @typedef {import("../types.js").Work} Work */

/** @typedef {import("./student-asking.js").Shared} Shared */
/** @typedef {import("./student-asking.js").Item} Item */
/** @typedef {import("./student-asking.js").Day} Day */

export function drawStudentPage(/** @type {Shared} */ shared, /** @type {App} */ { copy }) {
  const page = $("#student-page");
  const { settings } = shared;
  const mine = readMine(shared.shareId);
  mine.classes = mine.classes.filter((name) => shared.classes.includes(name));
  let isPicking = mine.classes.length === 0;
  const now = shared.isSample ? "" : today(); // the sample is always still ahead

  function toggleClass(/** @type {string} */ name, /** @type {boolean} */ isOn) {
    mine.classes = isOn ? [...mine.classes, name] : mine.classes.filter((other) => other !== name);
    saveMine(shared.shareId, mine);
    draw();
  }

  const isMine = (/** @type {Item} */ item) => mine.classes.includes(item.course) || item.course === EVERYONE;
  const myWork = () =>
    shared.work.filter((item) => isMine(item) && item.date >= now).sort((a, b) => a.date.localeCompare(b.date));

  const asking = createAsking({ shared, mine, now, myWork, draw: () => draw(), copy });

  // ---- Choosing classes ----

  function picker() {
    return [
      h("h1", {}, "Which classes do you take?"),
      h("p", { class: "soft" }, "This stays on your device. Nobody else sees it."),
      h(
        "div",
        { class: "class-picker" },
        shared.classes
          .filter((name) => name !== EVERYONE)
          .map((name) =>
            h(
              "label",
              {},
              h("input", {
                type: "checkbox",
                id: `class-${name}`,
                checked: mine.classes.includes(name),
                onchange: (event) => toggleClass(name, event.target.checked),
              }),
              name,
            ),
          ),
      ),
      h(
        "button",
        {
          class: "main",
          id: "show-mine",
          disabled: mine.classes.length === 0,
          onclick: () => {
            show(false);
          },
        },
        "Show my days",
      ),
    ];
  }

  function busyWeeks(/** @type {Item[]} */ work) {
    const { weekLimit } = settings;
    const weeks = [...countWeeks(work)].filter(([, count]) => weekLimit > 0 && count > weekLimit).sort();
    return weeks.map(([monday, count]) =>
      h(
        "p",
        { class: "bad-news" },
        `${count} tests and projects in the week of ${formatDate(monday)}. Your school's limit is ${weekLimit}.`,
      ),
    );
  }

  // ---- My days ----

  function dayCard(/** @type {Day} */ day) {
    return h(
      "li",
      { class: "my-day" },
      h("h2", {}, formatDate(day.date, LONG_DATE)),
      h("p", {}, `${day.load} points. The limit is ${settings.limit}.`),
      h(
        "ul",
        {},
        day.work.map((item) =>
          h(
            "li",
            {},
            h("strong", {}, item.title),
            ` ${item.course}${item.date === day.date ? "" : ", due the day before"}`,
          ),
        ),
      ),
      asking.isAbout(day)
        ? asking.box(day)
        : h(
            "button",
            { id: `ask-${day.date}`, onclick: () => asking.start(day) },
            mine.requests[day.date] ? "Change my request" : "Ask for a lighter day",
          ),
    );
  }

  // The answer to an earlier request, once a newer calendar shows one.
  function news() {
    return Object.entries(mine.requests)
      .filter(([date]) => date >= now)
      .map(([date, request]) => {
        const { moved, kept, isClear } = whatHappened({ date, work: request.work }, myWork(), settings);
        const isBetter = moved.length > 0 || isClear;
        const isOpen = !isClear && shared.offers.some((offer) => offer.asked && offer.date === date);
        if (!isBetter && kept.length === 0 && !isOpen) return null;
        return h(
          "li",
          { class: isBetter ? "good-news" : "" },
          h("strong", {}, `You asked about ${formatDate(date)}`),
          moved.map(([, item]) => h("div", {}, `${item.title} moved to ${formatDate(item.date)}.`)),
          !isClear &&
            kept.map((item) =>
              h("div", {}, `${item.title} stays on ${formatDate(item.date)}. Its teacher was asked and can't move it.`),
            ),
          isOpen && h("div", {}, "Teachers are being asked about a change for this day now."),
          isBetter &&
            h(
              "div",
              {},
              isClear ? "That day is now within your limit." : "That day is lighter, but still over the limit.",
            ),
        );
      })
      .filter(Boolean);
  }

  function myDays() {
    const work = myWork();
    const days = crunchDays(work, settings);
    const months = [...new Set(work.map((item) => monthOf(item.date)))];
    const answers = news();
    return [
      h(
        "h1",
        {},
        days.length ? `You have ${plural(days.length, "overloaded day")}` : "None of your days are overloaded",
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            id: "change-classes",
            onclick: () => {
              show(true);
            },
          },
          `Change my ${plural(mine.classes.length, "class")}`,
        ),
        work.length > 0 &&
          h(
            "button",
            {
              id: "save-calendar",
              onclick: () => {
                const madeAt = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
                download("my-tests.ics", "text/calendar", calendarFile(shared.work.filter(isMine), madeAt, now));
              },
            },
            "Add to my calendar",
          ),
      ),
      answers.length > 0 && h("ul", { class: "my-news" }, answers),
      asking.busyDays(),
      h("ol", { class: "my-days" }, days.map(dayCard)),
      busyWeeks(work),
      asking.objections(days),
      months.map((month) => [
        h("h2", {}, `Everything due in ${formatDate(month + "-01", { month: "long" })}`),
        h(
          "ul",
          { class: "my-work" },
          work
            .filter((item) => monthOf(item.date) === month)
            .map((item) =>
              h(
                "li",
                {},
                h("span", { class: "soft" }, formatDate(item.date)),
                h("span", {}, h("strong", {}, item.title), ` ${item.course}`),
              ),
            ),
        ),
      ]),
    ];
  }

  function draw() {
    const focused = document.activeElement?.id ?? "";
    page.replaceChildren(...drawable(isPicking ? picker() : myDays()));
    const target = document.getElementById(focused) ?? $("#ask-box"); // the button that opened it is gone
    if (focused) target?.focus({ preventScroll: true });
  }

  // The other half of the page, read from its heading.
  function show(/** @type {boolean} */ picking) {
    isPicking = picking;
    draw();
    const heading = page.querySelector("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
  }

  document.title = "My overloaded days. CrunchCast";
  draw();
}
