// Holds the school, saves every change in this browser, and remembers how to undo.

import { isRealDate } from "./dates.js";
import { DEFAULT_SETTINGS } from "./load.js";

export const KEY = "crunchcast-school-v1";
const UNDO_LIMIT = 50;

// Checks a saved school piece by piece, because one bad date would stop the whole app.
// Returns { school, lost }, where lost counts the pieces left out, or null if it isn't a school.
export function repair(saved) {
  const { courses, work, settings } = saved ?? {};
  if (!courses || typeof courses !== "object" || !Array.isArray(work) || !settings?.points) return null;
  let lost = 0;
  const keep = (list, isGood) => (Array.isArray(list) ? list : []).filter((item) => {
    const good = Boolean(item) && isGood(item);
    if (!good) lost += 1;
    return good;
  });
  const isNumber = (value) => Number.isFinite(value) && value >= 0;
  const types = Object.keys(DEFAULT_SETTINGS.points);
  const isText = (value) => typeof value === "string";
  const school = {
    ...saved,
    courses: Object.fromEntries(Object.entries(courses).map(([name, students]) => [name, keep(students, isText)])),
    work: keep(work, (item) => [item.id, item.title].every(isText) && Object.hasOwn(courses, item.course) && types.includes(item.type) && isText(item.date) && isRealDate(item.date)),
    closedDays: keep(saved.closedDays, (day) => isText(day) && isRealDate(day)),
    settings: {
      limit: isNumber(settings.limit) ? settings.limit : DEFAULT_SETTINGS.limit,
      countDayBefore: settings.countDayBefore ?? DEFAULT_SETTINGS.countDayBefore,
      points: Object.fromEntries(types.map((type) => [type, isNumber(settings.points[type]) ? settings.points[type] : DEFAULT_SETTINGS.points[type]])),
    },
  };
  if (saved.asks) {
    school.asks = keep(saved.asks, (ask) => [ask.id, ask.step, ask.title, ask.classes].every(isText) && Array.isArray(ask.ids) && Array.isArray(ask.replyDates)
      && [ask.from, ask.to, ...ask.replyDates].every((date) => isText(date) && isRealDate(date)));
  }
  return { school, lost };
}

export function createStore(onChange) {
  let school = null;
  const past = [];

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(school));
    } catch {
      // Private windows can block storage. The app still works, it just won't remember.
    }
    onChange();
  }

  return {
    get school() { return school; },
    get canUndo() { return past.length > 0; },

    // Reads what was saved last time. Returns "ok", "repaired" (bad pieces were left out),
    // "damaged" (nothing usable, so a copy is kept to the side) or "nothing".
    restore() {
      let text = null;
      try {
        text = localStorage.getItem(KEY);
        if (text === null) return "nothing";
        const repaired = repair(JSON.parse(text));
        if (repaired) {
          school = repaired.school;
          past.length = 0; // undoing would throw away what the other tab did
          return repaired.lost > 0 ? "repaired" : "ok";
        }
      } catch {
        if (text === null) return "nothing"; // storage is blocked
      }
      try {
        localStorage.setItem(`${KEY}-damaged`, text);
      } catch {
        // No room for a copy. The sample still opens.
      }
      return "damaged";
    },

    // Every change makes a new school object, so the old one is safe to keep for undo.
    change(nextSchool) {
      if (school) past.push(school);
      if (past.length > UNDO_LIMIT) past.shift();
      school = nextSchool;
      save();
    },

    undo() {
      if (past.length === 0) return;
      school = past.pop();
      save();
    },
  };
}
