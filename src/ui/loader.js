// The "Load your school" window. It has two steps, class lists and then tests.
// Each step takes pasted cells or a file, guesses which column is which,
// and shows what it understood before anything is loaded.
// Once a school is loaded, its class lists and its dates can both be kept, so a new month
// takes one paste.

import { decodeFile, parseTable, toCsv } from "../csv.js";
import { addToSchool } from "../merge.js";
import { CLASS_LIST_FIELDS, guessLayout, guessWorkLayout } from "../layout.js";
import { dateOrder } from "../importer.js";
import { newId } from "../links.js";
import { DEFAULT_SETTINGS, TWO_TESTS, withEveryone } from "../load.js";
import { importDays } from "../read-dates.js";
import { readLines, readWall } from "../wall-calendar.js";
import { isWeekGrid, readGrid, readTicks, unstackClasses } from "../table-shapes.js";
import { $, element, h } from "./dom.js";
import { drawColumns } from "./loader/columns.js";
import { drawResult } from "./loader/result.js";
import { emptyInput, nameButton, readLists, rotatingDays, startAgain, state, STEPS } from "./loader/state.js";

/** @typedef {import("../types.js").School} School */

function readText(/** @type {string} */ text) {
  const table = parseTable(text);
  const courses = state.step === 1 ? Object.keys(readLists().courses) : [];
  const wall = state.step === 1 && isWeekGrid(table) ? readWall(table, courses) : null;
  const rows =
    state.step === 0 ? unstackClasses(readTicks(table)) : (wall?.rows ?? readGrid(readLines(table, courses), courses));
  state.guessedDate = wall?.guessed ?? null;
  if (wall && wall.daysOff.length > 0) state.noSchool ||= wall.daysOff.join(", ");
  const layout = state.step === 0 ? guessLayout(rows, CLASS_LIST_FIELDS) : guessWorkLayout(rows, courses);
  const order = state.step === 1 && dateOrder(rows, layout) === "unclear" ? state.current?.dateOrder : undefined;
  state.inputs[state.step] = { ...emptyInput(), text, rows, layout, order };
  nameButton();
  drawColumns();
  drawResult();
}

function showStep(/** @type {number} */ number) {
  state.step = number;
  const { title, help, example } = STEPS[state.step];
  $("#load-title").textContent = title;
  $("#load-help").textContent = help;
  element("textarea", "#paste-box").placeholder = example;
  element("textarea", "#paste-box").value = state.inputs[state.step].text;
  element("input", "#load-file").value = "";
  nameButton();
  $("#load-back").hidden = state.step === 0;
  $("#use-sample").hidden = state.step !== 0;
  $("#keep-lists").hidden = state.step !== 0 || !state.current;
  drawColumns();
  drawResult();
  element("textarea", "#paste-box").focus();
}

// Most of the new classes are in the school that is open now, so this is a corrected list for it.
function isSameSchool(/** @type {string[]} */ classes) {
  const known = classes.filter((name) => state.current && Object.hasOwn(state.current.courses, name));
  return known.length >= classes.length / 2 && known.length > 0;
}

export function openLoader(/** @type {School} */ school) {
  startAgain(school && !school.isSample ? school : null);
  element("dialog", "#load-dialog").showModal();
  showStep(0);
}

/** What main.js does with what was loaded.
 * @typedef {{ onLoad: (school: School & { skipped: string[] }) => void, onAdd: (result: ReturnType<typeof addToSchool>) => void,
 *   onBackup: (text: string) => boolean, onSample: () => Promise<void>, download: (name: string, type: string, text: string) => void }} Handlers */

export function setUpLoader(/** @type {Handlers} */ { onLoad, onAdd, onBackup, onSample, download }) {
  $("#load-example").onclick = () => download(STEPS[state.step].file, "text/csv", toCsv(STEPS[state.step].table));
  const pasteBox = element("textarea", "#paste-box");
  const fileInput = element("input", "#load-file");
  pasteBox.oninput = () => readText(pasteBox.value);
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (/\.json$/i.test(file.name)) {
      const text = await file.text();
      fileInput.value = "";
      if (onBackup(text)) return element("dialog", "#load-dialog").close();
      return $("#load-result").replaceChildren(h("p", { class: "bad-news" }, "That file isn't a CrunchCast backup."));
    }
    let text = "";
    let problem = "";
    try {
      text = decodeFile(await file.arrayBuffer());
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    pasteBox.value = text;
    readText(text);
    if (problem) $("#load-result").replaceChildren(h("p", { class: "bad-news" }, problem));
    fileInput.value = ""; // so the same file can be chosen again after a fix
  };
  $("#load-back").onclick = () => showStep(0);
  $("#keep-lists").onclick = () => {
    state.keepLists = true;
    state.keepWork = true;
    showStep(1);
  };
  $("#load-form").onsubmit = (event) => {
    event.preventDefault();
    if (state.step === 0) {
      state.keepLists = false;
      state.keepWork = isSameSchool(Object.keys(readLists().courses)); // corrected lists keep the tests
      return showStep(1);
    }
    const lists = readLists();
    const days = rotatingDays(lists.meets);
    const { rows, layout } = state.inputs[1];
    const order = state.inputs[1].order ?? dateOrder(rows, layout);
    const closedDays = rows.length > 0 ? [...importDays(state.noSchool, order).days, ...state.holidays] : [];
    element("dialog", "#load-dialog").close();
    const loaded = {
      courses: withEveryone(lists.courses, state.result.work),
      work: state.result.work,
      closedDays,
      ...((order === "day" || order === "month") && { dateOrder: /** @type {"day" | "month"} */ (order) }),
      ...(Object.keys(lists.meets).length > 0 && { meets: lists.meets }),
      ...(days > 0 && { rotation: { days, first: state.firstADay } }),
      settings:
        state.rule === "keep" && state.current
          ? state.current.settings
          : { ...DEFAULT_SETTINGS, ...(state.rule === "two" ? TWO_TESTS : {}) },
      skipped: [
        ...lists.problems.map((text) => `Class lists. ${text}`),
        ...state.result.problems.map((text) => `Tests. ${text}`),
      ],
    };
    return state.keepWork && state.current
      ? onAdd(addToSchool(state.current, loaded, newId(), { updateDates: state.updateDates }))
      : onLoad(loaded);
  };
  $("#use-sample").onclick = async () => {
    await onSample();
    element("dialog", "#load-dialog").close();
  };
}
