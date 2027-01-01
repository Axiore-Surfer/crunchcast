// What a person can do with a plan: make one, tick its moves, and carry it out.

import { askedIds, expectedSchool } from "../asks.js";
import { monthOf } from "../dates.js";
import { crunchReport } from "../load.js";
import { planDay, planMonth } from "../plan.js";
import { countVotes, votesForStep } from "../requests.js";
import { applyStep, stepProblem } from "../suggest.js";
import { plural } from "../ui/dom.js";

const BIG_SCHOOL = 250; // planning for this many students takes about a second
const NO_VOTES = { voted: [], picks: new Map(), unwanted: new Set() };

export function planningActions(app, page) {
  return {
    // Tests a teacher was already asked about are left out, and the plan counts on a yes.
    // Student votes steer it unless "withVotes" is off. The panel says what following them costs.
    showPlan({ laterOnly = false, withVotes = true } = {}) {
      return app.openPlan({ laterOnly, withVotes }, (school, skip) => {
        const { month } = app.view;
        const plan = (votes) => planMonth(school, { month, today: app.today, skip, ...votes });
        const left = ({ steps }) => crunchReport(steps.reduce(applyStep, school)).total;
        const votes = countVotes(school, app.today);
        if (votes.voted.length + votes.unwanted.size === 0) return plan(NO_VOTES);
        const [mine, other] = withVotes ? [plan(votes), plan(NO_VOTES)] : [plan(NO_VOTES), plan(votes)];
        return { ...mine, votesCost: (left(mine) - left(other)) * (withVotes ? 1 : -1) };
      });
    },
    // Changes that more students objected to than picked.
    refusedOffers: () => countVotes(app.school, app.today).refused,
    // The same, for one day that is too full or that students asked about.
    lightenDay(day) {
      app.view.month = monthOf(day);
      app.openPlan({ day }, (school, skip) => ({ steps: planDay(school, day, { today: app.today, skip }) }));
    },
    // A change students voted for. "picks" is how many of them chose it.
    planOffer({ date, step }, picks) {
      app.view.month = monthOf(date);
      app.drawPlan({ day: date, picks: new Map([[step, picks]]) }, () => ({ steps: [step] }));
    },
    // One trade on its own, so both teachers can be asked about it.
    planTrade(swap) {
      const votes = votesForStep(app.school, swap.step, app.today);
      const picks = new Map(votes > 0 ? [[swap.step, votes]] : []);
      app.drawPlan({ isTrade: true, picks }, () => ({ steps: [swap.step], swap }));
    },
    openPlan(options, plan) {
      return app.takeTime(() => app.drawPlan(options, plan));
    },
    // In a big school this takes a second, so a message shows first.
    async takeTime(work) {
      if (app.studentCount >= BIG_SCHOOL) {
        page.tell("Trying dates for the whole school.");
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      }
      return work();
    },
    drawPlan({ laterOnly = false, withVotes = true, day = null, picks = null, isTrade = false }, plan) {
      const expected = expectedSchool(app.school);
      const school = laterOnly ? { ...expected, settings: { ...expected.settings, maxEarlier: 0 } } : expected;
      const { steps, swap = null, votesCost = null } = plan(school, askedIds(app.school));
      app.open({
        plan: {
          steps,
          swap,
          laterOnly,
          withVotes,
          votesCost,
          planDay: day,
          picks: picks ?? (withVotes ? countVotes(school, app.today).picks : new Map()),
          isTrade,
          chosen: new Set(steps),
          counted: expected !== app.school,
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
