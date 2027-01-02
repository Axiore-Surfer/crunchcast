// A plan: the moves and trades to ask for, each with a tick.

import { applyStep, stepKey } from "../../effects.js";
import { MOST_TESTS, followPlan, strandedWork } from "../../plan.js";
import { expectedSchool } from "../../answers.js";
import { formatDate, monthOf, monthRows } from "../../dates.js";
import { classNames, crunchReport, TWO_TESTS } from "../../load.js";
import { includesChange, isBusyDay, objectionsIn } from "../../votes.js";
import { weekChange } from "../../weeks.js";
import { h, heading } from "../dom.js";
import { describeChange, describeEffect, plural, whoIsAffected, whyAgainst } from "../../words.js";
import { describeAlone, describeShift, holidayQuestions, nameOf } from "./parts.js";

/** @typedef {import("../../types.js").Effect} Effect */
/** @typedef {import("../../types.js").PlanResult} PlanResult */
/** @typedef {import("../../types.js").Plan} Plan */
/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../../types.js").Move} Move */
/** @typedef {import("../../types.js").School} School */
/** @typedef {import("../../types.js").Step} Step */

/** What is being counted: one day, or a month.
 * @typedef {{ planDay: string | null, month: string }} Scope */

function nothingHelps(/** @type {Plan} */ { counted, planDay }) {
  if (counted) return "Nothing more would help, on top of the moves you already asked about.";
  return planDay
    ? "No move or swap would make this day lighter."
    : "No move or swap helps this month without breaking a limit.";
}

// A very full school can have moves that help most students and are still left out. Says why.
function blockedBy(/** @type {App} */ app, /** @type {Plan} */ { blocked, planDay }) {
  if (!blocked || planDay) return [];
  const { step, change, heavy, overWeek } = blocked;
  const reasons = [
    heavy > 0 && `give ${plural(heavy, "student")} a day with more than two tests' worth`,
    overWeek > 0 && `put ${plural(overWeek, "student")} over the weekly limit`,
  ].filter(Boolean);
  if (reasons.length === 0) return [];
  const [{ ids, to }] = step;
  return [
    h(
      "p",
      {},
      `Moving ${nameOf(step[0], app.school)} to ${formatDate(to)} would mean ${describeChange(change)}. It is left out, because it would ${reasons.join(" and ")}.`,
    ),
    h("button", { id: "open-blocked", onclick: () => app.selectWork(ids) }, "Look at this test"),
  ];
}

// Crunch days in the month on screen, or overloaded students on the one day being planned.
function countFor(/** @type {School} */ school, /** @type {Scope} */ { planDay, month }) {
  let total = 0;
  for (const [date, students] of crunchReport(school).studentsByDay) {
    if (planDay ? date === planDay : monthOf(date) === month) total += students.length;
  }
  return String(total);
}

// Many schools only forbid more than two tests in a day. Shows what the plan does to that rule too.
function underTwoTests(/** @type {School} */ before, /** @type {School} */ after, /** @type {Scope} */ scope) {
  if (!before.settings.countDayBefore) return null;
  const [now, then] = [before, after].map((school) =>
    countFor({ ...school, settings: { ...school.settings, ...TWO_TESTS } }, scope),
  );
  if (now === "0" && then === "0") return null;
  const isWorse = Number(then) > Number(now);
  return h(
    "p",
    { class: isWorse ? "bad-news" : "soft" },
    `Counting only days with more than two tests' worth: ${now} now, ${then} after.${isWorse ? " This plan makes those heaviest days worse, so look at it closely before you ask anybody." : ""}`,
  );
}

