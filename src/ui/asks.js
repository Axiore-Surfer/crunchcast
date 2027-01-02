// The "Answers" panel: the asks you made, what teachers said, and what to do next.

import { isBetter, rateStep } from "../effects.js";
import { askSteps, isCalledOff, isOutOfDate } from "../asks.js";
import { movedSince } from "../kept-links.js";
import { stepOptions } from "../answers.js";
import { formatDate } from "../dates.js";
import { askLink, damagedLines, describeCount } from "../links.js";
import { classNames, crunchReport } from "../load.js";
import { objectionsOnly, requestedDays, votesFor } from "../requests.js";
import { $, element, h, heading, mailLink } from "./dom.js";
import { askEffect, describeEffect, plural, whoIsAffected, whyAgainst } from "../words.js";
import { drawQr } from "./qr.js";

/** @typedef {import("../types.js").Offer} Offer */
/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Ask} Ask */
/** @typedef {import("../types.js").Move} Move */
/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Work} Work */

const REPLIES = { yes: "Said yes", no: "Said no", days: "Suggested other days" };

export const thisPage = () => location.href.split("#")[0];

function message(/** @type {Ask} */ ask, /** @type {App} */ { school }) {
  const swap = ask.swap ? ` ${ask.swap} would take the old date.` : "";
  const wanted = ask.picked
    ? ` ${describeCount(ask.picked).replace(/^a/, "A")} picked this change.`
    : ask.wanted
      ? ` ${describeCount(ask.wanted).replace(/^a/, "A")} asked for a lighter day.`
      : "";
  return (
    `Could ${ask.title} (${ask.classes}) move from ${formatDate(ask.from)} to ${formatDate(ask.to)}?${swap}${wanted} ` +
    `${askEffect(ask).join(" ")} You can answer here: ${askLink(thisPage(), { ...ask, form: school.formLink })}`
  );
}

function askCard(/** @type {Ask} */ ask, /** @type {App} */ app) {
  const name = `${ask.title}, ${ask.classes}`;
  const parts = [h("h3", {}, name), h("p", { class: "soft" }, `${formatDate(ask.from)} to ${formatDate(ask.to)}`)];
  if (isOutOfDate(app.school, ask))
    return [
      ...parts,
      h(
        "p",
        {},
        "This test has changed since you asked, so the question no longer fits. Remove it, and ask again if you still want to.",
      ),
    ];
  if (isCalledOff(app.school, ask)) {
    const text = `Never mind my question about ${name}. It can stay on ${formatDate(ask.from)}, because the other test isn't moving.`;
    return [
      ...parts,
      h("p", {}, "No answer needed, because the other teacher said no. If you already asked, let this one know."),
      h("button", { id: `cancel-${ask.id}`, onclick: () => app.copy(text) }, "Copy a message to cancel"),
    ];
  }
  if (!ask.reply) {
    const isShown = app.view.asks?.qr === ask.id;
    return [
      ...parts,
      h("p", {}, "Waiting for an answer"),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            id: `copy-${ask.id}`,
            "aria-label": `Copy the message about ${name}`,
            onclick: () => app.copy(message(ask, app)),
          },
          "Copy message",
        ),
        h(
          "a",
          {
            class: "button",
            id: `email-${ask.id}`,
            "aria-label": `Email the message about ${name}`,
            href: mailLink(`Could ${ask.title} move?`, message(ask, app)),
          },
          "Email",
        ),
        h(
          "button",
          {
            id: `qr-${ask.id}`,
            "aria-expanded": String(isShown),
            "aria-label": `QR code for ${name}`,
            onclick: () => app.showQr(isShown ? null : ask.id),
          },
          isShown ? "Hide QR code" : "QR code",
        ),
      ),
      isShown && drawQr(askLink(thisPage(), { ...ask, form: app.school.formLink }), `QR code that asks about ${name}`),
    ];
  }
  return [...parts, h("p", { class: ask.reply === "yes" ? "good-news" : "bad-news" }, REPLIES[ask.reply])];
}

const SHOWN = 3;

