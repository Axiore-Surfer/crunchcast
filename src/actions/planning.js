// What a person can do with a plan: make one, tick its moves, and carry it out.

import { askedIds, expectedSchool } from "../asks.js";
import { monthOf } from "../dates.js";
import { JOBS } from "../jobs.js";
import { stepKey } from "../plan.js";
import { countVotes } from "../requests.js";
import { applyStep, stepProblem } from "../suggest.js";
import { plural } from "../words.js";

/** @typedef {import("../types.js").Step} Step */

const BIG_SCHOOL = 250; // planning for this many students takes a while

/**
 * @param {any} app what createApp returns
 * @param {import("../app.js").Page} page
 */
export function planningActions(app, page) {
  return {
    // Student votes steer the plan unless "withVotes" is off. The panel says what following them costs.
    showPlan({ laterOnly = false, withVotes = true } = {}) {
      const expected = expectedSchool(app.school);
      const school = laterOnly ? { ...expected, settings: { ...expected.settings, maxEarlier: 0 } } : expected;
      const options = { month: app.view.month, today: app.today, skip: askedIds(app.school), withVotes };
      return app.compute("planMonth", [school, options], (/** @type {any} */ plan) =>
        app.openPlan({ ...plan, laterOnly, withVotes }),
      );
    },
    // Changes that more students objected to than picked.
    refusedOffers: () => countVotes(app.school, app.today).refused,
    // A plan for one day that is too full or that students asked about.
    lightenDay(/** @type {string} */ day) {
      const options = { today: app.today, skip: askedIds(app.school) };
      return app.compute("planDay", [expectedSchool(app.school), day, options], (/** @type {any} */ plan) => {
        app.view.month = monthOf(day);
        app.openPlan({ ...plan, planDay: day });
      });
    },
    // A change students voted for. "picks" is how many of them chose it.
    planOffer(/** @type {import("../types.js").Offer} */ { date, step }, /** @type {number} */ picks) {
      if (app.isAsked(step)) return page.tell("The teachers were already asked about one of these tests.");
      app.view.month = monthOf(date);
      return app.openPlan({ steps: [step], planDay: date, picks: new Map([[stepKey(step), picks]]) });
    },
    // One trade on its own, so both teachers can be asked about it.
    planTrade: (/** @type {{ step: Step }} */ swap) => app.openPlan({ steps: [swap.step], swap, isTrade: true }),
    // In a big school, trades are only looked for when somebody asks.
    lookForTrade(/** @type {string[]} */ ids) {
      const item = app.school.work.find((/** @type {{ id: string }} */ { id }) => ids.includes(id));
      const options = { month: monthOf(item.date), today: app.today, ids, skip: askedIds(app.school) };
      return app.compute("findSwap", [app.school, options], (/** @type {any} */ swap) =>
        swap ? app.planTrade(swap) : page.tell("No trade would help more than moving it alone."),
      );
    },
    // Was a teacher already asked about a test in this step, or did they agree to its date?
    isAsked(/** @type {Step} */ step) {
      const asked = new Set(askedIds(app.school));
      return step.some((move) => move.ids.some((id) => asked.has(id)));
    },

    // Works something out, and then uses it. A big school's sums run in the background. If the
    // calendar changed in the meantime the answer is for an old one, so it is dropped.
    async compute(/** @type {string} */ name, /** @type {[any, ...any]} */ options, /** @type {Function} */ use) {
      if (app.studentCount < BIG_SCHOOL) return use(JOBS[name](...options));
      const { school } = app;
      page.tell("Trying dates for the whole school.");
      const result = await page.runInBackground(name, options);
      return app.school === school ? use(result) : page.tell("The calendar changed, so try that again.");
    },

    // Every plan counts on a yes from the teachers who were asked.
    openPlan(/** @type {Partial<import("../types.js").Plan> & { steps: Step[] }} */ plan) {
      const expected = expectedSchool(app.school);
      app.open({
        plan: {
          swap: null,
          laterOnly: false,
          withVotes: true,
          votesCost: null,
          planDay: null,
          isTrade: false,
          picks: countVotes(expected, app.today).picks,
          chosen: new Set(plan.steps),
          counted: expected !== app.school,
          ...plan,
        },
      });
    },
    /** @returns {import("../types.js").Plan} */
    openedPlan() {
      if (!app.view.plan) throw new Error("No plan is open.");
      return app.view.plan;
    },
    togglePlanned(step) {
      const { chosen } = app.openedPlan();
      if (!chosen.delete(step)) chosen.add(step);
      page.draw(app);
    },
    // Only the first few steps, for someone who doesn't want to ask seven teachers.
    chooseFirst(count) {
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
