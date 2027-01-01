// Pieces that several panels share.

import { daysBetween, formatDate, schoolDaysBetween } from "../../dates.js";
import { classNames, groupWork } from "../../load.js";
import { h } from "../dom.js";
import { describeChange, plural, whoIsAffected } from "../../words.js";

// "3 school days earlier, so less time to prepare". Moving earlier has a cost that crunch days don't show.
export function describeShift(from, to, closedDays) {
  const count = schoolDaysBetween(from, to, closedDays);
  const days = count > 0 ? plural(count, "school day") : plural(Math.abs(daysBetween(from, to)), "day"); // leaving a no-school day
  return to < from ? `${days} earlier, so less time to prepare` : `${days} later`;
}

export function dateButtons(options, onPick) {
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
        ),
      ),
    ),
  );
}

// "Ratios test, Math 7A, 7B"
export function nameOf(move, school) {
  const items = school.work.filter((item) => move.ids.includes(item.id));
  return `${items[0].title}, ${classNames(items)}`;
}

export function describeAlone(alone) {
  const best = Math.min(...alone);
  return best === 0
    ? "Within a week, neither helps on its own"
    : `Moved alone within a week, neither does better than ${describeChange(best)}`;
}

export function swapButton({ step, change, alone }, school, onPick) {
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
export function groupOf(item, school) {
  const sameDay = school.work.filter((other) => other.date === item.date);
  const group = groupWork(sameDay, school.courses).find((items) => items.some((other) => other.id === item.id)) ?? [
    item,
  ];
  return group.map((other) => other.id);
}

export const typeOptions = (chosen) =>
  ["quiz", "project", "test"].map((type) => h("option", { value: type, selected: type === chosen }, type));
