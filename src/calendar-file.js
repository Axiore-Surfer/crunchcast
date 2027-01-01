// A calendar file (.ics) with a student's own tests, for the calendar app on their phone.
// Each test is an all-day event. Its id comes from its name, so importing a newer file moves it
// in apps that update events, instead of adding it twice.

import { addDays } from "./dates.js";

const MOST_BYTES = 74; // longer lines go on in the next one, after a space

const escape = (/** @type {string} */ text) => text.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

// Cuts between whole characters, never inside one, because "é" is two bytes.
function fold(/** @type {string} */ line) {
  const size = (/** @type {string} */ text) => new TextEncoder().encode(text).length;
  const lines = [""];
  for (const letter of line) {
    if (size(lines[lines.length - 1] + letter) > MOST_BYTES) lines.push(" ");
    lines[lines.length - 1] += letter;
  }
  return lines.join("\r\n");
}

/**
 * @param {{ title: string, course: string, type: string, date: string }[]} work
 * @param {string} now the time it was made, as in "20270201T080000Z"
 * @param {string} [from] only tests from this day on. The others still count for the ids, so a
 *   "Vocab quiz" keeps its own id after the one before it has passed.
 */
export function calendarFile(work, now, from = "") {
  const day = (/** @type {string} */ date) => date.replaceAll("-", "");
  const seen = new Map(); // two tests can have one name
  const events = work.flatMap(({ title, course, type, date }) => {
    const name = `${course} ${title}`;
    seen.set(name, (seen.get(name) ?? 0) + 1);
    if (date < from) return [];
    return [
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(name)}-${seen.get(name)}@crunchcast`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${day(date)}`,
      `DTEND;VALUE=DATE:${day(addDays(date, 1))}`,
      `SUMMARY:${escape(`${title} (${course})`)}`,
      `DESCRIPTION:${type}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CrunchCast//EN", ...events, "END:VCALENDAR", ""]
    .map(fold)
    .join("\r\n");
}
