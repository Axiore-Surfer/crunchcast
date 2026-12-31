// Draws the side panel. It shows one thing at a time, chosen by app.view.

import { formatDate, monthOf } from "../dates.js";
import { allStudents, crunchReport } from "../load.js";
import { moveWork, rankDates, suggestDates, tryDates } from "../suggest.js";
import { describeChange, h, plural } from "./dom.js";

const SUGGESTIONS = 3;

function heading(text, app) {
  return h("div", { class: "panel-head" }, h("h2", {}, text),
    h("button", { id: "close-panel", onclick: () => app.showOverview() }, "Close"));
}

function whoIsAffected(option) {
  if (option.helped && option.hurt) return `Better for ${plural(option.helped, "student")}, worse for ${option.hurt}`;
  if (option.helped) return `Better for ${plural(option.helped, "student")}, worse for nobody`;
  if (option.hurt) return `Worse for ${plural(option.hurt, "student")}`;
  return "Nobody's crunch days change";
}

function dateButtons(options, onPick) {
  return h("ol", { class: "options" }, options.map((option) => h("li", {},
    h("button", { class: "option", id: `pick-${option.date}`, onclick: () => onPick(option.date) },
      h("strong", {}, formatDate(option.date)), h("span", {}, option.text), h("small", {}, whoIsAffected(option))))));
}

function overview(app, report) {
  const busiest = [...report.studentsByDay]
    .filter(([date]) => monthOf(date) === app.view.month)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5);
  const most = busiest[0]?.[1].length ?? 1;
  return [
    h("h2", {}, busiest.length ? "Busiest days" : "No crunch days this month"),
    h("ul", { class: "bars" }, busiest.map(([date, students]) => h("li", {},
      h("button", { id: `busy-${date}`, onclick: () => app.selectDay(date) },
        h("span", { class: "bar-label" }, formatDate(date)),
        h("span", { class: "bar" }, h("span", { style: `width:${(students.length / most) * 100}%` })),
        h("span", { class: "bar-value" }, String(students.length)))))),
    h("p", { class: "hint" }, "Select any work on the calendar to see better dates for it, or drag it to another day."),
    h("h2", {}, "One student's month"),
    studentPicker(app),
  ];
}

function studentPicker(app) {
  return h("label", { class: "field" }, "Student code",
    h("select", { id: "student-picker", onchange: (event) => app.selectStudent(event.target.value) },
      h("option", { value: "" }, "Choose a student"),
      allStudents(app.school).map((student) => h("option", { value: student, selected: student === app.view.student }, student))));
}

function studentPanel(app, report) {
  const days = (report.daysByStudent.get(app.view.student) ?? []).filter(({ date }) => monthOf(date) === app.view.month);
  return [
    heading(`Student ${app.view.student}`, app),
    studentPicker(app),
    h("p", {}, days.length ? `${plural(days.length, "crunch day")} this month.` : "No crunch days this month."),
    days.map((day) => h("section", { class: "reason" },
      h("h3", {}, `${formatDate(day.date)}: ${day.load} points`),
      h("ul", {}, day.work.map((item) => h("li", {}, `${item.course}, ${item.title}${item.date === day.date ? "" : " (day before)"}`))))),
  ];
}

function dayPanel(app, report) {
  const { day } = app.view;
  const students = report.studentsByDay.get(day) ?? [];
  const closed = app.school.closedDays.includes(day);
  return [
    heading(formatDate(day, { weekday: "long", month: "long", day: "numeric" }), app),
    h("p", {}, students.length
      ? `${plural(students.length, "student")} would have more than ${app.school.settings.limit} points due across this day and the day before.`
      : "No student is in a crunch on this day."),
    h("div", { class: "codes" }, students.map((student) => h("button", { id: `code-${student}`, onclick: () => app.selectStudent(student) }, student))),
    h("div", { class: "actions" },
      !closed && h("button", { id: "try-here", class: "main", onclick: () => app.startDraft(day) }, "Try a new test here"),
      h("button", { id: "toggle-closed", onclick: () => app.toggleClosed(day) }, closed ? "Mark as a school day" : "Mark as no school")),
  ];
}

function workPanel(app) {
  const { school } = app;
  const item = school.work.find((other) => other.id === app.view.workId);
  const options = suggestDates(school, item, app.today)
    .map((option) => ({ ...option, text: describeChange(option.change) }));
  const dateInput = h("input", { type: "date", id: "move-date", value: item.date });
  return [
    heading(item.title, app),
    h("p", {}, `${item.course}, ${item.type}, ${formatDate(item.date)}. ${plural(school.courses[item.course].length, "student")} in this class.`),
    item.fixed
      ? h("p", {}, "This date is fixed, so CrunchCast won't suggest moving it.")
      : options.length
        ? [h("h3", {}, "Better dates nearby"), dateButtons(options, (date) => app.move(item.id, date))]
        : h("p", { class: "good-news" }, "No date within a week is better for this class."),
    !item.fixed && h("form", { class: "inline", onsubmit: (event) => { event.preventDefault(); app.move(item.id, dateInput.value); } },
      h("label", { class: "field" }, "Another date", dateInput), h("button", { id: "move-button" }, "Move")),
    h("div", { class: "actions" },
      h("button", { id: "toggle-fixed", onclick: () => app.toggleFixed(item.id) }, item.fixed ? "Let this date move" : "Fix this date"),
      h("button", { id: "delete-work", onclick: () => app.deleteWork(item.id) }, "Delete")),
  ];
}

