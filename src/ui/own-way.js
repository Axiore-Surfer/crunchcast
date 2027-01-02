import { formatDate, LONG_DATE } from "../dates.js";
import { freeDays } from "../my-days.js";
import { plural } from "../words.js";
import { h } from "./dom.js";

/** @typedef {import("./student-asking.js").Item} Item */

// Some schools let one student move a test. This writes that message, with days that fit them.
/**
 * @param {import("./student-asking.js").Day} day
 * @param {{ shared: import("./student-asking.js").Shared, myWork: Item[], copy: (text: string) => void }} page
 */
export function ownWay(day, { shared, myWork, copy }) {
  const list = day.work.map((item) => item.title).join(", ");
  const rows = day.work.map((item) => {
    const days = freeDays(myWork, item, shared);
    const message =
      `Hi! I have ${plural(day.work.length, "piece")} of work due around ${formatDate(day.date, LONG_DATE)}: ${list}. Could I do ${item.title} for ${item.course} on another day? ` +
      (days.length > 0
        ? `These days would keep me within the limit: ${days.map((date) => formatDate(date)).join(", ")}.`
        : "Is there another day that would suit you?");
    return h(
      "li",
      {},
      h(
        "button",
        { class: "link", id: `own-${item.test}`, onclick: () => copy(message) },
        `Copy a message about ${item.title}`,
      ),
    );
  });
  return h(
    "details",
    { class: "own-way" },
    h("summary", {}, "Or ask one teacher to move only yours"),
    h("p", {}, "If your school allows it. This message goes straight to your teacher, so add your name."),
    h("ul", {}, rows),
  );
}
