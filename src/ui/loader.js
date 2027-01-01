// The "Load your school" window. It has two steps, class lists and then tests.
// Each step takes pasted cells or a file, guesses which column is which,
// and shows what it understood before anything is loaded.
// Once a school is loaded, its class lists and its dates can both be kept, so a new month
// takes one paste.

import { decodeFile, parseTable, toCsv } from "../csv.js";
import { formatDate } from "../dates.js";
import {
  addToSchool,
  ALL_SECTIONS,
  changedDates,
  CLASS_LIST_FIELDS,
  columnsInOrder,
  dateOrder,
  guessLayout,
  importClassLists,
  importWork,
  readGrid,
  readTicks,
  sectionsOf,
  SKIP,
  unstackClasses,
  WORK_FIELDS,
} from "../importer.js";
import { holidaysBetween } from "../holidays.js";
import { newId } from "../links.js";
import { DEFAULT_SETTINGS, EVERYONE, TWO_TESTS, withEveryone } from "../load.js";
import { importDays } from "../read-dates.js";
import { $, h } from "./dom.js";
import { plural } from "../words.js";

/** @typedef {import("./dom.js").PageEvent} PageEvent */
/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Work} Work */

const STEPS = [
  {
    title: "Paste your class lists",
    help: "In Excel or Google Sheets, select two columns, student and class, and copy them. Then paste here. Use codes instead of names. Nothing leaves this browser.",
    example: "S001\tMath 7A\nS001\tScience 7B\nS002\tMath 7A",
    fields: CLASS_LIST_FIELDS,
    labels: { student: "Student", course: "Class", section: "Section or period (optional)" },
    next: "Next",
    file: "class-lists.csv",
    table: [
      ["Student", "Class"],
      ["S001", "Math 7A"],
      ["S001", "Science 7B"],
      ["S002", "Math 7A"],
    ],
  },
  {
    title: "Paste your tests and projects",
    help: "Copy the title, class, type and date columns the same way. Most date styles work.",
    example: "Ratios test\tMath 7A\ttest\t2027-02-11",
    fields: WORK_FIELDS,
    labels: {
      title: "Title",
      course: "Class",
      type: "Type",
      date: "Date",
      section: "Section or period (optional)",
      fixed: "Can't move (optional)",
    },
    next: "Load school",
    file: "tests-and-projects.csv",
    table: [
      ["Title", "Class", "Type", "Date"],
      ["Ratios test", "Math 7A", "test", "2027-02-11"],
      ["Cells poster", "Science 7B", "project", "2027-02-12"],
    ],
  },
];

const OPTIONAL = ["fixed", "type"]; // without a type column, the title is used, as in "Ratios test"

// What the window knows. openLoader starts it again each time.
const nothingYet = () => ({
  step: 0,
  inputs: /** @type {any[]} */ (STEPS.map(() => emptyInput())),
  result: /** @type {any} */ (null), // what the current step understood
  current: /** @type {any} */ (null), // the school that is loaded now, unless it is the sample
  noSchool: "", // the no-school days as typed
  holidays: new Set(), // the holidays that were ticked
  keepLists: false, // use the loaded school's class lists
  keepWork: false, // add to its dates instead of replacing them
  rule: "points", // or "two" for two tests a day, or "keep" for the rule that is there
  updateDates: true, // move a test that is loaded already, if the new table has another date
});
const emptyInput = () => ({ text: "", rows: [], layout: null, order: undefined, types: {}, classes: {} });
let state = nothingYet();

const listedCourses = () =>
  state.keepLists ? state.current.courses : importClassLists(state.inputs[0].rows, state.inputs[0].layout).courses;

/** @returns {string} */
function columnLetter(/** @type {number} */ index) {
  return index < 26
    ? String.fromCharCode(65 + index)
    : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26);
}

function columnName(/** @type {number} */ index) {
  const { rows, layout } = state.inputs[state.step];
  const first = rows[Math.max(layout.headerRow, 0)][index] || "empty";
  return layout.headerRow !== -1 ? first : `Column ${columnLetter(index)} (${first})`;
}

