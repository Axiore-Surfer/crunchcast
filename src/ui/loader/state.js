// What the "Load your school" window asks in its two steps, and what it knows so far.

import { CLASS_LIST_FIELDS, WORK_FIELDS } from "../../layout.js";
import { importClassLists } from "../../importer.js";
import { isLetterDay, letterNumber } from "../../timetable.js";
import { $ } from "../dom.js";

/** @typedef {import("../../types.js").School} School */
/** @typedef {import("../../types.js").Work} Work */
/** @typedef {import("../../layout.js").Layout} Layout */
/** @typedef {{ title: string, help: string, example: string, fields: Record<string, string[]>, labels: Record<string, string>,
 *   next: string, file: string, table: string[][] }} StepText */
/** One pasted table, how it is read, and what the person chose for words we don't know.
 * @typedef {{ text: string, rows: string[][], layout: Layout, order: string | undefined,
 *   types: Record<string, string | null>, classes: Record<string, string | null> }} Input */
/** What one step understood. Class lists fill in the first few, and tests the others.
 * @typedef {{ problems: string[], ranges?: string[], courses?: Record<string, string[]>, merged?: string[], meets?: Record<string, number[]>,
 *   work: Work[], unknownTypes?: string[], unknownClasses?: string[], unanswered?: { types: string[], classes: string[] } }} Result */
/** @typedef {{ step: number, inputs: Input[], result: Result, current: School | null, guessedDate: string | null, noSchool: string, holidays: Set<string>,
 *   firstADay: string, keepLists: boolean, keepWork: boolean, rule: string, updateDates: boolean }} State */

/** @type {StepText[]} */
export const STEPS = [
  {
    title: "Paste your class lists",
    help: "In Excel or Google Sheets, select two columns, student and class, and copy them. Then paste here. Use codes instead of names. Nothing leaves this browser.",
    example: "S001\tMath 7A\nS001\tScience 7B\nS002\tMath 7A",
    fields: CLASS_LIST_FIELDS,
    labels: {
      student: "Student",
      course: "Class",
      section: "Section or period (optional)",
      meets: "Days it meets (optional)",
    },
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
    help: "Copy the title, class, type and date columns the same way, or paste a whole wall calendar. Most date styles work.",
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

/** @type {() => Input} */
export const emptyInput = () => ({
  text: "",
  rows: [],
  layout: { headerRow: -1, columns: {} },
  order: undefined,
  types: {},
  classes: {},
});

// What the window knows. openLoader starts it again each time.
/** @type {State} */
export const state = nothingYet();

/** @returns {State} */
function nothingYet() {
  return {
    step: 0,
    inputs: STEPS.map(emptyInput),
    result: { problems: [], work: [] }, // what the current step understood
    current: null, // the school that is loaded now, unless it is the sample
    guessedDate: null, // in the month of a pasted wall calendar without a title
    noSchool: "", // the no-school days as typed
    holidays: new Set(), // the holidays that were ticked
    firstADay: "", // a date that is an A day, if the class lists have A and B days
    keepLists: false, // use the loaded school's class lists
    keepWork: false, // add to its dates instead of replacing them
    rule: "points", // or "two" for two tests a day, or "keep" for the rule that is there
    updateDates: true, // move a test that is loaded already, if the new table has another date
  };
}

export function startAgain(/** @type {School | null} */ current) {
  Object.assign(state, nothingYet(), { current }, current && { rule: "keep" });
}

/** @returns {ReturnType<typeof importClassLists>} */
export function readLists() {
  if (state.keepLists && state.current) return { courses: state.current.courses, problems: [], merged: [], meets: {} };
  return importClassLists(state.inputs[0].rows, state.inputs[0].layout);
}

// How many rotating days the class lists use: 2 for A and B. 0 if they have none.
export function rotatingDays(/** @type {Record<string, number[]>} */ meets) {
  const letters = Object.values(meets).flat().filter(isLetterDay);
  return letters.length > 0 ? Math.max(2, letterNumber(Math.max(...letters))) : 0;
}

export function nameButton() {
  const isEmpty = state.step === 1 && state.inputs[1].rows.length === 0;
  $("#load-next").textContent =
    state.step === 1 && state.keepWork
      ? isEmpty && !state.keepLists
        ? "Change only the class lists"
        : "Add to my school"
      : isEmpty
        ? "Skip, I'll add tests by hand"
        : STEPS[state.step].next;
}
