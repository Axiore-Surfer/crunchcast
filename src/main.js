// Starts CrunchCast: opens the saved school or the sample, and connects the buttons.

import { createApp } from "./app.js";
import { addMonths, monthOf } from "./dates.js";
import { exportWork } from "./merge.js";
import { readCalendar } from "./calendar-link.js";
import { isFromTheFuture } from "./letters.js";
import { readLinks } from "./links.js";
import { addSampleVotes, readSample } from "./sample.js";
import { createStore, KEY, repair } from "./store.js";
import { drawAskPage } from "./ui/ask-page.js";
import { runInBackground } from "./ui/background.js";
import { clearPreview } from "./ui/calendar.js";
import { $, $$, download, element, h } from "./ui/dom.js";
import { plural } from "./words.js";
import { openLoader, setUpLoader } from "./ui/loader.js";
import { fetchText, watchReplies } from "./ui/inbox.js";
import { copyText, tell, tellWhile } from "./ui/messages.js";
import { draw, drawSmoothly, previewFor, previewSelected, showPanel } from "./ui/page.js";
import { setUpSettings } from "./ui/settings.js";
import { setUpShare, setUpTours } from "./ui/share.js";
import { drawStudentPage } from "./ui/student-page.js";
import { setUpStudents } from "./ui/students.js";

/** @typedef {import("./types.js").School} School */
/** @typedef {import("./ui/dom.js").PageEvent} PageEvent */

const store = createStore(
  () => drawSmoothly(app),
  () =>
    tell("This browser won't save changes, so they will be gone when you close this page. Save a backup to keep them."),
);
const app = createApp(store, {
  draw,
  drawSmoothly,
  showPanel,
  previewFor,
  previewSelected,
  clearPreview,
  tell,
  tellWhile,
  copyText,
  fetchText,
  runInBackground,
});

// ---- Opening a school ----

async function useSample() {
  const [lists, work] = await Promise.all(
    ["class-lists", "work"].map(async (name) => {
      const response = await fetch(`data/sample/${name}.csv`);
      if (!response.ok) throw new Error(`Could not load the sample ${name}.`);
      return response.text();
    }),
  );
  app.openSchool(addSampleVotes(readSample(lists, work)));
}

function useLoaded(/** @type {School & { skipped: string[] }} */ loaded) {
  const lost = app.replaceSchool(loaded);
  const skipped = loaded.skipped.length ? ` ${plural(loaded.skipped.length, "row")} skipped.` : "";
  tell(
    `Loaded ${plural(app.studentCount, "student")} and ${plural(loaded.work.length, "deadline")}.${skipped}${lost ? ` ${plural(lost, "question")} to teachers no longer fit and were removed.` : ""}`,
  );
}

