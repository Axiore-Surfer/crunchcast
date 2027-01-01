// What the page is showing, and everything a person can do. The pieces that draw the
// page get this object, read from it, and call its actions when something is clicked.

import {
  addAnswer,
  addAsks,
  agreedSteps,
  carryOut,
  askedIds,
  carryLinks,
  datesNow,
  expectedSchool,
  keepDate,
  makeAsks,
  removeStep,
} from "./asks.js";
import { formatDate, isRealDate, monthOf, schoolDays, today } from "./dates.js";
import { newId, readLinks } from "./links.js";
import { allStudents, classNames, crunchReport, groupWork } from "./load.js";
import { planDay, planMonth } from "./plan.js";
import { addOffers, addRequest, countVotes, makeOffers, picksFor, removeRequests, votesForStep } from "./requests.js";
import { SAMPLE_TODAY } from "./sample.js";
import { applyStep, dateProblem, moveWork, stepProblem } from "./suggest.js";
import { clearPreview } from "./ui/calendar.js";
import { $, describeChange, plural } from "./ui/dom.js";
import { copyText, tell } from "./ui/messages.js";
import { draw, drawSmoothly, previewFor, previewSelected } from "./ui/page.js";

const NOTHING_OPEN = {
  workIds: null,
  scope: null,
  day: null,
  student: null,
  draft: null,
  plan: null,
  asks: null,
  skipped: false,
};
const BIG_SCHOOL = 250; // planning for this many students takes about a second
const todayFor = (school) => (school?.isSample ? SAMPLE_TODAY : today());

// The first month that still has work ahead, or the last one if it is all over.
function firstBusyMonth(school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= todayFor(school)) ?? dates.at(-1) ?? todayFor(school));
}