// What to do once a step has its answers. The numbers are worked out again each time,
// because the calendar may have changed since the teacher was asked.
function nextStep(/** @type {Ask[]} */ asks, /** @type {App} */ app) {
  const { school } = app;
  const number = asks[0].step;
  if (asks.some((ask) => isOutOfDate(school, ask))) return null;
  const planAgain = (/** @type {Ask} */ ask, /** @type {string} */ text) =>
    h(
      "button",
      { id: `replan-${number}`, class: ask.reply === "no" ? "main" : "", onclick: () => app.planAround(ask) },
      text,
    );
  const refused = asks.find((ask) => ask.reply === "no");
  if (refused) return planAgain(refused, "Keep that date and plan again");

  const options = stepOptions(school, asks, (date) => app.dateProblem(date) === null);
  if (!options) return asks.some((ask) => ask.reply) && h("p", {}, "Waiting for the other teacher.");
  const other = asks.find((ask) => ask.reply === "days");
  if (!other) {
    const [option] = options;
    if (!option) return h("p", {}, "That date can't be used any more.");
    if (!isBetter(option) && asks.some((ask) => ask.together) && askSteps(school).length > 1)
      return h("p", {}, "This one only helps after the other moves, so make those first.");
    return [
      h(
        "p",
        {},
        `${isBetter(option) ? "" : "The calendar has changed, so this no longer helps: "}${describeEffect(option)}. ${whoIsAffected(option)}.`,
      ),
      h(
        "button",
        {
          id: `accept-${number}`,
          class: isBetter(option) ? "main" : "",
          onclick: () => app.acceptStep(number, option.step),
        },
        asks.length > 1 ? "Make this swap" : "Make this move",
      ),
    ];
  }
  const useful = options.filter(isBetter).slice(0, SHOWN);
  const nameOf = (/** @type {Move} */ move) => asks.find((ask) => ask.ids[0] === move.ids[0])?.title;
  return [
    useful.length > 0
      ? h(
          "ol",
          { class: "options" },
          useful.map((option, index) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  class: "option",
                  id: `choice-${number}-${index}`,
                  onclick: () => app.acceptStep(number, option.step),
                },
                option.step.map((move) => h("strong", {}, `${nameOf(move)} to ${formatDate(move.to)}`)),
                h("span", {}, describeEffect(option)),
                h("small", {}, whoIsAffected(option)),
              ),
            ),
          ),
        )
      : h("p", {}, "None of those days would help."),
    planAgain(other, `Keep ${other.title} where it is and plan again`),
  ];
}

// "Ratios test (Math 7A, 7B) to Tue, Feb 16"
function describeMove(/** @type {Move} */ move, /** @type {School} */ school) {
  const items = school.work.filter((item) => move.ids.includes(item.id));
  return `${items[0].title} (${classNames(items)}) to ${formatDate(move.to)}`;
}

function voteButton(/** @type {import("../types.js").Vote} */ { offer, picks, harms, busy }, /** @type {App} */ app) {
  const votes = [picks > 0 && `${picks} picked this`, harms + busy > 0 && whyAgainst({ harms, busy })]
    .filter(Boolean)
    .join(", but ")
    .replace(/^it/, "It");
  const names = offer.step.map((move) => h("strong", {}, describeMove(move, app.school)));
  // Asking again would throw away the answer a teacher may be writing now.
  if (app.isAsked(offer.step)) {
    const sameMove = (/** @type {Ask} */ ask) =>
      offer.step.some((move) => move.to === ask.to && move.ids.join() === ask.ids.join());
    const about = (app.school.asks ?? []).filter((ask) => offer.step.some(({ ids }) => ids.includes(ask.ids[0])));
    const other = about.find((ask) => !sameMove(ask));
    const why = other
      ? `You asked about ${formatDate(other.to)} for ${other.title} instead. Remove that question to ask about this one.`
      : about.length > 0
        ? "You already asked about this."
        : "A teacher already agreed to the date it has now.";
    return h("li", { class: "asked" }, names, h("small", {}, `${votes}. ${why}`));
  }
  const effect = rateStep(app.school, offer.step);
  return h(
    "li",
    {},
    h(
      "button",
      { class: "option", id: `offer-${offer.id}`, onclick: () => app.planOffer(offer, picks) },
      names,
      h("span", {}, describeEffect(effect)),
      h("small", {}, `${votes}. ${whoIsAffected(effect)}`),
    ),
  );
}

// Tests that moved since people last heard, with a message to send them.
function newsSection(/** @type {App} */ app) {
  const moved = movedSince(app.school);
  if (moved.length === 0) return null;
  const lines = moved.map(
    (items) =>
      `${items[0].title} (${classNames(items)}) is now on ${formatDate(items[0].date)}. It was on ${formatDate(app.school.told?.[items[0].id] ?? items[0].date)}.`,
  );
  return h(
    "section",
    { class: "news" },
    h("h3", {}, `${plural(moved.length, "test")} moved since you told people`),
    h(
      "div",
      { class: "actions" },
      h("button", { id: "copy-news", onclick: () => app.copy(lines.join("\n")) }, "Copy the new dates"),
      h("button", { id: "share-again", onclick: () => $("#open-share").click() }, "Share the calendar again"),
      h("button", { id: "news-done", class: "link soft", onclick: () => app.markTold() }, "Done"),
    ),
  );
}

