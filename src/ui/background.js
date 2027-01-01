// Hands a slow sum to the background worker, so the page never freezes. Where workers are blocked,
// such as a page opened straight from a file, it is worked out here instead, after the page had
// time to show a message.

import { runJob } from "../jobs.js";

/** @typedef {import("../jobs.js").JobName} JobName */
/** @typedef {import("../types.js").School} School */
/** @typedef {{ name: JobName, school: School, options: any, resolve: (result: any) => void, reject: (error: unknown) => void }} Job */

/** @type {Worker | null} */
let worker = null;
let hasWorked = false; // did a worker ever answer?
let isBlocked = false;
let count = 0;
/** @type {Map<number, Job>} */
const waiting = new Map();

function runHere(/** @type {Job} */ { name, school, options, resolve, reject }) {
  setTimeout(() => {
    try {
      resolve(runJob(name, school, options));
    } catch (error) {
      reject(error);
    }
  }, 200);
}

// A worker that never answered is blocked, so the page does its jobs. One that stopped halfway
// only loses the jobs it had, and the next job starts a new one.
function handleCrash() {
  worker?.terminate();
  worker = null;
  isBlocked = !hasWorked;
  for (const job of waiting.values()) {
    if (isBlocked) runHere(job);
    else job.reject(new Error("The background worker stopped."));
  }
  waiting.clear();
}

function start() {
  worker = new Worker(new URL("../worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data: { id, result, error } }) => {
    hasWorked = true;
    const job = waiting.get(id);
    waiting.delete(id);
    if (error) job?.reject(new Error(error));
    else job?.resolve(result);
  };
  worker.onerror = handleCrash;
  return worker;
}

/**
 * @template {JobName} Name
 * @param {Name} name a job in jobs.js
 * @param {School} school
 * @param {import("../jobs.js").JobOptions<Name>} options
 * @returns {Promise<import("../jobs.js").JobResult<Name>>}
 */
export function runInBackground(name, school, options) {
  return new Promise((resolve, reject) => {
    const job = { name, school, options, resolve, reject };
    if (isBlocked) return runHere(job);
    try {
      worker ??= start();
    } catch {
      isBlocked = true;
      return runHere(job);
    }
    count += 1;
    waiting.set(count, job);
    return worker.postMessage({ id: count, name, school, options });
  });
}
