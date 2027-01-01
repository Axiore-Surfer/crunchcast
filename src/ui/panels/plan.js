// A plan: the moves and trades to ask for, each with a tick.

import { expectedSchool } from "../../asks.js";
import { formatDate, monthOf, monthRows, schoolDaysBetween } from "../../dates.js";
import { crunchReport, TWO_TESTS } from "../../load.js";
import { followPlan, MOST_TESTS, stepKey } from "../../plan.js";
import { allWishes, objectionsIn } from "../../requests.js";
import { applyStep } from "../../suggest.js";
import { weekChange } from "../../weeks.js";
import { h, heading } from "../dom.js";
import { describeEffect, plural, whoIsAffected } from "../../words.js";
import { describeAlone, describeShift, holidayQuestions, nameOf } from "./parts.js";

/** @typedef {import("../../types.js").Effect} Effect */
/** @typedef {import("../../types.js").PlanResult} PlanResult */
/** @typedef {import("../../types.js").Plan} Plan */
/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../../types.js").SavedTest} SavedTest */
/** @typedef {import("../../types.js").Move} Move */
/** @typedef {import("../../types.js").School} School */
/** @typedef {import("../../types.js").Step} Step */

/** What is being counted: one day, or a month.
 * @typedef {{ planDay: string | null, month: string }} Scope */

function nothingHelps(/** @type {Plan} */ { counted, planDay }) {
  if (counted) return "Nothing more would help, on top of the moves you already asked about.";
  return planDay ? "No move or swap would make this day lighter." : "No move or swap would help this month.";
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
  return (
    now !== "0" &&
    h("p", { class: "soft" }, `Counting only days with more than two tests' worth: ${now} now, ${then} after.`)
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
  const { withVotes, laterOnly } = app.openedPlan();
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
        onclick: () => app.showPlan({ laterOnly, withVotes: follows }),
      },
      h("strong", {}, name),
      h("b", {}, String(left)),
      h("small", {}, `overloaded ${left === 1 ? "day" : "days"}`),
      h("small", {}, granted > 0 ? `${plural(granted, "wish")} granted` : "No wishes granted"),
      overruled > 0 && h("small", {}, `${overruled} ignored`),
    );
  const notes = withVotes ? votesNotes(app) : [];
  return h(
    "div",
    {},
    h(
      "div",
      { class: "choices", role: "group", "aria-label": "Follow the student votes?" },
      option("follow-votes", true, "Follow the votes", choices.following),
      option("ignore-votes", false, "Ignore the votes", choices.ignoring),
    ),
    notes.map((note) => h("p", { class: "soft small" }, note)),
  );
}

// Why a test doesn't go to the date the sums would pick, in the students' own terms.
function whyNot(/** @type {SavedTest} */ { why, count, from, instead }, /** @type {School} */ school) {
  if (why === "busy") return `${plural(count, "student")} ${count === 1 ? "has" : "have"} something else that day`;
  const days = plural(schoolDaysBetween(from, instead, school.closedDays), "school day");
  return `That is ${days} earlier, and ${plural(count, "student")} need the time to study`;
}

// The clearest thing the students did: tests that would go to another date without them, and
// what listening to them costs.
function savedNotes(
  /** @type {App} */ app,
  /** @type {NonNullable<Plan["choices"]>} */ { following, ignoring, saved },
) {
  if (saved.length === 0) return null;
  const { school } = app;
  const price = following.left - ignoring.left;
  const clears = price > 0 ? `leaves ${plural(price, "more overloaded day")}` : "clears just as many overloaded days";
  return h(
    "div",
    { class: "reason", id: "votes-changed" },
    h("h3", {}, "What only the students knew"),
    saved.map((test) =>
      h(
        "p",
        {},
        h("strong", {}, `${nameOf({ ...test, to: test.instead }, school)}: `),
        `the numbers say ${formatDate(test.instead)}. ${whyNot(test, school)}, so with their votes it ${test.to ? `goes to ${formatDate(test.to)}` : "stays where it is"}.`,
      ),
    ),
    h("p", { class: "soft" }, `Listening to them ${clears}. You decide.`),
  );
}

const nameStep = (/** @type {Step} */ step, /** @type {App} */ app) =>
  step.map((move) => `${nameOf(move, app.school)} to ${formatDate(move.to)}`).join(" and ");

// What the votes did to this plan, in words.
function votesNotes(/** @type {App} */ app) {
  const { steps, choices } = app.openedPlan();
  const said = new Set(choices?.saved.map(({ why }) => why)); // savedNotes says these already
  const wishes = allWishes(app.school, app.today).filter(({ why }) => !said.has(why));
  const used = new Set(steps.map(stepKey));
  const left = app.refusedOffers().filter(({ offer }) => !used.has(stepKey(offer.step)));
  return [
    ...wishes.map(({ why, date, count }) =>
      why === "busy"
        ? `${plural(count, "student")} have something else on ${formatDate(date)}, so no test moves there.`
        : `${plural(count, "student")} need the time to study for ${formatDate(date)}, so nothing due then moves earlier.`,
    ),
    ...objectionsIn(expectedSchool(app.school), steps, app.refusedOffers())
      .filter(({ isSolved }) => isSolved)
      .map(
        ({ offer, harms }) =>
          `${nameStep(offer.step, app)} would overload ${harms} of the students who wrote. The other moves take that problem away, so keep them together.`,
      ),
    ...left.map(
      ({ offer, harms }) =>
        `Left out: ${nameStep(offer.step, app)}, because it would overload ${harms} of the students who wrote.`,
    ),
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
      .map(
        ({ offer, harms }) =>
          `${nameStep(offer.step, app)} would overload ${harms} of the students who wrote, and with only these moves it still does.`,
      ),
  ].filter((text) => text !== false);
}

export function planPanel(/** @type {App} */ app) {
  const { month } = app.view;
  const plan = app.openedPlan();
  const { steps, chosen, swap, planDay, isTrade, laterOnly, withVotes, choices, counted } = plan;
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
  const votes = choices && [savedNotes(app, choices), votesChoice(app, choices)];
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
    return [title, holidays, later, !isSame && votes, h("p", {}, nothingHelps(plan))];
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
    !planDay && !isTrade && underTwoTests(app.school, after, scope),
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
    steps.length > 1 && h("p", { class: "soft" }, "Untick any that won't suit the teacher."),
    trades.length > 0 && [
      !isTrade && h("h3", {}, "Trade dates"),
      swap && h("p", { class: "soft" }, `${describeAlone(swap.alone)}. Trading does.`),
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
