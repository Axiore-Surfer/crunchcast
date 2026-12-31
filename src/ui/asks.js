// The "Answers" panel: the asks you made, what teachers said, and what to do next.

import { askLink, askSteps, describeCount, isOutOfDate } from "../asks.js";
import { formatDate } from "../dates.js";
import { tryDates } from "../suggest.js";
import { describeChange, h, heading } from "./dom.js";
import { drawQr } from "./qr.js";

const REPLIES = { yes: "Said yes", no: "Said no", days: "Suggested other days" };

export const thisPage = () => location.href.split("#")[0];

function message(ask) {
  const swap = ask.swap ? ` ${ask.swap} would take the old date.` : "";
  return `Could ${ask.title} (${ask.classes}) move from ${formatDate(ask.from)} to ${formatDate(ask.to)}?${swap} `
    + `That would mean fewer overloaded days for ${describeCount(ask.helped)}. You can answer here: ${askLink(thisPage(), ask)}`;
}

function askCard(ask, app) {
  const name = `${ask.title}, ${ask.classes}`;
  const parts = [h("h3", {}, name), h("p", { class: "soft" }, `${formatDate(ask.from)} to ${formatDate(ask.to)}`)];
  if (isOutOfDate(app.school, ask)) return [...parts, h("p", {}, "This test has changed since you asked.")];
  if (!ask.reply) {
    const isShown = app.view.asks.qr === ask.id;
    return [...parts, h("p", {}, "Waiting for an answer"),
      h("div", { class: "actions" },
        h("button", { id: `copy-${ask.id}`, "aria-label": `Copy the message about ${name}`, onclick: () => app.copy(message(ask)) }, "Copy message"),
        h("button", { id: `qr-${ask.id}`, "aria-expanded": String(isShown), "aria-label": `QR code for ${name}`, onclick: () => app.showQr(isShown ? null : ask.id) }, isShown ? "Hide QR code" : "QR code")),
      isShown && drawQr(askLink(thisPage(), ask), `QR code that asks about ${name}`)];
  }
  return [...parts, h("p", { class: ask.reply === "yes" ? "good-news" : "bad-news" }, REPLIES[ask.reply])];
}

// What to do once a step has its answers.
function nextStep(asks, app) {
  const { school } = app;
  const { step } = asks[0];
  if (asks.some((ask) => isOutOfDate(school, ask))) return null;
  const refused = asks.find((ask) => ask.reply === "no");
  if (refused) return h("button", { id: `replan-${step}`, class: "main", onclick: () => app.planAround(refused) }, "Keep that date and plan again");

  const other = asks.find((ask) => ask.reply === "days");
  if (other) {
    const items = school.work.filter((item) => other.ids.includes(item.id));
    const open = other.replyDates.filter((date) => date !== other.from && app.dateProblem(date) === null);
    const options = tryDates(school, items, open).sort((a, b) => a.change - b.change);
    if (options.length === 0) return h("p", {}, "None of those days are possible.");
    return h("ol", { class: "options" }, options.map((option) => h("li", {},
      h("button", { class: "option", id: `day-${step}-${option.date}`, onclick: () => app.acceptDay(other, option.date) },
        h("strong", {}, `Move to ${formatDate(option.date)}`), h("span", {}, describeChange(option.change))))));
  }
  if (asks.every((ask) => ask.reply === "yes")) {
    return h("button", { id: `accept-${step}`, class: "main", onclick: () => app.acceptStep(step) }, asks.length > 1 ? "Make this swap" : "Make this move");
  }
  return null;
}

export function asksPanel(app) {
  const steps = askSteps(app.school);
  const isLocal = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  return [
    heading("Answers", app),
    h("p", { class: "soft" }, "Send each teacher their link. When they reply, open or paste their answer here."),
    isLocal && h("p", { class: "bad-news" }, "This page is only on your computer, so these links won't open anywhere else."),
    h("form", { class: "inline", onsubmit: (event) => { event.preventDefault(); app.receive(event.target.elements.answer.value); } },
      h("label", { class: "field" }, "Paste an answer", h("input", { id: "paste-answer", name: "answer", autocomplete: "off" })),
      h("button", { id: "add-answer" }, "Add")),
    steps.length === 0 && h("p", {}, "No asks yet. Find the best moves, then ask the teachers."),
    steps.map((asks) => h("section", { class: "ask" },
      asks.length > 1 && h("p", { class: "soft" }, "A swap, so both teachers need to agree"),
      asks.map((ask) => askCard(ask, app)).flat(),
      nextStep(asks, app),
      h("button", { class: "link soft", id: `remove-${asks[0].step}`, onclick: () => app.removeAsk(asks[0].step) }, "Remove"))),
  ];
}
