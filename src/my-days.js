// The sums behind the student page. Everything here runs on the student's own device, with
// classes that never leave it. Work comes from the shared calendar, in links.js.

import { addDays, schoolDays } from "./dates.js";
import { holidayOn } from "./holidays.js";
import { crunchDays } from "./load.js";
import { meetsOn } from "./timetable.js";

/** @typedef {import("./types.js").Settings} Settings */
/** @typedef {Omit<import("./types.js").Work, "id"> & { test: number | string }} SharedWork */

const DAYS_LATER = 7;

// What one offer does for this student: { moves, clears, adds }, where moves holds only their
// own tests, clears says if the day they asked about is fixed, and adds lists new bad days.
/**
 * @param {SharedWork[]} work
 * @param {{ date: string, moves: { test: number | string, to: string }[] }} offer
 * @param {Settings} settings
 */
export function tryOffer(work, offer, settings) {
  const to = new Map(offer.moves.map((move) => [move.test, move.to]));
  const before = new Set(crunchDays(work, settings).map(({ date }) => date));
  const after = new Set(
    crunchDays(
      work.map((item) => ({ ...item, date: to.get(item.test) ?? item.date })),
      settings,
    ).map(({ date }) => date),
  );
  return {
    moves: work.filter((item) => to.has(item.test)),
    clears: before.has(offer.date) && !after.has(offer.date),
    adds: [...after].filter((date) => !before.has(date)).sort(),
  };
}

// The moves a student can suggest: those the school's limits allow, that make the day they asked
// about fine without overloading them on another one. The ones that help most come first.
/**
 * @template {SharedWork} Item
 * @template {{ test: number | string, to: string, helped: number, hurt: number }} Idea
 * @param {Item[]} work
 * @param {{ date: string, work: Item[] }} day
 * @param {Idea[]} ideas
 * @param {Settings} settings
 * @returns {{ item: Item, idea: Idea }[]}
 */
export function ownIdeas(work, day, ideas, settings) {
  return day.work
    .flatMap((item) => ideas.filter((idea) => idea.test === item.test).map((idea) => ({ item, idea })))
    .filter(({ idea }) => {
      const result = tryOffer(work, { date: day.date, moves: [idea] }, settings);
      return result.clears && result.adds.length === 0;
    })
    .sort((a, b) => b.idea.helped - b.idea.hurt - (a.idea.helped - a.idea.hurt));
}

// Later days in the next week when this student could take one test without being overloaded.
/**
 * @param {SharedWork[]} work
 * @param {SharedWork} item
 * @param {{ settings: Settings, closedDays: string[], meets?: Record<string, number[]>, rotation?: import("./types.js").Rotation | null }} school
 * @returns {string[]}
 */
export function freeDays(work, item, { settings, closedDays, meets, rotation }) {
  const now = crunchDays(work, settings).length;
  return schoolDays(addDays(item.date, 1), addDays(item.date, DAYS_LATER), closedDays)
    .filter((date) => !holidayOn(date) && meetsOn({ meets, rotation, closedDays }, item.course, date))
    .filter(
      (date) =>
        crunchDays(
          work.map((other) => (other === item ? { ...other, date } : other)),
          settings,
        ).length < now,
    )
    .slice(0, 3);
}

// What happened to a day this student asked about, by comparing the work it had then with a
// newer copy of the calendar: { moved: [[old, new]], kept, isClear }, where kept holds the tests whose
// teacher was asked and said no.
/**
 * @param {{ date: string, work: { title: string, course: string, date: string }[] }} asked
 * @param {(SharedWork & { kept?: boolean })[]} work
 * @param {Settings} settings
 */
export function whatHappened(asked, work, settings) {
  const moved = asked.work
    .map((old) => {
      const same = work.filter((item) => item.title === old.title && item.course === old.course);
      return same.length === 1 && same[0].date !== old.date ? [old, same[0]] : null;
    })
    .filter((pair) => pair !== null);
  const kept = work.filter(
    (item) => item.kept && asked.work.some((old) => old.title === item.title && old.course === item.course),
  );
  return { moved, kept, isClear: !crunchDays(work, settings).some(({ date }) => date === asked.date) };
}
