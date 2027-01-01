// The "Load your school" window. It has two steps, class lists and then tests.
// Each step takes pasted cells or a file, guesses which column is which,
// and shows what it understood before anything is loaded.
// Once a school is loaded, its class lists and its dates can both be kept, so a new month
// takes one paste.

import { decodeFile, parseTable } from "../csv.js";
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
  sectionsOf,
  unstackClasses,
  WORK_FIELDS,
} from "../importer.js";
import { holidaysBetween } from "../holidays.js";
import { newId } from "../links.js";
import { EVERYONE, withEveryone } from "../load.js";
import { importDays } from "../read-dates.js";
import { $, h, plural } from "./dom.js";

const STEPS = [
  {
    title: "Paste your class lists",
    help: "Copy the cells from Excel or Google Sheets. Use student codes, not names. Nothing leaves this browser.",
    example: "S001\tMath 7A\nS001\tScience 7B\nS002\tMath 7A",
    fields: CLASS_LIST_FIELDS,
    labels: { student: "Student", course: "Class" },
    next: "Next",
  },
  {
    title: "Paste your tests and projects",
    help: "Copy the cells the same way. Most date styles work.",
    example: "Ratios test\tMath 7A\ttest\t2027-02-11",
    fields: WORK_FIELDS,
    labels: { title: "Title", course: "Class", type: "Type", date: "Date", fixed: "Can't move (optional)" },
    next: "Load school",
  },
];

const OPTIONAL = ["fixed", "type"]; // without a type column, the title is used, as in "Ratios test"

let step = 0;
/** @type {any[]} */
let inputs = []; // for each step: { text, rows, layout, order, types, classes }
let noSchool = ""; // the no-school days as typed
/** @type {any} */
let result = null; // what the current step understood
/** @type {any} */
let current = null; // the school that is loaded now, unless it is the sample
let keepLists = false; // use its class lists
let updateDates = true; // move a test that is loaded already, if the new table has another date
let holidays = new Set(); // the holidays that were ticked
let keepWork = false; // add to its dates instead of replacing them

const listedCourses = () => (keepLists ? current.courses : importClassLists(inputs[0].rows, inputs[0].layout).courses);

function columnLetter(index) {
  return index < 26
    ? String.fromCharCode(65 + index)
    : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26);
}

function columnName(index) {
  const { rows, layout } = inputs[step];
  const first = rows[Math.max(layout.headerRow, 0)][index] || "empty";
  return layout.headerRow !== -1 ? first : `Column ${columnLetter(index)} (${first})`;
}

function tick(id, label, checked, onChange) {
  return h(
    "label",
    { class: "tick" },
    h("input", { type: "checkbox", id, checked, onchange: (event) => onChange(event.target.checked) }),
    label,
  );
}

function drawColumns() {
  const { rows, layout, order } = inputs[step];
  // Once there is something to check, make room for it.
  $("#paste-box").rows = rows.length === 0 ? 6 : 3;
  $("#load-form .file-link").hidden = rows.length > 0;
  const keepTick =
    step === 1 &&
    current?.work.length > 0 &&
    tick(
      "keep-work",
      `Keep the ${plural(current.work.length, "deadline")} already loaded, and add these`,
      keepWork,
      (checked) => {
        keepWork = checked;
        nameButton();
        drawResult();
      },
    );
  if (rows.length === 0) return $("#load-columns").replaceChildren(...[keepTick].filter(Boolean));
  const width = Math.max(...rows.slice(0, 50).map((row) => row.length));
  const isLists = step === 0;

  const pickers = Object.entries(STEPS[step].labels)
    .filter(([field]) => field !== "fixed" || width > 4) // no spare column, so nothing to pick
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
              layout.columns[field] = Number(event.target.value);
              delete layout.lastName;
              drawColumns();
              drawResult();
            },
          },
          h("option", { value: -1 }, field === "fixed" ? "None" : "Choose a column"),
          Array.from({ length: width }, (_, index) =>
            h("option", { value: index, selected: layout.columns[field] === index }, columnName(index)),
          ),
        ),
      ),
    );

  const guessed = dateOrder(rows, layout);
  return $("#load-columns").replaceChildren(
    ...[
      h("div", { class: "pickers" }, pickers),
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
                inputs[step].order = event.target.value || undefined;
                drawResult();
              },
            },
            h("option", { value: "" }, "Choose one"),
            h("option", { value: "month", selected: order === "month" }, "Month first, like 2/14/2027"),
            h("option", { value: "day", selected: order === "day" }, "Day first, like 14/2/2027"),
          ),
        ),
      tick(
        "has-header",
        layout.headerRow > 0 ? `Row ${layout.headerRow + 1} is headings` : "The first row is headings",
        layout.headerRow !== -1,
        (checked) => {
          layout.headerRow = checked ? Math.max(guessLayout(rows, STEPS[step].fields).headerRow, 0) : -1;
          const nothingChosen = Object.values(layout.columns).every((position) => position === -1);
          if (!checked && nothingChosen) layout.columns = columnsInOrder(rows, STEPS[step].fields);
          drawColumns();
          drawResult();
        },
      ),
      isLists &&
        width > 2 &&
        tick("is-wide", "Each student is one row, with classes in the columns after that", layout.wide, (checked) => {
          layout.wide = checked;
          delete layout.classColumns;
          drawResult();
        }),
      !isLists &&
        h(
          "label",
          { class: "field" },
          "No-school days (optional)",
          h("input", {
            id: "no-school",
            value: noSchool,
            placeholder: "Jan 18, Feb 15-19",
            oninput: (event) => {
              noSchool = event.target.value;
              drawResult();
            },
          }),
        ),
      keepTick,
    ].filter(Boolean),
  );
}