function tick(
  /** @type {string} */ id,
  /** @type {string} */ label,
  /** @type {boolean} */ checked,
  /** @type {(checked: boolean) => void} */ onChange,
) {
  return h(
    "label",
    { class: "tick" },
    h("input", { type: "checkbox", id, checked, onchange: (event) => onChange(event.target.checked) }),
    label,
  );
}

function missingColumns() {
  const { columns } = state.inputs[state.step].layout;
  return Object.keys(STEPS[state.step].fields).filter((field) => !OPTIONAL.includes(field) && columns[field] === -1);
}

function drawColumns() {
  const { rows, layout, order } = state.inputs[state.step];
  // Once there is something to check, make room for it.
  $("#paste-box").rows = rows.length === 0 ? 6 : 3;
  $("#load-form .file-link").hidden = rows.length > 0;
  $("#load-example").hidden = rows.length > 0;
  const keepTick =
    state.step === 1 &&
    state.current?.work.length > 0 &&
    tick(
      "keep-work",
      `Keep the ${plural(state.current.work.length, "deadline")} already loaded, and add these`,
      state.keepWork,
      (checked) => {
        state.keepWork = checked;
        nameButton();
        drawResult();
      },
    );
  if (rows.length === 0) return $("#load-columns").replaceChildren(...[keepTick].filter(Boolean));
  const width = Math.max(...rows.slice(0, 50).map((/** @type {string[]} */ row) => row.length));
  const isLists = state.step === 0;

  const pickers = Object.entries(STEPS[state.step].labels)
    .filter(([field]) => field !== "fixed" || width > 4) // no spare column, so nothing to pick
    .filter(([field]) => field !== "section" || (width > 2 && !layout.wide))
    .map(([field, label]) =>
      h(
        "label",
        { class: "field" },
        label,
        h(
          "select",
          {
            id: `column-${field}`,
            onchange: (event) => {
              const column = Number(event.target.value);
              if (field === "section") layout.section = column === -1 ? undefined : column;
              else layout.columns[field] = column;
              if (field === "student") delete layout.lastName;
              drawColumns();
              drawResult();
            },
          },
          h("option", { value: -1 }, ["fixed", "section"].includes(field) ? "None" : "Choose a column"),
          Array.from({ length: width }, (_, index) =>
            h(
              "option",
              { value: index, selected: (field === "section" ? layout.section : layout.columns[field]) === index },
              columnName(index),
            ),
          ),
        ),
      ),
    );

  const guessed = dateOrder(rows, layout);
  const isSure = missingColumns().length === 0;
  return $("#load-columns").replaceChildren(
    ...[
      !isLists &&
        guessed === "unclear" &&
        h(
          "label",
          { class: "field" },
          "How are the dates written?",
          h(
            "select",
            {
              id: "date-order",
              onchange: (event) => {
                state.inputs[state.step].order = event.target.value || undefined;
                drawResult();
              },
            },
            h("option", { value: "" }, "Choose one"),
            h("option", { value: "month", selected: order === "month" }, "Month first, like 2/14/2027"),
            h("option", { value: "day", selected: order === "day" }, "Day first, like 14/2/2027"),
          ),
        ),
      // Most tables are read correctly, so the choices stay folded until something is missing.
      h(
        "details",
        { class: "more", open: !isSure || $("#columns-open")?.parentElement.open },
        h("summary", { id: "columns-open" }, "Wrong columns? Change them"),
        h("div", { class: "pickers" }, pickers),
        tick(
          "has-header",
          layout.headerRow > 0 ? `Row ${layout.headerRow + 1} is headings` : "The first row is headings",
          layout.headerRow !== -1,
          (checked) => {
            layout.headerRow = checked ? Math.max(guessLayout(rows, STEPS[state.step].fields).headerRow, 0) : -1;
            const nothingChosen = Object.values(layout.columns).every((position) => position === -1);
            if (!checked && nothingChosen) layout.columns = columnsInOrder(rows, STEPS[state.step].fields);
            drawColumns();
            drawResult();
          },
        ),
        isLists &&
          width > 2 &&
          tick(
            "is-wide",
            "Each student is one row, with classes in the columns after the student",
            layout.wide,
            (checked) => {
              layout.wide = checked;
              delete layout.classColumns;
              // The classes start right after the student, unless somebody says otherwise.
              if (checked && layout.columns.course === -1) layout.columns.course = layout.columns.student + 1;
              drawColumns();
              drawResult();
            },
          ),
      ),
      !isLists &&
        h(
          "label",
          { class: "field" },
          "No-school days (optional)",
          h("input", {
            id: "no-school",
            value: state.noSchool,
            placeholder: "Jan 18, Feb 15-19",
            oninput: (event) => {
              state.noSchool = event.target.value;
              drawResult();
            },
          }),
        ),
      !isLists && rulePicker(),
      keepTick,
    ].filter(Boolean),
  );
}

