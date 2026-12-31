// Connects everything: loads the school, reacts to clicks, and redraws the page.

import { addMonths, formatDate, isRealDate, isWeekend, monthOf, schoolDays, monthRows, today } from "./dates.js";
import { allStudents, crunchReport, DEFAULT_SETTINGS, groupWork } from "./load.js";
import { parseTable } from "./csv.js";
import { CLASS_LIST_FIELDS, exportWork, guessLayout, importClassLists, importWork, WORK_FIELDS } from "./importer.js";
import { createStore, KEY } from "./store.js";
import { moveWork, planMoves, suggestDates, tryDates } from "./suggest.js";
import { clearPreview, drawCalendar, showPreview } from "./ui/calendar.js";
import { describeChange, h, plural } from "./ui/dom.js";
import { openLoader, setUpLoader } from "./ui/loader.js";
import { drawPanel } from "./ui/panel.js";
import { drawStudents, setUpStudents } from "./ui/students.js";

const $ = (selector) => document.querySelector(selector);
const SAMPLE_TODAY = "2027-01-29"; // the sample is set in February 2027, so it must never be in the past
const todayFor = (school) => (school?.isSample ? SAMPLE_TODAY : today());
const NOTHING_OPEN = { workIds: null, scope: null, day: null, student: null, draft: null, plan: null };

const store = createStore(() => draw());
let opener; // id of the button that opened the panel

// Everything the calendar and panel need: the data, what is open, and the actions.
const app = {
  get school() { return store.school; },
  get today() { return todayFor(app.school); },
  view: { page: "calendar", month: null, ...NOTHING_OPEN },

  // Opening the panel moves the keyboard to it. Closing it goes back to where you were.
  open(what) {
    if ($("#panel").hidden) opener = document.activeElement?.id;
    app.view = { ...app.view, ...NOTHING_OPEN, ...what };
    draw();
    if ($("#panel").hidden) document.getElementById(opener)?.focus({ preventScroll: true });
    else $("#panel h2").focus({ preventScroll: true });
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
  showPlan(laterOnly = false) {
    const moves = planMoves(app.school, { month: app.view.month, today: app.today, laterOnly });
    app.open({ plan: { moves, laterOnly, chosen: new Set(moves) } });
  },
  togglePlanned(move) {
    const { chosen } = app.view.plan;
    if (!chosen.delete(move)) chosen.add(move);
    draw();
  },
  applyPlan() {
    const { moves, chosen } = app.view.plan;
    const picked = moves.filter((move) => chosen.has(move));
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell(picked.reduce((school, move) => moveWork(school, move.ids, move.to), app.school), `Made ${plural(picked.length, "move")}`);
  },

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
    return changeAndTell(moveWork(app.school, ids, date), `${items[0].title} moved to ${formatDate(date)}`);
  },

  startDrag(ids) { // wait a moment: changing the page during dragstart cancels the drag
    setTimeout(() => previewFor(app.school.work.filter((item) => ids.includes(item.id))));
  },
  endDrag() { clearPreview(); previewSelected(); },
  drop: (ids, date) => app.move(ids, date),

  toggleFixed(ids) {
    const isFixed = app.school.work.some((item) => ids.includes(item.id) && item.fixed);
    store.change({ ...app.school, work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: !isFixed } : item)) });
  },
  deleteWork(ids) {
    const { title } = app.school.work.find((item) => ids.includes(item.id));
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell({ ...app.school, work: app.school.work.filter((item) => !ids.includes(item.id)) }, `${title} deleted`);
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
    draw();
  },
  // The draft as work: one piece for each class that takes it.
  draftWork() {
    const { courses, ...draft } = app.view.draft;
    return courses.map((course, index) => ({ ...draft, id: `${draft.id}-${index}`, title: draft.title.trim() || "Untitled", course }));
  },
  addDraft() {
    const { draft } = app.view;
    const added = app.draftWork();
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell({ ...app.school, work: [...app.school.work, ...added] }, `${added[0].title} added on ${formatDate(draft.date)}`);
  },
};

// ---- Drawing ----