// "Homework" could be any size, so the person says what it counts as.
function typePicker(name, choices) {
  return picker(name ? `Count "${name}" as` : "Count work with no type as", name, choices, ["quiz", "project", "test"]);
}

function classPicker(name, choices) {
  const courses = Object.keys(listedCourses())
    .filter((course) => course !== EVERYONE)
    .sort();
  const sections = sectionsOf(name, courses);
  const all = sections.length > 1 ? [[ALL_SECTIONS, `All ${sections.length}: ${sections.join(", ")}`]] : [];
  return picker(`"${name}" is the class`, name, choices, [...all, EVERYONE, ...courses]);
}

function picker(label, name, choices, options) {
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
      h("option", { value: "" }, "Skip it"),
      options.map((option) => {
        const [value, text] = Array.isArray(option) ? option : [option, option];
        return h("option", { value, selected: choices[name] === value }, text);
      }),
    ),
  );
}

// Two things worth asking before the tests are loaded: is a holiday a day off, and did a test
// that is already here get a new date?
function questions() {
  if (step === 0 || result.work.length === 0) return [];
  const dates = result.work.map((item) => item.date).sort();
  const days = holidaysBetween(`${dates[0].slice(0, 7)}-01`, `${dates.at(-1).slice(0, 7)}-31`);
  const changed = keepWork ? changedDates(current, result.work).size : 0;
  return [
    changed > 0 &&
      tick(
        "update-dates",
        `${plural(changed, "deadline")} already loaded on another date. Move ${changed === 1 ? "it" : "them"} to the new one`,
        updateDates,
        (checked) => {
          updateDates = checked;
        },
      ),
    days.length > 0 && h("p", { class: "soft" }, "Is there no school on any of these?"),
    ...days.map(({ date, name }) =>
      tick(`holiday-${date}`, `${name}, ${formatDate(date)}`, holidays.has(date), (checked) => {
        if (checked) holidays.add(date);
        else holidays.delete(date);
      }),
    ),
  ];
}