// Schools count differently, so ask before showing anybody as overloaded.
function rulePicker() {
  return h(
    "label",
    { class: "field" },
    "When does a student have too much?",
    h(
      "select",
      {
        id: "school-rule",
        onchange: (event) => {
          state.rule = event.target.value;
        },
      },
      state.current && h("option", { value: "keep", selected: state.rule === "keep" }, "Keep the rule I have"),
      h("option", { value: "points", selected: state.rule === "points" }, "A test and a project within two days"),
      h("option", { value: "two", selected: state.rule === "two" }, "More than two tests on one day"),
    ),
  );
}

// "Homework" could be any size, so the person says what it counts as.
function typePicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const label = name ? `Count "${name}" as` : "Count work with no type as";
  // If every title says what it is, like "Ratios test", there is nothing left to ask.
  const isClear = !choices[name] && !state.result.unanswered.types.includes(name);
  return picker(label, name, choices, ["quiz", "project", "test"], isClear ? "What the title says" : "Choose one");
}

function classPicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const courses = Object.keys(listedCourses())
    .filter((course) => course !== EVERYONE)
    .sort();
  const sections = sectionsOf(name, courses);
  const all = sections.length > 1 ? [[ALL_SECTIONS, `All ${sections.length}: ${sections.join(", ")}`]] : [];
  return picker(`"${name}" is the class`, name, choices, [...all, EVERYONE, ...courses]);
}

// Every name needs an answer before anything is loaded, so no row goes missing unnoticed.
/**
 * @param {string} label
 * @param {string} name
 * @param {Record<string, string | null>} choices
 * @param {(string | string[])[]} options a value, or a value with its text
 * @param {string} [placeholder]
 */
function picker(label, name, choices, options, placeholder = "Choose one") {
  return h(
    "label",
    { class: "field" },
    label,
    h(
      "select",
      {
        onchange: (event) => {
          choices[name] = event.target.value || null;
          drawResult();
        },
      },
      h("option", { value: "" }, placeholder),
      options.map((option) => {
        const [value, text] = Array.isArray(option) ? option : [option, option];
        return h("option", { value, selected: choices[name] === value }, text);
      }),
      h("option", { value: SKIP, selected: choices[name] === SKIP }, "Leave these out"),
    ),
  );
}

// Two things worth asking before the tests are loaded: is a holiday a day off, and did a test
// that is already here get a new date?
function questions() {
  if (state.step === 0 || state.result.work.length === 0) return [];
  const dates = state.result.work.map((/** @type {Work} */ item) => item.date).sort();
  const days = holidaysBetween(`${dates[0].slice(0, 7)}-01`, `${dates.at(-1).slice(0, 7)}-31`);
  const changed = state.keepWork ? changedDates(state.current, state.result.work).size : 0;
  return [
    changed > 0 &&
      tick(
        "update-dates",
        `${plural(changed, "deadline")} already loaded on another date. Move ${changed === 1 ? "it" : "them"} to the new one`,
        state.updateDates,
        (checked) => {
          state.updateDates = checked;
        },
      ),
    days.length > 0 && h("p", { class: "soft" }, "Is there no school on any of these?"),
    ...days.map(({ date, name }) =>
      tick(`holiday-${date}`, `${name}, ${formatDate(date)}`, state.holidays.has(date), (checked) => {
        if (checked) state.holidays.add(date);
        else state.holidays.delete(date);
      }),
    ),
  ];
}

