// Draws the side panel. It shows one thing at a time, chosen by app.view,
// and is hidden when nothing is open.

import { daysBetween, formatDate, monthOf, monthRows, schoolDaysBetween } from "../dates.js";
import { expectedSchool, requestedDays } from "../asks.js";
import { crunchReport, groupWork, yearGroupOf } from "../load.js";
import { applyStep, findSwap, rankDates, rateStep, suggestDates, tryDates } from "../suggest.js";
import { classNames } from "./calendar.js";
import { asksPanel } from "./asks.js";
import { describeChange, describeEffect, h, heading, plural, whoIsAffected } from "./dom.js";

const SUGGESTIONS = 3;

// "3 school days earlier, so less time to prepare". Moving earlier has a cost that crunch days don't show.
function describeShift(from, to, closedDays) {
  const count = schoolDaysBetween(from, to, closedDays);
  const days = count > 0 ? plural(count, "school day") : plural(Math.abs(daysBetween(from, to)), "day"); // leaving a no-school day
  return to < from ? `${days} earlier, so less time to prepare` : `${days} later`;
}

function dateButtons(options, onPick) {
  return h("ol", { class: "options" }, options.map((option) => h("li", {},
    h("button", { class: "option", id: `pick-${option.date}`, onclick: () => onPick(option.date) },
      h("strong", {}, formatDate(option.date)), h("span", {}, option.text), h("small", {}, whoIsAffected(option)), option.shift && h("small", {}, option.shift)))));
}

// "Ratios test, Math 7A, 7B"
function nameOf(move, school) {
  const items = school.work.filter((item) => move.ids.includes(item.id));
  return `${items[0].title}, ${classNames(items)}`;
}

function describeAlone(alone) {
  const best = Math.min(...alone);
  return best === 0 ? "Within a week, neither helps on its own" : `Moved alone within a week, neither does better than ${describeChange(best)}`;
}

function swapButton({ step, change, alone }, school, onPick) {
  const [mine, other] = step;
  return h("button", { class: "option", id: "pick-swap", onclick: onPick },
    h("strong", {}, `Trade dates with ${nameOf(other, school)}`),
    h("span", {}, `${formatDate(mine.from)} and ${formatDate(mine.to)}`),
    h("span", {}, describeChange(change)), h("small", {}, describeAlone(alone)));
}

// The ids of all the work that moves together with this piece.
function groupOf(item, school) {
  const sameDay = school.work.filter((other) => other.date === item.date);
  return groupWork(sameDay, school.courses).find((items) => items.some((other) => other.id === item.id)).map((other) => other.id);
}

function studentPanel(app, report) {
  const days = (report.daysByStudent.get(app.view.student) ?? []).filter(({ date }) => monthOf(date) === app.view.month);
  return [
    heading(`Student ${app.view.student}`, app),
    h("p", {}, days.length ? `${plural(days.length, "crunch day")} this month.` : "No crunch days this month."),
    days.map((day) => h("section", { class: "reason" },
      h("h3", {}, `${formatDate(day.date)}: ${day.load} points`),
      h("ul", {}, day.work.map((item) => h("li", {},
        h("button", { class: "link", id: `open-${day.date}-${item.id}`, onclick: () => app.selectWork(groupOf(item, app.school)) }, `${item.course}, ${item.title}`),
        item.date === day.date ? "" : " (day before)"))))),
  ];
}

// Rows the loader had to leave out, so they can be added by hand.
function skippedPanel(app) {
  return [
    heading("Rows left out", app),
    h("p", { class: "soft" }, "These are not counted. Add one by hand, or fix them in your spreadsheet and load it again."),
    h("ul", { class: "plain-list" }, (app.school.skipped ?? []).map((text) => h("li", {}, text))),
    h("div", { class: "actions" }, h("button", { id: "add-by-hand", class: "main", onclick: () => app.startDraft() }, "Add one by hand")),
  ];
}

