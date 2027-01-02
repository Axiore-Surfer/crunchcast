// Holds the school, saves every change in this browser, and remembers how to undo.

import { keepLinks } from "./kept-links.js";
import { isRealDate } from "./dates.js";
import { isFormLink } from "./form.js";
import { repliesUrl } from "./replies.js";
import { DEFAULT_SETTINGS } from "./load.js";
import { isDayNumber, isRotation } from "./timetable.js";

/** @typedef {import("./types.js").School} School */

export const KEY = "crunchcast-school-v1";
const UNDO_LIMIT = 50;

// Checks a saved school piece by piece, because one bad date would stop the whole app.
// Returns { school, lost }, where lost counts the pieces left out, or null if it isn't a school.
export function repair(/** @type {any} */ saved) {
  const { courses, work, settings } = saved ?? {};
  if (!courses || typeof courses !== "object" || !Array.isArray(work) || !settings?.points) return null;
  let lost = 0;
  const keep = (/** @type {unknown} */ list, /** @type {(item: any) => unknown} */ isGood) =>
    (Array.isArray(list) ? list : []).filter((item) => {
      let good = false;
      try {
        good = Boolean(item) && Boolean(isGood(item));
      } catch {
        // Something inside it has the wrong shape altogether.
      }
      if (!good) lost += 1;
      return good;
    });
  const isNumber = (/** @type {unknown} */ value) => Number.isFinite(value) && Number(value) >= 0;
  /** @type {import("./types.js").WorkType[]} */
  const types = ["quiz", "project", "test"];
  const isText = (/** @type {unknown} */ value) => typeof value === "string";
  const isTexts = (/** @type {unknown} */ value) => Array.isArray(value) && value.every(isText);
  const isDate = (/** @type {unknown} */ value) => typeof value === "string" && isRealDate(value);
  const isCount = (/** @type {unknown} */ value) => Number.isInteger(value) && Number(value) >= 0;
  const ids = new Set();
  const isNew = (/** @type {{ id: string }} */ { id }) => !ids.has(id) && ids.add(id); // two pieces with one id would move together
  for (const students of Object.values(courses)) if (!Array.isArray(students)) lost += 1;
  const school = {
    ...saved,
    courses: Object.fromEntries(Object.entries(courses).map(([name, students]) => [name, keep(students, isText)])),
    work: keep(
      work,
      (item) =>
        [item.id, item.title].every(isText) &&
        Object.hasOwn(courses, item.course) &&
        types.includes(item.type) &&
        isDate(item.date) &&
        isNew(item),
    ),
    closedDays: keep(saved.closedDays, isDate),
    settings: {
      limit: isNumber(settings.limit) ? settings.limit : DEFAULT_SETTINGS.limit,
      maxEarlier: isNumber(settings.maxEarlier) ? settings.maxEarlier : DEFAULT_SETTINGS.maxEarlier,
      weekLimit: isNumber(settings.weekLimit) ? settings.weekLimit : DEFAULT_SETTINGS.weekLimit,
      countDayBefore:
        typeof settings.countDayBefore === "boolean" ? settings.countDayBefore : DEFAULT_SETTINGS.countDayBefore,
      points: Object.fromEntries(
        types.map((type) => [
          type,
          isNumber(settings.points[type]) ? settings.points[type] : DEFAULT_SETTINGS.points[type],
        ]),
      ),
    },
  };
  const isDue = (/** @type {unknown} */ due) =>
    Array.isArray(due) && isDate(due[0]) && isText(due[1]) && isCount(due[2]);
  if (saved.asks) {
    school.asks = keep(
      saved.asks,
      (ask) =>
        [ask.id, ask.step, ask.title, ask.classes].every(isText) &&
        Array.isArray(ask.ids) &&
        ask.ids.every(isText) &&
        Array.isArray(ask.replyDates) &&
        Array.isArray(ask.dates) &&
        [ask.from, ask.to, ...ask.replyDates, ...ask.dates].every(isDate) &&
        [ask.helped, ask.hurt, ask.wanted ?? 0, ask.picked ?? 0, ask.busy ?? 0, ask.shifted ?? 0].every(isCount) &&
        (ask.swap === null || isText(ask.swap ?? "")) &&
        (ask.type === undefined || types.includes(ask.type)) &&
        Array.isArray(ask.near ?? []) &&
        (ask.near ?? []).every(isDue) &&
        [null, "yes", "no", "days"].includes(ask.reply),
    );
  }
  if (!isText(saved.shareId)) delete school.shareId;
  if (saved.isSample !== true) delete school.isSample;
  if (!isFormLink(saved.formLink)) delete school.formLink;
  if (!repliesUrl(saved.repliesLink)) delete school.repliesLink;
  if (!isTexts(saved.seen)) delete school.seen;
  if (!["day", "month"].includes(saved.dateOrder)) delete school.dateOrder;
  if (saved.requests)
    school.requests = keep(
      saved.requests,
      (request) =>
        isText(request.id) &&
        isDate(request.date) &&
        isText(request.pick ?? "") &&
        isTexts(request.harms ?? []) &&
        isTexts(request.busy ?? []) &&
        (request.days ?? []).every(isDate),
    );

  const isMove = (/** @type {any} */ move) =>
    Array.isArray(move.ids) && move.ids.every(isText) && [move.from, move.to].every(isDate);
  if (saved.offers)
    school.offers = keep(
      saved.offers,
      (offer) =>
        isText(offer.id) &&
        isDate(offer.date) &&
        Array.isArray(offer.step) &&
        offer.step.length > 0 &&
        offer.step.every(isMove),
    );
  if (saved.meets) {
    const days = typeof saved.meets === "object" ? Object.entries(saved.meets) : [];
    const isGood = (/** @type {[string, unknown]} */ [course, list]) =>
      Object.hasOwn(courses, course) && Array.isArray(list) && list.length > 0 && list.every(isDayNumber);
    school.meets = Object.fromEntries(keep(days, isGood));
  }
  if (saved.openDays) school.openDays = keep(saved.openDays, isDate);
  if (saved.rotation && !isRotation(saved.rotation)) delete school.rotation;
  if (saved.skipped) school.skipped = keep(saved.skipped, isText);
  if (saved.told && !(typeof saved.told === "object" && Object.values(saved.told).every(isDate))) delete school.told;
  return { school, lost };
}

