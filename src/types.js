// The shapes of the data, in one place. These are comments for people and for the type
// checker (npm run types), which makes sure every file uses them the same way.

/** @typedef {"quiz" | "project" | "test"} WorkType */

/** One piece of work for one class. "fixed" can't move. "agreed" is on a date its teacher said yes to.
 * @typedef {{ id: string, title: string, course: string, type: WorkType, date: string, fixed?: boolean, agreed?: boolean }} Work */

/** @typedef {{ limit: number, points: Record<WorkType, number>, countDayBefore: boolean, maxEarlier: number, weekLimit?: number }} Settings */

/** Everything that is saved. Courses are class lists: a class name and its student codes.
 * @typedef {{ courses: Record<string, string[]>, work: Work[], closedDays: string[], settings: Settings,
 *   asks?: Ask[], requests?: Request[], offers?: Offer[], shareId?: string, told?: Record<string, string>, skipped?: string[], isSample?: boolean }} School */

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

/** Something else the same students have due: its date, its name and how many of them have it.
 * @typedef {[string, string, number]} Due */

/** A question for a teacher, and their answer once it arrives.
 * @typedef {Move & { id: string, step: string, title: string, classes: string, helped: number, hurt: number, swap: string | null,
 *   dates: string[], together: boolean, wanted: number, picked?: number, type?: WorkType, near?: Due[], reply: "yes" | "no" | "days" | null, replyDates: string[] }} Ask */

/** A change students can vote for, to make one day lighter. "own" means a student thought of it.
 * @typedef {{ id: string, date: string, step: Step, helped?: number, picks?: number, own?: boolean }} Offer */

/** A change a student thought of: which test, and where to.
 * @typedef {{ title: string, course: string, from: string, to: string }} OwnIdea */

/** A student asking for a lighter day. "pick" is the offer they chose, and "harms" are offers
 * that would give them another overloaded day.
 * @typedef {{ id: string, date: string, pick?: string, harms?: string[], own?: OwnIdea | null }} Request */

/** What is open on the page. Most of these are null when nothing of that kind is open.
 * @typedef {{ page: string, month: string, workIds: string[] | null, scope: string | null, day: string | null,
 *   student: string | null, draft: any, plan: Plan | null, asks: { qr: string | null } | null, skipped: boolean }} View */

/** The open plan: its steps, the ones that are ticked, and what is left after each one.
 * @typedef {{ steps: Step[], chosen: Set<Step>, swap: any, laterOnly: boolean, withVotes: boolean, votesCost: number | null, planDay: string | null, picks: Map<string, number>,
 *   isTrade: boolean, counted: boolean, left?: number[] }} Plan */

export {};