function dayPanel(app, report) {
  const { day } = app.view;
  const students = report.studentsByDay.get(day) ?? [];
  const closed = app.school.closedDays.includes(day);
  const wanted = requestedDays(app.school).find((entry) => entry.date === day)?.count ?? 0;
  const stranded = closed ? groupWork(app.school.work.filter((item) => item.date === day), app.school.courses) : [];
  return [
    heading(formatDate(day, { weekday: "long", month: "long", day: "numeric" }), app),
    h("p", {}, students.length
      ? `${plural(students.length, "student")} overloaded${app.school.settings.countDayBefore ? ", counting work due this day and the day before" : ""}.`
      : "Nobody is overloaded on this day."),
    wanted > 0 && h("p", { class: "good-news" }, `${plural(wanted, "student")} asked for a lighter day.`),
    students.length > 0 && h("div", { class: "actions" }, h("button", { id: "lighten-day", class: "main", onclick: () => app.lightenDay(day) }, "Make this day lighter")),
    stranded.length > 0 && h("section", { class: "reason" }, h("h3", {}, "No school, so these need a new date"),
      h("ul", {}, stranded.map((items) => h("li", {},
        h("button", { class: "link", id: `open-${items[0].id}`, onclick: () => app.selectWork(items.map((item) => item.id)) }, `${items[0].title}, ${classNames(items)}`))))),
    h("div", { class: "codes" }, students.map((student) => h("button", { id: `code-${student}`, onclick: () => app.selectStudent(student) }, student))),
    h("div", { class: "actions" },
      !closed && h("button", { id: "try-here", class: students.length ? "" : "main", onclick: () => app.startDraft(day) }, "Try a new test here"),
      h("button", { id: "toggle-closed", onclick: () => app.toggleClosed(day) }, closed ? "Mark as a school day" : "Mark as no school")),
  ];
}

const typeOptions = (chosen) => ["quiz", "project", "test"].map((type) => h("option", { value: type, selected: type === chosen }, type));

// The calendar shows a number on every day, so if one that isn't suggested looks better, say why.
function furtherNote(app, items, options) {
  const from = items[0].date;
  const visible = monthRows(app.view.month).flat().filter((date) => app.dateProblem(date) === null);
  const [best] = tryDates(app.school, items, visible).sort((a, b) => a.change - b.change);
  if (!best || best.change >= (options[0]?.change ?? 0)) return null;
  const days = plural(schoolDaysBetween(from, best.date, app.school.closedDays), "school day");
  const { maxEarlier } = app.school.settings;
  return `${formatDate(best.date)} would clear more (${describeChange(best.change)}), but it is ${days} ${best.date < from ? `earlier. Your school's limit is ${maxEarlier}` : "later. Suggestions stay within a week"}.`;
}

function workPanel(app) {
  const { school } = app;
  const group = school.work.filter((item) => app.view.workIds.includes(item.id));
  const items = app.selectedWork();
  const [first] = items;
  const ids = items.map((item) => item.id);
  const students = new Set(items.flatMap((item) => school.courses[item.course])).size;
  const options = items.some((item) => item.fixed) ? [] : suggestDates(school, items, app.today)
    .map((option) => ({ ...option, text: describeEffect(option), shift: describeShift(first.date, option.date, school.closedDays) }));
  const isFixed = items.some((item) => item.fixed);
  const note = isFixed || app.view.scope || first.date < app.today ? null : furtherNote(app, items, options);
  const swap = isFixed || app.view.scope ? null : findSwap(school, { month: monthOf(first.date), today: app.today, ids });
  const dateInput = h("input", { type: "date", id: "move-date", value: first.date });
  return [
    heading(first.title, app),
    h("p", { class: "soft" }, `${classNames(items)}. ${formatDate(first.date)}. ${plural(students, "student")}.`),
    group.length > 1 && h("label", { class: "field" }, "Move",
      h("select", { id: "class-scope", onchange: (event) => app.setScope(event.target.value) },
        h("option", { value: "" }, "All classes together"),
        group.map((item) => h("option", { value: item.id, selected: item.id === app.view.scope }, `Only ${item.course}`)))),
    swap && [h("h3", {}, "Better as a swap"), swapButton(swap, school, () => app.makeSwap(swap.step))],
    isFixed
      ? h("p", {}, "This date is fixed, so CrunchCast won't suggest moving it.")
      : options.length
        ? [h("h3", {}, swap ? "Or move it alone" : "Better dates within a week"), dateButtons(options, (date) => app.move(ids, date))]
        : h("p", {}, first.date < app.today ? "This has already happened, so there is nothing to move." : "No date within a week is better, looking only at months with work loaded."),
    note && h("p", { class: "soft small" }, note),
    h("details", { class: "more", open: document.querySelector("#more-options")?.parentElement.open && document.activeElement?.id === "toggle-fixed" }, h("summary", { id: "more-options" }, "More options"),
      !isFixed && h("form", { class: "inline", onsubmit: (event) => { event.preventDefault(); app.move(ids, dateInput.value); } },
        h("label", { class: "field" }, "Another date", dateInput), h("button", { id: "move-button" }, "Move")),
      h("form", { class: "edit", onsubmit: (event) => { event.preventDefault(); const { title, type } = event.target.elements; app.editWork(ids, { title: title.value.trim() || first.title, type: type.value }); } },
        h("label", { class: "field" }, "Title", h("input", { id: "edit-title", name: "title", value: first.title, required: true })),
        h("div", { class: "inline" },
          h("label", { class: "field" }, "Type", h("select", { id: "edit-type", name: "type" }, typeOptions(first.type))),
          h("button", { id: "save-edit" }, "Save"))),
      h("div", { class: "actions" },
        h("button", { id: "toggle-fixed", onclick: () => app.toggleFixed(ids) }, isFixed ? "Let this date move" : "Fix this date"),
        h("button", { id: "delete-work", onclick: () => app.deleteWork(ids) }, "Delete"))),
  ];
}

