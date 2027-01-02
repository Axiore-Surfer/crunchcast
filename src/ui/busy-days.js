// The question about a student's games, shows and trips. It stands before any choice, because only they
// know about those, and it only names the days that changes would move their own tests to.

import { formatDate, isRealDate } from "../dates.js";
import { h } from "./dom.js";

const MOST_DAYS = 20;

/**
 * @param {{ days: string[], busy: string[], now: string, setBusy: (day: string, isOn: boolean) => void }} options
 *   days: where tests could move, busy: the days they ticked or added
 */
export function busyBox({ days, busy, now, setBusy }) {
  const choices = [...new Set([...days, ...busy])].filter((day) => day >= now).sort();
  return h(
    "fieldset",
    { class: "busy-days" },
    h("legend", {}, "Which days do you have a game, show or trip?"),
    h(
      "p",
      { class: "soft" },
      choices.length > 0
        ? "Tests could move to these days. Tick any that don't suit you."
        : "No test calendar knows about those, so add them here.",
    ),
    h(
      "div",
      { class: "class-picker" },
      choices.map((day) =>
        h(
          "label",
          {},
          h("input", {
            type: "checkbox",
            id: `busy-${day}`,
            checked: busy.includes(day),
            onchange: (event) => setBusy(day, event.target.checked),
          }),
          formatDate(day),
        ),
      ),
      h(
        "label",
        { class: "other-day" },
        "Another day",
        h("input", {
          type: "date",
          id: "add-busy",
          onchange: (event) => {
            const day = event.target.value;
            if (isRealDate(day) && day >= now && busy.length < MOST_DAYS) setBusy(day, true);
          },
        }),
      ),
    ),
  );
}
