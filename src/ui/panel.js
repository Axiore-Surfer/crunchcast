// Draws the side panel. It shows one thing at a time, chosen by app.view,
// and is hidden when nothing is open.

import { daysBetween, formatDate, monthOf, schoolDays } from "../dates.js";
import { expectedSchool } from "../asks.js";
import { crunchReport, groupWork, subjectOf } from "../load.js";
import { applyStep, findSwap, rankDates, rateStep, suggestDates, tryDates } from "../suggest.js";
import { classNames } from "./calendar.js";
import { asksPanel } from "./asks.js";
import { describeChange, describeEffect, h, heading, plural, whoIsAffected } from "./dom.js";

const SUGGESTIONS = 3;

// "3 school days earlier, so less time to prepare". Moving earlier has a cost that crunch days don't show.
function describeShift(from, to, closedDays) {
  const [first, last] = [from, to].sort();
  const count = schoolDays(first, last, closedDays).filter((day) => day !== first).length;
  const days = count > 0 ? plural(count, "school day") : plural(daysBetween(first, last), "day"); // leaving a no-school day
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
  return best === 0 ? "Neither helps on its own" : `On its own, neither does better than ${describeChange(best)}`;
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

function dayPanel(app, report) {
  const { day } = app.view;
  const students = report.studentsByDay.get(day) ?? [];
  const closed = app.school.closedDays.includes(day);
  const stranded = closed ? groupWork(app.school.work.filter((item) => item.date === day), app.school.courses) : [];
  return [
    heading(formatDate(day, { weekday: "long", month: "long", day: "numeric" }), app),
    h("p", {}, students.length
      ? `${plural(students.length, "student")} overloaded${app.school.settings.countDayBefore ? ", counting work due this day and the day before" : ""}.`
      : "Nobody is overloaded on this day."),
    stranded.length > 0 && h("section", { class: "reason" }, h("h3", {}, "No school, so these need a new date"),
      h("ul", {}, stranded.map((items) => h("li", {},
        h("button", { class: "link", id: `open-${items[0].id}`, onclick: () => app.selectWork(items.map((item) => item.id)) }, `${items[0].title}, ${classNames(items)}`))))),
    h("div", { class: "codes" }, students.map((student) => h("button", { id: `code-${student}`, onclick: () => app.selectStudent(student) }, student))),
    h("div", { class: "actions" },
      !closed && h("button", { id: "try-here", class: "main", onclick: () => app.startDraft(day) }, "Try a new test here"),
      h("button", { id: "toggle-closed", onclick: () => app.toggleClosed(day) }, closed ? "Mark as a school day" : "Mark as no school")),
  ];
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
  const swap = isFixed || app.view.scope ? null : findSwap(school, { month: monthOf(first.date), today: app.today, ids });
  const dateInput = h("input", { type: "date", id: "move-date", value: first.date });
  return [
    heading(first.title, app),
    h("p", { class: "soft" }, `${classNames(items)}. ${formatDate(first.date)}. ${plural(students, "student")}.`),
    group.length > 1 && h("label", { class: "field" }, "Move",
      h("select", { id: "class-scope", onchange: (event) => app.setScope(event.target.value) },
        h("option", { value: "" }, "All classes together"),
        group.map((item) => h("option", { value: item.id, selected: item.id === app.view.scope }, `Only ${item.course}`)))),
    isFixed
      ? h("p", {}, "This date is fixed, so CrunchCast won't suggest moving it.")
      : options.length
        ? [h("h3", {}, "Better dates within a week"), dateButtons(options, (date) => app.move(ids, date))]
        : h("p", {}, first.date < app.today ? "This has already happened, so there is nothing to move." : "No date within a week is better, looking only at months with work loaded."),
    swap && [h("h3", {}, "Better as a swap"), swapButton(swap, school, () => app.makeSwap(swap.step))],
    h("details", { class: "more", open: document.querySelector("#more-options")?.parentElement.open && document.activeElement?.id === "toggle-fixed" }, h("summary", { id: "more-options" }, "More options"),
      !isFixed && h("form", { class: "inline", onsubmit: (event) => { event.preventDefault(); app.move(ids, dateInput.value); } },
        h("label", { class: "field" }, "Another date", dateInput), h("button", { id: "move-button" }, "Move")),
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
        ["quiz", "project", "test"].map((type) => h("option", { value: type, selected: type === draft.type }, type)))),
      h("label", { class: "field" }, "Date", h("input", { type: "date", id: "draft-date", value: draft.date, onchange: set("date"), required: true })),
      h("div", { id: "draft-result", "aria-live": "polite" }),
      h("button", { class: "main", id: "add-draft" }, "Add to calendar")),
  ];
}