// One bar for each step: the crunch days left if you stop there. Pick one to ask only that far.
function stopBars(/** @type {App} */ app, /** @type {Scope} */ scope) {
  const plan = app.openedPlan();
  if (!plan.left) {
    let school = expectedSchool(app.school);
    plan.left = [school, ...plan.steps.map((step) => (school = applyStep(school, step)))].map((state) =>
      Number(countFor(state, scope)),
    );
  }
  const { left: bars } = plan;
  const [most] = bars;
  let tests = 0;
  const buttons = plan.steps.map((step, index) => {
    tests += step.length;
    const left = bars[index + 1];
    const isOn = plan.chosen.has(step);
    return h(
      "button",
      {
        id: `stop-${index}`,
        class: isOn ? "on" : "",
        "aria-label": `Move ${tests === 1 ? "1 test" : `${tests} tests`}, leaving ${left}`,
        onclick: () => app.chooseFirst(index + 1),
      },
      h("small", {}, String(left)),
      h("span", { class: "bar", style: `height: ${Math.round((left / most) * 72) + 2}px` }),
      h("span", {}, String(tests)),
    );
  });
  return h("div", { class: "stop-bars", role: "group", "aria-label": "How many tests to move" }, buttons);
}

function planLine(
  /** @type {App} */ app,
  /** @type {Step} */ step,
  /** @type {number} */ index,
  /** @type {Effect | undefined} */ effect,
) {
  const { school } = app;
  const plan = app.openedPlan();
  const votes = plan.picks.get(stepKey(step));
  const moves = step.flatMap((move) => [
    h("strong", {}, nameOf(move, school)),
    h(
      "small",
      {},
      `${formatDate(move.from)} to ${formatDate(move.to)}, ${describeShift(move.from, move.to, school.closedDays)}`,
    ),
  ]);
  return h(
    "li",
    {},
    h(
      "label",
      {},
      h("input", {
        type: "checkbox",
        id: `move-${index}`,
        checked: plan.chosen.has(step),
        onchange: () => app.togglePlanned(step),
      }),
      h(
        "span",
        {},
        moves,
        effect && h("small", {}, `${describeEffect(effect)}. ${whoIsAffected(effect)}`),
        votes !== undefined &&
          h(
            "small",
            { class: "voted" },
            `${plural(votes, "student")} picked this${plan.withVotes && plan.steps.length > 1 ? ", so it comes first" : ""}`,
          ),
      ),
    ),
  );
}

// Students can want something else than what clears the most days. The planner sees what each
// choice leads to, side by side, and decides.
function votesChoice(/** @type {App} */ app, /** @type {NonNullable<Plan["choices"]>} */ choices) {
  const { withVotes } = app.openedPlan();
  const option = (
    /** @type {string} */ id,
    /** @type {boolean} */ follows,
    /** @type {string} */ name,
    /** @type {PlanResult} */ { left, granted, overruled },
  ) =>
    h(
      "button",
      {
        id,
        "aria-pressed": String(withVotes === follows),
        onclick: () => app.followVotes(follows),
      },
      h("strong", {}, name),
      h("b", {}, String(left)),
      h("small", {}, `overloaded ${left === 1 ? "day" : "days"}`),
      h("small", {}, granted > 0 ? `${plural(granted, "vote")} followed` : "No votes followed"),
      overruled > 0 && h("small", {}, `${overruled} ignored`),
    );
  const { following, ignoring } = choices;
  const isSame = /** @type {const} */ (["left", "granted", "overruled"]).every(
    (name) => following[name] === ignoring[name],
  );
  const more = following.granted - ignoring.granted;
  const notes = [
    !isSame &&
      following.left === ignoring.left &&
      more > 0 &&
      `Both leave the same, so following the votes costs nothing here, and ${plural(more, "more vote")} ${more === 1 ? "gets" : "get"} what ${more === 1 ? "it" : "they"} asked for.`,
    ...(withVotes ? votesNotes(app) : []),
  ].filter((note) => note !== false);
  return h(
    "div",
    {},
    !isSame &&
      h(
        "div",
        { class: "choices", role: "group", "aria-label": "Follow the student votes?" },
        option("follow-votes", true, "Follow the votes", following),
        option("ignore-votes", false, "Ignore the votes", ignoring),
      ),
    notes.map((note) => h("p", { class: "soft small" }, note)),
  );
}