function requestLine(/** @type {{ date: string, count: number }} */ { date, count }, /** @type {App} */ app) {
  const overloaded = crunchReport(app.school).studentsByDay.get(date)?.length ?? 0;
  return h(
    "li",
    {},
    h("strong", {}, formatDate(date)),
    h(
      "small",
      {},
      `${plural(count, "student")} asked. ${overloaded ? `${plural(overloaded, "student")} overloaded.` : "Nobody is overloaded any more."}`,
    ),
    h(
      "ul",
      { class: "options" },
      votesFor(app.school, date, app.today).map((vote) => voteButton(vote, app)),
    ),
    h(
      "div",
      { class: "actions" },
      overloaded > 0 &&
        h(
          "button",
          { id: `lighten-${date}`, onclick: () => app.lightenDay(date) },
          votesFor(app.school, date, app.today).length ? "Plan the whole day" : "Find a fix",
        ),
      h(
        "button",
        {
          class: "link soft",
          id: `done-${date}`,
          "aria-label": `Remove the requests about ${formatDate(date)}`,
          onclick: () => app.removeRequests(date),
        },
        "Remove",
      ),
    ),
  );
}

// Replies that arrive by themselves, once the form's sheet is published.
function inboxLine(/** @type {App} */ app) {
  if (!app.school.repliesLink) return null;
  const { checked, problem } = app.inbox;
  const text = problem || (checked ? `Your form was read at ${checked}.` : "Reading your form.");
  return h(
    "p",
    { class: problem ? "bad-news" : "soft", id: "inbox" },
    `${text} `,
    h("button", { id: "check-replies", class: "link", onclick: () => app.checkReplies() }, "Check now"),
  );
}

export function asksPanel(/** @type {App} */ app) {
  const steps = askSteps(app.school);
  const waiting = steps
    .flat()
    .filter((ask) => !ask.reply && !isOutOfDate(app.school, ask) && !isCalledOff(app.school, ask));
  const requests = requestedDays(app.school);
  const objections = objectionsOnly(app.school, app.today);
  const agreed = app.agreedSteps();
  const isLocal = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  return [
    heading("Answers and requests", app),
    h("p", { class: "soft" }, "When a teacher or a student sends you a link, open it or paste it here."),
    isLocal &&
      h("p", { class: "bad-news" }, "This page is only on your computer, so these links won't open anywhere else."),
    h(
      "form",
      {
        class: "inline",
        onsubmit: (event) => {
          event.preventDefault();
          const text = event.target.elements.answer.value;
          app.receive(text);
          if ($("#paste-answer")) element("textarea", "#paste-answer").value = damagedLines(text).join("\n"); // so nobody's reply goes missing unseen
        },
      },
      h(
        "label",
        { class: "field" },
        "Paste one message, or many",
        h("textarea", { id: "paste-answer", name: "answer", rows: 2, spellcheck: "false" }),
      ),
      h("button", { id: "add-answer" }, "Add"),
    ),
    inboxLine(app),
    newsSection(app),
    requests.length > 0 && [
      h(
        "h3",
        {},
        app.school.isSample ? "Students asked for a lighter day (made up)" : "Students asked for a lighter day",
      ),
      h(
        "ul",
        { class: "requests" },
        requests.map((entry) => requestLine(entry, app)),
      ),
    ],
    objections.length > 0 && [
      h("h3", {}, "Changes some students can't do"),
      h(
        "ul",
        { class: "options" },
        objections.map((vote) => voteButton(vote, app)),
      ),
    ],
    waiting.length > 1 &&
      h(
        "button",
        { id: "copy-all", onclick: () => app.copy(waiting.map((ask) => message(ask, app)).join("\n\n")) },
        `Copy all ${waiting.length} messages`,
      ),
    agreed.length > 1 &&
      h(
        "button",
        { id: "accept-all", class: "main", onclick: () => app.acceptAll() },
        `Make all ${agreed.length} agreed moves`,
      ),
    steps.map((asks) =>
      h(
        "section",
        { class: "ask" },
        asks.length > 1 && h("p", { class: "soft" }, "A swap, so both teachers need to agree"),
        asks.map((ask) => askCard(ask, app)).flat(),
        nextStep(asks, app),
        h(
          "button",
          { class: "link soft", id: `remove-${asks[0].step}`, onclick: () => app.removeAsk(asks[0].step) },
          "Remove",
        ),
      ),
    ),
  ];
}
