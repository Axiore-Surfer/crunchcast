// Changing the calendar by hand: moving, adding, editing and deleting work.

import { moveWork } from "../effects.js";
import { dateProblem, dayProblem } from "../suggest.js";
import { formatDate, isRealDate, monthOf, schoolDays } from "../dates.js";
import { holidayOn } from "../holidays.js";
import { groupWork } from "../load.js";

import { votesAbout } from "../votes.js";
import { capital, whyAgainst } from "../words.js";

/** @typedef {import("../app.js").Page} Page */
/** @typedef {import("../app.js").Store} Store */

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Work} Work */

/**
 * @param {App} app
 * @param {Store} store
 * @param {Page} page
 * @returns {import("../types.js").EditingActions}
 */
export function editingActions(app, store, page) {
  return {
    // Why work can't go on this date, or null if it can.
    dateProblem: (/** @type {string} */ date) => dateProblem(app.school, date, app.today),
    move(/** @type {string[]} */ ids, /** @type {string} */ date) {
      const items = app.school.work.filter((item) => ids.includes(item.id));
      const problem = app.dateProblem(date);
      if (problem) return page.tell(problem);
      if (items.length === 0 || items.some((item) => item.fixed) || items[0].date === date) return page.clearPreview();
      // A person may know better, so this moves it anyway, and says what is wrong with the date.
      const step = [{ ids, from: items[0].date, to: date }];
      const vote = votesAbout(app.school, step, app.today);
      const warning = [
        dayProblem(app.school, step),
        vote?.busy && `${capital(whyAgainst({ harms: 0, busy: vote.busy }))}.`,
      ]
        .filter(Boolean)
        .join(" ");
      app.forgetOpen();
      app.view = { ...app.view, month: monthOf(date) };
      const moved = moveWork(app.school, ids, date);
      // Somebody chose a new date by hand, so the old agreement is over.
      const work = moved.work.map((item) => (ids.includes(item.id) ? { ...item, agreed: false, kept: false } : item));
      return app.changeAndTell({ ...moved, work }, `${items[0].title} moved to ${formatDate(date)}`, warning);
    },

    sayLocked: () => page.tell("This date is locked. Select the test to unlock it."),
    startDrag(/** @type {string[]} */ ids) {
      // wait a moment: changing the page during dragstart cancels the drag
      setTimeout(() =>
        page.previewFor(
          app,
          app.school.work.filter((item) => ids.includes(item.id)),
        ),
      );
    },
    endDrag() {
      page.clearPreview();
      page.previewSelected(app);
    },
    drop: (/** @type {string[]} */ ids, /** @type {string} */ date) => app.move(ids, date),

    toggleFixed(/** @type {string[]} */ ids) {
      const isFixed = app.school.work.some((item) => ids.includes(item.id) && item.fixed);
      store.change({
        ...app.school,
        work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: !isFixed, kept: false } : item)),
      });
    },
    editWork(/** @type {string[]} */ ids, /** @type {Partial<Work>} */ change) {
      store.change({
        ...app.school,
        work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, ...change } : item)),
      });
      page.tell("Saved.");
    },
    deleteWork(/** @type {string[]} */ ids) {
      const title = app.school.work.find((item) => ids.includes(item.id))?.title;
      app.forgetOpen();
      app.changeAndTell(
        {
          ...app.school,
          work: app.school.work.filter((item) => !ids.includes(item.id)),
        },
        `${title} deleted`,
      );
    },
    toggleClosed: (/** @type {string} */ day) => app.confirmDay(day, app.school.closedDays.includes(day)),
    // Is there school on this day? A holiday is only used for tests once somebody said so.
    confirmDay(/** @type {string} */ day, /** @type {boolean} */ isOpen) {
      const without = (/** @type {string[]} */ days) => days.filter((other) => other !== day);
      const { closedDays, openDays = [] } = app.school;
      store.change({
        ...app.school,
        closedDays: [...without(closedDays), ...(isOpen ? [] : [day])],
        openDays: [...without(openDays), ...(isOpen && holidayOn(day) ? [day] : [])],
      });
      const stranded = groupWork(
        app.school.work.filter((item) => item.date === day),
        app.school.courses,
      ).length;
      if (!isOpen && stranded)
        page.tell(
          `No school that day, so ${stranded === 1 ? "1 piece of work needs" : `${stranded} pieces of work need`} a new date.`,
        );
    },

    startDraft(/** @type {string | undefined} */ date) {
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
    openedDraft() {
      if (!app.view.draft) throw new Error("No test is being added.");
      return app.view.draft;
    },
    // Typing a title changes no numbers, so there is nothing to redraw.
    nameDraft(/** @type {string} */ title) {
      app.openedDraft().title = title;
    },
    updateDraft(/** @type {Partial<import("../types.js").Draft>} */ change) {
      const draft = { ...app.openedDraft(), ...change };
      app.view = { ...app.view, draft, month: isRealDate(draft.date) ? monthOf(draft.date) : app.view.month };
      page.draw(app);
    },
    // The draft as work: one piece for each class that takes it.
    draftWork() {
      const { courses, ...draft } = app.openedDraft();
      return courses.map((course, index) => ({
        ...draft,
        id: `${draft.id}-${index}`,
        title: draft.title.trim() || "Untitled",
        course,
      }));
    },
    addDraft() {
      const draft = app.openedDraft();
      const added = app.draftWork();
      app.forgetOpen();
      app.changeAndTell(
        { ...app.school, work: [...app.school.work, ...added] },
        `${added[0].title} added on ${formatDate(draft.date)}`,
      );
    },
  };
}