// The form is built once and then left alone, so typing is never interrupted.
function draftPanel(app) {
  const { draft } = app.view;
  const set = (name) => (event) => app.updateDraft({ [name]: event.target.value });
  return [
    heading("Try a new test", app),
    h("form", { id: "draft-form", onsubmit: (event) => { event.preventDefault(); app.addDraft(); } },
      h("label", { class: "field" }, "Title", h("input", { id: "draft-title", value: draft.title, oninput: (event) => app.nameDraft(event.target.value), required: true })),
      h("label", { class: "field" }, "Class", h("select", { id: "draft-course", onchange: (event) => { app.updateDraft({ courses: [event.target.value] }); drawAlsoFor(app); } },
        Object.keys(app.school.courses).sort().map((course) => h("option", { value: course, selected: draft.courses[0] === course }, course)))),
      h("div", { id: "draft-also" }),
      h("label", { class: "field" }, "Type", h("select", { id: "draft-type", onchange: set("type") },
        typeOptions(draft.type))),
      h("label", { class: "field" }, "Date", h("input", { type: "date", id: "draft-date", value: draft.date, onchange: set("date"), required: true })),
      h("div", { id: "draft-result", "aria-live": "polite" }),
      h("button", { class: "main", id: "add-draft" }, "Add to calendar")),
  ];
}

// Classes in the same subject often sit the same test, so offer to add them.
function drawAlsoFor(app) {
  const [first] = app.view.draft.courses;
  const others = Object.keys(app.school.courses).sort().filter((course) => course !== first && yearGroupOf(course) === yearGroupOf(first));
  const toggle = (course) => (event) => app.updateDraft({ courses: event.target.checked
    ? [...app.view.draft.courses, course] : app.view.draft.courses.filter((other) => other !== course) });
  document.querySelector("#draft-also").replaceChildren(...others.map((course) =>
    h("label", { class: "tick" }, h("input", { type: "checkbox", onchange: toggle(course) }), `Also for ${course}`)));
}

export function drawDraftResult(app) {
  const { draft } = app.view;
  const target = document.querySelector("#draft-result");
  const problem = app.dateProblem(draft.date);
  document.querySelector("#draft-date").value = draft.date;
  document.querySelector("#add-draft").disabled = Boolean(problem);
  if (problem) return target.replaceChildren(h("p", { class: "bad-news" }, problem));

  const items = app.draftWork();
  const [chosen] = tryDates(app.school, items, [draft.date]);
  const better = rankDates(app.school, items, app.today)
    .filter((option) => option.change < chosen.change || (option.change === chosen.change && option.piled < chosen.piled))
    .slice(0, SUGGESTIONS)
    .map((option) => ({ ...option, text: option.change === 0 ? "adds no crunch days" : `adds ${plural(option.change, "crunch day")}` }));
  target.replaceChildren(
    h("p", { class: chosen.hurt || chosen.piled ? "bad-news" : "good-news" }, chosen.hurt
      ? `${formatDate(draft.date)} puts ${plural(chosen.hurt, "student")} into a new crunch.`
      : `${formatDate(draft.date)} causes no new crunch.`),
    ...(chosen.piled ? [h("p", {}, `${plural(chosen.piled, "student")} ${items.length > 1 ? "in these classes" : "in this class"} would already be overloaded that day, and would get even more.`)] : []),
    ...(app.school.closedDays.length === 0 ? [h("p", { class: "soft" }, "No holidays are marked, so check this is a school day.")] : []),
    ...(better.length ? [h("h3", {}, "Better dates within a week"), dateButtons(better, (date) => app.updateDraft({ date }))] : []),
  );
}

