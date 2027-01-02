// One test: better dates for it, a trade, and ways to change it.

import { tryDates } from "../../effects.js";
import { classWithoutLesson, dayProblem, suggestDates } from "../../suggest.js";
import { findSwap } from "../../trades.js";
import { askedIds } from "../../answers.js";
import { formatDate, monthOf, monthRows, schoolDaysBetween } from "../../dates.js";
import { weekChange } from "../../weeks.js";
import { letterDays, letterName, describeDay } from "../../timetable.js";
import { $, h, heading, dayTicks } from "../dom.js";
import { describeChange, describeEffect, plural, whyAgainst, capital } from "../../words.js";
import { busyDays, votesAbout } from "../../votes.js";
import { dateButtons, describeShift, swapButton, typeOptions } from "./parts.js";
import { classNames } from "../../load.js";

/** @typedef {import("../../types.js").DateOption} DateOption */
/** @typedef {import("../../types.js").App} App */
/** @typedef {import("../../types.js").Work} Work */

const MANY_STUDENTS = 400; // above this, looking for a trade would slow down every click

// The calendar shows a number on every day, so if one that isn't suggested looks better, say why.
function furtherNote(/** @type {App} */ app, /** @type {Work[]} */ items, /** @type {DateOption[]} */ options) {
  const from = items[0].date;
  const visible = monthRows(app.view.month)
    .flat()
    .filter((date) => app.dateProblem(date) === null);
  const [best] = tryDates(app.school, items, visible).sort((a, b) => a.change - b.change);
  if (!best || best.change >= (options[0]?.change ?? 0)) return null;
  const tooMany = weekChange(app.school, [{ ids: items.map((item) => item.id), from, to: best.date }]);
  if (tooMany > 0)
    return `${formatDate(best.date)} would clear more (${describeChange(best.change)}), but ${plural(tooMany, "student")} would go over ${app.school.settings.weekLimit} tests and projects that week.`;
  const away = dayProblem(app.school, [{ ids: items.map((item) => item.id), from, to: best.date }]);
  if (away)
    return `${formatDate(best.date)} would clear more (${describeChange(best.change)}), but ${away.replace(/^That/, "that")}`;
  const days = plural(schoolDaysBetween(from, best.date, app.school.closedDays), "school day");
  const { maxEarlier } = app.school.settings;
  return `${formatDate(best.date)} would clear more (${describeChange(best.change)}), but it is ${days} ${best.date < from ? `earlier. Your school's limit is ${maxEarlier}` : "later. Suggestions stay within a week"}.`;
}

// Tests can only be on days the class has a lesson, and some classes don't meet every day.
function meetingDays(/** @type {App} */ app, /** @type {Work[]} */ items) {
  const courses = items.map((item) => item.course);
  const { meets = {} } = app.school;
  const known = courses.map((course) => meets[course]).find(Boolean) ?? [];
  // Nothing saved means every day.
  const ticked = (/** @type {number[]} */ all) => {
    const days = known.filter((day) => all.includes(day));
    return days.length > 0 ? days : all;
  };
  const letters = letterDays(app.school.rotation);
  return h(
    "fieldset",
    {},
    h("legend", {}, courses.length === 1 ? `${courses[0]} meets on` : "These classes meet on"),
    dayTicks("meets", ticked([1, 2, 3, 4, 5]), (days) => app.setMeetingDays(courses, days, "weekdays")),
    letters.length > 0 &&
      dayTicks(
        "meets",
        ticked(letters),
        (days) => app.setMeetingDays(courses, days, "letters"),
        letters.map((day) => ({ day, label: letterName(day) })),
      ),
  );
}

const SUGGESTIONS = 3;

// The best dates, with what students said against each. Between two that do as much, the one
// nobody is against comes first.
function datesFor(/** @type {App} */ app, /** @type {Work[]} */ items) {
  const ids = items.map((item) => item.id);
  const busyOn = busyDays(app.school);
  return suggestDates(app.school, items, app.today, Infinity)
    .map((option) => {
      const vote = votesAbout(app.school, [{ ids, from: items[0].date, to: option.date }], app.today);
      // Others may have said they are busy then, without knowing about this change.
      const busy = vote?.busy ? 0 : (busyOn.get(option.date) ?? 0);
      const against = [
        vote?.against && capital(whyAgainst(vote)),
        busy > 0 && `${busy} students said they are busy then`,
      ];
      return { ...option, votes: (vote?.against ?? 0) + busy, against: against.filter(Boolean).join(". ") };
    })
    .sort((a, b) => a.change - b.change || a.votes - b.votes)
    .slice(0, SUGGESTIONS);
}