// Says what was understood, using the first good row as an example.
function drawResult() {
  const { rows, layout, order, types, classes } = state.inputs[state.step];
  $("#load-next").disabled = true;
  if (rows.length === 0) {
    // New class lists on their own are fine: a student joined or left.
    const onlyLists = state.step === 1 && state.keepWork && !state.keepLists;
    state.result = { work: [], problems: [] };
    const byHand = state.step === 1 && !state.keepWork; // a school can start empty, and add tests on the calendar
    $("#load-next").disabled = !onlyLists && !byHand;
    nameButton();
    return $("#load-result").replaceChildren(
      ...(onlyLists ? [h("p", { class: "soft" }, "Nothing to add? Load now to change only the class lists.")] : []),
    );
  }
  const missing = missingColumns();
  if (missing.length > 0) {
    return $("#load-result").replaceChildren(
      h(
        "p",
        { class: "bad-news" },
        `Choose a column for: ${missing
          .map((field) =>
            Object.entries(STEPS[state.step].labels)
              .find(([name]) => name === field)?.[1]
              .toLowerCase(),
          )
          .join(", ")}.`,
      ),
    );
  }

  let summary;
  /** @type {{ days: string[], problems: string[] }} */
  let noSchoolDays = { days: [], problems: [] };
  if (state.step === 0) {
    state.result = importClassLists(rows, layout);
    const [course, students] = Object.entries(state.result.courses)[0] ?? [];
    const total = new Set(Object.values(state.result.courses).flat()).size;
    summary =
      course &&
      `${plural(total, "student")} in ${plural(Object.keys(state.result.courses).length, "class")}. For example, ${students[0]} takes ${course}.`;
  } else {
    state.result = importWork(rows, layout, listedCourses(), { order, types, classes });
    noSchoolDays = importDays(state.noSchool, order ?? dateOrder(rows, layout));
    const [first] = state.result.work;
    summary =
      first &&
      `${plural(state.result.work.length, "deadline")}. For example, ${first.title} for ${first.course} on ${formatDate(first.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.`;
  }

  const {
    problems,
    merged = [],
    unknownTypes = [],
    unknownClasses = [],
    unanswered = { types: [], classes: [] },
  } = state.result;
  const open = unanswered.types.length + unanswered.classes.length;
  $("#load-next").disabled = !summary || open > 0;
  const leaveRestOut = () => {
    for (const name of unanswered.types) types[name] = SKIP;
    for (const name of unanswered.classes) classes[name] = SKIP;
    drawResult();
  };
  return $("#load-result").replaceChildren(
    ...[
      summary ? h("p", { class: "good-news" }, summary) : h("p", { class: "bad-news" }, "No row can be used yet."),
      merged.length > 0 &&
        h(
          "p",
          { class: "soft" },
          `Counted as one class, because many students have it in more than one period: ${merged.join(", ")}.`,
        ),
      noSchoolDays.days.length > 0 &&
        h("p", { class: "good-news" }, `No school on ${noSchoolDays.days.map((day) => formatDate(day)).join("; ")}.`),
      ...questions(),
      noSchoolDays.problems.length > 0 && h("p", { class: "bad-news" }, noSchoolDays.problems.join(" ")),
      unknownTypes.length + unknownClasses.length > 0 &&
        h(
          "div",
          { class: "pickers" },
          unknownClasses.slice(0, 40).map((/** @type {string} */ name) => classPicker(name, classes)),
          unknownTypes.slice(0, 40).map((/** @type {string} */ name) => typePicker(name, types)),
        ),
      open > 0 &&
        h(
          "p",
          { class: "bad-news" },
          `${open === 1 ? "1 name needs" : `${open} names need`} an answer first. `,
          h(
            "button",
            { type: "button", class: "link", id: "leave-out", onclick: leaveRestOut },
            "Leave those rows out",
          ),
        ),
      open === 0 &&
        problems.length > 0 &&
        h(
          "details",
          { class: "more", open: !summary },
          h("summary", {}, `${plural(problems.length, "row")} will be skipped`),
          h(
            "ul",
            {},
            problems.slice(0, 20).map((/** @type {string} */ text) => h("li", {}, text)),
            problems.length > 20 && h("li", {}, `And ${problems.length - 20} more.`),
          ),
        ),
    ].filter(Boolean),
  );
}

function readText(/** @type {string} */ text) {
  const table = parseTable(text);
  const rows = state.step === 0 ? unstackClasses(readTicks(table)) : readGrid(table, Object.keys(listedCourses()));
  state.inputs[state.step] = { ...emptyInput(), text, rows, layout: guessLayout(rows, STEPS[state.step].fields) };
  nameButton();
  drawColumns();
  drawResult();
}

