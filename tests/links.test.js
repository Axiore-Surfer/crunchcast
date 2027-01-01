import test from "node:test";
import assert from "node:assert/strict";
import { calendarLink, readCalendar, readLink, requestLink } from "../src/links.js";
import { addRequest, requestedDays, removeRequests } from "../src/asks.js";
import { DEFAULT_SETTINGS } from "../src/load.js";

const PAGE = "https://example.org/";
const school = {
  shareId: "abc", courses: { "Math 7A": ["S001", "S002"], "Música": ["S001"] }, closedDays: ["2027-02-15"], settings: DEFAULT_SETTINGS,
  work: [
    { id: "1", title: "Ratios", course: "Math 7A", type: "test", date: "2027-02-11" },
    { id: "2", title: "Canción \u{1F3B5}", course: "Música", type: "project", date: "2027-02-04" },
  ],
};

test("the shared calendar survives its link, without any student code", async () => {
  const link = await calendarLink(PAGE, school);
  const shared = await readCalendar(link);
  assert.deepEqual(shared.classes, ["Math 7A", "Música"]);
  assert.deepEqual(shared.work.map(({ title, course, type, date }) => [title, course, type, date]),
    school.work.map(({ title, course, type, date }) => [title, course, type, date]));
  assert.deepEqual(shared.closedDays, school.closedDays);
  assert.equal(shared.settings.limit, 4);
  assert.doesNotMatch(JSON.stringify(shared), /S00/);
});

test("a damaged calendar link is refused", async () => {
  const link = await calendarLink(PAGE, school);
  for (const text of ["#calendar=", "#calendar=abcd", link.slice(0, -12)]) assert.equal(await readCalendar(text), null);
});

test("a request names a day and nothing else", () => {
  const link = requestLink(PAGE, { id: "r1", share: "abc", date: "2027-02-11" });
  assert.deepEqual(readLink(link), { type: "request", id: "r1", share: "abc", date: "2027-02-11" });
});

test("one phone counts once, and another school's requests are refused", () => {
  let asked = school;
  for (const [id, date] of [["r1", "2027-02-11"], ["r1", "2027-02-11"], ["r2", "2027-02-11"], ["r3", "2027-02-04"]]) asked = addRequest(asked, { id, share: "abc", date });
  assert.deepEqual(requestedDays(asked), [{ date: "2027-02-11", count: 2 }, { date: "2027-02-04", count: 1 }]);
  assert.equal(addRequest(asked, { id: "r4", share: "other", date: "2027-02-11" }), null);
  assert.deepEqual(requestedDays(removeRequests(asked, "2027-02-11")).map(({ date }) => date), ["2027-02-04"]);
});
