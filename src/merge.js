// Puts a new month's table into a school that is already loaded, and writes the table out again.

import { toCsv } from "./csv.js";
import { EVERYONE, withEveryone } from "./load.js";

// Puts new dates, and new class lists if there are any, into a school that is already loaded.
// Everything else stays: other months, no-school days, and questions to teachers. "stamp"
// goes in front of the new ids, so they can't clash with old ones.
// With "updateDates", a test that is loaded already moves to its new date, instead of being
// added a second time. See changedDates.
// Returns { school, added, moved, repeats, dropped }, where dropped counts work whose class is gone.
/**
 * @param {import("./types.js").School} old
 * @param {{ courses: Record<string, string[]>, work: import("./types.js").Work[], closedDays: string[], skipped?: string[], settings?: import("./types.js").Settings, dateOrder?: "day" | "month", meets?: Record<string, number[]>, rotation?: import("./types.js").Rotation | null }} loaded
 * @param {string} stamp
 * @param {{ updateDates?: boolean }} [options]
 */
export function addToSchool(
  old,
  {
    courses,
    work,
    closedDays,
    skipped,
    settings = old.settings,
    meets,
    rotation = old.rotation,
    dateOrder: written = old.dateOrder,
  },
  stamp,
  { updateDates = false } = {},
) {
  const keyOf = (/** @type {import("./types.js").Work} */ item) =>
    JSON.stringify([item.title.toLowerCase(), item.course, item.type, item.date]);
  const kept = old.work.filter((item) => item.course === EVERYONE || Object.hasOwn(courses, item.course));
  const known = new Set(kept.map(keyOf));
  const changed = updateDates ? changedDates(old, work) : new Map();
  const replaced = new Set(changed.values());
  const added = work
    .filter((item) => !known.has(keyOf(item)) && !replaced.has(item))
    .map((item) => ({ ...item, id: `${stamp}-${item.id}` }));
  const updated = kept.map((item) =>
    changed.has(item.id) ? { ...item, date: changed.get(item.id).date, agreed: false } : item,
  );
  const all = [...updated, ...added];
  const school = {
    ...old,
    settings,
    rotation,
    ...(written && { dateOrder: written }),
    ...((old.meets || meets) && { meets: { ...old.meets, ...meets } }),
    courses: withEveryone(courses, all),
    work: all,
    closedDays: [...new Set([...old.closedDays, ...closedDays])],
    skipped,
  };
  const moved = changed.size;
  const repeats = work.length - added.length - moved;
  return { school, added: added.length, moved, repeats, dropped: old.work.length - kept.length };
}

// Tests in a new table that are loaded already, but on another date: a map of the old id to the
// new work. Only clear cases count, where a title is there once before and once now, and not
// locked.
/**
 * @param {import("./types.js").School} old
 * @param {import("./types.js").Work[]} work
 * @returns {Map<string, import("./types.js").Work>}
 */
export function changedDates(old, work) {
  const keyOf = (/** @type {import("./types.js").Work} */ item) =>
    JSON.stringify([item.title.toLowerCase(), item.course, item.type]);
  const byKey = (/** @type {import("./types.js").Work[]} */ list) => {
    const groups = new Map();
    for (const item of list) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
    return groups;
  };
  const before = byKey(old.work);
  const pairs = [...byKey(work)].map(([key, now]) => [before.get(key) ?? [], now]);
  const clear = pairs.filter(
    ([then, now]) => then.length === 1 && now.length === 1 && then[0].date !== now[0].date && !then[0].fixed,
  );
  return new Map(clear.map(([[then], [now]]) => [then.id, now]));
}

export function exportWork(/** @type {import("./types.js").Work[]} */ work) {
  const rows = [...work]
    .sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course))
    .map((item) => [item.title, item.course, item.type, item.date, item.fixed ? "yes" : ""]);
  return toCsv([["title", "course", "type", "date", "fixed"], ...rows]);
}
