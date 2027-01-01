// What the page is showing, and everything a person can do. The pieces that draw the
// page get this object, read from it, and call its actions when something is clicked.

import { addAnswer, addAsks, askedIds, askSteps, expectedSchool, keepDate, makeAsks, readLink, removeStep } from "./asks.js";
import { formatDate, isRealDate, isWeekend, monthOf, schoolDays, today } from "./dates.js";
import { allStudents, crunchReport, groupWork } from "./load.js";
import { applyStep, findSwap, moveWork, planMoves } from "./suggest.js";
import { classNames, clearPreview } from "./ui/calendar.js";
import { describeChange, plural } from "./ui/dom.js";
import { copyText, tell } from "./ui/messages.js";
import { draw, drawSmoothly, previewFor, previewSelected } from "./ui/page.js";

export const SAMPLE_TODAY = "2027-01-29"; // the sample is set in February 2027, so it must never be in the past
const NOTHING_OPEN = { workIds: null, scope: null, day: null, student: null, draft: null, plan: null, asks: null };
const todayFor = (school) => (school?.isSample ? SAMPLE_TODAY : today());

// The first month that still has work ahead, or the last one if it is all over.
function firstBusyMonth(school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= todayFor(school)) ?? dates.at(-1) ?? todayFor(school));
}

