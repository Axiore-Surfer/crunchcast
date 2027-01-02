// What the page is showing, and everything a person can do. The pieces that draw the
// page get this object, read from it, and call its actions when something is clicked.

import { askingActions } from "./actions/asking.js";
import { editingActions } from "./actions/editing.js";
import { planningActions } from "./actions/planning.js";
import { carryLinks } from "./kept-links.js";
import { monthOf, today } from "./dates.js";
import { allStudents, crunchReport } from "./load.js";
import { SAMPLE_TODAY } from "./sample.js";
import { studentsOverWeek } from "./weeks.js";
import { describeChange, plural } from "./words.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./types.js").Settings} Settings */
/** @typedef {import("./types.js").Work} Work */

/** What the actions need from the page. main.js gives the real one, and the tests give one that
 * only writes down what it was told, so every action can be tested without a browser.
 * @typedef {{ draw: (app: App) => void, drawSmoothly: (app: App) => void, showPanel: (app: App) => void,
 *   previewFor: (app: App, items: Work[]) => void, previewSelected: (app: App) => void, clearPreview: () => void, tell: (message: string) => void,
 *   copyText: (text: string) => void, fetchText: (url: string) => Promise<string>, tellWhile: <Result>(message: string, work: Promise<Result>) => Promise<Result>,
 *   runInBackground: typeof import("./ui/background.js").runInBackground }} Page */

/** @typedef {import("./types.js").App} App */
/** @typedef {import("./types.js").View} View */
/** @typedef {ReturnType<typeof import("./store.js").createStore>} Store */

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
const todayFor = (/** @type {School} */ school) => (school?.isSample ? SAMPLE_TODAY : today());

// The first month that still has work ahead, or the last one if it is all over.
function firstBusyMonth(/** @type {School} */ school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= todayFor(school)) ?? dates.at(-1) ?? todayFor(school));
}

/**
 * @param {Store} store
 * @param {Page} page
 * @returns {App}
 */
export function createApp(store, page) {
  const base = {
    get school() {
      return store.school;
    },
    get today() {
      return todayFor(app.school);
    },
    get canUndo() {
      return store.canUndo;
    },
    /** @type {View} */
    view: { page: "calendar", month: "", ...NOTHING_OPEN },
    inbox: { checked: "", problem: "" }, // the last time the sheet of replies was read
    opener: "", // id of the button that opened the panel

    // ---- Opening things ----
    openSchool(/** @type {School} */ school) {
      app.view = { ...NOTHING_OPEN, page: "calendar", month: firstBusyMonth(school) };
      store.change(school);
    },
    // Loads a school in place of this one. If it is the same school again, corrected, links
    // that were already sent keep working. Returns how many asks had to be dropped.
    replaceSchool(/** @type {School} */ next) {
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
    showMonth(/** @type {string} */ month) {
      app.view = { ...app.view, month, plan: null };
      page.drawSmoothly(app);
    },
    showSkipped: () => app.open({ skipped: true }),

    open(/** @type {Partial<View>} */ what) {
      app.view = { ...app.view, ...NOTHING_OPEN, ...what };
      page.showPanel(app);
    },
    closePanel: () => app.open({}),
    selectDay: (/** @type {string} */ day) => app.open({ day }),
    selectStudent: (/** @type {string} */ student) => app.open({ page: "calendar", student }),
    showPage: (/** @type {string} */ name) => app.open({ page: name }),
    selectWork: (/** @type {string[]} */ workIds) => app.open({ workIds }),
    setScope: (/** @type {string} */ id) => app.open({ workIds: app.view.workIds, scope: id || null }),
    // The work a move would affect: the whole group, or the one class picked in the panel.
    selectedWork() {
      const { workIds, scope } = app.view;
      return app.school.work.filter((/** @type {Work} */ item) =>
        scope ? item.id === scope : workIds?.includes(item.id),
      );
    },

    // ---- Saving changes ----
    changeSettings(/** @type {Settings} */ settings, rotation = app.school.rotation) {
      app.forgetOpen();
      store.change({ ...app.school, settings, rotation });
    },
    changeAndTell(/** @type {School} */ nextSchool, /** @type {string} */ message, warning = "") {
      const old = app.school;
      const before = crunchReport(old).total;
      store.change(nextSchool);
      const added = studentsOverWeek(nextSchool, app.view.month) - studentsOverWeek(old, app.view.month);
      const weeks = added > 0 ? ` ${plural(added, "more student")} over the weekly limit.` : "";
      page.tell(
        `${message}: ${describeChange(crunchReport(nextSchool).total - before)}.${weeks}${warning && ` ${warning}`}`,
      );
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
  // The same object, known by its full type. The line that returns it checks that nothing is missing.
  const app = /** @type {App} */ (/** @type {unknown} */ (base));
  return Object.assign(
    base,
    planningActions(app, page),
    askingActions(app, store, page),
    editingActions(app, store, page),
  );
}
