// Hands a slow sum to the background worker. Where workers are blocked, such as a page opened
// straight from a file, it is worked out here instead, after the page had time to show a message.

import { JOBS } from "../jobs.js";

/** @type {Worker | null} */
let worker = null;
let isBlocked = false;
let count = 0;
/** @typedef {{ name: string, options: any[], resolve: (result: any) => void, reject: (error: unknown) => void }} Job */
/** @type {Map<number, Job>} */
const waiting = new Map();

function runHere(/** @type {Job} */ { name, options, resolve, reject }) {
  const [school, ...rest] = options;
  setTimeout(() => {
    try {
      resolve(JOBS[name](school, ...rest));
    } catch (error) {
      reject(error);
    }
  }, 50);
}

function giveUp() {
  isBlocked = true;
  worker?.terminate();
  for (const job of waiting.values()) runHere(job);
  waiting.clear();
}

function start() {
  worker = new Worker(new URL("../worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data: { id, result } }) => {
    waiting.get(id)?.resolve(result);
    waiting.delete(id);
  };
  worker.onerror = giveUp;
}

/**
 * @param {string} name a job in jobs.js
 * @param {any[]} options
 * @returns {Promise<any>}
 */
export function runInBackground(name, options) {
  return new Promise((resolve, reject) => {
    const job = { name, options, resolve, reject };
    if (isBlocked) return runHere(job);
    try {
      if (!worker) start();
    } catch {
      giveUp();
      return runHere(job);
    }
    count += 1;
    waiting.set(count, job);
    return worker?.postMessage({ id: count, name, options });
  });
}
