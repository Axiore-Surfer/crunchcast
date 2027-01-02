import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS as settings } from "../src/load.js";
import { freeDays, tryOffer, whatHappened } from "../src/my-days.js";

// Three tests this student takes: two on Thursday the 11th, and one on Tuesday the 16th.
const work = [
  ["Ratios", "Math", "2027-02-11"],
  ["Cells", "Science", "2027-02-11"],
  ["Rome", "History", "2027-02-16"],
].map(([title, course, date], number) => ({ id: title, test: number, title, course, type: "test", date }));

test("an offer is rated for one student", () => {
  const offer = (number, to) => ({ date: "2027-02-11", moves: [{ test: number, to }] });
  assert.deepEqual(
    { ...tryOffer(work, offer(0, "2027-02-09"), settings), moves: null },
    { moves: null, clears: true, adds: [] },
  );
  assert.deepEqual(tryOffer(work, offer(0, "2027-02-17"), settings).adds, ["2027-02-17"]); // the day after Rome
  assert.deepEqual(tryOffer(work, offer(9, "2027-02-09"), settings), { moves: [], clears: false, adds: [] }); // someone else's test
});

test("a student's own free days leave out days that would overload them", () => {
  assert.deepEqual(freeDays(work, work[0], { settings, closedDays: ["2027-02-15"] }), ["2027-02-18"]);
});

test("a newer calendar tells a student what happened to the day they asked about", () => {
  const asked = { date: "2027-02-11", work: work.slice(0, 2) };
  assert.deepEqual(whatHappened(asked, work, settings), { moved: [], kept: [], isClear: false });
  const newer = work.map((item) => (item.title === "Ratios" ? { ...item, date: "2027-02-09" } : item));
  const { moved, isClear } = whatHappened(asked, newer, settings);
  assert.deepEqual(
    moved.map(([old, item]) => [old.date, item.date]),
    [["2027-02-11", "2027-02-09"]],
  );
  assert.equal(isClear, true);
});