function nameButton() {
  const isEmpty = state.step === 1 && state.inputs[1].rows.length === 0;
  $("#load-next").textContent =
    state.step === 1 && state.keepWork
      ? "Add to my school"
      : isEmpty
        ? "Skip, I'll add tests by hand"
        : STEPS[state.step].next;
}

function showStep(/** @type {number} */ number) {
  state.step = number;
  const { title, help, example } = STEPS[state.step];
  $("#load-title").textContent = title;
  $("#load-help").textContent = help;
  $("#paste-box").placeholder = example;
  $("#paste-box").value = state.inputs[state.step].text;
  $("#load-file").value = "";
  nameButton();
  $("#load-back").hidden = state.step === 0;
  $("#use-sample").hidden = state.step !== 0;
  $("#keep-lists").hidden = state.step !== 0 || !state.current;
  drawColumns();
  drawResult();
  $("#paste-box").focus();
}

export function openLoader(/** @type {School} */ school) {
  state = nothingYet();
  state.current = school && !school.isSample ? school : null;
  if (state.current) state.rule = "keep";
  $("#load-dialog").showModal();
  showStep(0);
}

/** What main.js does with what was loaded.
 * @typedef {{ onLoad: (school: School & { skipped: string[] }) => void, onAdd: (result: ReturnType<typeof addToSchool>) => void,
 *   onBackup: (text: string) => boolean, onSample: () => Promise<void>, download: (name: string, type: string, text: string) => void }} Handlers */

export function setUpLoader(/** @type {Handlers} */ { onLoad, onAdd, onBackup, onSample, download }) {
  $("#load-example").onclick = () => download(STEPS[state.step].file, "text/csv", toCsv(STEPS[state.step].table));
  $("#paste-box").oninput = (/** @type {PageEvent} */ event) => readText(event.target.value);
  $("#load-file").onchange = async (/** @type {PageEvent} */ event) => {
    const [file] = event.target.files;
    if (!file) return;
    if (/\.json$/i.test(file.name)) {
      const text = await file.text();
      event.target.value = "";
      if (onBackup(text)) return $("#load-dialog").close();
      return $("#load-result").replaceChildren(h("p", { class: "bad-news" }, "That file isn't a CrunchCast backup."));
    }
    let text = "";
    let problem = "";
    try {
      text = decodeFile(await file.arrayBuffer());
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    $("#paste-box").value = text;
    readText(text);
    if (problem) $("#load-result").replaceChildren(h("p", { class: "bad-news" }, problem));
    event.target.value = ""; // so the same file can be chosen again after a fix
  };
  $("#load-back").onclick = () => showStep(0);
  $("#keep-lists").onclick = () => {
    state.keepLists = true;
    state.keepWork = true;
    showStep(1);
  };
  $("#load-form").onsubmit = (/** @type {PageEvent} */ event) => {
    event.preventDefault();
    if (state.step === 0) {
      state.keepLists = false;
      return showStep(1);
    }
    const lists = state.keepLists
      ? { courses: state.current.courses, problems: [] }
      : importClassLists(state.inputs[0].rows, state.inputs[0].layout);
    const { rows, layout, order } = state.inputs[1];
    const closedDays =
      rows.length > 0 ? [...importDays(state.noSchool, order ?? dateOrder(rows, layout)).days, ...state.holidays] : [];
    $("#load-dialog").close();
    const loaded = {
      courses: withEveryone(lists.courses, state.result.work),
      work: state.result.work,
      closedDays,
      settings:
        state.rule === "keep"
          ? state.current.settings
          : { ...DEFAULT_SETTINGS, ...(state.rule === "two" ? TWO_TESTS : {}) },
      skipped: [
        ...lists.problems.map((text) => `Class lists. ${text}`),
        ...state.result.problems.map((/** @type {string} */ text) => `Tests. ${text}`),
      ],
    };
    return state.keepWork
      ? onAdd(addToSchool(state.current, loaded, newId(), { updateDates: state.updateDates }))
      : onLoad(loaded);
  };
  $("#use-sample").onclick = async () => {
    await onSample();
    $("#load-dialog").close();
  };
}
