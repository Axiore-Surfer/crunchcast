// The choices under the pasted table: which column is which, and a few questions about it.

import { columnsInOrder, guessLayout } from "../../layout.js";
import { dateOrder } from "../../importer.js";
import { plural } from "../../words.js";
import { $, drawable, element, h } from "../dom.js";
import { drawResult } from "./result.js";
import { nameButton, state, STEPS } from "./state.js";

const OPTIONAL = ["fixed", "type"]; // without a type column, the title is used, as in "Ratios test"
/** @type {(field: string) => field is "section" | "meets"} */
const isSpare = (field) => field === "section" || field === "meets"; // columns most tables don't have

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

export function tick(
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

export function missingColumns() {
  const { columns } = state.inputs[state.step].layout;
  return Object.keys(STEPS[state.step].fields).filter((field) => !OPTIONAL.includes(field) && columns[field] === -1);
}

export function drawColumns() {
  const { rows, layout, order } = state.inputs[state.step];
  // Once there is something to check, make room for it.
  element("textarea", "#paste-box").rows = rows.length === 0 ? 6 : 3;
  $("#load-form .file-link").hidden = rows.length > 0;
  $("#load-example").hidden = rows.length > 0;
  const keepTick =
    state.step === 1 &&
    state.current &&
    state.current.work.length > 0 &&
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
  if (rows.length === 0) return $("#load-columns").replaceChildren(...drawable([keepTick]));
  const width = Math.max(...rows.slice(0, 50).map((row) => row.length));
  const isLists = state.step === 0;

  const pickers = Object.entries(STEPS[state.step].labels)
    .filter(([field]) => field !== "fixed" || width > 4) // no spare column, so nothing to pick
    .filter(([field]) => !isSpare(field) || (width > 2 && !layout.wide))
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
              if (isSpare(field)) layout[field] = column === -1 ? undefined : column;
              else layout.columns[field] = column;
              if (field === "student") delete layout.lastName;
              drawColumns();
              drawResult();
            },
          },
          h("option", { value: -1 }, field === "fixed" || isSpare(field) ? "None" : "Choose a column"),
          Array.from({ length: width }, (_, index) =>
            h(
              "option",
              { value: index, selected: (isSpare(field) ? layout[field] : layout.columns[field]) === index },
              columnName(index),
            ),
          ),
        ),
      ),
    );

  const guessed = dateOrder(rows, layout);
  const isSure = missingColumns().length === 0;
  return $("#load-columns").replaceChildren(
    ...drawable([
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
        { class: "more", open: !isSure || $("#columns-open")?.closest("details")?.open },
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
            Boolean(layout.wide),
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
    ]),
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
