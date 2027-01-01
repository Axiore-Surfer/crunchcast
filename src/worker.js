// Runs the slow sums away from the page. See jobs.js and ui/background.js.

import { runJob } from "./jobs.js";

onmessage = ({ data: { id, name, school, options } }) => {
  try {
    postMessage({ id, result: runJob(name, school, options) });
  } catch (error) {
    postMessage({ id, error: String(error) }); // only this job failed, so the worker keeps going
  }
};