// Are the tests, classes and rule the same, whatever happened to the links?
function hasSameCalendar(/** @type {School} */ a, /** @type {School} */ b) {
  const calendar = (/** @type {School} */ { courses, work, closedDays, settings }) =>
    JSON.stringify([courses, work, closedDays, settings]);
  return calendar(a) === calendar(b);
}

// onSaveFailed is called once if the browser won't keep changes, so nobody finds out after closing it.
export function createStore(/** @type {() => void} */ onChange, onSaveFailed = () => {}) {
  // Everything but "restore" is only used once a school is open, so this is typed as if it always were.
  let school = /** @type {School} */ (/** @type {unknown} */ (null));
  /** @type {{ before: School, after: School }[]} */
  const past = [];
  let warned = false;

  function remember(/** @type {School} */ before, /** @type {School} */ after) {
    past.push({ before, after });
    if (past.length > UNDO_LIMIT) past.shift();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(school));
    } catch {
      // Private windows can block storage, and it can be full. The app still works.
      if (!warned) onSaveFailed();
      warned = true;
    }
    onChange();
  }

  return {
    get school() {
      return school;
    },
    get canUndo() {
      return past.length > 0;
    },

    // Reads what was saved last time. Returns "ok", "repaired" (bad pieces were left out),
    // "damaged" (nothing usable, so a copy is kept to the side) or "nothing".
    restore() {
      let text = "";
      try {
        text = localStorage.getItem(KEY) ?? "";
        if (text === "") return "nothing";
        const repaired = repair(JSON.parse(text));
        if (repaired) {
          if (school && !hasSameCalendar(school, repaired.school)) remember(school, repaired.school); // another tab's change can be undone too
          school = repaired.school;
          return repaired.lost > 0 ? "repaired" : "ok";
        }
      } catch {
        if (text === "") return "nothing"; // storage is blocked
      }
      try {
        localStorage.setItem(`${KEY}-damaged`, text);
      } catch {
        // No room for a copy. The sample still opens.
      }
      return "damaged";
    },

    // Every change makes a new school object, so the old one is safe to keep for undo.
    change(/** @type {School} */ nextSchool) {
      if (school) remember(school, nextSchool);
      school = nextSchool;
      save();
    },

    // For links, answers and requests. Undo is about the calendar, so it skips these.
    keep(/** @type {School} */ nextSchool) {
      school = nextSchool;
      save();
    },

    undo() {
      const last = past.pop();
      if (!last) return;
      const { before, after } = last;
      school = keepLinks(before, school);
      // Lesson days can also come with a teacher's answer, and that stays. Only if this very change
      // set them, the old ones come back.
      if (before.meets !== after.meets) school = { ...school, meets: before.meets };
      // Requests are only ever removed by hand, so those come back beside any that arrived since.
      const gone = (before.requests ?? []).filter((request) => !after.requests?.includes(request));
      const here = new Set(school.requests?.map(({ id }) => id));
      if (gone.length > 0)
        school = { ...school, requests: [...gone.filter(({ id }) => !here.has(id)), ...(school.requests ?? [])] };
      if (before.rotation !== after.rotation) school = { ...school, rotation: before.rotation };
      save();
    },
  };
}
