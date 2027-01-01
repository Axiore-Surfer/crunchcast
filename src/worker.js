// Runs the slow sums away from the page. See jobs.js and ui/background.js.

import { JOBS } from "./jobs.js";

onmessage = ({ data: { id, name, options } }) => {
  const [school, ...rest] = options;
  postMessage({ id, result: JOBS[name](school, ...rest) });
};
