// Says what was understood from the pasted table, and asks about what wasn't.

import { formatDate } from "../../dates.js";
import { holidaysBetween } from "../../holidays.js";
import { ALL_SECTIONS, dateOrder, importWork, SKIP, TWO_DATES, UNTYPED } from "../../importer.js";
import { changedDates } from "../../merge.js";
import {
  countBlanks,
  findSpareSection,
  mayBeHeadings,
  withKnownHeadings,
  guessLayout,
  CLASS_LIST_FIELDS,
} from "../../layout.js";
import { sectionsOf, withDigits } from "../../class-names.js";
import { EVERYONE, withoutSection } from "../../load.js";
import { importDays } from "../../read-dates.js";
import { isShortFor } from "../../class-names.js";
import { isNamedLists, isWeekGrid } from "../../table-shapes.js";
import { plural } from "../../words.js";
import { $, drawable, element, h } from "../dom.js";
import { letterName } from "../../timetable.js";
import { drawColumns, missingColumns, tick } from "./columns.js";
import { nameButton, readLists, rotatingDays, state, STEPS } from "./state.js";

/** @typedef {import("../../types.js").Work} Work */
/** @typedef {import("../dom.js").PageEvent} PageEvent */

// "Homework" could be any size, so the person says what it counts as.
function typePicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const label = name.startsWith(UNTYPED)
    ? `"${name.slice(UNTYPED.length)}" has no type. Count it as`
    : `Count "${name}" as`;
  // If every title says what it is, like "Ratios test", there is nothing left to ask.
  const isClear = !choices[name] && !state.result.unanswered?.types.includes(name);
  return picker(label, name, choices, ["quiz", "project", "test"], isClear ? "What the title says" : "Choose one");
}

// With many tests and no types at all, one answer can do for all of them.
function allTypesPicker(/** @type {string[]} */ names, /** @type {Record<string, string | null>} */ choices) {
  const untyped = names.filter((name) => name.startsWith(UNTYPED));
  if (untyped.length < 3) return null;
  const setAll = (/** @type {PageEvent} */ event) => {
    for (const name of untyped) choices[name] = event.target.value || null;
    drawResult();
  };
  return h(
    "label",
    { class: "field" },
    `${untyped.length} have no type. Count all of them as`,
    h(
      "select",
      { id: "all-types", onchange: setAll },
      h("option", { value: "" }, "Choose, or answer each one below"),
      ["quiz", "project", "test"].map((type) => h("option", { value: type }, type)),
    ),
  );
}