function previewFor(items) {
  const visible = monthRows(app.view.month).flat().filter((date) => app.dateProblem(date) === null);
  const suggested = suggestDates(app.school, items, app.today).map((option) => option.date);
  showPreview(tryDates(app.school, items, visible), app.view.draft ? null : items[0].date, suggested);
}

function previewSelected() {
  const selected = app.view.draft ? app.draftWork() : app.selectedWork();
  if (selected.length > 0 && isRealDate(selected[0].date) && !selected.some((item) => item.fixed)) previewFor(selected);
}

function drawHeadline(report) {
  const inMonth = [...report.studentsByDay].filter(([date]) => monthOf(date) === app.view.month);
  const students = new Set(inMonth.flatMap(([, list]) => list)).size;
  const worst = inMonth.filter(([date]) => !app.school.closedDays.includes(date)).sort((a, b) => b[1].length - a[1].length)[0];
  const month = formatDate(app.view.month + "-01", { month: "long" });
  $("#headline").textContent = students
    ? `${students} of ${report.schoolSize} students are overloaded in ${month}`
    : `Nobody is overloaded in ${month}`;
  const hasWork = app.school.work.some((item) => monthOf(item.date) === app.view.month);
  const hardest = worst ? `${formatDate(worst[0])} is the hardest day, with ${plural(worst[1].length, "student")} overloaded. ` : "";
  if (!hasWork) $("#headline").textContent = `No work is loaded for ${month}`;
  $("#subline").textContent = !hasWork ? "Use the arrows to find a month with tests." : students ? `${hardest}Drag or select any test to try another date.` : "Every student's load stays within the limit.";
  const { skippedRows } = app.school;
  if (skippedRows) $("#subline").textContent += ` ${plural(skippedRows, "row")} could not be read when loading, so ${skippedRows === 1 ? "it is" : "they are"} not counted.`;
  $("#month").textContent = formatDate(app.view.month + "-01", { month: "long", year: "numeric" });
  $("#find-moves").hidden = students === 0;
}

function draw() {
  clearPreview();
  const { school, view } = app;
  // Undo can remove the thing that was open.
  if (view.workIds && app.selectedWork().length === 0) app.view = { ...view, ...NOTHING_OPEN };

  const focusedId = document.activeElement?.id;
  const report = { ...crunchReport(school), schoolSize: allStudents(school).length };
  drawHeadline(report);
  drawCalendar(app, report);
  drawPanel(app, report);
  previewSelected();
  drawRule();
  for (const page of ["calendar", "students"]) {
    const isOpen = app.view.page === page;
    $(`#${page}-page`).hidden = !isOpen;
    $(`#tab-${page}`).setAttribute("aria-current", isOpen ? "page" : "false");
  }
  if (app.view.page === "students") drawStudents(app);
  $("#undo").hidden = !store.canUndo;
  // Redrawing replaces buttons, so put the keyboard back: on the same button, or on
  // whatever opened the panel, or on the month.
  if (focusedId && document.activeElement?.id !== focusedId) {
    const target = [focusedId, opener, "find-moves", "previous"].map((id) => document.getElementById(id)).find((element) => element?.offsetParent);
    target?.focus({ preventScroll: true });
  }
}

function drawRule() {
  const { limit, points, countDayBefore } = app.school.settings;
  const span = countDayBefore ? "across that day and the day before" : "that day";
  $("#rule").textContent = `${app.school.isSample ? "This is a sample school set in February 2027, and all students are made up. " : ""}The number on a day is how many students have more than ${limit} points due ${span}. Quiz ${points.quiz}, project ${points.project}, test ${points.test}.`;
}

// ---- Messages ----

let toastTimer;
function tell(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 5000);
}

function changeAndTell(nextSchool, message) {
  const before = crunchReport(app.school).total;
  store.change(nextSchool);
  tell(`${message}: ${describeChange(crunchReport(nextSchool).total - before)}.`);
}

function undo() {
  if (!store.canUndo) return;
  app.view = { ...app.view, ...NOTHING_OPEN }; // what is open may not exist any more
  store.undo();
  tell("Undone.");
}

// ---- Loading schools ----

function firstBusyMonth(school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= todayFor(school)) ?? dates.at(-1) ?? todayFor(school));
}

