// How a student asks for a lighter day, votes, suggests a change or objects to one. Each of these
// ends in a message to send, with a link that holds the request.

import { formatDate, isRealDate, schoolDaysBetween, LONG_DATE } from "../dates.js";
import { describeCount, requestLink } from "../links.js";
import { OBJECTION, requestId } from "../requests.js";
import { freeDays, ownIdeas, tryOffer } from "../my-days.js";
import { plural } from "../words.js";
import { fillForm } from "../form.js";
import { thisPage } from "./asks.js";
import { h } from "./dom.js";
import { saveMine } from "./student-memory.js";

/** @typedef {import("./student-memory.js").Mine} Mine */
/** @typedef {NonNullable<Awaited<ReturnType<typeof import("../calendar-link.js").readCalendar>>>} Shared */
/** @typedef {Shared["work"][number]} Item */
/** @typedef {Shared["offers"][number]} SharedOffer */
/** @typedef {{ date: string, load: number, work: Item[] }} Day */
/** @typedef {ReturnType<typeof tryOffer>} Result */

const OWN = "own";

const effectOf = (/** @type {{ helped: number, hurt: number }} */ { helped, hurt }) =>
  `helps ${describeCount(helped)}${hurt ? `, overloads ${hurt < 5 ? "a few" : hurt}` : ""}`;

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

  // With a form, one press opens it with the message filled in. Without one, the message is copied.
  function sendButtons(/** @type {() => string} */ text, /** @type {string} */ name, isOff = false) {
    const send = () => window.open(fillForm(shared.form, text()), "_blank", "noopener");
    return h(
      "div",
      { class: "actions" },
      shared.form && h("button", { class: "main", id: `send-${name}`, disabled: isOff, onclick: send }, "Send"),
      h(
        "button",
        { class: shared.form ? "" : "main", id: `copy-${name}`, disabled: isOff, onclick: () => copy(text()) },
        "Copy message",
      ),
      !shared.form &&
        navigator.share &&
        h(
          "button",
          { id: `share-${name}`, disabled: isOff, onclick: () => navigator.share({ text: text() }).catch(() => {}) },
          "Share",
        ),
    );
  }
  const howToSend = shared.form
    ? "Send opens your school's form with your message filled in, so just press Submit there. The form may note your email address if your school set it to."
    : "Send this to whoever shared the calendar.";

  // ---- Busy days ----
  // Only the student knows about a game, show or trip. So before any choice, this asks about the days
  // that changes would move their own tests to.

  const keyOf = (/** @type {SharedOffer} */ offer) => offer.moves.map(nameMove).join(" + ");
  const newDays = (/** @type {SharedOffer} */ offer) =>
    offer.moves.filter(({ test }) => myWork().some((item) => item.test === test)).map(({ to }) => to);
  const isBusy = (/** @type {SharedOffer} */ offer) => newDays(offer).some((day) => mine.busy.includes(day));

  const busyAhead = () => mine.busy.filter((day) => day >= now).sort();

  function setBusy(/** @type {string} */ day, /** @type {boolean} */ isOn) {
    mine.busy = [...mine.busy.filter((other) => other !== day), ...(isOn ? [day] : [])];
    saveMine(shared.shareId, mine);
    if (offers.some((offer) => offer.id === pick && isBusy(offer))) pick = ""; // nobody wants that one now
    draw();
  }

  function busyDays() {
    const days = [...new Set([...offers.flatMap(newDays), ...busyAhead()])].filter((day) => day >= now).sort();
    return h(
      "fieldset",
      { class: "busy-days" },
      h("legend", {}, "Which days do you have a game, show or trip?"),
      h(
        "p",
        { class: "soft" },
        days.length > 0
          ? "Tests could move to these days. Tick the ones that don't suit you, or add another."
          : "No test calendar knows about those, so add them here.",
      ),
      h(
        "div",
        { class: "class-picker" },
        days.map((day) =>
          h(
            "label",
            {},
            h("input", {
              type: "checkbox",
              id: `busy-${day}`,
              checked: mine.busy.includes(day),
              onchange: (event) => setBusy(day, event.target.checked),
            }),
            formatDate(day),
          ),
        ),
      ),
      h(
        "label",
        { class: "field" },
        "Another day",
        h("input", {
          type: "date",
          id: "add-busy",
          onchange: (event) => {
            const day = event.target.value;
            if (isRealDate(day) && day >= now && busyAhead().length < 20) setBusy(day, true);
          },
        }),
      ),
    );
  }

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
      .slice(0, 20)
      .map((offer) => offer.id);
    const busy = offers
      .filter(isBusy)
      .slice(0, 20)
      .map((offer) => offer.id);
    const idea =
      pick === OWN && own ? { title: own.item.title, course: own.item.course, from: own.item.date, to: own.to } : null;
    return `Could ${formatDate(date, LONG_DATE)} be made lighter? I have more due than our limit. ${requestLink(thisPage(), { id, share: shared.shareId, date, pick: idea ? "" : pick, harms, busy, days: busyAhead(), own: idea })}`;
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
  /** @type {(choice: { offer: SharedOffer, result: Result }) => number} */
  const rank = ({ offer, result: { moves, clears, adds } }) =>
    adds.length > 0 || isBusy(offer) ? 3 : clears ? 0 : moves.length > 0 ? 1 : 2;

  function offerChoice(/** @type {{ offer: SharedOffer, result: Result }} */ { offer, result }) {
    const hasChosen = pick !== "";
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
        isBusy(offer) && h("small", {}, "On a day when you are busy"),
        earlierNote(offer),
        h(
          "small",
          {},
          `${offer.asked ? "The teachers are being asked about this. " : offer.own ? "A student thought of this. " : ""}${effectOf(offer).replace(/^h/, "H")}.${hasChosen && offer.picks ? ` ${describeCount(offer.picks).replace(/^a/, "A")} picked this.` : ""}${offer.busy ? ` ${describeCount(offer.busy).replace(/^a/, "A")} have a game, show or trip then.` : ""}`,
        ),
      ),
    );
  }

  // How many picked each change is only shown after choosing one, so nobody just follows the crowd.
  function askBox(/** @type {Day} */ day) {
    const choices = offers
      .filter((offer) => offer.date === day.date)
      .map((offer) => ({
        offer,
        result: tryOffer(myWork(), offer, settings),
      }))
      .sort((a, b) => rank(a) - rank(b));
    return h(
      "div",
      { class: "ask-box" },
      choices.length > 0 &&
        !choices.some((choice) => rank(choice) === 0) &&
        h(
          "p",
          { class: "soft" },
          ideasFor(day).length > 0
            ? "None of these changes clears this day for you, but you can suggest one that does."
            : "No single change clears this day for you yet. Asking still counts.",
        ),
      choices.filter((choice) => rank(choice) === 0).length === 1 &&
        h("p", { class: "soft" }, "Only one change on the table clears this day for you."),
      choices.length > 0 &&
        h(
          "fieldset",
          {},
          h("legend", {}, "Which change would you pick?"),
          choices.filter((choice) => rank(choice) < 2).map(offerChoice),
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
          choices.some((choice) => rank(choice) > 1) &&
            h(
              "details",
              { class: "own-way", open: choices.some((choice) => rank(choice) > 1 && choice.offer.id === pick) },
              h("summary", {}, "Changes that don't suit you"),
              choices.filter((choice) => rank(choice) > 1).map(offerChoice),
            ),
        ),
      ownIdea(day),
      h(
        "p",
        {},
        `${howToSend} Your message says which day, what you chose here, and which changes would overload you or fall on a day you are busy. It doesn't say your name or your classes, unless you suggest a change of your own, which names that test and its class.`,
      ),
      sendButtons(() => sendText(day), "request"),
      ownWay(day),
    );
  }

  // ---- Suggesting a change ----
  // None of the offers has to fit. A student can pick one of their tests and a day, and see how
  // many others it helps or hurts. Everybody else can vote on it once the calendar is shared again.

  // The changes that clear this day for them, on days when they aren't busy.
  function ideasFor(/** @type {Day} */ day) {
    const free = shared.ideas.filter((idea) => idea.to > now && !mine.busy.includes(idea.to));
    return ownIdeas(myWork(), day, free, settings).map(({ item, idea }) => ({ item, ...idea }));
  }

  function ownIdea(/** @type {Day} */ day) {
    const ideas = ideasFor(day);
    if (ideas.length === 0) return null;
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
  // A student whose days are fine now can still be hurt by a change somebody else asked for, or be
  // busy on the new day.

  function objections(/** @type {Day[]} */ days) {
    const asked = new Set(days.map(({ date }) => date)); // on those days, the request says it
    const answered = new Set(offers.filter((offer) => asked.has(offer.date)).map(keyOf));
    const open = offers.filter((offer) => !answered.has(keyOf(offer)) && offer.date >= now);
    const changes = [...new Map(open.map((offer) => [keyOf(offer), offer])).values()] // each change once
      .map((offer) => ({ offer, ...tryOffer(myWork(), offer, settings) }))
      .filter(({ moves }) => moves.length > 0)
      .sort((a, b) => b.adds.length - a.adds.length);
    const busyOn = busyAhead();
    if (changes.length === 0 && busyOn.length === 0 && !mine.hasObjected) return null;
    const harmful = changes.filter(({ adds }) => adds.length > 0);
    const busy = changes.filter(({ offer }) => isBusy(offer));
    const first = changes[0]?.offer.date ?? busyOn[0] ?? offers[0]?.date ?? shared.work[0].date;
    const isOpen = document.getElementById("objections")?.hasAttribute("open") || busyOn.length > 0;
    const text = () => {
      mine.hasObjected = true; // so they can also take it back
      saveMine(shared.shareId, mine);
      const message = {
        id: requestId(mine.phone, "no"),
        share: shared.shareId,
        date: first,
        pick: OBJECTION,
        harms: harmful.slice(0, 20).map(({ offer }) => offer.id),
        busy: busy.slice(0, 20).map(({ offer }) => offer.id),
        days: busyOn,
      };
      return `Some changes to the test calendar don't work for me. ${requestLink(thisPage(), message)}`;
    };
    return h(
      "details",
      { class: "own-way", id: "objections", open: isOpen },
      h(
        "summary",
        {},
        harmful.length > 0
          ? `${plural(harmful.length, "change")} being considered would overload you`
          : changes.length > 0
            ? `${plural(changes.length, "change")} being considered would move your tests`
            : "Send the days you are busy",
      ),
      h(
        "ul",
        {},
        changes.map(({ offer, adds }) =>
          h(
            "li",
            {},
            offer.moves.map((move) => h("strong", {}, nameMove(move))),
            adds.length > 0 &&
              h("small", {}, ` Gives you an overloaded day on ${adds.map((date) => formatDate(date)).join(" and ")}`),
            isBusy(offer) && h("small", {}, " On a day when you are busy"),
          ),
        ),
      ),
      h(
        "p",
        { class: "soft" },
        `If one of these days doesn't work for you, say so. ${howToSend} Only the days are in it, not your name.`,
      ),
      sendButtons(text, "objection", harmful.length + busyOn.length === 0 && !mine.hasObjected),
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

  return {
    isAbout: (/** @type {Day} */ day) => asking === day.date,
    start: startAsking,
    box: askBox,
    busyDays,
    objections,
  };
}
