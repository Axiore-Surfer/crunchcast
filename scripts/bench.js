// Checks the numbers in the README about how good and how fast plans are: npm run bench
// The schools are made up at random, but the same ones every time. It takes about a minute
// on four cores, because the small schools are shared out between them.

import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { addDays, isWeekend } from "../src/dates.js";
import { crunchReport, DEFAULT_SETTINGS, groupWork } from "../src/load.js";
import { planMonth } from "../src/plan.js";
import { addOffers, makeOffers, requestId } from "../src/requests.js";
import { applyStep, nearbyDates, rateStep } from "../src/suggest.js";
import { planWithVotes } from "../src/votes.js";
import { weekChange } from "../src/weeks.js";

/** @typedef {import("../src/types.js").School} School */
/** @typedef {import("../src/types.js").Step} Step */

const TODAY = "2027-01-20";
const MONTH = "2027-02";
const CLOSED = "2027-02-15";
const MOST_MOVES = 7;
const TYPES = /** @type {const} */ (["quiz", "project", "test"]);

const numbersFrom = (/** @type {number} */ last) => (/** @type {number} */ below) =>
  (last = (last * 16807) % 2147483647) % below;
let random = numbersFrom(3);
/** @template T @param {readonly T[]} list */
const oneOf = (list) => list[random(list.length)];

const daysOf = (/** @type {string} */ first, /** @type {number} */ count) =>
  Array.from({ length: count }, (_, index) => addDays(first, index)).filter((day) => !isWeekend(day) && day !== CLOSED);
const totalOf = (/** @type {School} */ school) => crunchReport(school).total;
const after = (/** @type {School} */ school, /** @type {Step[]} */ steps) => totalOf(steps.reduce(applyStep, school));

// Every student takes one section of each subject.
/**
 * @param {number} students
 * @param {number} tests
 * @param {number} sections
 * @param {string[]} days
 * @returns {School}
 */
function makeSchool(students, tests, sections, days) {
  /** @type {Record<string, string[]>} */
  const courses = {};
  for (let student = 0; student < students; student++) {
    for (const subject of ["Math", "English", "Science", "History", "Art", "Gym", "Spanish"]) {
      const name = `${subject} ${6 + (student % 3)}${String.fromCharCode(65 + random(sections))}`;
      (courses[name] ??= []).push(`S${student}`);
    }
  }
  const work = Array.from({ length: tests }, (_, index) => ({
    id: `w${index}`,
    title: `T${index}`,
    course: oneOf(Object.keys(courses)),
    type: oneOf(TYPES),
    date: oneOf(days),
  }));
  return { courses, work, closedDays: [CLOSED], settings: DEFAULT_SETTINGS };
}

// A much slower search to compare with: thousands of random changes, and at first it keeps some
// that make things worse, so it doesn't get stuck.
function slowSearch(/** @type {School} */ school) {
  const groups = groupWork(school.work, school.courses)
    .map((items) => ({
      ids: items.map(({ id }) => id),
      from: items[0].date,
      dates: nearbyDates(school, items[0].date, TODAY),
    }))
    .filter(({ dates }) => dates.length > 1);
  const old = random;
  random = numbersFrom(5); // its own numbers, so the schools stay the same however it searches
  let fewest = totalOf(school);
  for (let run = 0; run < 3; run++) {
    /** @type {Map<number, string>} */
    let plan = new Map();
    let left = totalOf(school);
    for (let tries = 4000; tries > 0; tries--) {
      const next = new Map(plan);
      const index = random(groups.length);
      if (next.has(index) && random(2)) next.delete(index);
      else {
        if (!next.has(index) && next.size >= MOST_MOVES) next.delete(oneOf([...next.keys()]));
        next.set(index, oneOf(groups[index].dates));
      }
      const step = [...next].map(([number, to]) => ({ ...groups[number], to })).filter(({ from, to }) => from !== to);
      if (weekChange(school, step) > 0 || rateStep(school, step).heavy > 0) continue;
      const total = after(school, [step]);
      if (total > left && random(1e6) / 1e6 > Math.exp((left - total) / (tries / 2000 + 0.05))) continue;
      [plan, left] = [next, total];
      fewest = Math.min(fewest, left);
    }
  }
  random = old;
  return fewest;
}

/** @typedef {{ planned: number, slow: number }} Left */

/**
 * @param {School[]} schools
 * @returns {Left}
 */
function solve(schools) {
  const result = { planned: 0, slow: 0 };
  for (const school of schools) {
    const left = after(school, planMonth(school, { month: MONTH, today: TODAY }).steps);
    result.planned += left;
    result.slow += Math.min(left, slowSearch(school));
  }
  return result;
}

// This same file, started again on another core.
/**
 * @param {School[]} schools
 * @returns {Promise<Left>}
 */
function solveElsewhere(schools) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: schools });
    worker.once("message", resolve);
    worker.once("error", reject);
  });
}

if (isMainThread) await main();
else parentPort?.postMessage(solve(workerData));

async function main() {
  const february = daysOf("2027-02-01", 28);
  const schools = Array.from({ length: 100 }, () => makeSchool(20 + random(20), 12 + random(10), 1, february));
  const count = Math.min(availableParallelism(), 8);
  const parts = await Promise.all(
    Array.from({ length: count }, (ignored, part) =>
      solveElsewhere(schools.filter((_, index) => index % count === part)),
    ),
  );
  const now = schools.reduce((sum, school) => sum + totalOf(school), 0);
  const planned = parts.reduce((sum, part) => sum + part.planned, 0);
  const slow = parts.reduce((sum, part) => sum + part.slow, 0);
  console.log(`100 small schools: ${now} overloaded days. Plans leave ${planned}. The slow search leaves ${slow}.`);
  const MOST_LEFT = 44;
  if (planned > MOST_LEFT) {
    console.error(`Plans used to leave 39. Above ${MOST_LEFT}, something made them worse.`);
    process.exitCode = 1;
  }

  const secondsSince = (/** @type {number} */ start) => ((performance.now() - start) / 1000).toFixed(1);
  const spread = daysOf("2027-01-25", 84); // about a term
  for (const [name, tests, days] of /** @type {const} */ ([
    ["900 tests over 12 weeks", 900, spread],
    ["900 tests in one month", 900, february],
  ])) {
    const school = makeSchool(1500, tests, 20, days);
    const start = performance.now();
    const { steps } = planMonth(school, { month: MONTH, today: TODAY });
    const seconds = secondsSince(start);
    console.log(`1,500 students, ${name}: planned in ${seconds} s, ${totalOf(school)} to ${after(school, steps)}.`);

    // With votes it makes two plans, one that follows them and one that doesn't.
    const offers = makeOffers(school, { today: TODAY });
    const requests = Array.from({ length: 200 }, (_, index) => {
      const { id, date } = oneOf(offers);
      return { id: requestId(`p${index}`, date), date, pick: id, harms: [oneOf(offers).id, oneOf(offers).id] };
    });
    const again = performance.now();
    planWithVotes(
      { ...addOffers(school, offers), requests },
      { month: MONTH, today: TODAY, skip: [], withVotes: true },
    );
    console.log(`  With 200 votes: ${secondsSince(again)} s.`);
  }
}
