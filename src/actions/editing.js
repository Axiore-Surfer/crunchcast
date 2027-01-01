// Changing the calendar by hand: moving, adding, editing and deleting work.

import { formatDate, isRealDate, monthOf, schoolDays } from "../dates.js";
import { groupWork } from "../load.js";
import { dateProblem, moveWork } from "../suggest.js";

export function editingActions(app, store, page) {
  return {
    // Why work can't go on this date, or null if it can.
    dateProblem: (date) => dateProblem(app.school, date, app.today),
    move(ids, date) {
      const items = app.school.work.filter((item) => ids.includes(item.id));
      const problem = app.dateProblem(date);
      if (problem) return page.tell(problem);
      if (items.length === 0 || items.some((item) => item.fixed) || items[0].date === date) return page.clearPreview();
      app.forgetOpen();
      app.view = { ...app.view, month: monthOf(date) };
      const moved = moveWork(app.school, ids, date);
      // Somebody chose a new date by hand, so the old agreement is over.
      const work = moved.work.map((item) => (ids.includes(item.id) ? { ...item, agreed: false } : item));
      return app.changeAndTell({ ...moved, work }, `${items[0].title} moved to ${formatDate(date)}`);
    },

    startDrag(ids) {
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
      page.tell("Saved.");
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
        page.tell(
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
      page.draw(app);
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
  };
}
