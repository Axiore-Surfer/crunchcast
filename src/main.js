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
const NOTHING_OPEN = { workId: null, day: null, student: null, draft: null, plan: null };

const store = createStore(() => draw());

// Everything the calendar and panel need: the data, what is open, and the actions.
const app = {
  get school() { return store.school; },
  today: today(),
  view: { month: null, ...NOTHING_OPEN },

  open(what) {
    app.view = { ...app.view, ...NOTHING_OPEN, ...what };
    draw();
    // On a phone the panel is below the calendar, so bring it into view.
    if (window.matchMedia("(max-width: 1020px)").matches) $("#panel").scrollIntoView({ block: "nearest" });
  },
  showOverview: () => app.open({}),
  selectDay: (day) => app.open({ day }),
  selectStudent: (student) => app.open({ student: student || null }),
  selectWork: (workId) => app.open({ workId }),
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
    changeAndTell(picked.reduce((school, move) => moveWork(school, move.id, move.to), app.school), `Made ${plural(picked.length, "move")}`);
  },

  // Why work can't go on this date, or null if it can.
  dateProblem(date) {
    if (!isRealDate(date)) return "Choose a date.";
    if (isWeekend(date)) return "That date is on a weekend.";
    if (app.school.closedDays.includes(date)) return "There is no school on that date.";
    return null;
  },
  move(id, date) {
    const item = app.school.work.find((other) => other.id === id);
    const problem = app.dateProblem(date);
    if (problem) return tell(problem);
    if (!item || item.fixed || item.date === date) return clearPreview();
    app.view = { ...app.view, ...NOTHING_OPEN, month: monthOf(date) };
    return changeAndTell(moveWork(app.school, id, date), `${item.course} moved to ${formatDate(date)}`);
  },

  startDrag(id) { // wait a moment: changing the page during dragstart cancels the drag
    setTimeout(() => previewFor(app.school.work.find((item) => item.id === id)));
  },
  endDrag() { clearPreview(); previewSelected(); },
  canDrop: (date) => app.dateProblem(date) === null,
  drop: (id, date) => app.move(id, date),

  toggleFixed(id) {
    store.change({ ...app.school, work: app.school.work.map((item) => (item.id === id ? { ...item, fixed: !item.fixed } : item)) });
  },
  deleteWork(id) {
    const item = app.school.work.find((other) => other.id === id);
    app.view = { ...app.view, ...NOTHING_OPEN };
    changeAndTell({ ...app.school, work: app.school.work.filter((other) => other.id !== id) }, `${item.title} deleted`);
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

function previewFor(item) {
  const visible = monthRows(app.view.month).flat().filter((date) => app.dateProblem(date) === null);
  showPreview(tryDates(app.school, item, visible), item.date, suggestDates(app.school, item, app.today).map((option) => option.date));
}

function previewSelected() {
  const selected = app.view.draft ?? app.school.work.find((item) => item.id === app.view.workId);
  if (selected && !selected.fixed) previewFor(selected);
}

function drawHeadline(report) {
  const inMonth = [...report.studentsByDay].filter(([date]) => monthOf(date) === app.view.month);
  const students = new Set(inMonth.flatMap(([, list]) => list)).size;
  const total = inMonth.reduce((sum, [, list]) => sum + list.length, 0);
  const worst = inMonth.sort((a, b) => b[1].length - a[1].length)[0];
  const month = formatDate(app.view.month + "-01", { month: "long" });
  $("#headline").textContent = students
    ? `${students} of ${report.schoolSize} students have a crunch in ${month}`
    : `Nobody has a crunch in ${month}`;
  $("#subline").textContent = students ? `${plural(total, "crunch day")} across the school. ${formatDate(worst[0])} is the busiest, with ${plural(worst[1].length, "student")}.` : "Every student's load stays within the limit.";
  $("#month").textContent = formatDate(app.view.month + "-01", { month: "long", year: "numeric" });
  $("#find-moves").hidden = students === 0;
}

function draw() {
  const { school, view } = app;
  // Undo can remove the thing that was open.
  if (view.workId && !school.work.some((item) => item.id === view.workId)) app.view = { ...view, ...NOTHING_OPEN };

  const focusedId = document.activeElement?.id;
  const report = { ...crunchReport(school), schoolSize: allStudents(school).length };
  drawHeadline(report);
  drawCalendar(app, report);
  drawPanel(app, report);
  previewSelected();
  drawRule();
  $("#undo").disabled = !store.canUndo;
  $("#sample-note").hidden = !school.isSample;
  if (focusedId && document.activeElement?.id !== focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

function drawRule() {
  const { limit, points } = app.school.settings;
  $("#rule").textContent = `Quiz ${points.quiz}, project ${points.project}, test ${points.test}. A crunch day is more than ${limit} points due across two days in a row.`;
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
  if (!typing && event.key === "Escape") app.showOverview();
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
