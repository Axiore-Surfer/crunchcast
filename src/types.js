// The shapes of the data, in one place. These are comments for people and for the type
// checker (npm run types), which makes sure every file uses them the same way.

/** @typedef {"quiz" | "project" | "test"} WorkType */

/** One piece of work for one class.
 * @typedef {{ id: string, title: string, course: string, type: WorkType, date: string, fixed?: boolean }} Work */

/** @typedef {{ limit: number, points: Record<WorkType, number>, countDayBefore: boolean, maxEarlier: number }} Settings */

/** Everything that is saved. Courses are class lists: a class name and its student codes.
 * @typedef {{ courses: Record<string, string[]>, work: Work[], closedDays: string[], settings: Settings,
 *   asks?: Ask[], requests?: { id: string, date: string }[], shareId?: string, skipped?: string[], isSample?: boolean }} School */

/** One test moving, for all the classes that take it.
 * @typedef {{ ids: string[], from: string, to: string }} Move */

/** Moves that only make sense together: one move, or the two halves of a swap.
 * @typedef {Move[]} Step */

/** What a change does. "change" counts crunch days and "above" counts points over the limit, so below
 * zero is better. The others count students: with fewer crunch days, with more, and with lighter ones.
 * @typedef {{ change: number, above: number, helped: number, hurt: number, eased: number }} Effect */

/** What putting work on one date does. See tryDates.
 * @typedef {Effect & { date: string, piled: number, worst: number }} DateOption */

/** One student's points for each date, and how many crunch days they have.
 * @typedef {{ points: Map<string, number>, crunches: number }} Tally */

/** A question for a teacher, and their answer once it arrives.
 * @typedef {Move & { id: string, step: string, title: string, classes: string, helped: number, hurt: number, swap: string | null,
 *   dates: string[], together: boolean, wanted: number, reply: "yes" | "no" | "days" | null, replyDates: string[] }} Ask */

export {};
