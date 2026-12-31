import test from "node:test";
import assert from "node:assert/strict";
import { isRealDate, monthRows, schoolDays, addMonths } from "../src/dates.js";

test("impossible dates are rejected", () => {
  assert.equal(isRealDate("2027-02-28"), true);
  assert.equal(isRealDate("2027-02-30"), false);
  assert.equal(isRealDate("2027-13-01"), false);
  assert.equal(isRealDate("14/02/2027"), false);
});

test("school days skip weekends and closed days", () => {
  assert.deepEqual(schoolDays("2027-02-05", "2027-02-09", ["2027-02-08"]), ["2027-02-05", "2027-02-09"]);
});

test("a month that starts on a weekend has no empty first row", () => {
  assert.equal(monthRows("2027-05")[0][0], "2027-05-03"); // May 1, 2027 is a Saturday
  assert.equal(monthRows("2027-08")[0][0], "2027-08-02"); // August 1, 2027 is a Sunday
  assert.equal(monthRows("2027-02").length, 4);
});

test("months roll over the year", () => {
  assert.equal(addMonths("2027-12", 1), "2028-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
});
