// What a student sees after opening the shared calendar. They pick their own classes, which
// stay on their device, and the same rule the school uses finds their overloaded days.

import { addDays, formatDate, monthOf, schoolDays, today, LONG_DATE } from "../dates.js";
import { describeCount, newId, requestLink } from "../links.js";
import { crunchDays, EVERYONE } from "../load.js";
import { OBJECTION, requestId } from "../requests.js";
import { freeDays, tryOffer, whatHappened } from "../my-days.js";
import { thisPage } from "./asks.js";
import { $, h } from "./dom.js";
import { countWeeks } from "../weeks.js";
import { plural } from "../words.js";

const KEY = "crunchcast-my-classes";
const OWN = "own";
const isText = (value) => typeof value === "string";

// { school's shareId: { phone: random id, classes: [names], requests: { date: { id, pick, work } } } }
function readMine(shareId) {
  try {
    const mine = JSON.parse(localStorage.getItem(KEY) ?? "{}")?.[shareId];
    const requests = Object.entries(mine?.requests ?? {}).filter(
      ([, request]) => isText(request?.id) && Array.isArray(request.work),
    );
    return {
      phone: isText(mine?.phone) ? mine.phone : newId(),
      classes: Array.isArray(mine?.classes) ? mine.classes.filter(isText) : [],
      requests: Object.fromEntries(requests),
    };
  } catch {
    return { phone: newId(), classes: [], requests: {} };
  }
}

function saveMine(shareId, mine) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? "{}"), [shareId]: mine }));
  } catch {
    // Without storage the page still works, it just forgets the classes.
  }
}

export function drawStudentPage(shared, { copy }) {
  const page = $("#student-page");
  const { settings, offers } = shared;
  const mine = readMine(shared.shareId);
  mine.classes = mine.classes.filter((name) => shared.classes.includes(name));
  let isPicking = mine.classes.length === 0;
  let asking = null; // the day being asked about
  let pick = ""; // the offer they chose for it, or OWN
  /** @type {any} */
  let own = null; // the change they thought of: { item, to }
  const now = shared.isSample ? "" : today(); // the sample is always still ahead

  function toggleClass(name, isOn) {
    mine.classes = isOn ? [...mine.classes, name] : mine.classes.filter((other) => other !== name);
    saveMine(shared.shareId, mine);
    draw();
  }

  const myWork = () =>
    shared.work
      .filter((item) => (mine.classes.includes(item.course) || item.course === EVERYONE) && item.date >= now)
      .sort((a, b) => a.date.localeCompare(b.date));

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
            isPicking = false;
            draw();
          },
        },
        "Show my days",
      ),
    ];
  }

  // ---- Asking for a lighter day ----

  function startAsking(day) {
    asking = day.date;
    const old = mine.requests[day.date]?.pick;
    pick = offers.some((offer) => offer.id === old) ? old : ""; // the calendar may have changed since
    own = null;
    draw();
  }

  function sendText({ date, work }) {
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

  function describeOffer({ moves, clears, adds }) {
    if (adds.length > 0)
      return `Gives you another overloaded day on ${adds.map((date) => formatDate(date)).join(" and ")}`;
    if (clears) return "Clears this day for you";
    return moves.length > 0 ? "Makes this day lighter for you" : "Doesn't change your days";
  }

  // What helps this student comes first, and what would hurt them last.
  const rank = ({ moves, clears, adds }) => (adds.length > 0 ? 3 : clears ? 0 : moves.length > 0 ? 1 : 2);

  function offerChoice({ offer, result }) {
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
        h(
          "small",
          {},
          `${offer.own ? "A student thought of this. " : ""}Helps ${describeCount(offer.helped)}.${offer.picks ? ` ${describeCount(offer.picks).replace(/^a/, "A")} picked this.` : ""}`,
        ),
      ),
    );
  }

  function askBox(day) {
    const choices = offers
      .filter((offer) => offer.date === day.date)
      .map((offer) => ({ offer, result: tryOffer(myWork(), offer, settings) }))
      .sort((a, b) => rank(a.result) - rank(b.result));
    return h(
      "div",
      { class: "ask-box" },
      choices.length > 0 &&
        !choices.some(({ result }) => rank(result) === 0) &&
        h("p", { class: "soft" }, "No single change clears this day for you yet. Asking still counts."),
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
        "Send this to whoever shared the calendar. It says which day, which change you picked, and which would overload you on another day. It doesn't say your name or your classes, unless you suggest a change of your own, which names that test and its class.",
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

  function busyWeeks(work) {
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

  // ---- Suggesting a change ----
  // None of the offers has to fit. A student can pick one of their tests and a day, see what it
  // does to them, and everybody else can vote on it once the calendar is shared again.

  function ownIdea(day) {
    const ideas = day.work.flatMap((item) =>
      schoolDays(addDays(item.date, -7), addDays(item.date, 7), shared.closedDays)
        .filter((to) => to !== item.date && to > now)
        .map((to) => ({ item, to }))
        .filter((idea) => {
          const result = tryOffer(myWork(), { date: day.date, moves: [{ test: item.test, to: idea.to }] }, settings);
          return result.clears && result.adds.length === 0;
        }),
    );
    if (ideas.length === 0) return null;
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
            `${idea.item.title} to ${formatDate(idea.to)}`,
          ),
        ),
      ),
    );
  }

  // ---- Objecting to a change ----
  // A student whose days are fine now can still be hurt by a change somebody else asked for.

  function objections(days) {
    const asked = new Set(days.map(({ date }) => date)); // on those days, the request says it
    const harmful = offers
      .filter((offer) => !asked.has(offer.date) && offer.date >= now)
      .map((offer) => ({ offer, adds: tryOffer(myWork(), offer, settings).adds }))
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

  function nameMove(move) {
    const items = shared.work.filter((item) => item.test === move.test);
    return `${items[0].title} (${items.map((item) => item.course).join(", ")}) to ${formatDate(move.to)}`;
  }

  // Some schools let one student move a test. This writes that message, with days that fit them.
  function ownWay(day) {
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

  // ---- My days ----

  function dayCard(day) {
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
      asking === day.date
        ? askBox(day)
        : h(
            "button",
            { id: `ask-${day.date}`, onclick: () => startAsking(day) },
            mine.requests[day.date] ? "Change my request" : "Ask for a lighter day",
          ),
    );
  }

  // The answer to an earlier request, once a newer calendar shows one.
  function news() {
    return Object.entries(mine.requests)
      .filter(([date]) => date >= now)
      .map(([date, request]) => {
        const { moved, isClear } = whatHappened({ date, work: request.work }, myWork(), settings);
        if (moved.length === 0 && !isClear) return null;
        return h(
          "li",
          { class: "good-news" },
          h("strong", {}, `You asked about ${formatDate(date)}`),
          moved.map(([, item]) => h("div", {}, `${item.title} moved to ${formatDate(item.date)}.`)),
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
              isPicking = true;
              draw();
            },
          },
          `Change my ${plural(mine.classes.length, "class")}`,
        ),
      ),
      answers.length > 0 && h("ul", { class: "my-news" }, answers),
      h("ol", { class: "my-days" }, days.map(dayCard)),
      busyWeeks(work),
      objections(days),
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
    page.replaceChildren(...(isPicking ? picker() : myDays()).flat(2).filter(Boolean));
    const target = document.getElementById(focused) ?? document.getElementById("copy-request");
    if (focused) target?.focus({ preventScroll: true });
  }

  document.title = "My overloaded days. CrunchCast";
  draw();
}