function openSchool(school) {
  app.view = { ...NOTHING_OPEN, page: "calendar", month: firstBusyMonth(school) };
  store.change(school);
}

async function readSample() {
  const [lists, work] = await Promise.all(["class-lists", "work"].map(async (name) => {
    const response = await fetch(`data/sample/${name}.csv`);
    if (!response.ok) throw new Error(`Could not load the sample ${name}.`);
    return parseTable(await response.text());
  }));
  const { courses } = importClassLists(lists, guessLayout(lists, CLASS_LIST_FIELDS));
  return { courses, work: importWork(work, guessLayout(work, WORK_FIELDS), courses, { now: SAMPLE_TODAY }).work, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS, isSample: true };
}

function useLoaded(loaded) {
  openSchool({ ...loaded, settings: app.school.settings });
  const skipped = loaded.skippedRows ? ` ${plural(loaded.skippedRows, "row")} skipped.` : "";
  tell(`Loaded ${plural(allStudents(app.school).length, "student")} and ${plural(loaded.work.length, "deadline")}.${skipped}`);
}

function download() {
  const link = h("a", { href: URL.createObjectURL(new Blob([exportWork(app.school.work)], { type: "text/csv" })), download: "crunchcast-work.csv" });
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---- Settings ----

function openSettings() {
  const { limit, points, countDayBefore } = app.school.settings;
  $("#limit").value = limit;
  $("#count-day-before").checked = countDayBefore;
  for (const type of Object.keys(points)) $(`#points-${type}`).value = points[type];
  $("#settings-dialog").showModal();
}

function saveSettings() {
  const number = (id) => Number($(id).value);
  app.view = { ...app.view, ...NOTHING_OPEN };
  store.change({ ...app.school, settings: {
    limit: number("#limit"),
    countDayBefore: $("#count-day-before").checked,
    points: { quiz: number("#points-quiz"), project: number("#points-project"), test: number("#points-test") },
  } });
}

// ---- Start ----

function showMonth(change) {
  app.view = { ...app.view, month: addMonths(app.view.month, change) , plan: null };
  draw();
}

async function useSample() {
  openSchool(await readSample());
}

$("#previous").onclick = () => showMonth(-1);
$("#next").onclick = () => showMonth(1);
$("#undo").onclick = undo;
$("#tab-calendar").onclick = () => app.showPage("calendar");
$("#tab-students").onclick = () => app.showPage("students");
setUpStudents(app);
setUpLoader({ onLoad: useLoaded, onSample: useSample });
$("#menu").onclick = (event) => { if (event.target.closest("button")) $("#menu").open = false; };
document.addEventListener("click", (event) => { if (!$("#menu").contains(event.target)) $("#menu").open = false; });
$("#find-moves").onclick = () => app.showPlan();
$("#new-test").onclick = () => app.startDraft();
$("#export").onclick = download;
$("#open-load").onclick = openLoader;
$("#open-settings").onclick = openSettings;
$("#two-tests").onclick = () => { // any mix heavier than two tests goes over 6
  Object.entries({ quiz: 1, project: 2, test: 3 }).forEach(([type, points]) => { $(`#points-${type}`).value = points; });
  $("#limit").value = 6;
  $("#count-day-before").checked = false;
};
$("#settings-form").onsubmit = saveSettings;
document.querySelectorAll(".close-dialog").forEach((button) => { button.onclick = () => button.closest("dialog").close(); });
document.addEventListener("keydown", (event) => {
  const typing = event.target.closest?.("input, select, textarea, dialog");
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); undo(); }
  if (event.key === "Escape" && !event.target.closest?.("dialog")) { $("#menu").open = false; app.closePanel(); }
});

// Another tab changed the school, so show the same thing here.
window.addEventListener("storage", (event) => {
  if (event.key !== KEY) return;
  app.view = { ...app.view, ...NOTHING_OPEN };
  if (store.restore()) draw();
});

try {
  if (store.restore()) {
    app.view.month = firstBusyMonth(app.school);
    draw();
  } else {
    await useSample();
  }
} catch (error) {
  $("#headline").textContent = "CrunchCast could not start";
  $("#subline").textContent = error.message;
}
