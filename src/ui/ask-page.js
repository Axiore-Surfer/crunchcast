// What a teacher sees after opening an ask. It needs nothing but the link:
// no account, no class lists and no saved school.

import { answerLink, describeCount } from "../links.js";
import { daysBetween, formatDate, isRealDate, isWeekend, today, LONG_DATE } from "../dates.js";
import { $, h } from "./dom.js";
import { thisPage } from "./asks.js";

export function drawAskPage(ask, { copy }) {
  const page = $("#ask-page");
  let reply = null;
  let problem = ""; // why a typed day can't be used
  const days = new Set();

  function result() {
    if (!reply) return [];
    if (reply === "days" && days.size === 0) return [h("p", { class: "soft" }, "Tick at least one day.")];
    const what = {
      yes: `Yes, ${ask.title} can move to ${formatDate(ask.to)}.`,
      no: `Sorry, ${ask.title} needs to stay on ${formatDate(ask.from)}.`,
      days: `${ask.title} could move to ${[...days]
        .sort()
        .map((day) => formatDate(day))
        .join(" or ")}.`,
    }[reply];
    const text = `${what} ${answerLink(thisPage(), { id: ask.id, reply, dates: reply === "days" ? [...days].sort() : [] })}`;
    return [
      h("p", { class: "good-news" }, what),
      h("p", {}, "Last step: send this answer back to the person who asked."),
      h(
        "div",
        { class: "actions" },
        h("button", { class: "main", id: "copy-answer", onclick: () => copy(text) }, "Copy answer"),
        navigator.share &&
          h("button", { id: "share-answer", onclick: () => navigator.share({ text }).catch(() => {}) }, "Share"),
      ),
    ];
  }

  // The days around both dates, with what these students already have due. The test itself is
  // shown leaving its old day and arriving on the new one.
  function nearbyDays() {
    const dates = [ask.from, ask.to, ...ask.near.map(([date]) => date)].sort();
    const rows = Object.fromEntries(dates.map((date) => [date, /** @type {HTMLElement[]} */ ([])]));
    for (const [date, name, count] of ask.near)
      rows[date].push(h("li", {}, name, h("small", {}, describeCount(count))));
    const moving = [[ask.title, ask.from, ask.to], ...(ask.swap ? [[ask.swap, ask.to, ask.from]] : [])];
    for (const [name, from, to] of moving) {
      rows[from].unshift(h("li", { class: "leaves" }, h("s", {}, name), h("small", {}, "moves away")));
      rows[to].push(h("li", { class: "arrives" }, h("strong", {}, name), h("small", {}, "moves here")));
    }
    return [
      h("h2", {}, "What your students have due"),
      h(
        "ol",
        { class: "near-days" },
        Object.entries(rows).map(([date, items]) =>
          h("li", {}, h("span", { class: "soft" }, formatDate(date)), h("ul", {}, items)),
        ),
      ),
    ];
  }

  function tickDay(day, checked) {
    if (checked) days.add(day);
    else days.delete(day);
    draw();
  }

  function addDay(day) {
    if (!isRealDate(day)) return;
    if (isWeekend(day)) problem = `${formatDate(day, LONG_DATE)} is on a weekend.`;
    else if (ask.from >= today() && day < today()) problem = `${formatDate(day, LONG_DATE)} has already passed.`;
    else if (Math.abs(daysBetween(ask.from, day)) > 31) problem = "Choose a day within a month of the old date.";
    else if (day === ask.from) problem = "That is the date it has now.";
    else {
      problem = "";
      if (days.size < 20) days.add(day);
    }
    draw();
  }

  function draw() {
    const focused = document.activeElement?.id;
    const choice = (value, text) =>
      h(
        "button",
        {
          id: `reply-${value}`,
          "aria-pressed": String(reply === value),
          onclick: () => {
            reply = value;
            draw();
          },
        },
        text,
      );
    const offered = [...new Set([...ask.dates, ...days])].sort();
    page.replaceChildren(
      ...[
        h("h1", {}, `Could ${ask.title} move?`),
        h("p", { class: "soft" }, ask.classes),
        h(
          "p",
          { class: "ask-dates" },
          h("span", {}, formatDate(ask.from, LONG_DATE)),
          h("span", { class: "soft" }, "to"),
          h("strong", {}, formatDate(ask.to, LONG_DATE)),
        ),
        h(
          "p",
          {},
          ask.helped || ask.hurt
            ? `Fewer overloaded days for ${describeCount(ask.helped)}, and more for ${describeCount(ask.hurt)}.`
            : "Students have too much on the old date. This makes that day lighter, without adding overloaded days.",
        ),
        ask.together && h("p", {}, "This counts on other tests moving too."),
        (ask.picked || ask.wanted) > 0 &&
          h(
            "p",
            {},
            `${describeCount(ask.picked || ask.wanted).replace(/^a/, "A")} ${ask.picked ? "picked this change" : "asked for a lighter day"}.`,
          ),
        ask.swap &&
          h(
            "p",
            {},
            `It is a swap: ${ask.swap} would move to ${formatDate(ask.from)}. The numbers are for both moves together.`,
          ),
        ask.to < ask.from && h("p", {}, "The new date is earlier, so students would have less time to prepare."),
        ...(ask.near.length > 0 ? nearbyDays() : []),
        h(
          "div",
          { class: "actions" },
          choice("yes", "Yes, move it"),
          choice("days", "Another day"),
          choice("no", "Keep the date"),
        ),
        reply === "days" &&
          h(
            "fieldset",
            {},
            h("legend", {}, "Which days would work?"),
            offered.map((day) =>
              h(
                "label",
                { class: "tick" },
                h("input", {
                  type: "checkbox",
                  id: `can-${day}`,
                  checked: days.has(day),
                  onchange: (event) => tickDay(day, event.target.checked),
                }),
                formatDate(day, LONG_DATE),
              ),
            ),
            h(
              "label",
              { class: "field" },
              "Add another day",
              h("input", { type: "date", id: "add-day", onchange: (event) => addDay(event.target.value) }),
            ),
            problem && h("p", { class: "bad-news", role: "alert" }, problem),
          ),
        h("div", { id: "reply-result", "aria-live": "polite" }, result()),
        h(
          "p",
          { class: "soft small" },
          "Your answer goes nowhere until you send it. This link has no student names or codes.",
        ),
      ].filter(Boolean),
    );
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  document.title = `Could ${ask.title} move? CrunchCast`;
  draw();
}
