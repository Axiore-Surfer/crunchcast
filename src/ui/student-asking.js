// How a student asks for a lighter day, votes, suggests a change or objects to one. Each of these
// ends in a message to send, with a link that holds the request.

import { formatDate, schoolDaysBetween, LONG_DATE } from "../dates.js";
import { describeCount, requestLink } from "../links.js";
import { OBJECTION, requestId } from "../requests.js";
import { freeDays, ownIdeas, tryOffer } from "../my-days.js";
import { plural } from "../words.js";
import { thisPage } from "./asks.js";
import { h } from "./dom.js";
import { saveMine } from "./student-memory.js";

/** @typedef {import("./student-memory.js").Mine} Mine */
/** @typedef {NonNullable<Awaited<ReturnType<typeof import("../links.js").readCalendar>>>} Shared */
/** @typedef {Shared["work"][number]} Item */
/** @typedef {Shared["offers"][number]} SharedOffer */
/** @typedef {{ date: string, load: number, work: Item[] }} Day */
/** @typedef {ReturnType<typeof tryOffer>} Result */

const OWN = "own";

/**
 * @param {{ shared: Shared, mine: Mine, now: string, myWork: () => Item[], draw: () => void, copy: (text: string) => void }} page
 */
export function createAsking({ shared, mine, now, myWork, draw, copy }) {
  const { settings, offers } = shared;
  /** @type {string | null} */
  let asking = null; // the day being asked about
  let pick = ""; // the offer they chose for it, or OWN
  /** @type {{ item: Item, to: string } | null} */
  let own = null; // the change they thought of: { item, to }

  // ---- Asking for a lighter day ----

  function startAsking(/** @type {Day} */ day) {
    asking = day.date;
    const old = mine.requests[day.date]?.pick;
    pick = offers.some((offer) => offer.id === old) ? old : ""; // the calendar may have changed since
    own = null;
    draw();
  }

  function sendText(/** @type {Day} */ { date, work }) {
    // Asking twice from one phone still counts once, because the id stays the same.
    const id = mine.requests[date]?.id ?? requestId(mine.phone, date);
    mine.requests[date] = {
      id,
      pick,
      work: work.map(({ title, course, date: due }) => ({ title, course, date: due })),
    };
    saveMine(shared.shareId, mine);
    const harms = offers
      .filter((offer) => offer.date === date && tryOffer(myWork(), offer, settings).adds.length > 0)
      .map((offer) => offer.id);
    const idea =
      pick === OWN && own ? { title: own.item.title, course: own.item.course, from: own.item.date, to: own.to } : null;
    return `Could ${formatDate(date, LONG_DATE)} be made lighter? I have more due than our limit. ${requestLink(thisPage(), { id, share: shared.shareId, date, pick: idea ? "" : pick, harms, own: idea })}`;
  }

  function describeOffer(/** @type {Result} */ { moves, clears, adds }) {
    if (adds.length > 0)
      return `Gives you another overloaded day on ${adds.map((date) => formatDate(date)).join(" and ")}`;
    if (clears) return "Clears this day for you";
    return moves.length > 0 ? "Makes this day lighter for you" : "Doesn't change your days";
  }

  // A trade can clear this day and still bring another of their own tests forward.
  function earlierNote(/** @type {SharedOffer} */ offer) {
    const sooner = offer.moves.flatMap(({ test, to }) =>
      myWork()
        .filter((item) => item.test === test && to < item.date)
        .map((item) => {
          const days = schoolDaysBetween(to, item.date, shared.closedDays);
          return `Your ${item.title} moves ${plural(days, "school day")} earlier, so you get less time for it`;
        }),
    );
    return sooner.length > 0 && h("small", {}, sooner.join(". "));
  }

  // What helps this student comes first, and what would hurt them last.
  const rank = (/** @type {Result} */ { moves, clears, adds }) =>
    adds.length > 0 ? 3 : clears ? 0 : moves.length > 0 ? 1 : 2;

  function offerChoice(/** @type {{ offer: SharedOffer, result: Result }} */ { offer, result }) {
    const names = offer.moves.map((move) => h("strong", {}, nameMove(move)));
    return h(
      "label",
      { class: "choice" },
      h("input", {
        type: "radio",
        name: "offer",
        id: `offer-${offer.id}`,
        checked: pick === offer.id,
        onchange: () => {
          pick = offer.id;
          draw();
        },
      }),
      h(
        "span",
        {},
        names,
        h("small", {}, describeOffer(result)),
        earlierNote(offer),
        h(
          "small",
          {},
          `${offer.asked ? "The teachers are being asked about this. " : offer.own ? "A student thought of this. " : ""}Helps ${describeCount(offer.helped)}.${offer.picks ? ` ${describeCount(offer.picks).replace(/^a/, "A")} picked this.` : ""}`,
        ),
      ),
    );
  }

  function askBox(/** @type {Day} */ day) {
    const choices = offers
      .filter((offer) => offer.date === day.date)
      .map((offer) => ({
        offer,
        result: tryOffer(myWork(), offer, settings),
      }))
      .sort((a, b) => rank(a.result) - rank(b.result));
    return h(
      "div",
      { class: "ask-box" },
      choices.length > 0 &&
        !choices.some(({ result }) => rank(result) === 0) &&
        h("p", { class: "soft" }, "No single change clears this day for you yet. Asking still counts."),
      choices.filter(({ result }) => rank(result) === 0).length === 1 &&
        h("p", { class: "soft" }, "Only one change on the table clears this day for you."),
      choices.length > 0 &&
        h(
          "fieldset",
          {},
          h("legend", {}, "Which change would you pick?"),
          choices.filter(({ result }) => rank(result) < 2).map(offerChoice),
          h(
            "label",
            { class: "choice" },
            h("input", {
              type: "radio",
              name: "offer",
              id: "offer-none",
              checked: pick === "",
              onchange: () => {
                pick = "";
                draw();
              },
            }),
            h("span", {}, "Anything that helps"),
          ),
          choices.some(({ result }) => rank(result) > 1) &&
            h(
              "details",
              { class: "own-way", open: choices.some(({ offer, result }) => rank(result) > 1 && offer.id === pick) },
              h("summary", {}, "Changes that help others, not you"),
              choices.filter(({ result }) => rank(result) > 1).map(offerChoice),
            ),
        ),
      ownIdea(day),
      h(
        "p",
        {},
        "Send this to whoever shared the calendar. It says which day, what you chose here, and which changes would overload you on another day. It doesn't say your name or your classes, unless you suggest a change of your own, which names that test and its class.",
      ),
      h(
        "div",
        { class: "actions" },
        h("button", { class: "main", id: "copy-request", onclick: () => copy(sendText(day)) }, "Copy request"),
        navigator.share &&
          h(
            "button",
            { id: "share-request", onclick: () => navigator.share({ text: sendText(day) }).catch(() => {}) },
            "Share",
          ),
      ),
      ownWay(day),
    );
  }

  // ---- Suggesting a change ----
  // None of the offers has to fit. A student can pick one of their tests and a day, and see how
  // many others it helps or hurts. Everybody else can vote on it once the calendar is shared again.

  function ownIdea(/** @type {Day} */ day) {
    const ideas = ownIdeas(
      myWork(),
      day,
      shared.ideas.filter((idea) => idea.to > now),
      settings,
    ).map(({ item, idea }) => ({ item, ...idea }));
    if (ideas.length === 0) return null;
    const effectOf = (/** @type {{ helped: number, hurt: number }} */ { helped, hurt }) =>
      `helps ${describeCount(helped)}${hurt ? `, overloads ${hurt < 5 ? "a few" : hurt}` : ""}`;
    const chosen = pick === OWN ? ideas.find((idea) => idea.item.test === own?.item.test && idea.to === own.to) : null;
    return h(
      "label",
      { class: "field" },
      "Or suggest your own change",
      h(
        "select",
        {
          id: "own-idea",
          onchange: (event) => {
            own = ideas[Number(event.target.value)] ?? null;
            pick = own ? OWN : "";
            draw();
          },
        },
        h("option", { value: "" }, "Choose a test and a day that clears this for you"),
        ideas.map((idea, index) =>
          h(
            "option",
            {
              value: index,
              selected: pick === OWN && own?.item.test === idea.item.test && own.to === idea.to,
            },
            `${idea.item.title} to ${formatDate(idea.to)}: ${effectOf(idea)}`,
          ),
        ),
      ),
      chosen && h("span", { class: "soft", id: "idea-effect" }, `Clears this day for you, and ${effectOf(chosen)}.`),
    );
  }

  // ---- Objecting to a change ----
  // A student whose days are fine now can still be hurt by a change somebody else asked for.

  function objections(/** @type {Day[]} */ days) {
    const asked = new Set(days.map(({ date }) => date)); // on those days, the request says it
    const harmful = offers
      .filter((offer) => !asked.has(offer.date) && offer.date >= now)
      .map((offer) => ({
        offer,
        adds: tryOffer(myWork(), offer, settings).adds,
      }))
      .filter(({ adds }) => adds.length > 0);
    if (harmful.length === 0) return null;
    const first = harmful[0].offer.date;
    const text = () => {
      saveMine(shared.shareId, mine);
      const message = {
        id: requestId(mine.phone, "no"),
        share: shared.shareId,
        date: first,
        pick: OBJECTION,
        harms: harmful.slice(0, 20).map(({ offer }) => offer.id),
      };
      return `Some changes to the test calendar would overload me. ${requestLink(thisPage(), message)}`;
    };
    return h(
      "details",
      { class: "own-way" },
      h("summary", {}, `${plural(harmful.length, "change")} being considered would overload you`),
      h(
        "ul",
        {},
        harmful.map(({ offer, adds }) =>
          h(
            "li",
            {},
            offer.moves.map((move) => h("strong", {}, nameMove(move))),
            h("small", {}, ` Gives you an overloaded day on ${adds.map((date) => formatDate(date)).join(" and ")}`),
          ),
        ),
      ),
      h("button", { id: "copy-objection", onclick: () => copy(text()) }, "Copy a message saying so"),
    );
  }

  function nameMove(/** @type {SharedOffer["moves"][number]} */ move) {
    const items = shared.work.filter((item) => item.test === move.test);
    return `${items[0].title} (${items.map((item) => item.course).join(", ")}) to ${formatDate(move.to)}`;
  }

  // Some schools let one student move a test. This writes that message, with days that fit them.
  function ownWay(/** @type {Day} */ day) {
    const list = day.work.map((item) => item.title).join(", ");
    const rows = day.work.map((item) => {
      const days = freeDays(myWork(), item, shared);
      const message =
        `Hi! I have ${plural(day.work.length, "piece")} of work due around ${formatDate(day.date, LONG_DATE)}: ${list}. Could I do ${item.title} for ${item.course} on another day? ` +
        (days.length > 0
          ? `These days would keep me within the limit: ${days.map((date) => formatDate(date)).join(", ")}.`
          : "Is there another day that would suit you?");
      return h(
        "li",
        {},
        h(
          "button",
          { class: "link", id: `own-${item.test}`, onclick: () => copy(message) },
          `Copy a message about ${item.title}`,
        ),
      );
    });
    return h(
      "details",
      { class: "own-way" },
      h("summary", {}, "Or ask one teacher to move only yours"),
      h("p", {}, "If your school allows it. This message goes straight to your teacher, so add your name."),
      h("ul", {}, rows),
    );
  }

  return { isAbout: (/** @type {Day} */ day) => asking === day.date, start: startAsking, box: askBox, objections };
}