function planPanel(app, report) {
  const { steps, chosen, swap, planDay } = app.view.plan;
  const title = planDay ? `A lighter ${formatDate(planDay)}` : "Best moves";
  const laterOnly = !planDay && h("label", { class: "tick" }, h("input", { type: "checkbox", id: "later-only", checked: app.view.plan.laterOnly,
    onchange: (event) => app.showPlan(event.target.checked) }), "Only move tests later");
  if (steps.length === 0) return [heading(title, app), laterOnly, h("p", {}, app.view.plan.counted ? "Nothing more would help, on top of the moves you already asked about." : planDay ? "No move or swap would make this day lighter." : "No move or swap would help this month.")];

  // Make the ticked steps one at a time, to show what each one adds.
  const start = expectedSchool(app.school);
  let school = start;
  const effects = new Map();
  for (const step of steps.filter((other) => chosen.has(other))) {
    effects.set(step, rateStep(school, step));
    school = applyStep(school, step);
  }
  const after = crunchReport(school);
  const count = (result) => [...result.studentsByDay].filter(([date]) => (planDay ? date === planDay : monthOf(date) === app.view.month))
    .reduce((sum, [, students]) => sum + students.length, 0);
  const line = (step, index) => {
    const effect = effects.get(step);
    return h("li", {}, h("label", {},
      h("input", { type: "checkbox", id: `move-${index}`, checked: chosen.has(step), onchange: () => app.togglePlanned(step) }),
      h("span", {}, step.map((move) => [
        h("strong", {}, nameOf(move, app.school)),
        h("small", {}, `${formatDate(move.from)} to ${formatDate(move.to)}, ${describeShift(move.from, move.to, app.school.closedDays)}`)]).flat(),
      effect && h("small", {}, `${describeEffect(effect)}. ${whoIsAffected(effect)}`))));
  };
  const numbered = steps.map((step, index) => [step, index]);
  const lines = (size) => numbered.filter(([step]) => (step.length > 1) === (size > 1)).map(([step, index]) => line(step, index));
  const [swaps, singles] = [lines(2), lines(1)];
  const picked = steps.filter((step) => chosen.has(step)).flat().length;
  return [
    heading(title, app),
    h("p", { class: "soft" }, "Untick any that won't suit the teacher. After these, look again for more."),
    laterOnly,
    app.school.closedDays.length === 0 && h("p", { class: "bad-news" }, "No holidays are marked yet. Select a day on the calendar to mark it as no school."),
    h("p", { class: "before-after" }, h("strong", {}, String(count(report))), planDay ? " students overloaded now, " : " crunch days now, ", h("strong", {}, String(count(after))), " after"),
    app.view.plan.counted && h("p", { class: "soft" }, "This is on top of the moves you already asked about, as if those teachers say yes."),
    swaps.length > 0 && [h("h3", {}, "Trade dates"), swap && h("p", { class: "soft" }, `${describeAlone(swap.alone)}. Trading does.`), h("ul", { class: "moves" }, swaps)],
    singles.length > 0 && [swaps.length > 0 && h("h3", {}, "Then move"), h("ul", { class: "moves" }, singles)],
    h("div", { class: "actions" },
      h("button", { class: "main", id: "ask-teachers", disabled: picked === 0, onclick: () => app.askTeachers() }, "Ask the teachers"),
      h("button", { id: "apply-plan", disabled: picked === 0, onclick: () => app.applyPlan() }, picked === 1 ? "Make this move" : `Make these ${picked} moves`)),
  ];
}

export function drawPanel(app, report) {
  const { view } = app;
  const panel = document.querySelector("#panel");
  const isOpen = Boolean(view.draft || view.plan || view.workIds || view.day || view.student || view.asks || view.skipped);
  panel.hidden = !isOpen;
  document.querySelector("#calendar-page > main").classList.toggle("with-panel", isOpen);
  if (!isOpen) return panel.replaceChildren();
  if (view.draft) {
    if (!document.querySelector("#draft-form")) {
      panel.replaceChildren(...draftPanel(app).flat());
      drawAlsoFor(app);
    }
    return drawDraftResult(app);
  }
  const content = view.asks ? asksPanel(app)
    : view.skipped ? skippedPanel(app)
    : view.plan ? planPanel(app, report)
    : view.workIds ? workPanel(app)
    : view.day ? dayPanel(app, report)
    : studentPanel(app, report);
  return panel.replaceChildren(...content.flat(3).filter(Boolean));
}
