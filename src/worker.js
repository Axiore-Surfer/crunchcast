// Runs the slow sums away from the page. See jobs.js and ui/background.js.

import { runJob } from "./jobs.js";

onmessage = ({ data: { name, school, options } }) => {
  try {
    postMessage({ result: runJob(name, school, options) });
  } catch (error) {
    postMessage({ error: String(error) }); // only this job failed, so the worker keeps going
  }
};
