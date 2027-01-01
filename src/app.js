// What the page is showing, and everything a person can do. The pieces that draw the
// page get this object, read from it, and call its actions when something is clicked.

import { askingActions } from "./actions/asking.js";
import { editingActions } from "./actions/editing.js";
import { planningActions } from "./actions/planning.js";
import { carryLinks } from "./asks.js";
import { monthOf, today } from "./dates.js";
import { allStudents, crunchReport } from "./load.js";
import { SAMPLE_TODAY } from "./sample.js";
import { studentsOverWeek } from "./weeks.js";
import { describeChange, plural } from "./words.js";

/** What the actions need from the page. main.js gives the real one, and the tests give one that
 * only writes down what it was told, so every action can be tested without a browser.
 * @typedef {{ draw: Function, drawSmoothly: Function, showPanel: Function, previewFor: Function,
 *   previewSelected: Function, clearPreview: () => void, tell: (message: string) => void,
 *   copyText: (text: string) => void, runInBackground: (name: string, options: any[]) => Promise<any> }} Page */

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
const todayFor = (school) => (school?.isSample ? SAMPLE_TODAY : today());

// The first month that still has work ahead, or the last one if it is all over.
function firstBusyMonth(school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= todayFor(school)) ?? dates.at(-1) ?? todayFor(school));
}

/**
 * @param {any} store from store.js
 * @param {Page} page
 */
export function createApp(store, page) {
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
      page.drawSmoothly(app);
    },
    showSkipped: () => app.open({ skipped: true }),

    open(what) {
      app.view = { ...app.view, ...NOTHING_OPEN, ...what };
      page.showPanel(app);
    },
    closePanel: () => app.open({}),
    selectDay: (day) => app.open({ day }),
    selectStudent: (student) => app.open({ page: "calendar", student }),
    showPage: (name) => app.open({ page: name }),
    selectWork: (workIds) => app.open({ workIds }),
    setScope: (id) => app.open({ workIds: app.view.workIds, scope: id || null }),
    // The work a move would affect: the whole group, or the one class picked in the panel.
    selectedWork() {
      const { workIds, scope } = app.view;
      return app.school.work.filter((item) => (scope ? item.id === scope : workIds?.includes(item.id)));
    },

    // ---- Saving changes ----
    changeSettings(settings) {
      app.forgetOpen();
      store.change({ ...app.school, settings });
    },
    changeAndTell(nextSchool, message) {
      const old = app.school;
      const before = crunchReport(old).total;
      store.change(nextSchool);
      const added = studentsOverWeek(nextSchool, app.view.month) - studentsOverWeek(old, app.view.month);
      const weeks = added > 0 ? ` ${plural(added, "more student")} over the weekly limit.` : "";
      page.tell(`${message}: ${describeChange(crunchReport(nextSchool).total - before)}.${weeks}`);
    },
    undo() {
      if (!store.canUndo) return;
      app.forgetOpen(); // what is open may not exist any more
      store.undo();
      page.tell("Undone.");
    },
    get studentCount() {
      return allStudents(app.school).length;
    },
  };
  return Object.assign(
    app,
    planningActions(app, page),
    askingActions(app, store, page),
    editingActions(app, store, page),
  );
}
