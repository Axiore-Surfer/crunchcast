import test from "node:test";
import assert from "node:assert/strict";
import { calendarLink, readCalendar, readLinks, requestLink } from "../src/links.js";
import { addOffers, addRequest, makeOffers, removeRequests, requestedDays, votesFor } from "../src/requests.js";
import { DEFAULT_SETTINGS } from "../src/load.js";

const readOne = (text) => readLinks(text)[0] ?? null;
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
  assert.deepEqual(readOne(link), { type: "request", id: "r1", share: "abc", date: "2027-02-11", pick: "", harms: [] });
});

test("one phone counts once, and another school's requests are refused", () => {
  let asked = school;
  for (const [id, date] of [["r1", "2027-02-11"], ["r1", "2027-02-11"], ["r2", "2027-02-11"], ["r3", "2027-02-04"]]) asked = addRequest(asked, { id, share: "abc", date });
  assert.deepEqual(requestedDays(asked), [{ date: "2027-02-11", count: 2 }, { date: "2027-02-04", count: 1 }]);
  assert.equal(addRequest(asked, { id: "r4", share: "other", date: "2027-02-11" }), null);
  assert.deepEqual(requestedDays(removeRequests(asked, "2027-02-11")).map(({ date }) => date), ["2027-02-04"]);
});

// Art and Bio share a day, so offers for that day move one of them.
const busy = {
  ...school, courses: { Art: ["S1", "S2"], Bio: ["S1", "S2"] }, closedDays: [],
  work: ["Art", "Bio"].map((course) => ({ id: course, title: `${course} test`, course, type: "test", date: "2027-02-11" })),
};

test("offers travel with the calendar, and students vote on them", async () => {
  const offers = makeOffers(busy, { today: "2027-02-01" });
  assert.ok(offers.length > 0 && offers.every((offer) => offer.date === "2027-02-11"));
  const shared = await readCalendar(await calendarLink(PAGE, busy, offers));
  assert.deepEqual(shared.offers.map(({ id, moves }) => [id, moves[0].to]), offers.map(({ id, step }) => [id, step[0].to]));

  let voted = addOffers(busy, offers);
  const vote = (id, pick, harms) => { voted = addRequest(voted, { id, share: "abc", date: "2027-02-11", pick, harms }); };
  vote("r1", offers[1].id, []);
  vote("r2", offers[1].id, [offers[0].id]);
  assert.deepEqual(votesFor(voted, "2027-02-11").map(({ offer, picks, harms }) => [offer.id, picks, harms]), [[offers[1].id, 2, 0], [offers[0].id, 0, 1]]);
  const moved = { ...voted, work: voted.work.map((item) => ({ ...item, date: "2027-02-12" })) };
  assert.deepEqual(votesFor(moved, "2027-02-11"), []); // those offers no longer fit
});

test("several messages pasted together are all read", () => {
  const two = ["r1", "r2"].map((id) => `Hi! ${requestLink(PAGE, { id, share: "abc", date: "2027-02-11" })}`).join("\n\n");
  assert.deepEqual(readLinks(`${two} #answer=broken`).map(({ id }) => id), ["r1", "r2"]);
});