export function createApp(store) {
  const app = {
    get school() { return store.school; },
    get today() { return todayFor(app.school); },
    get canUndo() { return store.canUndo; },
    view: { page: "calendar", month: null, ...NOTHING_OPEN },
    opener: null, // id of the button that opened the panel

    // ---- Opening things ----
    openSchool(school) {
      app.view = { ...NOTHING_OPEN, page: "calendar", month: firstBusyMonth(school) };
      store.change(school);
    },
    showBusyMonth: () => { app.view.month = firstBusyMonth(app.school); },
    forgetOpen: () => { app.view = { ...app.view, ...NOTHING_OPEN }; },
    showMonth(month) {
      app.view = { ...app.view, month, plan: null };
      drawSmoothly(app);
    },


    // Opening the panel moves the keyboard to it. Closing it goes back to where you were.
    open(what) {
      const panel = document.querySelector("#panel");
      if (panel.hidden) app.opener = document.activeElement?.id;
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
    // Up to five single moves, then the best swap among the tests that are left. Tests a
    // teacher was already asked about are left out, and their answers are taken as yes.
    showPlan(laterOnly = false) {
      const { month } = app.view;
      const expected = expectedSchool(app.school);
      const asked = askedIds(app.school);
      const moves = planMoves(expected, { month, today: app.today, laterOnly, skip: asked });
      const planned = applyStep(expected, moves);
      // One half of a swap always moves earlier.
      const swap = laterOnly ? null : findSwap(planned, { month, today: app.today, skip: [...asked, ...moves.flatMap((move) => move.ids)] });
      const steps = [...moves.map((move) => [move]), ...(swap ? [swap.step] : [])];
      app.open({ plan: { steps, swap, laterOnly, chosen: new Set(steps), counted: askSteps(app.school).length > 0 && expected !== app.school } });
    },
    togglePlanned(step) {
      const { chosen } = app.view.plan;
      if (!chosen.delete(step)) chosen.add(step);
      draw(app);
    },
    pickedSteps() {
      const { steps, chosen } = app.view.plan;
      return steps.filter((step) => chosen.has(step));
    },
    applyPlan() {
      const picked = app.pickedSteps();
      app.forgetOpen();
      app.changeAndTell(picked.reduce(applyStep, app.school), `Made ${plural(picked.flat().length, "move")}`);
    },
    makeSwap(step) {
      app.forgetOpen();
      app.changeAndTell(applyStep(app.school, step), "Dates traded");
    },

    // ---- Asking teachers ----
    askTeachers() {
      const describe = (move) => {
        const items = app.school.work.filter((item) => move.ids.includes(item.id));
        return { title: items[0].title, classes: classNames(items) };
      };
      store.change(addAsks(app.school, makeAsks(app.school, app.pickedSteps(), app.today, describe)));
      app.showAsks();
    },
    showAsks: () => app.open({ asks: { qr: null } }),
    showQr(id) {
      app.view.asks = { qr: id };
      draw(app);
    },
    copy: copyText,
    receive(text) {
      const answer = readLink(text);
      if (answer?.type !== "answer") return tell("That isn't an answer from CrunchCast. Paste the whole message.");
      const next = addAnswer(app.school, answer);
      if (!next) return tell("That answer belongs to a different school or browser. Open it where the ask was made.");
      store.change(next);
      app.showAsks();
      return tell("Answer added.");
    },
    // Carries out a step, on the days the teachers agreed to.
    acceptStep(number, step) {
      const problem = step.map((move) => app.dateProblem(move.to)).find(Boolean);
      if (problem) return tell(problem);
      const { title } = app.school.work.find((item) => step[0].ids.includes(item.id));
      return app.changeAndTell(removeStep(applyStep(app.school, step), number),
        step.length > 1 ? "Dates traded" : `${title} moved to ${formatDate(step[0].to)}`);
    },
    planAround(ask) {
      store.change(keepDate(app.school, ask));
      app.showPlan();
    },
    removeAsk: (number) => store.change(removeStep(app.school, number)),

    // Why work can't go on this date, or null if it can.
    dateProblem(date) {
      if (!isRealDate(date)) return "Choose a date.";
      if (date < app.today) return "That date has already passed.";
      if (isWeekend(date)) return "That date is on a weekend.";
      if (app.school.closedDays.includes(date)) return "There is no school on that date.";
      return null;
    },
    move(ids, date) {
      const items = app.school.work.filter((item) => ids.includes(item.id));
      const problem = app.dateProblem(date);
      if (problem) return tell(problem);
      if (items.length === 0 || items.some((item) => item.fixed) || items[0].date === date) return clearPreview();
      app.view = { ...app.view, ...NOTHING_OPEN, month: monthOf(date) };
      return app.changeAndTell(moveWork(app.school, ids, date), `${items[0].title} moved to ${formatDate(date)}`);
    },

    startDrag(ids) { // wait a moment: changing the page during dragstart cancels the drag
      setTimeout(() => previewFor(app, app.school.work.filter((item) => ids.includes(item.id))));
    },
    endDrag() { clearPreview(); previewSelected(app); },
    drop: (ids, date) => app.move(ids, date),

    toggleFixed(ids) {
      const isFixed = app.school.work.some((item) => ids.includes(item.id) && item.fixed);
      store.change({ ...app.school, work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: !isFixed } : item)) });
    },
    deleteWork(ids) {
      const { title } = app.school.work.find((item) => ids.includes(item.id));
      app.forgetOpen();
      app.changeAndTell({ ...app.school, work: app.school.work.filter((item) => !ids.includes(item.id)) }, `${title} deleted`);
    },
    toggleClosed(day) {
      const { closedDays } = app.school;
      const closing = !closedDays.includes(day);
      store.change({ ...app.school, closedDays: closing ? [...closedDays, day] : closedDays.filter((other) => other !== day) });
      const stranded = groupWork(app.school.work.filter((item) => item.date === day), app.school.courses).length;
      if (closing && stranded) tell(`No school that day, so ${stranded === 1 ? "1 piece of work needs" : `${stranded} pieces of work need`} a new date.`);
    },

    startDraft(date) {
      const inMonth = schoolDays(app.view.month + "-01", app.view.month + "-31", app.school.closedDays);
      const firstDay = inMonth.find((day) => day >= app.today) ?? inMonth[0];
      app.open({ draft: { id: `n${Date.now()}`, title: "", courses: Object.keys(app.school.courses).sort().slice(0, 1), type: "test", date: date ?? firstDay, fixed: false } });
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
      return courses.map((course, index) => ({ ...draft, id: `${draft.id}-${index}`, title: draft.title.trim() || "Untitled", course }));
    },
    addDraft() {
      const { draft } = app.view;
      const added = app.draftWork();
      app.forgetOpen();
      app.changeAndTell({ ...app.school, work: [...app.school.work, ...added] }, `${added[0].title} added on ${formatDate(draft.date)}`);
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
    get studentCount() { return allStudents(app.school).length; },
  };
  return app;
}