export function workPanel(/** @type {App} */ app) {
  const { school } = app;
  const group = school.work.filter((item) => app.view.workIds?.includes(item.id));
  const items = app.selectedWork();
  const [first] = items;
  const ids = items.map((item) => item.id);
  const students = new Set(items.flatMap((item) => school.courses[item.course])).size;
  const options = items.some((item) => item.fixed)
    ? []
    : datesFor(app, items).map(({ against, ...option }) => ({
        ...option,
        text: describeEffect(option),
        shift: describeShift(first.date, option.date, school.closedDays),
        warning: against,
      }));
  const isFixed = items.some((item) => item.fixed);
  const note = isFixed || app.view.scope || first.date < app.today ? null : furtherNote(app, items, options);
  const canTrade = !isFixed && !app.view.scope && !app.isAsked([{ ids, from: first.date, to: first.date }]);
  const isBig = app.studentCount > MANY_STUDENTS;
  const swap =
    canTrade && !isBig
      ? findSwap(school, { month: monthOf(first.date), today: app.today, ids, skip: askedIds(school) })
      : null;
  const away = classWithoutLesson(school, items, first.date);
  const dateInput = /** @type {HTMLInputElement} */ (h("input", { type: "date", id: "move-date", value: first.date }));
  return [
    heading(first.title, app),
    h("p", { class: "soft" }, `${classNames(items)}. ${formatDate(first.date)}. ${plural(students, "student")}.`),
    away && h("p", { class: "bad-news" }, `${away} doesn't meet on ${describeDay(school, first.date)}.`),
    group.length > 1 &&
      h(
        "label",
        { class: "field" },
        "Move",
        h(
          "select",
          { id: "class-scope", onchange: (event) => app.setScope(event.target.value) },
          h("option", { value: "" }, "All classes together"),
          group.map((item) =>
            h("option", { value: item.id, selected: item.id === app.view.scope }, `Only ${item.course}`),
          ),
        ),
      ),
    swap && [h("h3", {}, "Better as a swap"), swapButton(swap, school, () => app.planTrade(swap))],
    isFixed
      ? h("p", {}, "This date is locked, so it stays where it is.")
      : options.length
        ? [
            h("h3", {}, swap ? "Or move it alone" : "Better dates within a week"),
            dateButtons(options, (date) => app.move(ids, date)),
          ]
        : h(
            "p",
            {},
            first.date < app.today
              ? "This has already happened, so there is nothing to move."
              : "No date within a week is better, looking only at months with work loaded.",
          ),
    canTrade &&
      isBig &&
      first.date > app.today &&
      h("button", { id: "look-for-trade", class: "quiet", onclick: () => app.lookForTrade(ids) }, "Look for a trade"),
    !isFixed && first.date >= app.today && h("p", { class: "soft phone-only" }, "Or tap a day above to move it there."),
    note && h("p", { class: "soft small" }, note),
    h(
      "details",
      {
        class: "more",
        open:
          $("#more-options")?.closest("details")?.open &&
          /^(toggle-fixed|meets-\d+)$/.test(document.activeElement?.id ?? ""),
      },
      h("summary", { id: "more-options" }, "More options"),
      !isFixed &&
        h(
          "form",
          {
            class: "inline",
            onsubmit: (event) => {
              event.preventDefault();
              app.move(ids, dateInput.value);
            },
          },
          h("label", { class: "field" }, "Another date", dateInput),
          h("button", { id: "move-button" }, "Move"),
        ),
      meetingDays(app, items),
      h(
        "form",
        {
          class: "edit",
          onsubmit: (event) => {
            event.preventDefault();
            const { title, type } = event.target.elements;
            app.editWork(ids, { title: title.value.trim() || first.title, type: type.value });
          },
        },
        h(
          "label",
          { class: "field" },
          "Title",
          h("input", { id: "edit-title", name: "title", value: first.title, required: true }),
        ),
        h(
          "div",
          { class: "inline" },
          h(
            "label",
            { class: "field" },
            "Type",
            h("select", { id: "edit-type", name: "type" }, typeOptions(first.type)),
          ),
          h("button", { id: "save-edit" }, "Save"),
        ),
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { id: "toggle-fixed", onclick: () => app.toggleFixed(ids) },
          isFixed ? "Unlock this date" : "Lock this date",
        ),
        h("button", { id: "delete-work", onclick: () => app.deleteWork(ids) }, "Delete"),
      ),
    ),
  ];
}
