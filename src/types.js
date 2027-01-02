// The shapes of the data, in one place. These are comments for people and for the type
// checker (npm run types), which makes sure every file uses them the same way.

/** @typedef {"quiz" | "project" | "test"} WorkType */

/** One piece of work for one class. "fixed" can't move. "agreed" is on a date its teacher said yes to, and "kept" on one
 * its teacher wouldn't change.
 * @typedef {{ id: string, title: string, course: string, type: WorkType, date: string, fixed?: boolean, agreed?: boolean, kept?: boolean }} Work */

/** @typedef {{ limit: number, points: Record<WorkType, number>, countDayBefore: boolean, maxEarlier: number, weekLimit?: number }} Settings */

/** Rotating days: how many there are, and a date that is an A day.
 * @typedef {{ days: number, first: string }} Rotation */

/** Everything that is saved. Courses are class lists: a class name and its student codes. "meets" holds
 * the days a class meets, only for classes that don't meet every day, and "rotation" is for A and B
 * days. See timetable.js. "openDays" are holidays on which this school is open, and "dateOrder" says how its
 * dates are written, so next month's don't need asking about. "formLink" is the form that collects messages, see form.js, "repliesLink" is its published sheet and "seen" the replies already read, see replies.js.
 * @typedef {{ courses: Record<string, string[]>, work: Work[], closedDays: string[], settings: Settings,
 *   asks?: Ask[], requests?: Request[], offers?: Offer[], shareId?: string, told?: Record<string, string>, skipped?: string[], meets?: Record<string, number[]>, rotation?: Rotation | null, openDays?: string[], dateOrder?: "day" | "month", formLink?: string, repliesLink?: string, seen?: string[], isSample?: boolean }} School */

/** One test moving, for all the classes that take it.
 * @typedef {{ ids: string[], from: string, to: string }} Move */

/** Moves that only make sense together: one move, or the two halves of a swap.
 * @typedef {Move[]} Step */

/** What a change does. "change" counts crunch days and "above" counts points over the limit, so below
 * zero is better. The others count students: with fewer crunch days, with more, with lighter ones, and with
 * as many as before but on another date. "heavy" counts students who get a
 * day with more than two tests' worth, or a worse one than they have.
 * @typedef {{ change: number, above: number, helped: number, hurt: number, eased: number, shifted: number, heavy: number }} Effect */

/** What putting work on one date does. See tryDates.
 * @typedef {Effect & { date: string, piled: number, worst: number }} DateOption */

/** One student's points for each date, and how many crunch days they have.
 * @typedef {{ points: Map<string, number>, crunches: number }} Tally */

/** Something else the same students have due: its date, its name and how many of them have it.
 * @typedef {[string, string, number]} Due */

/** A question for a teacher, and their answer once it arrives.
 * @typedef {Move & { id: string, step: string, title: string, classes: string, helped: number, hurt: number, shifted?: number, form?: string, swap: string | null,
 *   dates: string[], together: boolean, wanted: number, picked?: number, busy?: number, type?: WorkType, near?: Due[], reply: "yes" | "no" | "days" | null, replyDates: string[] }} Ask */

/** A change students can vote for, to make one day lighter. "own" means a student thought of it,
 * and "asked" that its teachers are being asked already.
 * @typedef {{ id: string, date: string, step: Step, helped?: number, hurt?: number, picks?: number, busy?: number, own?: boolean, asked?: boolean }} Offer */

/** A move students may suggest, as counts of students it helps and hurts.
 * @typedef {{ id: string, date: string, helped: number, hurt: number }} OpenMove */

/** A change a student thought of: which test, and where to.
 * @typedef {{ title: string, course: string, from: string, to: string }} OwnIdea */

/** What students said about an offer: how many picked it, how many it would overload, how many are busy
 * then, and how many are against it for either reason. Every phone counts once in each.
 * @typedef {{ picks: number, harms: number, busy: number, against: number }} VoteCounts */

/** @typedef {VoteCounts & { offer: Offer }} Vote */

/** A student asking for a lighter day. "pick" is the offer they chose, "harms" are offers
 * that would give them another overloaded day, and "busy" are offers that put one of their tests
 * on a day when they have a game, show or trip, which no calendar of tests can know. "days" are those days.
 * @typedef {{ id: string, date: string, pick?: string, harms?: string[], busy?: string[], days?: string[], own?: OwnIdea | null }} Request */

/** What is open on the page. Most of these are null when nothing of that kind is open.
 * @typedef {{ page: string, month: string, workIds: string[] | null, scope: string | null, day: string | null,
 *   student: string | null, draft: Draft | null, plan: Plan | null, asks: { qr: string | null } | null, skipped: boolean }} View */

/** Who is overloaded when, as the page needs it. See crunchReport.
 * @typedef {{ studentsByDay: Map<string, string[]>, daysByStudent: Map<string, OverloadedDay[]>,
 *   total: number, schoolSize: number }} Report */

/** One day with too much due, for one student.
 * @typedef {{ date: string, load: number, work: Work[] }} OverloadedDay */

/** What a whole plan leads to: overloaded days left, how many votes it grants, and
 * how many objections it goes against.
 * @typedef {{ plan: { swap: Swap | null, steps: Step[] }, left: number, granted: number, overruled: number }} PlanResult */

