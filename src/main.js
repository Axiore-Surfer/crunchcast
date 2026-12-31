// Connects everything: loads the school, reacts to clicks, and redraws the page.

import { addMonths, formatDate, isRealDate, isWeekend, monthOf, schoolDays, monthRows, today } from "./dates.js";
import { allStudents, crunchReport, DEFAULT_SETTINGS } from "./load.js";
import { exportWork, importClassLists, importWork } from "./importer.js";
import { createStore } from "./store.js";
import { moveWork, planMoves, suggestDates, tryDates } from "./suggest.js";
import { clearPreview, drawCalendar, showPreview } from "./ui/calendar.js";
import { describeChange, h, plural } from "./ui/dom.js";
import { drawPanel } from "./ui/panel.js";

const $ = (selector) => document.querySelector(selector);
const NOTHING_OPEN = { workIds: null, scope: null, day: null, student: null, draft: null, plan: null };

const store = createStore(() => draw());

// Everything the calendar and panel need: the data, what is open, and the actions.
const app = {
  get school() { return store.school; },
  today: today(),
  view: { month: null, ...NOTHING_OPEN },

  open(what) {
    app.view = { ...app.view, ...NOTHING_OPEN, ...what };
    draw();
  },
  closePanel: () => app.open({}),
  selectDay: (day) => app.open({ day }),
  selectStudent: (student) => app.open({ student: student || null }),
  selectWork: (workIds) => app.open({ workIds }),
  setScope: (id) => app.open({ workIds: app.view.workIds, scope: id || null }),
  // The work a move would affect: the whole group, or the one class picked in the panel.
  selectedWork() {
    const { workIds, scope } = app.view;
    return app.school.work.filter((item) => (scope ? item.id === scope : workIds?.includes(item.id)));
  },
  showPlan() {
    const moves = planMoves(app.school, { month: app.view.month, today: app.today });
    app.open({ plan: { moves, chosen: new Set(moves.map((move) => move.id)) } });
  },
  togglePlanned(id) {
    const { chosen } = app.view.plan;
    if (!chosen.delete(id)) chosen.add(id);
    draw();
  },
  applyPlan() {
    const { moves, chosen } = app.view.plan;
    const picked = moves.filter((move) => chosen.has(move.id));
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell(picked.reduce((school, move) => moveWork(school, [move.id], move.to), app.school), `Made ${plural(picked.length, "move")}`);
  },

  // Why work can't go on this date, or null if it can.
  dateProblem(date) {
    if (!isRealDate(date)) return "Choose a date.";
    if (isWeekend(date)) return "That date is on a weekend.";
    if (app.school.closedDays.includes(date)) return "There is no school on that date.";
    return null;
  },
  move(ids, date) {
    const items = app.school.work.filter((item) => ids.includes(item.id));
    const problem = app.dateProblem(date);
    if (problem) return tell(problem);
    if (items.length === 0 || items[0].fixed || items[0].date === date) return clearPreview();
    app.view = { ...app.view, ...NOTHING_OPEN, month: monthOf(date) };
    return changeAndTell(moveWork(app.school, ids, date), `${items[0].title} moved to ${formatDate(date)}`);
  },

  startDrag(ids) { // wait a moment: changing the page during dragstart cancels the drag
    setTimeout(() => previewFor(app.school.work.filter((item) => ids.includes(item.id))));
  },
  endDrag() { clearPreview(); previewSelected(); },
  canDrop: (date) => app.dateProblem(date) === null,
  drop: (ids, date) => app.move(ids, date),

  toggleFixed(ids) {
    store.change({ ...app.school, work: app.school.work.map((item) => (ids.includes(item.id) ? { ...item, fixed: !item.fixed } : item)) });
  },
  deleteWork(ids) {
    const { title } = app.school.work.find((item) => ids.includes(item.id));
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell({ ...app.school, work: app.school.work.filter((item) => !ids.includes(item.id)) }, `${title} deleted`);
  },
  toggleClosed(day) {
    const { closedDays } = app.school;
    store.change({ ...app.school, closedDays: closedDays.includes(day) ? closedDays.filter((other) => other !== day) : [...closedDays, day] });
  },

  startDraft(date) {
    const firstDay = schoolDays(app.view.month + "-01", app.view.month + "-31", app.school.closedDays)[0];
    app.open({ draft: { id: `n${Date.now()}`, title: "", course: Object.keys(app.school.courses).sort()[0], type: "test", date: date ?? firstDay, fixed: false } });
  },
  updateDraft(change) {
    const draft = { ...app.view.draft, ...change };
    app.view = { ...app.view, draft, month: isRealDate(draft.date) ? monthOf(draft.date) : app.view.month };
    draw();
  },
  addDraft() {
    const { draft } = app.view;
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell({ ...app.school, work: [...app.school.work, { ...draft, title: draft.title.trim() || "Untitled" }] }, `${draft.course} added on ${formatDate(draft.date)}`);
  },
};

// ---- Drawing ----

function previewFor(items) {
  const visible = monthRows(app.view.month).flat().filter((date) => app.dateProblem(date) === null);
  const suggested = suggestDates(app.school, items, app.today).map((option) => option.date);
  showPreview(tryDates(app.school, items, visible), items[0].date, suggested);
}

function previewSelected() {
  const selected = app.view.draft ? [app.view.draft] : app.selectedWork();
  if (selected.length > 0 && !selected[0].fixed) previewFor(selected);
}

