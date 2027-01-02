// What a person can do with a plan: make one, tick its moves, and carry it out.

import { applyStep, stepKey } from "../effects.js";
import { followPlan } from "../plan.js";
import { stepProblem } from "../suggest.js";
import { askedIds, expectedSchool } from "../answers.js";
import { monthOf } from "../dates.js";
import { countVotes } from "../votes.js";
import { plural } from "../words.js";

/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Swap} Swap */
/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Offer} Offer */
/** @typedef {import("../app.js").Page} Page */
/** @typedef {import("../types.js").Plan} Plan */

/** @typedef {import("../types.js").Step} Step */

// The steps up to the last one that takes an overloaded day away. What comes after only makes days
// lighter, so a planner can add it, but isn't told to bother those teachers.
/**
 * @param {School} school
 * @param {Step[]} steps
 */
function stepsWorthAsking(school, steps) {
  const { effects } = followPlan(school, steps);
  const isWorth = (/** @type {Step} */ step) =>
    (effects.get(step)?.change ?? 0) < 0 || step.some(({ from }) => school.closedDays.includes(from));
  const last = steps.findLastIndex(isWorth);
  return last === -1 ? steps : steps.slice(0, last + 1);
}

/**
 * @param {App} app
 * @param {Page} page
 * @returns {import("../types.js").PlanningActions}
 */
export function planningActions(app, page) {
  let latest = 0; // the number of the last job somebody asked for
  return {
    // Student votes steer the plan unless "withVotes" is off. The panel compares both.
    showPlan({ laterOnly = false, withVotes = true } = {}) {
      const expected = expectedSchool(app.school);
      const school = laterOnly ? { ...expected, settings: { ...expected.settings, maxEarlier: 0 } } : expected;
      const options = { month: app.view.month, today: app.today, skip: askedIds(app.school), withVotes };
      return app.compute("planMonth", school, options, (plan) => app.openPlan({ ...plan, laterOnly, withVotes }));
    },
    // Both plans were made together, so this only switches to the other one.
    followVotes(/** @type {boolean} */ withVotes) {
      const { choices, laterOnly, tradeSaves } = app.openedPlan();
      if (!choices) return;
      const { plan } = withVotes ? choices.following : choices.ignoring;
      app.openPlan({ ...plan, choices, laterOnly, tradeSaves, withVotes });
    },
    // Changes that more students objected to than picked.
    refusedOffers: () => countVotes(app.school, app.today).refused,
    // A plan for one day that is too full or that students asked about.
    lightenDay(/** @type {string} */ day) {
      const options = { day, today: app.today, skip: askedIds(app.school) };
      return app.compute("planDay", expectedSchool(app.school), options, (plan) => {
        app.view.month = monthOf(day);
        app.openPlan({ ...plan, planDay: day });
      });
    },
    // A change students voted for. "picks" is how many of them chose it.
    planOffer(/** @type {Offer} */ { date, step }, /** @type {number} */ picks) {
      if (app.isAsked(step)) return page.tell("The teachers were already asked about one of these tests.");
      app.view.month = monthOf(date);
      return app.openPlan({ steps: [step], planDay: date, picks: new Map([[stepKey(step), picks]]) });
    },
    planSteps: (/** @type {import("../types.js").Step[]} */ steps) => app.openPlan({ steps }),
    // One trade on its own, so both teachers can be asked about it.
    planTrade: (/** @type {Swap} */ swap) => app.openPlan({ steps: [swap.step], swap, isTrade: true }),
    // In a big school, trades are only looked for when somebody asks.
    lookForTrade(/** @type {string[]} */ ids) {
      const item = app.school.work.find((/** @type {{ id: string }} */ { id }) => ids.includes(id));
      const options = {
        month: item ? monthOf(item.date) : app.view.month,
        today: app.today,
        ids,
        skip: askedIds(app.school),
      };
      return app.compute("findSwap", app.school, options, (swap) =>
        swap ? app.planTrade(swap) : page.tell("No trade would help more than moving it alone."),
      );
    },
    // Was a teacher already asked about a test in this step, or did they agree to its date?
    isAsked(/** @type {Step} */ step) {
      const asked = new Set(askedIds(app.school));
      return step.some((move) => move.ids.some((id) => asked.has(id)));
    },

    // Works something out in the background, and then uses it. The answer is dropped if somebody
    // asked for something else, opened something or changed the calendar in the meantime, so it
    // never replaces what they are doing now.
    /**
     * @template {import("../jobs.js").JobName} Name
     * @template Result
     * @param {Name} name
     * @param {School} school often the one that counts on every teacher saying yes
     * @param {import("../jobs.js").JobOptions<Name>} options
     * @param {(result: import("../jobs.js").JobResult<Name>) => Result} use
     */
    async compute(name, school, options, use) {
      const started = { school: app.school, view: app.view, number: (latest += 1) };
      let result;
      try {
        result = await page.tellWhile("Trying dates…", page.runInBackground(name, school, options));
      } catch (error) {
        if (started.number !== latest) return undefined; // a newer job took its place
        console.error(error);
        return page.tell("That didn't work. Please try again.");
      }
      if (started.number !== latest || started.view !== app.view) return undefined;
      return app.school === started.school ? use(result) : page.tell("The calendar changed, so try that again.");
    },

    // Every plan counts on a yes from the teachers who were asked.
    openPlan(/** @type {Partial<Plan> & { steps: Step[] }} */ plan) {
      const expected = expectedSchool(app.school);
      app.open({
        plan: {
          swap: null,
          laterOnly: false,
          withVotes: true,
          choices: null,
          planDay: null,
          isTrade: false,
          picks: countVotes(expected, app.today).picks,
          chosen: new Set(plan.planDay || plan.isTrade ? plan.steps : stepsWorthAsking(expected, plan.steps)),
          counted: expected !== app.school,
          ...plan,
        },
      });
    },
    /** @returns {Plan} */
    openedPlan() {
      if (!app.view.plan) throw new Error("No plan is open.");
      return app.view.plan;
    },
    togglePlanned(/** @type {Step} */ step) {
      const { chosen } = app.openedPlan();
      if (!chosen.delete(step)) chosen.add(step);
      page.draw(app);
    },
    // Only the first few steps, for someone who doesn't want to ask seven teachers.
    chooseFirst(/** @type {number} */ count) {
      const plan = app.openedPlan();
      plan.chosen = new Set(plan.steps.slice(0, count));
      page.draw(app);
    },
    pickedSteps() {
      const { steps, chosen } = app.openedPlan();
      return steps.filter((step) => chosen.has(step));
    },
    applyPlan() {
      const picked = app.pickedSteps();
      const problem = picked.map((step) => stepProblem(app.school, step, app.today)).find(Boolean);
      if (problem) return page.tell(problem);
      app.forgetOpen();
      return app.changeAndTell(picked.reduce(applyStep, app.school), `Made ${plural(picked.flat().length, "move")}`);
    },
  };
}