// The form is built once and then left alone, so typing is never interrupted.
function draftPanel(app) {
  const { draft } = app.view;
  const set = (name) => (event) => app.updateDraft({ [name]: event.target.value });
  return [
    heading("Try a new test", app),
    h("p", {}, "Check a date before you announce it. Nothing is added until you say so."),
    h("form", { id: "draft-form", onsubmit: (event) => { event.preventDefault(); app.addDraft(); } },
      h("label", { class: "field" }, "Title", h("input", { id: "draft-title", value: draft.title, oninput: set("title"), required: true })),
      h("label", { class: "field" }, "Class", h("select", { id: "draft-course", onchange: set("course") },
        Object.keys(app.school.courses).sort().map((course) => h("option", { value: course, selected: course === draft.course }, course)))),
      h("label", { class: "field" }, "Type", h("select", { id: "draft-type", onchange: set("type") },
        ["quiz", "project", "test"].map((type) => h("option", { value: type, selected: type === draft.type }, type)))),
      h("label", { class: "field" }, "Date", h("input", { type: "date", id: "draft-date", value: draft.date, onchange: set("date"), required: true })),
      h("div", { id: "draft-result", "aria-live": "polite" }),
      h("button", { class: "main", id: "add-draft" }, "Add to calendar")),
  ];
}

export function drawDraftResult(app) {
  const { draft } = app.view;
  const target = document.querySelector("#draft-result");
  const problem = app.dateProblem(draft.date);
  document.querySelector("#draft-date").value = draft.date;
  document.querySelector("#add-draft").disabled = Boolean(problem);
  if (problem) return target.replaceChildren(h("p", { class: "bad-news" }, problem));

  const [chosen] = tryDates(app.school, draft, [draft.date]);
  const better = rankDates(app.school, draft, app.today)
    .filter((option) => option.crunches < chosen.crunches)
    .slice(0, SUGGESTIONS)
    .map((option) => ({ ...option, text: option.change === 0 ? "adds no crunch days" : `adds ${plural(option.change, "crunch day")}` }));
  target.replaceChildren(
    h("p", { class: chosen.hurt ? "bad-news" : "good-news" }, chosen.hurt
      ? `${formatDate(draft.date)} puts ${plural(chosen.hurt, "student")} into a new crunch.`
      : `${formatDate(draft.date)} causes no new crunch.`),
    ...(better.length ? [h("h3", {}, "Better dates nearby"), dateButtons(better, (date) => app.updateDraft({ date }))] : []),
  );
}

function planPanel(app, report) {
  const { moves, chosen } = app.view.plan;
  if (moves.length === 0) return [heading("Best moves", app), h("p", {}, "No single move would help this month.")];

  const picked = moves.filter((move) => chosen.has(move.id));
  const after = crunchReport(picked.reduce((school, move) => moveWork(school, move.id, move.to), app.school));
  const inMonth = (result) => [...result.studentsByDay].filter(([date]) => monthOf(date) === app.view.month)
    .reduce((sum, [, students]) => sum + students.length, 0);
  return [
    heading("Best moves", app),
    h("p", { class: "before-after" }, h("strong", {}, String(inMonth(report))), " crunch days now, ", h("strong", {}, String(inMonth(after))), " after these moves."),
    h("ul", { class: "moves" }, moves.map((move) => {
      const item = app.school.work.find((other) => other.id === move.id);
      return h("li", {}, h("label", {},
        h("input", { type: "checkbox", id: `move-${move.id}`, checked: chosen.has(move.id), onchange: () => app.togglePlanned(move.id) }),
        h("span", {}, h("strong", {}, `${item.course}, ${item.title}`), h("small", {}, `${formatDate(move.from)} to ${formatDate(move.to)}`), h("small", {}, whoIsAffected(move)))));
    })),
    h("button", { class: "main", id: "apply-plan", disabled: picked.length === 0, onclick: () => app.applyPlan() },
      picked.length === 1 ? "Make this move" : `Make these ${picked.length} moves`),
    h("p", { class: "hint" }, "Untick any move that won't work for the teacher. The total updates as you go."),
  ];
}

export function drawPanel(app, report) {
  const { view } = app;
  const panel = document.querySelector("#panel");
  if (view.draft) {
    if (!document.querySelector("#draft-form")) panel.replaceChildren(...draftPanel(app).flat());
    return drawDraftResult(app);
  }
  const content = view.plan ? planPanel(app, report)
    : view.workId ? workPanel(app)
    : view.day ? dayPanel(app, report)
    : view.student ? studentPanel(app, report)
    : overview(app, report);
  return panel.replaceChildren(...content.flat(2).filter(Boolean));
}
