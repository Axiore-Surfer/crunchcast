// Trades in very large schools, where not everything can be tried.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSample } from "../src/sample.js";
import { BIG, findSwap, sizeOf } from "../src/trades.js";

const read = (name) => readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8");
const sample = readSample(read("class-lists"), read("work"));
const WHEN = { month: "2027-02", today: "2027-01-29" };

// The sample school many times over, as houses that share nothing. So the best trade is the sample's own.
function housesOf(count) {
  const houses = Array.from({ length: count }, (_, index) => `House ${String.fromCharCode(65 + index)}`);
  return {
    ...sample,
    courses: Object.fromEntries(
      houses.flatMap((house) =>
        Object.entries(sample.courses).map(([name, students]) => [
          `${house} ${name}`,
          students.map((student) => `${house} ${student}`),
        ]),
      ),
    ),
    work: houses.flatMap((house) =>
      sample.work.map((item) => ({ ...item, id: `${house} ${item.id}`, course: `${house} ${item.course}` })),
    ),
  };
}

test("a school of 1,440 students still gets its best trade, and quickly", () => {
  const big = housesOf(12);
  assert.ok(sizeOf(big) > 10 * BIG);
  const start = process.cpuUsage(); // not the clock, because other tests run at the same time
  const swap = findSwap(big, WHEN);
  const took = process.cpuUsage(start).user / 1000;
  assert.equal(swap?.change, findSwap(sample, WHEN)?.change);
  assert.ok(took < 5000, `took ${Math.round(took)} ms`); // about 0.6 seconds on a laptop
});
