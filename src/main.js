// Starts CrunchCast: opens the saved school or the sample, and connects the buttons.

import { createApp, SAMPLE_TODAY } from "./app.js";
import { parseTable } from "./csv.js";
import { addMonths } from "./dates.js";
import { CLASS_LIST_FIELDS, exportWork, guessLayout, importClassLists, importWork, WORK_FIELDS } from "./importer.js";
import { readCalendar, readLink } from "./links.js";
import { DEFAULT_SETTINGS } from "./load.js";
import { createStore, KEY } from "./store.js";
import { drawAskPage } from "./ui/ask-page.js";
import { h, plural } from "./ui/dom.js";
import { openLoader, setUpLoader } from "./ui/loader.js";
import { tell } from "./ui/messages.js";
import { draw, drawSmoothly } from "./ui/page.js";
import { setUpSettings } from "./ui/settings.js";
import { setUpShare } from "./ui/share.js";
import { drawStudentPage } from "./ui/student-page.js";
import { setUpStudents } from "./ui/students.js";

const $ = (selector) => document.querySelector(selector);
const store = createStore(() => drawSmoothly(app), () => tell("This browser won't save changes, so they will be gone when you close this page. Download your dates to keep them."));
const app = createApp(store);

// ---- Opening a school ----

async function readSample() {
  const [lists, work] = await Promise.all(["class-lists", "work"].map(async (name) => {
    const response = await fetch(`data/sample/${name}.csv`);
    if (!response.ok) throw new Error(`Could not load the sample ${name}.`);
    return parseTable(await response.text());
  }));
  const { courses } = importClassLists(lists, guessLayout(lists, CLASS_LIST_FIELDS));
  return { courses, work: importWork(work, guessLayout(work, WORK_FIELDS), courses, { now: SAMPLE_TODAY }).work, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS, isSample: true };
}

async function useSample() {
  app.openSchool(await readSample());
}

function useLoaded(loaded) {
  app.openSchool({ ...loaded, settings: app.school.settings });
  const skipped = loaded.skipped.length ? ` ${plural(loaded.skipped.length, "row")} skipped.` : "";
  tell(`Loaded ${plural(app.studentCount, "student")} and ${plural(loaded.work.length, "deadline")}.${skipped}`);
}

function download() {
  const link = h("a", { href: URL.createObjectURL(new Blob([exportWork(app.school.work)], { type: "text/csv" })), download: "crunchcast-work.csv" });
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---- Buttons ----

$("#previous").onclick = () => app.showMonth(addMonths(app.view.month, -1));
$("#next").onclick = () => app.showMonth(addMonths(app.view.month, 1));
$("#undo").onclick = app.undo;
$("#tab-calendar").onclick = () => app.showPage("calendar");
$("#tab-students").onclick = () => app.showPage("students");
$("#open-asks").onclick = () => app.showAsks();
$("#find-moves").onclick = () => app.showPlan();
$("#new-test").onclick = () => app.startDraft();
$("#export").onclick = download;
$("#open-load").onclick = openLoader;
setUpStudents(app);
setUpSettings(app);
setUpShare(app);
setUpLoader({ onLoad: useLoaded, onSample: useSample });
document.querySelectorAll(".close-dialog").forEach((button) => { button.onclick = () => button.closest("dialog").close(); });

$("#menu").onclick = (event) => { if (event.target.closest("button")) $("#menu").open = false; };
document.addEventListener("click", (event) => { if (!$("#menu").contains(event.target)) $("#menu").open = false; });
document.addEventListener("keydown", (event) => {
  const typing = event.target.closest?.("input, select, textarea, dialog");
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); app.undo(); }
  if (event.key === "Escape" && !event.target.closest?.("dialog")) { $("#menu").open = false; app.closePanel(); }
});

// Another tab changed the school, so show the same thing here.
window.addEventListener("storage", (event) => {
  if (event.key !== KEY || !app.school) return; // a teacher's or student's page has no school
  app.view = { ...app.view, plan: null }; // it was made for the old calendar
  if (store.restore() !== "nothing") draw(app);
});

// ---- Start ----

async function start() {
  const link = readLink(location.hash);
  const shared = await readCalendar(location.hash);
  const isAsk = link?.type === "ask";
  document.body.classList.toggle("visiting", isAsk || Boolean(shared)); // only the planner sees the whole app
  $("#ask-page").hidden = !isAsk;
  $("#student-page").hidden = !shared;
  if (isAsk) return drawAskPage(link, app);
  if (shared) return drawStudentPage(shared, app);

  if (!app.school) {
    const saved = store.restore();
    if (app.school) app.showBusyMonth();
    else await useSample();
    if (saved === "damaged") tell("Your saved school could not be read, so this is the sample. A copy of the damaged save was kept.");
    if (saved === "repaired") tell("Part of your saved school could not be read, and was left out.");
  }
  draw(app);
  if (location.hash) {
    const { hash } = location;
    history.replaceState(null, "", location.pathname + location.search); // so a reload doesn't add it twice
    if (/^#(ask|answer|calendar|request)=/.test(hash)) app.receive(hash);
  }
}

window.addEventListener("hashchange", start);
try {
  await start();
} catch (error) {
  $("#headline").textContent = "CrunchCast could not start";
  $("#subline").textContent = error.message;
}
