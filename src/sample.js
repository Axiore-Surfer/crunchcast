// The made-up sample school. Its students are made up too, and so are their votes: each one
// picks the first change that would clear their day, worked out the way a real student's phone
// does it. Some also say they need the time to study, or that they have something else on a day.

import { parseTable } from "./csv.js";
import { CLASS_LIST_FIELDS, guessLayout, importClassLists, importWork, WORK_FIELDS } from "./importer.js";
import { newId } from "./links.js";
import { crunchReport, DEFAULT_SETTINGS } from "./load.js";
import { tryOffer } from "./my-days.js";
import { addOffers, addRequest, makeOffers, requestId } from "./requests.js";

/** @typedef {import("./types.js").School} School */

export const SAMPLE_TODAY = "2027-01-29"; // the sample is set in February 2027, so it must never be in the past
// The days some of them asked about, how many did, if most of them need the time to study, and a
// day on which the first 8 have a show.
const ASKED_ABOUT = [
  { date: "2027-02-11", voters: 14, needTime: true, busy: "2027-02-12" },
  { date: "2027-02-26", voters: 9, needTime: false, busy: "" },
];
const IN_THE_SHOW = 8;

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
  const requests = ASKED_ABOUT.flatMap(({ date, voters, needTime, busy }) =>
    (crunchReport(school).studentsByDay.get(date) ?? []).slice(0, voters).map((student, index) => ({
      date,
      student,
      later: needTime && index % 3 > 0,
      busy: index < IN_THE_SHOW ? busy : "",
    })),
  );
  for (const { date, student, later, busy } of requests) {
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
    voted = addRequest(voted, { id: requestId(student, date), share, date, pick, harms, later, busy }) ?? voted;
  }
  return voted;
}