const nameStep = (/** @type {Step} */ step, /** @type {App} */ app) =>
  step.map((move) => `${nameOf(move, app.school)} to ${formatDate(move.to)}`).join(" and ");

// What the votes did to this plan, in words.
function votesNotes(/** @type {App} */ app) {
  const { steps } = app.openedPlan();
  const left = app.refusedOffers().filter(({ offer }) => !includesChange(steps, offer.step));
  return [
    ...objectionsIn(expectedSchool(app.school), steps, app.refusedOffers())
      .filter(({ isSolved }) => isSolved)
      .map(
        ({ offer, harms }) =>
          `${nameStep(offer.step, app)} would overload ${harms} of the students who wrote. The other moves take that problem away, so keep them together.`,
      ),
    ...left.map((vote) => `Left out: ${nameStep(vote.offer.step, app)}, because ${whyAgainst(vote)}.`),
  ];
}

// Unticking a move can bring back a problem that it solved.
function warnings(/** @type {App} */ app, /** @type {Step[]} */ picked) {
  const school = expectedSchool(app.school);
  const overWeek = weekChange(school, picked.flat());
  return [
    overWeek > 0 &&
      `With only these, ${plural(overWeek, "more student")} would go over ${school.settings.weekLimit} tests and projects in a week.`,
    ...objectionsIn(school, picked, app.refusedOffers())
      .filter(({ isSolved }) => !isSolved)
      .map((vote) =>
        isBusyDay(vote)
          ? `${nameStep(vote.offer.step, app)}: ${whyAgainst(vote)}.`
          : `${nameStep(vote.offer.step, app)} would overload ${vote.harms} of the students who wrote, and with only these moves it still does.`,
      ),
  ].filter((text) => text !== false);
}

// A trade as a picture: two days, and the two tests crossing over to the other one. The numbers are
// how many students are overloaded on each of those days, before and after.
function tradePicture(/** @type {App} */ app, /** @type {Step} */ step) {
  const before = expectedSchool(app.school);
  const [left, right] = [...step].sort((a, b) => a.from.localeCompare(b.from));
  const titleOf = (/** @type {Move} */ move) => app.school.work.find((item) => item.id === move.ids[0])?.title ?? "";
  const row = (/** @type {School} */ school, /** @type {string} */ name, /** @type {Move[]} */ moves) => {
    const { studentsByDay } = crunchReport(school);
    return moves.map((move, index) => {
      const count = studentsByDay.get([left, right][index].from)?.length ?? 0;
      return h(
        "div",
        { class: `side ${name}` },
        h("strong", {}, titleOf(move)),
        h("span", { class: count > 0 ? "over" : "" }, `${count} overloaded`),
      );
    });
  };
  const lines = h("div", { class: "crossing" });
  lines.innerHTML =
    '<svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0C50 24 150 16 150 40M150 0C150 24 50 16 50 40" /></svg>';
  return h(
    "div",
    { class: "trade-picture" },
    [left, right].map((move) => h("h3", {}, formatDate(move.from))),
    row(before, "before", [left, right]),
    lines,
    row(applyStep(before, step), "after", [right, left]),
  );
}

// Tests that stay on a no-school day, because no date fits or their move isn't ticked.
function onDaysOff(/** @type {App} */ app, /** @type {School} */ after) {
  return strandedWork(after, { month: app.view.month, today: app.today }).map((items) =>
    h(
      "p",
      { class: "bad-news" },
      `${items[0].title} (${classNames(items)}) would stay on ${formatDate(items[0].date)}, when there is no school. Select it to choose a date.`,
    ),
  );
}

