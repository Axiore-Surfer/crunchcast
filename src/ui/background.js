// Hands a slow sum to the background worker, so the page never freezes. Where workers are blocked,
// such as a page opened straight from a file, it is worked out here instead, after the page had
// time to show a message.

import { runJob } from "../jobs.js";

/** @typedef {import("../jobs.js").JobName} JobName */
/** @typedef {import("../types.js").School} School */
/** @typedef {{ name: JobName, school: School, options: any, resolve: (result: any) => void, reject: (error: unknown) => void }} Job */

// One worker, with one job at a time, because only the newest one matters.
function createRunner() {
  /** @type {Worker | null} */
  let worker = null;
  let hasWorked = false; // did a worker ever answer?
  let isBlocked = false;
  /** @type {Job | null} */
  let current = null; // one job at a time

  function runHere(/** @type {Job} */ { name, school, options, resolve, reject }) {
    setTimeout(() => {
      try {
        resolve(runJob(name, school, options));
      } catch (error) {
        reject(error);
      }
    }, 200);
  }

  // Stops the worker, and hands back the job it had.
  function stop() {
    const job = current;
    worker?.terminate();
    worker = null;
    current = null;
    return job;
  }

  function start() {
    const mine = new Worker(new URL("../worker.js", import.meta.url), { type: "module" });
    mine.onmessage = ({ data: { result, error } }) => {
      if (worker !== mine) return;
      hasWorked = true;
      const job = current;
      current = null;
      if (error) job?.reject(new Error(error));
      else job?.resolve(result);
    };
    // A worker that never answered is blocked, so the page does its job. One that stopped halfway
    // only loses the job it had, and the next job starts a new one.
    mine.onerror = () => {
      if (worker !== mine) return;
      const job = stop();
      isBlocked = !hasWorked;
      if (job && isBlocked) runHere(job);
      else job?.reject(new Error("The background worker stopped."));
    };
    return mine;
  }

  /**
   * @template {JobName} Name
   * @param {Name} name a job in jobs.js
   * @param {School} school
   * @param {import("../jobs.js").JobOptions<Name>} options
   * @returns {Promise<import("../jobs.js").JobResult<Name>>}
   */
  function run(name, school, options) {
    return new Promise((resolve, reject) => {
      const job = { name, school, options, resolve, reject };
      if (isBlocked) return runHere(job);
      if (current) stop()?.reject(new Error("A newer job took its place.")); // nobody is waiting for the old one
      try {
        worker ??= start();
      } catch {
        isBlocked = true;
        return runHere(job);
      }
      current = job;
      return worker.postMessage({ name, school, options });
    });
  }

  return run;
}

// What somebody asked for, and what the page works out by itself. They don't get in each other's way.
export const runInBackground = createRunner();
export const runQuietly = createRunner();