function addLoaded(
  /** @type {ReturnType<typeof import("./merge.js").addToSchool>} */ { school, added, moved, repeats, dropped },
) {
  const old = new Set(app.school.work.map(({ id }) => id));
  const fresh = school.work.filter(({ id, date }) => !old.has(id) && date >= app.today).map(({ date }) => date);
  app.openSchool(school);
  if (fresh.length > 0) app.showMonth(monthOf(fresh.sort()[0])); // what was added is what they want to see
  tell(
    [
      `Added ${plural(added, "deadline")}.`,
      moved && `${plural(moved, "deadline")} moved to a new date.`,
      repeats && `${repeats} already there.`,
      dropped && `${plural(dropped, "deadline")} removed, because the class is gone.`,
      school.skipped?.length && `${plural(school.skipped.length, "row")} skipped.`,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

// Returns false if the text isn't a backup.
function openBackup(/** @type {string} */ text) {
  let backup;
  try {
    backup = repair(JSON.parse(text));
  } catch {
    return false;
  }
  if (!backup) return false;
  app.openSchool(backup.school);
  tell(`Backup opened.${backup.lost ? ` ${plural(backup.lost, "piece")} could not be read.` : ""}`);
  return true;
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
$("#export").onclick = () => download("crunchcast-work.csv", "text/csv", exportWork(app.school.work));
$("#save-backup").onclick = () => download("crunchcast-backup.json", "application/json", JSON.stringify(app.school));
$("#open-load").onclick = () => openLoader(app.school);
$("#use-own").onclick = () => openLoader(app.school);
for (const id of ["#open-help", "#show-help"]) $(id).onclick = () => element("dialog", "#help-dialog").showModal();
setUpStudents(app);
setUpSettings(app);
setUpShare(app);
setUpTours(app);
watchReplies(app);
setUpLoader({ onLoad: useLoaded, onAdd: addLoaded, onBackup: openBackup, onSample: useSample, download });
$$(".close-dialog").forEach((button) => {
  button.onclick = () => button.closest("dialog")?.close();
});

// Closes before the button does its work, so that a closed dialog gives the keyboard back to the menu.
$("#menu").addEventListener(
  "click",
  (event) => {
    if (!(event.target instanceof Element && event.target.closest("button"))) return;
    $("#menu summary").focus();
    element("details", "#menu").open = false;
  },
  true,
);
document.addEventListener("click", (event) => {
  if (!$("#menu").contains(/** @type {Node} */ (event.target))) element("details", "#menu").open = false;
});
document.addEventListener("keydown", (event) => {
  const isIn = (/** @type {string} */ selector) =>
    event.target instanceof Element && event.target.closest(selector) !== null;
  const typing = isIn("input, select, textarea, dialog");
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
    event.preventDefault();
    app.undo();
  }
  if (event.key === "Escape" && !isIn("dialog")) {
    element("details", "#menu").open = false;
    app.closePanel();
  }
});

// Another tab changed the school, so show the same thing here.
window.addEventListener("storage", (event) => {
  if (event.key !== KEY || !app.school) return; // a teacher's or student's page has no school
  app.view = { ...app.view, plan: null }; // it was made for the old calendar
  if (store.restore() !== "nothing") draw(app);
});

// ---- Start ----

async function start() {
  // Teachers and students get a page of their own, even if their link was cut short.
  const kind = location.hash.match(/^#(ask|calendar)=/)?.[1];
  document.body.classList.toggle("visiting", Boolean(kind));
  $("#ask-page").hidden = kind !== "ask";
  $("#student-page").hidden = kind !== "calendar";
  if (kind) {
    const message = kind === "ask" ? readLinks(location.hash)[0] : await readCalendar(location.hash);
    if (!message)
      return $(kind === "ask" ? "#ask-page" : "#student-page").replaceChildren(
        ...(isFromTheFuture(location.hash)
          ? [
              h("h1", {}, "This page is out of date"),
              h("p", {}, "The link was made by a newer CrunchCast. Reload this page, then open the link again."),
            ]
          : [
              h("h1", {}, "This link is incomplete"),
              h(
                "p",
                {},
                "Part of it got lost on the way. Ask the person who sent it to copy it again, and open the whole link.",
              ),
            ]),
      );
    return kind === "ask" ? drawAskPage(message, app) : drawStudentPage(message, app);
  }

  if (!app.school) {
    const saved = store.restore();
    if (app.school) app.showBusyMonth();
    else await useSample();
    if (saved === "damaged")
      tell("Your saved school could not be read, so this is the sample. A copy of the damaged save was kept.");
    if (saved === "repaired") tell("Part of your saved school could not be read, and was left out.");
  }
  draw(app);
  if (location.hash) {
    const { hash } = location;
    history.replaceState(null, "", location.pathname + location.search); // so a reload doesn't add it twice
    if (/^#(answer|request)=/.test(hash)) app.receive(hash);
  }
}

window.addEventListener("hashchange", start);
try {
  await start();
} catch (error) {
  $("#headline").textContent = "CrunchCast could not start";
  $("#subline").textContent = String(error);
}
