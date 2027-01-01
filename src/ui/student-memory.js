// What a student's own phone remembers: their classes, what they asked for, and the
// days they are busy.

import { isRealDate } from "../dates.js";
import { newId } from "../links.js";

const KEY = "crunchcast-my-classes";
const isText = (/** @type {unknown} */ value) => typeof value === "string";

/** What this phone remembers about one school: a random id, the classes, and what was asked for each day.
 * @typedef {{ phone: string, classes: string[], busy: string[], hasObjected?: boolean, requests: Record<string, { id: string, pick: string, work: { title: string, course: string, date: string }[] }> }} Mine */
/** @returns {Mine} */
export function readMine(/** @type {string} */ shareId) {
  try {
    const mine = JSON.parse(localStorage.getItem(KEY) ?? "{}")?.[shareId];
    const requests = Object.entries(mine?.requests ?? {}).filter(
      ([, request]) => isText(request?.id) && Array.isArray(request.work),
    );
    return {
      phone: isText(mine?.phone) ? mine.phone : newId(),
      classes: Array.isArray(mine?.classes) ? mine.classes.filter(isText) : [],
      busy: Array.isArray(mine?.busy) ? mine.busy.filter(isRealDate) : [],
      hasObjected: mine?.hasObjected === true,
      requests: Object.fromEntries(requests),
    };
  } catch {
    return { phone: newId(), classes: [], busy: [], requests: {} };
  }
}

export function saveMine(/** @type {string} */ shareId, /** @type {Mine} */ mine) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? "{}"), [shareId]: mine }));
  } catch {
    // Without storage the page still works, it just forgets the classes.
  }
}