// Says what was understood, using the first good row as an example.
function drawResult() {
  const { rows, layout, order, types, classes } = inputs[step];
  $("#load-next").disabled = true;
  if (rows.length === 0) {
    // New class lists on their own are fine: a student joined or left.
    const onlyLists = step === 1 && keepWork && !keepLists;
    result = { work: [], problems: [] };
    $("#load-next").disabled = !onlyLists;
    return $("#load-result").replaceChildren(
      ...(onlyLists ? [h("p", { class: "soft" }, "Nothing to add? Load now to change only the class lists.")] : []),
    );
  }
  const missing = Object.keys(STEPS[step].fields).filter(
    (field) => !OPTIONAL.includes(field) && layout.columns[field] === -1,
  );
  if (missing.length > 0) {
    return $("#load-result").replaceChildren(
      h(
        "p",
        { class: "bad-news" },
        `Choose a column for: ${missing.map((field) => STEPS[step].labels[field].toLowerCase()).join(", ")}.`,
      ),
    );
  }

  let summary;
  /** @type {{ days: string[], problems: string[] }} */
  let noSchoolDays = { days: [], problems: [] };
  if (step === 0) {
    result = importClassLists(rows, layout);
    const [course, students] = Object.entries(result.courses)[0] ?? [];
    const total = new Set(Object.values(result.courses).flat()).size;
    summary =
      course &&
      `${plural(total, "student")} in ${plural(Object.keys(result.courses).length, "class")}. For example, ${students[0]} takes ${course}.`;
  } else {
    result = importWork(rows, layout, listedCourses(), { order, types, classes });
    noSchoolDays = importDays(noSchool, order ?? dateOrder(rows, layout));
    const [first] = result.work;
    summary =
      first &&
      `${plural(result.work.length, "deadline")}. For example, ${first.title} for ${first.course} on ${formatDate(first.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.`;
  }

  const { problems, unknownTypes = [], unknownClasses = [] } = result;
  $("#load-next").disabled = !summary;
  return $("#load-result").replaceChildren(
    ...[
      summary ? h("p", { class: "good-news" }, summary) : h("p", { class: "bad-news" }, "No row can be used yet."),
      noSchoolDays.days.length > 0 &&
        h("p", { class: "good-news" }, `No school on ${noSchoolDays.days.map((day) => formatDate(day)).join("; ")}.`),
      ...questions(),
      noSchoolDays.problems.length > 0 && h("p", { class: "bad-news" }, noSchoolDays.problems.join(" ")),
      unknownTypes.length + unknownClasses.length > 0 &&
        h(
          "div",
          { class: "pickers" },
          unknownClasses.slice(0, 40).map((name) => classPicker(name, classes)),
          unknownTypes.slice(0, 40).map((name) => typePicker(name, types)),
        ),
      problems.length > 0 &&
        h(
          "details",
          { class: "more", open: !summary },
          h("summary", {}, `${plural(problems.length, "row")} will be skipped`),
          h(
            "ul",
            {},
            problems.slice(0, 20).map((text) => h("li", {}, text)),
            problems.length > 20 && h("li", {}, `And ${problems.length - 20} more.`),
          ),
        ),
    ].filter(Boolean),
  );
}

function readText(text) {
  const table = parseTable(text);
  const rows = step === 0 ? unstackClasses(table) : table;
  inputs[step] = {
    text,
    rows,
    layout: guessLayout(rows, STEPS[step].fields),
    order: undefined,
    types: {},
    classes: {},
  };
  drawColumns();
  drawResult();
}

function nameButton() {
  $("#load-next").textContent = step === 1 && keepWork ? "Add to my school" : STEPS[step].next;
}

function showStep(number) {
  step = number;
  const { title, help, example } = STEPS[step];
  $("#load-title").textContent = title;
  $("#load-help").textContent = help;
  $("#paste-box").placeholder = example;
  $("#paste-box").value = inputs[step].text;
  $("#load-file").value = "";
  nameButton();
  $("#load-back").hidden = step === 0;
  $("#use-sample").hidden = step !== 0;
  $("#keep-lists").hidden = step !== 0 || !current;
  drawColumns();
  drawResult();
  $("#paste-box").focus();
}

export function openLoader(school) {
  current = school && !school.isSample ? school : null;
  keepLists = false;
  keepWork = false;
  inputs = STEPS.map(() => ({ text: "", rows: [], layout: null, order: undefined, types: {}, classes: {} }));
  noSchool = "";
  updateDates = true;
  holidays = new Set();
  $("#load-dialog").showModal();
  showStep(0);
}

export function setUpLoader({ onLoad, onAdd, onBackup, onSample }) {
  $("#paste-box").oninput = (event) => readText(event.target.value);
  $("#load-file").onchange = async (event) => {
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
    keepLists = true;
    keepWork = true;
    showStep(1);
  };
  $("#load-form").onsubmit = (event) => {
    event.preventDefault();
    if (step === 0) {
      keepLists = false;
      return showStep(1);
    }
    const lists = keepLists
      ? { courses: current.courses, problems: [] }
      : importClassLists(inputs[0].rows, inputs[0].layout);
    const { rows, layout, order } = inputs[1];
    const closedDays =
      rows.length > 0 ? [...importDays(noSchool, order ?? dateOrder(rows, layout)).days, ...holidays] : [];
    $("#load-dialog").close();
    const loaded = {
      courses: withEveryone(lists.courses, result.work),
      work: result.work,
      closedDays,
      skipped: [
        ...lists.problems.map((text) => `Class lists. ${text}`),
        ...result.problems.map((text) => `Tests. ${text}`),
      ],
    };
    return keepWork ? onAdd(addToSchool(current, loaded, newId(), { updateDates })) : onLoad(loaded);
  };
  $("#use-sample").onclick = async () => {
    await onSample();
    $("#load-dialog").close();
  };
}