export function planPanel(/** @type {App} */ app) {
  const { month } = app.view;
  const plan = app.openedPlan();
  const { steps, chosen, swap, planDay, isTrade, laterOnly, withVotes, choices, counted, tradeSaves = 0 } = plan;
  const title = heading(isTrade ? "Trade dates" : planDay ? `A lighter ${formatDate(planDay)}` : "Better dates", app);
  const later =
    !planDay &&
    !isTrade &&
    h(
      "label",
      { class: "tick" },
      h("input", {
        type: "checkbox",
        id: "later-only",
        checked: laterOnly,
        onchange: (event) => app.showPlan({ laterOnly: event.target.checked, withVotes }),
      }),
      "Only move tests later",
    );
  const votes = choices && votesChoice(app, choices);
  const holidays = holidayQuestions(
    monthRows(month)
      .flat()
      .filter((day) => day > app.today),
    app.school,
    (day, isOpen) => {
      app.confirmDay(day, isOpen);
      if (planDay) app.lightenDay(planDay);
      else if (!isTrade) app.showPlan({ laterOnly, withVotes });
    },
  );
  if (steps.length === 0) {
    const isSame = !choices || choices.following.left === choices.ignoring.left;
    return [title, holidays, later, !isSame && votes, h("p", {}, nothingHelps(plan)), ...blockedBy(app, plan)];
  }

  const picked = steps.filter((step) => chosen.has(step));
  const { school: after, effects } = followPlan(expectedSchool(app.school), picked);
  const lines = steps.map((step, index) => ({
    moves: step.length,
    line: planLine(app, step, index, effects.get(step)),
  }));
  const trades = lines.filter(({ moves }) => moves > 1).map(({ line }) => line);
  const singles = lines.filter(({ moves }) => moves === 1).map(({ line }) => line);
  const tests = picked.flat().length;
  const scope = { planDay, month };
  return [
    title,
    holidays,
    h(
      "p",
      { class: "before-after" },
      h("strong", {}, countFor(app.school, scope)),
      planDay ? " students overloaded now, " : " overloaded days now, ",
      h("strong", {}, countFor(after, scope)),
      " after",
    ),
    isTrade && tradePicture(app, steps[0]),
    !planDay && !isTrade && underTwoTests(app.school, after, scope),
    !planDay && !isTrade && onDaysOff(app, after),
    votes,
    warnings(app, picked).map((text) => h("p", { class: "bad-news", role: "status" }, text)),
    later,
    steps.length > 2 && [
      h("p", { class: "soft" }, "How many tests to move? Each bar is what would be left."),
      stopBars(app, scope),
    ],
    counted &&
      h("p", { class: "soft" }, "This is on top of the moves you already asked about, as if those teachers say yes."),
    !planDay &&
      steps.flat().length >= MOST_TESTS &&
      countFor(after, scope) !== "0" &&
      h(
        "p",
        { class: "soft" },
        `One plan asks for ${MOST_TESTS} tests at most. Once these have moved, look again for more.`,
      ),
    steps.length > 1 &&
      h(
        "p",
        { class: "soft" },
        `Untick any that won't suit the teacher.${steps.length > picked.length && Number(countFor(after, scope)) === plan.left?.at(-1) ? " The ones without a tick wouldn't take away an overloaded day." : ""}`,
      ),
    trades.length > 0 && [
      !isTrade && h("h3", {}, "Trade dates"),
      swap && h("p", { class: "soft" }, `${describeAlone(swap.alone)}. Trading does.`),
      tradeSaves > 0 &&
        h(
          "p",
          { class: "soft" },
          `Without a trade, a plan with as many tests would leave ${plural(tradeSaves, "more overloaded day")}.`,
        ),
      h("ul", { class: "moves" }, trades),
    ],
    singles.length > 0 && [trades.length > 0 && h("h3", {}, "Move one test"), h("ul", { class: "moves" }, singles)],
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "main", id: "ask-teachers", disabled: tests === 0, onclick: () => app.askTeachers() },
        "Ask the teachers",
      ),
      h(
        "button",
        { id: "apply-plan", disabled: tests === 0, onclick: () => app.applyPlan() },
        isTrade ? "Make this trade" : tests === 1 ? "Make this move" : `Make these ${tests} moves`,
      ),
    ),
  ];
}