export function createApp(store) {
  const app = {
    get school() {
      return store.school;
    },
    get today() {
      return todayFor(app.school);
    },
    get canUndo() {
      return store.canUndo;
    },
    /** @type {import("./types.js").View} */
    view: { page: "calendar", month: "", ...NOTHING_OPEN },
    opener: "", // id of the button that opened the panel

    // ---- Opening things ----
    openSchool(school) {
      app.view = { ...NOTHING_OPEN, page: "calendar", month: firstBusyMonth(school) };
      store.change(school);
    },
    // Loads a school in place of this one. If it is the same school again, corrected, links
    // that were already sent keep working. Returns how many asks had to be dropped.
    replaceSchool(next) {
      const { school, lost } = carryLinks(app.school, next);
      app.openSchool(school);
      return lost;
    },
    showBusyMonth: () => {
      app.view.month = firstBusyMonth(app.school);
    },
    forgetOpen: () => {
      app.view = { ...app.view, ...NOTHING_OPEN };
    },
    showMonth(month) {
      app.view = { ...app.view, month, plan: null };
      drawSmoothly(app);
    },
    showSkipped: () => app.open({ skipped: true }),

    // Opening the panel moves the keyboard to it. Closing it goes back to where you were.
    open(what) {
      const panel = $("#panel");
      if (panel.hidden) app.opener = document.activeElement?.id ?? "";
      app.view = { ...app.view, ...NOTHING_OPEN, ...what };
      drawSmoothly(app, () => {
        draw(app);
        if (panel.hidden) document.getElementById(app.opener)?.focus({ preventScroll: true });
        else panel.querySelector("h2").focus({ preventScroll: true });
      });
    },
    closePanel: () => app.open({}),
    selectDay: (day) => app.open({ day }),
    selectStudent: (student) => app.open({ page: "calendar", student }),
    showPage: (page) => app.open({ page }),
    selectWork: (workIds) => app.open({ workIds }),
    setScope: (id) => app.open({ workIds: app.view.workIds, scope: id || null }),
    // The work a move would affect: the whole group, or the one class picked in the panel.
    selectedWork() {
      const { workIds, scope } = app.view;
      return app.school.work.filter((item) => (scope ? item.id === scope : workIds?.includes(item.id)));
    },

    // ---- Planning a month ----
    // Tests a teacher was already asked about are left out, and the plan counts on a yes.
    showPlan(laterOnly = false) {
      app.openPlan({ laterOnly }, (school, skip) =>
        planMonth(school, { month: app.view.month, today: app.today, skip, ...countVotes(school, app.today) }),
      );
    },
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
        tell("Trying dates for the whole school.");
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      }
      return work();
    },
    drawPlan(
      { laterOnly = false, day = null, picks = countVotes(app.school, app.today).picks, isTrade = false },
      plan,
    ) {
      const expected = expectedSchool(app.school);
      const school = laterOnly ? { ...expected, settings: { ...expected.settings, maxEarlier: 0 } } : expected;
      const { steps, swap = null } = plan(school, askedIds(app.school));
      app.open({
        plan: {
          steps,
          swap,
          laterOnly,
          planDay: day,
          picks,
          isTrade,
          chosen: new Set(steps),
          counted: expected !== app.school,
        },
      });
    },
    /** @returns {import("./types.js").Plan} */
    get openedPlan() {
      if (!app.view.plan) throw new Error("No plan is open.");
      return app.view.plan;
    },
    togglePlanned(step) {
      const { chosen } = app.openedPlan;
      if (!chosen.delete(step)) chosen.add(step);
      draw(app);
    },
    // Only the first few steps, for someone who doesn't want to ask seven teachers.
    chooseFirst(count) {
      const plan = app.openedPlan;
      plan.chosen = new Set(plan.steps.slice(0, count));
      draw(app);
    },
    pickedSteps() {
      const { steps, chosen } = app.openedPlan;
      return steps.filter((step) => chosen.has(step));
    },
    applyPlan() {
      const picked = app.pickedSteps();
      const problem = picked.map((step) => stepProblem(app.school, step, app.today)).find(Boolean);
      if (problem) return tell(problem);
      app.forgetOpen();
      return app.changeAndTell(picked.reduce(applyStep, app.school), `Made ${plural(picked.flat().length, "move")}`);
    },

    // ---- Asking teachers ----
    askTeachers() {
      const describe = (move) => {
        const items = app.school.work.filter((item) => move.ids.includes(item.id));
        return { title: items[0].title, type: items[0].type, classes: classNames(items) };
      };
      const { laterOnly, picks } = app.openedPlan;
      const { settings } = app.school;
      const school = laterOnly ? { ...app.school, settings: { ...settings, maxEarlier: 0 } } : app.school; // so no earlier day is offered
      const asks = makeAsks(school, app.pickedSteps(), app.today, describe, (step) => picks.get(step) ?? 0);
      app.view = { ...app.view, ...NOTHING_OPEN, asks: { qr: null } };
      store.keep({ ...addAsks(app.school, asks), told: app.school.told ?? datesNow(app.school) });
    },
    showAsks: () => app.open({ asks: { qr: null } }),
    showQr(id) {
      app.view.asks = { qr: id };
      draw(app);
    },
    copy: copyText,
    // Takes one link, or many messages pasted together.
    receive(text) {
      const messages = readLinks(text).filter(({ type }) => type !== "ask");
      if (messages.length === 0)
        return tell("That isn't an answer or a request from CrunchCast. Paste the whole message.");
      let { school } = app;
      let added = 0;
      for (const message of messages) {
        const next = message.type === "request" ? addRequest(school, message) : addAnswer(school, message);
        if (next) added += 1;
        school = next ?? school;
      }
      const strange = messages.length - added;
      if (added === 0) return tell("That belongs to a different school or browser. Open it where the link was made.");
      app.view = { ...app.view, ...NOTHING_OPEN, page: "calendar", asks: { qr: null } };
      store.keep(school);
      const what =
        messages.length === 1
          ? messages[0].type === "request"
            ? "Request added."
            : "Answer added."
          : `${plural(added, "message")} added.`;
      return tell(strange ? `${what} ${strange} belonged to a different school or browser.` : what);
    },
    // Carries out a step, on the days the teachers agreed to.
    acceptStep(number, step) {
      const problem = stepProblem(app.school, step, app.today);
      if (problem) return tell(problem);
      const { title } = app.school.work.find((item) => step[0].ids.includes(item.id));
      return app.changeAndTell(
        carryOut(app.school, number, step),
        step.length > 1 ? "Dates traded" : `${title} moved to ${formatDate(step[0].to)}`,
      );
    },
    agreedSteps: () => agreedSteps(app.school, app.today),
    acceptAll() {
      const steps = app.agreedSteps();
      app.changeAndTell(
        steps.reduce((school, asks) => carryOut(school, asks[0].step, asks), app.school),
        `Made ${plural(steps.flat().length, "move")}`,
      );
    },
    planAround(ask) {
      store.change(keepDate(app.school, ask));
      app.showPlan();
    },
    removeAsk: (number) => store.change(removeStep(app.school, number)),

    removeRequests: (date) => store.keep(removeRequests(app.school, date)),

    // ---- Sharing the calendar with students ----
    // Gets the school ready to share, and returns the changes students can vote on. The id
    // lets CrunchCast tell this school's requests from another's.
    prepareShare() {
      const offers = makeOffers(app.school, { today: app.today, skip: askedIds(app.school) });
      store.keep({ ...addOffers(app.school, offers), shareId: app.school.shareId ?? newId() });
      return offers.map((offer) => ({ ...offer, picks: picksFor(app.school, offer) }));
    },
    // Everyone has heard about the dates as they are now.
    markTold: () => store.keep({ ...app.school, told: datesNow(app.school) }),

    // ---- Changing work ----
    // Why work can't go on this date, or null if it can.
    dateProblem: (date) => dateProblem(app.school, date, app.today),
    move(ids, date) {
      const items = app.school.work.filter((item) => ids.includes(item.id));
      const problem = app.dateProblem(date);
      if (problem) return tell(problem);
      if (items.length === 0 || items.some((item) => item.fixed) || items[0].date === date) return clearPreview();
      app.view = { ...app.view, ...NOTHING_OPEN, month: monthOf(date) };
      const moved = moveWork(app.school, ids, date);
      // Somebody chose a new date by hand, so the old agreement is over.
      const work = moved.work.map((item) => (ids.includes(item.id) ? { ...item, agreed: false } : item));
      return app.changeAndTell({ ...moved, work }, `${items[0].title} moved to ${formatDate(date)}`);
    },

    startDrag(ids) {
      // wait a moment: changing the page during dragstart cancels the drag
      setTimeout(() =>
        previewFor(
          app,
          app.school.work.filter((item) => ids.includes(item.id)),
        ),
      );
    },
    endDrag() {
      clearPreview();
      previewSelected(app);
    },
    drop: (ids, date) => app.move(ids, date),

    toggleFixed(ids) {
      const isFixed = app.school.work.some((item) => ids.includes(item.id) && item.fixed);
      store.change({
        ...app.school,
        work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: !isFixed } : item)),
      });
    },
    editWork(ids, change) {
      store.change({
        ...app.school,
        work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, ...change } : item)),
      });
      tell("Saved.");
    },
    deleteWork(ids) {
      const { title } = app.school.work.find((item) => ids.includes(item.id));
      app.forgetOpen();
      app.changeAndTell(
        { ...app.school, work: app.school.work.filter((item) => !ids.includes(item.id)) },
        `${title} deleted`,
      );
    },
    toggleClosed(day) {
      const { closedDays } = app.school;
      const closing = !closedDays.includes(day);
      store.change({
        ...app.school,
        closedDays: closing ? [...closedDays, day] : closedDays.filter((other) => other !== day),
      });
      const stranded = groupWork(
        app.school.work.filter((item) => item.date === day),
        app.school.courses,
      ).length;
      if (closing && stranded)
        tell(
          `No school that day, so ${stranded === 1 ? "1 piece of work needs" : `${stranded} pieces of work need`} a new date.`,
        );
    },

    startDraft(date) {
      const inMonth = schoolDays(app.view.month + "-01", app.view.month + "-31", app.school.closedDays);
      const firstDay = inMonth.find((day) => day >= app.today) ?? inMonth[0];
      app.open({
        draft: {
          id: `n${Date.now()}`,
          title: "",
          courses: Object.keys(app.school.courses).sort().slice(0, 1),
          type: "test",
          date: date ?? firstDay,
          fixed: false,
        },
      });
    },
    // Typing a title changes no numbers, so there is nothing to redraw.
    nameDraft(title) {
      app.view.draft.title = title;
    },
    updateDraft(change) {
      const draft = { ...app.view.draft, ...change };
      app.view = { ...app.view, draft, month: isRealDate(draft.date) ? monthOf(draft.date) : app.view.month };
      draw(app);
    },
    // The draft as work: one piece for each class that takes it.
    draftWork() {
      const { courses, ...draft } = app.view.draft;
      return courses.map((course, index) => ({
        ...draft,
        id: `${draft.id}-${index}`,
        title: draft.title.trim() || "Untitled",
        course,
      }));
    },
    addDraft() {
      const { draft } = app.view;
      const added = app.draftWork();
      app.forgetOpen();
      app.changeAndTell(
        { ...app.school, work: [...app.school.work, ...added] },
        `${added[0].title} added on ${formatDate(draft.date)}`,
      );
    },

    // ---- Saving changes ----
    changeSettings(settings) {
      app.forgetOpen();
      store.change({ ...app.school, settings });
    },
    changeAndTell(nextSchool, message) {
      const before = crunchReport(app.school).total;
      store.change(nextSchool);
      tell(`${message}: ${describeChange(crunchReport(nextSchool).total - before)}.`);
    },
    undo() {
      if (!store.canUndo) return;
      app.forgetOpen(); // what is open may not exist any more
      store.undo();
      tell("Undone.");
    },
    get studentCount() {
      return allStudents(app.school).length;
    },
  };
  return app;
}
