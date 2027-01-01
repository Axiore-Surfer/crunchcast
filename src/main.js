// Starts CrunchCast: opens the saved school or the sample, and connects the buttons.

import { createApp } from "./app.js";
import { addMonths, monthOf } from "./dates.js";
import { exportWork } from "./importer.js";
import { readCalendar, readDateSheet, readLinks } from "./links.js";
import { addSampleVotes, readSample } from "./sample.js";
import { createStore, KEY, repair } from "./store.js";
import { drawAskPage } from "./ui/ask-page.js";
import { runInBackground } from "./ui/background.js";
import { clearPreview } from "./ui/calendar.js";
import { $, $$, h } from "./ui/dom.js";
import { plural } from "./words.js";
import { openLoader, setUpLoader } from "./ui/loader.js";
import { copyText, tell, tellWhile } from "./ui/messages.js";
import { draw, drawSmoothly, previewFor, previewSelected, showPanel } from "./ui/page.js";
import { setUpSettings } from "./ui/settings.js";
import { setUpShare, setUpTours } from "./ui/share.js";
import { drawDatesPage } from "./ui/dates-page.js";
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
  /** @type {ReturnType<typeof import("./importer.js").addToSchool>} */ { school, added, moved, repeats, dropped },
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

function download(/** @type {string} */ name, /** @type {string} */ type, /** @type {string} */ text) {
  const link = /** @type {HTMLAnchorElement} */ (
    h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name })
  );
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
$("#export").onclick = () => download("crunchcast-work.csv", "text/csv", exportWork(app.school.work));
$("#save-backup").onclick = () => download("crunchcast-backup.json", "application/json", JSON.stringify(app.school));
$("#open-load").onclick = () => openLoader(app.school);
$("#use-own").onclick = () => openLoader(app.school);
for (const id of ["#open-help", "#show-help"]) $(id).onclick = () => $("#help-dialog").showModal();
setUpStudents(app);
setUpSettings(app);
setUpShare(app);
setUpTours(app);
setUpLoader({ onLoad: useLoaded, onAdd: addLoaded, onBackup: openBackup, onSample: useSample, download });
$$(".close-dialog").forEach((button) => {
  button.onclick = () => button.closest("dialog").close();
});

$("#menu").onclick = (/** @type {PageEvent} */ event) => {
  if (event.target.closest("button")) $("#menu").open = false;
};
document.addEventListener("click", (event) => {
  if (!$("#menu").contains(event.target)) $("#menu").open = false;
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
    $("#menu").open = false;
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

// What each kind of link opens, for somebody without a school of their own.
/** @type {Record<string, { page: string, read: (text: string) => any, show: (message: any, page: typeof app) => void }>} */
const VISITS = {
  ask: { page: "#ask-page", read: (text) => readLinks(text)[0], show: drawAskPage },
  dates: { page: "#ask-page", read: readDateSheet, show: drawDatesPage },
  calendar: { page: "#student-page", read: readCalendar, show: drawStudentPage },
};

async function start() {
  // Teachers and students get a page of their own, even if their link was cut short.
  const kind = location.hash.match(/^#(ask|calendar|dates)=/)?.[1];
  document.body.classList.toggle("visiting", Boolean(kind));
  for (const page of ["#ask-page", "#student-page"]) $(page).hidden = !kind || VISITS[kind].page !== page;
  if (kind) {
    const { read, page, show } = VISITS[kind];
    const message = await read(location.hash);
    if (!message)
      return $(page).replaceChildren(
        h("h1", {}, "This link is incomplete"),
        h(
          "p",
          {},
          "Part of it got lost on the way. Ask the person who sent it to copy it again, and open the whole link.",
        ),
      );
    return show(message, app);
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
    if (/^#(answer|request|work)=/.test(hash)) app.receive(hash);
  }
}

window.addEventListener("hashchange", start);
try {
  await start();
} catch (error) {
  $("#headline").textContent = "CrunchCast could not start";
  $("#subline").textContent = String(error);
}
