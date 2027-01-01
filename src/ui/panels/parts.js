// Pieces that several panels share.

import { daysBetween, formatDate, schoolDaysBetween } from "../../dates.js";
import { holidayOn, isUnsure } from "../../holidays.js";
import { classNames, groupWork } from "../../load.js";
import { h } from "../dom.js";
import { describeChange, plural, whoIsAffected } from "../../words.js";

/** @typedef {import("../../types.js").Swap} Swap */
/** @typedef {import("../../types.js").DateChoice} DateChoice */
/** @typedef {import("../../types.js").Move} Move */
/** @typedef {import("../../types.js").School} School */
/** @typedef {import("../../types.js").Work} Work */

// "3 school days earlier, so less time to prepare". Moving earlier has a cost that crunch days don't show.
export function describeShift(
  /** @type {string} */ from,
  /** @type {string} */ to,
  /** @type {string[]} */ closedDays,
) {
  const count = schoolDaysBetween(from, to, closedDays);
  const days = count > 0 ? plural(count, "school day") : plural(Math.abs(daysBetween(from, to)), "day"); // leaving a no-school day
  return to < from ? `${days} earlier, so less time to prepare` : `${days} later`;
}

// Asks about holidays nobody has said anything about yet, because no test is suggested there
// until somebody does.
export function holidayQuestions(
  /** @type {string[]} */ days,
  /** @type {School} */ school,
  /** @type {(day: string, isOpen: boolean) => void} */ onAnswer,
) {
  return days
    .filter((day) => isUnsure(school, day))
    .map((day) =>
      h(
        "div",
        { class: "reason" },
        h(
          "p",
          {},
          `Is there school on ${formatDate(day)}, ${holidayOn(day)}? No test is suggested then until you say.`,
        ),
        h(
          "div",
          { class: "actions" },
          h("button", { id: `closed-${day}`, onclick: () => onAnswer(day, false) }, "No school"),
          h("button", { id: `open-${day}`, onclick: () => onAnswer(day, true) }, "School is open"),
        ),
      ),
    );
}

export function dateButtons(/** @type {DateChoice[]} */ options, /** @type {(date: string) => void} */ onPick) {
  return h(
    "ol",
    { class: "options" },
    options.map((option) =>
      h(
        "li",
        {},
        h(
          "button",
          { class: "option", id: `pick-${option.date}`, onclick: () => onPick(option.date) },
          h("strong", {}, formatDate(option.date)),
          h("span", {}, option.text),
          h("small", {}, whoIsAffected(option)),
          option.shift && h("small", {}, option.shift),
          option.warning && h("small", { class: "warning" }, option.warning),
        ),
      ),
    ),
  );
}

// "Ratios test, Math 7A, 7B"
export function nameOf(/** @type {Move} */ move, /** @type {School} */ school) {
  const items = school.work.filter((item) => move.ids.includes(item.id));
  return `${items[0].title}, ${classNames(items)}`;
}

export function describeAlone(/** @type {number[]} */ alone) {
  const best = Math.min(...alone);
  return best === 0
    ? "Within a week, neither helps on its own"
    : `Moved alone within a week, neither does better than ${describeChange(best)}`;
}

export function swapButton(
  /** @type {Swap} */ { step, change, alone },
  /** @type {School} */ school,
  /** @type {() => void} */ onPick,
) {
  const [mine, other] = step;
  return h(
    "button",
    { class: "option", id: "pick-swap", onclick: onPick },
    h("strong", {}, `Trade dates with ${nameOf(other, school)}`),
    h("span", {}, `${formatDate(mine.from)} and ${formatDate(mine.to)}`),
    h("span", {}, describeChange(change)),
    h("small", {}, describeAlone(alone)),
  );
}

// The ids of all the work that moves together with this piece.
export function groupOf(/** @type {Work} */ item, /** @type {School} */ school) {
  const sameDay = school.work.filter((other) => other.date === item.date);
  const group = groupWork(sameDay, school.courses).find((items) => items.some((other) => other.id === item.id)) ?? [
    item,
  ];
  return group.map((other) => other.id);
}

export const typeOptions = (/** @type {string} */ chosen) =>
  ["quiz", "project", "test"].map((type) => h("option", { value: type, selected: type === chosen }, type));