/** The open plan: its steps, the ones that are ticked, and what is left after each one.
 * @typedef {{ steps: Step[], chosen: Set<Step>, swap: Swap | null, laterOnly: boolean, withVotes: boolean, choices: { following: PlanResult, ignoring: PlanResult } | null, planDay: string | null, picks: Map<string, number>,
 *   isTrade: boolean, counted: boolean, tradeSaves?: number, left?: number[], blocked?: { step: Step, change: number, heavy: number, overWeek: number } | null }} Plan */

/** What is open, and the school behind it. See app.js.
 * @typedef {{
 *   school: School, today: string, canUndo: boolean, studentCount: number, view: View, opener: string,
 *   openSchool: (school: School) => void,
 *   replaceSchool: (next: School) => number,
 *   showBusyMonth: () => void,
 *   forgetOpen: () => void,
 *   showMonth: (month: string) => void,
 *   showSkipped: () => void,
 *   open: (what: Partial<View>) => void,
 *   closePanel: () => void,
 *   selectDay: (day: string) => void,
 *   selectStudent: (student: string) => void,
 *   showPage: (name: string) => void,
 *   selectWork: (ids: string[]) => void,
 *   setScope: (id: string) => void,
 *   selectedWork: () => Work[],
 *   changeSettings: (settings: Settings, rotation?: Rotation | null) => void,
 *   changeAndTell: (next: School, message: string, warning?: string) => void,
 *   inbox: { checked: string, problem: string },
 *   undo: () => void}} ScreenActions */

/** Finding better dates. See actions/planning.js.
 * @typedef {{
 *   showPlan: (options?: { laterOnly?: boolean, withVotes?: boolean }) => unknown,
 *   followVotes: (isOn: boolean) => void,
 *   refusedOffers: () => Vote[],
 *   lightenDay: (day: string) => unknown,
 *   planOffer: (offer: Offer, picks: number) => void,
 *   planSteps: (steps: Step[]) => void,
 *   planTrade: (swap: Swap) => void,
 *   lookForTrade: (ids: string[]) => unknown,
 *   isAsked: (step: Step) => boolean,
 *   compute: <Name extends import("./jobs.js").JobName, Result>(name: Name, school: School, options: import("./jobs.js").JobOptions<Name>,
 *     use: (result: import("./jobs.js").JobResult<Name>) => Result) => Promise<Result | void>,
 *   openPlan: (plan: Partial<Plan> & { steps: Step[] }) => void,
 *   openedPlan: () => Plan,
 *   togglePlanned: (step: Step) => void,
 *   chooseFirst: (count: number) => void,
 *   pickedSteps: () => Step[],
 *   applyPlan: () => void}} PlanningActions */

/** Asking teachers and hearing from students. See actions/asking.js.
 * @typedef {{
 *   askTeachers: () => void,
 *   showAsks: () => void,
 *   showQr: (id: string | null) => void,
 *   copy: (text: string) => void,
 *   receive: (text: string, options?: { isQuiet?: boolean }) => void,
 *   setRepliesLink: (link: string) => void,
 *   checkReplies: (options?: { isQuiet?: boolean, isBusy?: () => boolean }) => Promise<void>,
 *   acceptStep: (number: string, step: Step) => void,
 *   agreedSteps: () => Ask[][],
 *   acceptAll: () => void,
 *   planAround: (ask: Ask) => void,
 *   removeAsk: (number: string) => void,
 *   setMeetingDays: (courses: string[], days: number[], kind: "weekdays" | "letters") => void,
 *   removeRequests: (date: string) => void,
 *   setFormLink: (link: string) => void,
 *   prepareShare: () => Promise<{ offers: Offer[], moves: OpenMove[] } | void>,
 *   markTold: () => void}} AskingActions */

/** Changing tests and days. See actions/editing.js.
 * @typedef {{
 *   dateProblem: (date: string) => string | null,
 *   move: (ids: string[], date: string) => void,
 *   sayLocked: () => void,
 *   startDrag: (ids: string[]) => void,
 *   endDrag: () => void,
 *   drop: (ids: string[], date: string) => void,
 *   toggleFixed: (ids: string[]) => void,
 *   editWork: (ids: string[], change: { title: string, type: WorkType }) => void,
 *   deleteWork: (ids: string[]) => void,
 *   confirmDay: (day: string, isOpen: boolean) => void,
 *   toggleClosed: (day: string) => void,
 *   startDraft: (date?: string) => void,
 *   openedDraft: () => Draft,
 *   nameDraft: (title: string) => void,
 *   updateDraft: (change: Partial<Draft>) => void,
 *   draftWork: () => Work[],
 *   addDraft: () => void}} EditingActions */

/** Everything the page can read and do, as one object.
 * @typedef {ScreenActions & PlanningActions & AskingActions & EditingActions} App */

/** A test that is being added, for one class or more.
 * @typedef {Omit<Work, "course"> & { courses: string[] }} Draft */

/** A date somebody can pick, with what it would do in words.
 * @typedef {DateOption & { text: string, shift?: string, warning?: string }} DateChoice */

/** A trade, and the best each half could do on its own.
 * @typedef {{ step: Step, change: number, alone: number[] }} Swap */

export {};
