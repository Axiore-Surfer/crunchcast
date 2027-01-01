// The made-up sample school. Its students are made up too, and so are their votes: each one
// picks the first change that would clear their day, worked out the way a real student's phone
// does it.

import { parseTable } from "./csv.js";
import { CLASS_LIST_FIELDS, guessLayout, WORK_FIELDS } from "./layout.js";
import { importClassLists, importWork } from "./importer.js";
import { newId } from "./links.js";
import { crunchReport, DEFAULT_SETTINGS } from "./load.js";
import { tryOffer } from "./my-days.js";
import { addOffers, addRequest, makeOffers, OBJECTION, requestId } from "./requests.js";

/** @typedef {import("./types.js").School} School */

export const SAMPLE_TODAY = "2027-01-29"; // the sample is set in February 2027, so it must never be in the past
// The best single move puts an art test on Monday the 8th. These students have a game or a show
// around then, which only they can know.
const BUSY = { title: "Still life", to: "2027-02-08", voters: 7 };
// The days some of them asked about, and how many did.
const ASKED_ABOUT = [
  { date: "2027-02-11", voters: 14 },
  { date: "2027-02-05", voters: 9 },
  { date: "2027-02-26", voters: 9 },
];

// Turns the two sample tables into a school.
/**
 * @param {string} lists
 * @param {string} work
 * @returns {School}
 */
export function readSample(lists, work) {
  const [listRows, workRows] = [lists, work].map(parseTable);
  const { courses } = importClassLists(listRows, guessLayout(listRows, CLASS_LIST_FIELDS));
  const imported = importWork(workRows, guessLayout(workRows, WORK_FIELDS), courses, { now: SAMPLE_TODAY });
  return { courses, work: imported.work, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS, isSample: true };
}

// Lets some overloaded students vote on how to make two days lighter.
/**
 * @param {School} school
 * @returns {School}
 */
export function addSampleVotes(school) {
  const offers = makeOffers(school, { today: SAMPLE_TODAY });
  const share = newId();
  let voted = addOffers({ ...school, shareId: share }, offers);
  const requests = ASKED_ABOUT.flatMap(({ date, voters }) =>
    (crunchReport(school).studentsByDay.get(date) ?? []).slice(0, voters).map((student) => ({ date, student })),
  );
  for (const { date, student } of requests) {
    const choices = offers.filter((offer) => offer.date === date);
    // On a student's page every test has a number. Here the id of each piece of work does the job.
    const mine = school.work
      .filter((item) => school.courses[item.course].includes(student))
      .map((item) => ({ ...item, test: item.id }));
    const results = choices.map((offer) => {
      const moves = offer.step.flatMap(({ ids, to }) => ids.map((test) => ({ test, to })));
      return { id: offer.id, ...tryOffer(mine, { date: offer.date, moves }, school.settings) };
    });
    const pick = results.find(({ clears, adds }) => clears && adds.length === 0)?.id ?? "";
    const harms = results.filter(({ adds }) => adds.length > 0).map(({ id }) => id);
    voted = addRequest(voted, { id: requestId(student, date), share, date, pick, harms }) ?? voted;
  }
  const test = school.work.find((item) => item.title === BUSY.title);
  const change = offers.find(({ step: [move, other] }) => !other && move.ids[0] === test?.id && move.to === BUSY.to);
  if (!test || !change) return voted;
  const asked = new Set(requests.map(({ student }) => student));
  const others = school.courses[test.course].filter((student) => !asked.has(student));
  for (const student of others.slice(0, BUSY.voters)) {
    const request = {
      id: requestId(student, "no"),
      share,
      date: change.date,
      pick: OBJECTION,
      busy: [change.id],
      days: [BUSY.to],
    };
    voted = addRequest(voted, request) ?? voted;
  }
  return voted;
}
