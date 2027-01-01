// What a student sees after opening the shared calendar. They pick their own classes, which
// stay on their device, and the same rule the school uses finds their overloaded days.

import { formatDate, monthOf } from "../dates.js";
import { newId, requestLink } from "../links.js";
import { crunchDays } from "../load.js";
import { thisPage } from "./asks.js";
import { h, plural } from "./dom.js";

const KEY = "crunchcast-my-classes";
const LONG = { weekday: "long", month: "long", day: "numeric" };

// { school's shareId: { classes: [names], requests: { date: id } } }
function readMine(shareId) {
  try {
    const mine = JSON.parse(localStorage.getItem(KEY))?.[shareId];
    return { classes: Array.isArray(mine?.classes) ? mine.classes : [], requests: mine?.requests ?? {} };
  } catch {
    return { classes: [], requests: {} };
  }
}

function saveMine(shareId, mine) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)), [shareId]: mine }));
  } catch {
    // Without storage the page still works, it just forgets the classes.
  }
}

export function drawStudentPage(shared, { copy }) {
  const page = document.querySelector("#student-page");
  const mine = readMine(shared.shareId);
  let isPicking = mine.classes.length === 0;
  let asking = null; // the day being asked about

  function toggleClass(name, isOn) {
    mine.classes = isOn ? [...mine.classes, name] : mine.classes.filter((other) => other !== name);
    saveMine(shared.shareId, mine);
    draw();
  }

  function ask(date) {
    mine.requests[date] ??= newId(); // asking twice from one phone still counts once
    saveMine(shared.shareId, mine);
    asking = date;
    draw();
  }

  function picker() {
    return [
      h("h1", {}, "Which classes do you take?"),
      h("p", { class: "soft" }, "This stays on your device. Nobody else sees it."),
      h("div", { class: "class-picker" }, shared.classes.map((name) => h("label", {},
        h("input", { type: "checkbox", id: `class-${name}`, checked: mine.classes.includes(name), onchange: (event) => toggleClass(name, event.target.checked) }), name))),
      h("button", { class: "main", id: "show-mine", disabled: mine.classes.length === 0, onclick: () => { isPicking = false; draw(); } }, "Show my days"),
    ];
  }

  function askBox(date) {
    const text = `Could ${formatDate(date, LONG)} be made lighter? I have more due than our limit. ${requestLink(thisPage(), { id: mine.requests[date], share: shared.shareId, date })}`;
    return h("div", { class: "ask-box" },
      h("p", {}, "Send this to whoever shared the calendar. It says which day, but not your name or your classes."),
      h("div", { class: "actions" },
        h("button", { class: "main", id: "copy-request", onclick: () => copy(text) }, "Copy request"),
        navigator.share && h("button", { id: "share-request", onclick: () => navigator.share({ text }).catch(() => {}) }, "Share")));
  }

  function dayCard({ date, load, work }) {
    return h("li", { class: "my-day" },
      h("h2", {}, formatDate(date, LONG)),
      h("p", { class: "soft" }, `${load} points. The limit is ${shared.settings.limit}.`),
      h("ul", {}, work.map((item) => h("li", {}, h("strong", {}, item.title), ` ${item.course}${item.date === date ? "" : ", due the day before"}`))),
      asking === date ? askBox(date) : h("button", { id: `ask-${date}`, onclick: () => ask(date) }, "Ask for a lighter day"));
  }

  function myDays() {
    const work = shared.work.filter((item) => mine.classes.includes(item.course)).sort((a, b) => a.date.localeCompare(b.date));
    const days = crunchDays(work, shared.settings);
    const months = [...new Set(work.map((item) => monthOf(item.date)))];
    return [
      h("h1", {}, days.length ? `You have ${plural(days.length, "overloaded day")}` : "None of your days are overloaded"),
      h("div", { class: "actions" }, h("button", { id: "change-classes", onclick: () => { isPicking = true; draw(); } }, `Change my ${plural(mine.classes.length, "class")}`)),
      h("ol", { class: "my-days" }, days.map(dayCard)),
      months.map((month) => [h("h2", {}, `Everything due in ${formatDate(month + "-01", { month: "long" })}`),
        h("ul", { class: "my-work" }, work.filter((item) => monthOf(item.date) === month).map((item) => h("li", {},
          h("span", { class: "soft" }, formatDate(item.date)), h("span", {}, h("strong", {}, item.title), ` ${item.course}`))))]),
    ];
  }

  function draw() {
    const focused = document.activeElement?.id;
    page.replaceChildren(...(isPicking ? picker() : myDays()).flat(2));
    const target = document.getElementById(focused) ?? (asking && document.getElementById("copy-request"));
    if (focused) target?.focus({ preventScroll: true });
  }

  document.title = "My overloaded days. CrunchCast";
  draw();
}