// "Algebra" when the list has "Algebra (1)" and "Algebra (2)" almost always means both, so that is
// filled in, and the person can change it.
function fillSections(/** @type {string[]} */ names, /** @type {Record<string, string | null>} */ choices) {
  const courses = Object.keys(readLists().courses);
  const isPeriodOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    / \([^()]*\)$/.test(course) &&
    (withoutSection(course).toLowerCase() === name || isShortFor(name, withoutSection(course)));
  // "Bio" is "Bio - Lee" when no other class starts that way. "Art" is not "Art History".
  const isMoreOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    course.toLowerCase().startsWith(name) && /^\s*[-–—(:,/]/.test(course.slice(name.length));
  const isSameOf = (/** @type {string} */ course, /** @type {string} */ name) =>
    withDigits(course) === withDigits(name);
  let found = false;
  for (const name of names.filter((one) => !Object.hasOwn(choices, one))) {
    const sections = sectionsOf(name, courses);
    if (
      sections.length === 1 &&
      (isMoreOf(sections[0], name) ||
        isSameOf(sections[0], name) ||
        isShortFor(name, sections[0]) ||
        isShortFor(sections[0], name))
    )
      [choices[name], found] = [sections[0], true];
    if (
      sections.length > 1 &&
      new Set(sections.map(withoutSection)).size === 1 &&
      sections.every((course) => isPeriodOf(course, name))
    )
      [choices[name], found] = [ALL_SECTIONS, true];
  }
  return found;
}

function classPicker(/** @type {string} */ name, /** @type {Record<string, string | null>} */ choices) {
  const courses = Object.keys(readLists().courses)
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

// Things in the table that only the person can know: did merged cells leave gaps, which column is
// the period, and when the A and B days start.
function tableQuestions() {
  const input = state.inputs[state.step];
  const { rows, layout } = input;
  const redraw = (/** @type {Partial<import("./state.js").Layout>} */ change) => {
    input.layout = { ...layout, ...change };
    drawColumns();
    drawResult();
  };
  const isHeading = state.step === 0 && mayBeHeadings(rows, layout);
  const blanks = countBlanks(rows, layout);
  const spare = state.step === 0 ? findSpareSection(rows, layout) : -1;
  const days = state.step === 0 ? rotatingDays(state.result.meets ?? {}) : 0;
  return [
    isHeading &&
      h(
        "p",
        { class: "bad-news" },
        `Is the first row, "${rows[0].filter(Boolean).slice(0, 3).join(", ")}", a heading? It counts as a student now. `,
        h(
          "button",
          {
            type: "button",
            class: "link",
            id: "is-heading",
            onclick: () => {
              input.rows = withKnownHeadings(rows);
              redraw(guessLayout(input.rows, CLASS_LIST_FIELDS));
            },
          },
          "Yes, it's a heading",
        ),
      ),
    blanks > 0 &&
      tick(
        "fill-blanks",
        `${plural(blanks, "row")} with an empty cell. Use the one above it, as with merged cells`,
        Boolean(layout.fill),
        (fill) => redraw({ fill }),
      ),
    spare !== -1 &&
      h(
        "p",
        { class: "soft" },
        `"${rows[layout.headerRow][spare]}" isn't used. Does it say which period or group a student is in? `,
        h(
          "button",
          { type: "button", class: "link", id: "use-section", onclick: () => redraw({ section: spare }) },
          "Yes, use it",
        ),
      ),
    days > 0 &&
      h(
        "label",
        { class: "field" },
        `These classes have A ${days === 2 ? "and" : "to"} ${letterName(10 + days)} days. Which date is an A day?`,
        h("input", {
          type: "date",
          id: "first-a-day",
          value: state.firstADay,
          onchange: (event) => {
            state.firstADay = event.target.value;
            drawResult();
          },
        }),
      ),
  ];
}

// Two things worth asking before the tests are loaded: is a holiday a day off, and did a test
// that is already here get a new date?
function questions() {
  if (state.step === 0 || state.result.work.length === 0) return [];
  const dates = state.result.work.map((item) => item.date).sort();
  const days = holidaysBetween(`${dates[0].slice(0, 7)}-01`, `${dates[dates.length - 1].slice(0, 7)}-31`);
  const changed = state.keepWork && state.current ? changedDates(state.current, state.result.work).size : 0;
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
    days.length > 0 &&
      h("p", { class: "soft" }, "Tick the days with no school. No test is suggested on a holiday until you know."),
    ...days.map(({ date, name }) =>
      tick(`holiday-${date}`, `${name}, ${formatDate(date)}`, state.holidays.has(date), (checked) => {
        if (checked) state.holidays.add(date);
        else state.holidays.delete(date);
      }),
    ),
  ];
}

// Says what was understood, using the first good row as an example.
export function drawResult() {
  const { rows, layout, order, types, classes } = state.inputs[state.step];
  element("button", "#load-next").disabled = true;
  if (rows.length === 0) {
    // New class lists on their own are fine: a student joined or left.
    const onlyLists = state.step === 1 && state.keepWork && !state.keepLists;
    state.result = { work: [], problems: [] };
    const byHand = state.step === 1 && !state.keepWork; // a school can start empty, and add tests on the calendar
    element("button", "#load-next").disabled = !onlyLists && !byHand;
    nameButton();
    return $("#load-result").replaceChildren(
      ...(onlyLists
        ? [h("p", { class: "soft" }, "Your tests, votes and answers stay. Paste more tests if you have any.")]
        : []),
    );
  }
  if (state.step === 1 && isWeekGrid(rows)) {
    return $("#load-result").replaceChildren(
      h(
        "p",
        { class: "bad-news" },
        "This looks like a wall calendar, but the numbers don't fit a month near today. Write the month above it, as in February 2027, and paste again. Or paste a list: title, class, type and date.",
      ),
    );
  }
  if (state.step === 0 && isNamedLists(rows)) {
    return $("#load-result").replaceChildren(
      h(
        "p",
        { class: "bad-news" },
        "This looks like a class with its students on one line. Paste one row for each student instead: student, then class.",
      ),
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
  let isWaiting; // for the date of an A day, or to know how the dates are written
  /** @type {{ days: string[], problems: string[] }} */
  let noSchoolDays = { days: [], problems: [] };
  if (state.step === 0) {
    const lists = readLists();
    state.result = { ...lists, work: [] };
    const { courses, meets } = lists;
    const [course, students] = Object.entries(courses)[0] ?? [];
    const total = new Set(Object.values(courses).flat()).size;
    summary =
      course &&
      `${plural(total, "student")} in ${plural(Object.keys(courses).length, "class")}. For example, ${students[0]} takes ${course}.`;
    isWaiting = rotatingDays(meets) > 0 && !state.firstADay;
  } else {
    isWaiting = !order && dateOrder(rows, layout) === "unclear"; // is 2/3 in February or March?
    const read = () => importWork(rows, layout, readLists().courses, { order, types, classes });
    state.result = read();
    if (fillSections(state.result.unknownClasses ?? [], classes)) state.result = read();
    noSchoolDays = importDays(state.noSchool, order ?? dateOrder(rows, layout));
    const [first] = state.result.work;
    summary =
      first &&
      `${plural(state.result.work.length, "deadline")}. For example, ${first.title} for ${first.course} on ${formatDate(first.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.`;
  }

  const {
    problems: all,
    merged = [],
    ranges = [],
    unknownTypes = [],
    unknownClasses = [],
    unanswered = { types: [], classes: [] },
  } = state.result;
  // Those rows are fine. They only wait for the question above about how dates are written.
  const problems = isWaiting ? all.filter((text) => !text.includes(TWO_DATES)) : all;
  const waitsForOrder = problems.length < all.length;
  const open = unanswered.types.length + unanswered.classes.length;
  element("button", "#load-next").disabled = !summary || open > 0 || isWaiting;
  const leaveRestOut = () => {
    for (const name of unanswered.types) types[name] = SKIP;
    for (const name of unanswered.classes) classes[name] = SKIP;
    drawResult();
    const next = element("button", "#load-next");
    (next.disabled ? element("textarea", "#paste-box") : next).focus();
  };
  return $("#load-result").replaceChildren(
    ...drawable([
      waitsForOrder
        ? h(
            "p",
            {},
            `Are your dates like 2/14 or like 14/2? Choose above, and ${plural(all.length - problems.length, "more row")} can be read.`,
          )
        : summary
          ? h("p", { class: "good-news" }, summary)
          : h("p", { class: "bad-news" }, "No row can be used yet."),
      merged.length > 0 &&
        h(
          "p",
          { class: "soft" },
          `Counted as one class, because many students have it in more than one period: ${merged.join(", ")}.`,
        ),
      ranges.length > 0 &&
        h(
          "p",
          { class: "soft" },
          `On more than one day, so counted on the first: ${ranges.slice(0, 6).join(", ")}${ranges.length > 6 ? ", and more" : ""}.`,
        ),
      state.step === 1 &&
        state.guessedDate &&
        h(
          "p",
          {},
          `Read as ${formatDate(state.guessedDate, { month: "long", year: "numeric" })}, the nearest month that fits. If it's another one, write its name above the calendar and paste again.`,
        ),
      noSchoolDays.days.length > 0 &&
        h("p", { class: "good-news" }, `No school on ${noSchoolDays.days.map((day) => formatDate(day)).join("; ")}.`),
      ...tableQuestions(),
      ...questions(),
      noSchoolDays.problems.length > 0 && h("p", { class: "bad-news" }, noSchoolDays.problems.join(" ")),
      unknownTypes.length + unknownClasses.length > 0 &&
        h(
          "div",
          { class: "pickers" },
          unknownClasses.slice(0, 40).map((name) => classPicker(name, classes)),
          allTypesPicker(unknownTypes, types),
          unknownTypes.slice(0, 40).map((name) => typePicker(name, types)),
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
            problems.slice(0, 20).map((text) => h("li", {}, text)),
            problems.length > 20 && h("li", {}, `And ${problems.length - 20} more.`),
          ),
        ),
    ]),
  );
}