// Classes in the same subject often sit the same test, so offer to add them.
function drawAlsoFor(app) {
  const [first] = app.view.draft.courses;
  const others = Object.keys(app.school.courses).sort().filter((course) => course !== first && subjectOf(course) === subjectOf(first));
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
  const { steps, chosen, swap } = app.view.plan;
  const laterOnly = h("label", { class: "tick" }, h("input", { type: "checkbox", id: "later-only", checked: app.view.plan.laterOnly,
    onchange: (event) => app.showPlan(event.target.checked) }), "Only move tests later");
  if (steps.length === 0) return [heading("Best moves", app), laterOnly, h("p", {}, app.view.plan.counted ? "Nothing more would help, on top of the moves you already asked about." : "No move or swap would help this month.")];

  // Make the ticked steps one at a time, to show what each one adds.
  const start = expectedSchool(app.school);
  let school = start;
  const effects = new Map();
  for (const step of steps.filter((other) => chosen.has(other))) {
    effects.set(step, rateStep(school, step));
    school = applyStep(school, step);
  }
  const after = crunchReport(school);
  const inMonth = (result) => [...result.studentsByDay].filter(([date]) => monthOf(date) === app.view.month)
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
  const singles = steps.filter((step) => step.length === 1);
  const count = steps.filter((step) => chosen.has(step)).flat().length;
  return [
    heading("Best moves", app),
    h("p", { class: "soft" }, "Untick any that won't suit the teacher. After these, look again for more."),
    laterOnly,
    app.school.closedDays.length === 0 && h("p", { class: "bad-news" }, "No holidays are marked yet. Select a day on the calendar to mark it as no school."),
    h("p", { class: "before-after" }, h("strong", {}, String(inMonth(report))), " crunch days now, ", h("strong", {}, String(inMonth(after))), " after"),
    app.view.plan.counted && h("p", { class: "soft" }, "This is on top of the moves you already asked about, as if those teachers say yes."),
    singles.length > 0 && h("ul", { class: "moves" }, singles.map(line)),
    swap && [h("h3", {}, "Swap these two"), h("p", { class: "soft" }, `${describeAlone(swap.alone)}, but trading dates helps.`),
      h("ul", { class: "moves" }, line(swap.step, singles.length))],
    h("div", { class: "actions" },
      h("button", { class: "main", id: "ask-teachers", disabled: count === 0, onclick: () => app.askTeachers() }, "Ask the teachers"),
      h("button", { id: "apply-plan", disabled: count === 0, onclick: () => app.applyPlan() }, count === 1 ? "Make this move" : `Make these ${count} moves`)),
  ];
}

export function drawPanel(app, report) {
  const { view } = app;
  const panel = document.querySelector("#panel");
  const isOpen = Boolean(view.draft || view.plan || view.workIds || view.day || view.student || view.asks);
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
    : view.plan ? planPanel(app, report)
    : view.workIds ? workPanel(app)
    : view.day ? dayPanel(app, report)
    : studentPanel(app, report);
  return panel.replaceChildren(...content.flat(3).filter(Boolean));
}