function drawHeadline(report) {
  const inMonth = [...report.studentsByDay].filter(([date]) => monthOf(date) === app.view.month);
  const students = new Set(inMonth.flatMap(([, list]) => list)).size;
  const worst = inMonth.sort((a, b) => b[1].length - a[1].length)[0];
  const month = formatDate(app.view.month + "-01", { month: "long" });
  $("#headline").textContent = students
    ? `${students} of ${report.schoolSize} students are overloaded in ${month}`
    : `Nobody is overloaded in ${month}`;
  $("#subline").textContent = students ? `${formatDate(worst[0])} is the hardest day, with ${plural(worst[1].length, "student")} overloaded.` : "Every student's load stays within the limit.";
  $("#month").textContent = formatDate(app.view.month + "-01", { month: "long", year: "numeric" });
  $("#find-moves").hidden = students === 0;
}

function draw() {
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
  drawStudentPicker();
  $("#undo").hidden = !store.canUndo;
  if (focusedId && document.activeElement?.id !== focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

function drawRule() {
  const { limit, points } = app.school.settings;
  $("#rule").textContent = `${app.school.isSample ? "Sample school, all students are made up. " : ""}The number on a day is how many students have more than ${limit} points due across that day and the day before. Quiz ${points.quiz}, project ${points.project}, test ${points.test}.`;
}

function drawStudentPicker() {
  $("#student-picker").replaceChildren(
    h("option", { value: "" }, "Whole school"),
    ...allStudents(app.school).map((student) => h("option", { value: student, selected: student === app.view.student }, student)),
  );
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

// ---- Loading schools ----

function firstBusyMonth(school) {
  const dates = school.work.map((item) => item.date).sort();
  return monthOf(dates.find((date) => date >= app.today) ?? dates.at(-1) ?? app.today);
}

function openSchool(school) {
  app.view = { ...NOTHING_OPEN, month: firstBusyMonth(school) };
  store.change(school);
}

async function readSample() {
  const [lists, work] = await Promise.all(["class-lists", "work"].map(async (name) => {
    const response = await fetch(`data/sample/${name}.csv`);
    if (!response.ok) throw new Error(`Could not load the sample ${name}.`);
    return response.text();
  }));
  const { courses } = importClassLists(lists);
  return { courses, work: importWork(work, courses).work, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS, isSample: true };
}

async function loadFiles(event) {
  event.preventDefault();
  const output = $("#load-result");
  try {
    const lists = importClassLists(await $("#lists-file").files[0].text());
    const result = importWork(await $("#work-file").files[0].text(), lists.courses);
    const problems = [...lists.problems.map((text) => `Class lists, ${text}`), ...result.problems.map((text) => `Work, ${text}`)];
    if (result.work.length === 0) throw new Error(problems[0] ?? "The work file has no rows.");
    openSchool({ courses: lists.courses, work: result.work, closedDays: [], settings: app.school.settings });
    output.replaceChildren(
      h("p", { class: "good-news" }, `Loaded ${plural(allStudents(app.school).length, "student")} and ${plural(result.work.length, "piece")} of work.`),
      problems.length ? h("p", {}, `Skipped ${plural(problems.length, "row")}:`) : "",
      h("ul", {}, problems.slice(0, 20).map((text) => h("li", {}, text))),
      problems.length > 20 ? h("p", {}, `And ${problems.length - 20} more.`) : "",
    );
    if (problems.length === 0) $("#load-dialog").close();
  } catch (error) {
    output.replaceChildren(h("p", { class: "bad-news" }, error.message));
  }
}

function download() {
  const link = h("a", { href: URL.createObjectURL(new Blob([exportWork(app.school.work)], { type: "text/csv" })), download: "crunchcast-work.csv" });
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---- Settings ----

function openSettings() {
  const { limit, points } = app.school.settings;
  $("#limit").value = limit;
  for (const type of Object.keys(points)) $(`#points-${type}`).value = points[type];
  $("#settings-dialog").showModal();
}

function saveSettings() {
  const number = (id) => Number($(id).value);
  app.view = { ...app.view, ...NOTHING_OPEN };
  store.change({ ...app.school, settings: {
    limit: number("#limit"),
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
$("#undo").onclick = () => store.undo();
$("#student-picker").onchange = (event) => app.selectStudent(event.target.value);
$("#menu").onclick = (event) => { if (event.target.closest("button")) $("#menu").open = false; };
document.addEventListener("click", (event) => { if (!$("#menu").contains(event.target)) $("#menu").open = false; });
$("#find-moves").onclick = () => app.showPlan();
$("#new-test").onclick = () => app.startDraft();
$("#export").onclick = download;
$("#open-load").onclick = () => { $("#load-result").replaceChildren(); $("#load-dialog").showModal(); };
$("#load-form").onsubmit = loadFiles;
$("#use-sample").onclick = async () => { await useSample(); $("#load-dialog").close(); };
$("#open-settings").onclick = openSettings;
$("#settings-form").onsubmit = saveSettings;
document.querySelectorAll(".close-dialog").forEach((button) => { button.onclick = () => button.closest("dialog").close(); });
document.addEventListener("keydown", (event) => {
  const typing = event.target.closest?.("input, select, textarea, dialog");
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); store.undo(); }
  if (event.key === "Escape" && !event.target.closest?.("dialog")) { $("#menu").open = false; app.closePanel(); }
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
