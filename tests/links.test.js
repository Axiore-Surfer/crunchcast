import test from "node:test";
import assert from "node:assert/strict";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { readFileSync } from "node:fs";
import { isFromTheFuture } from "../src/letters.js";
import { answerLink, damagedLines, readLinks, requestLink } from "../src/links.js";
import {
  addOffers,
  addRequest,
  makeOffers,
  openMoves,
  picksFor,
  removeRequests,
  requestedDays,
  votesFor,
} from "../src/requests.js";
import { addDays } from "../src/dates.js";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { MOST_IN_A_QR_CODE, shortLink } from "../src/short-link.js";

const readOne = (text) => readLinks(text)[0] ?? null;
const PAGE = "https://example.org/";
const school = {
  shareId: "abc",
  courses: { "Math 7A": ["S001", "S002"], Música: ["S001"] },
  closedDays: ["2027-02-15"],
  settings: DEFAULT_SETTINGS,
  work: [
    { id: "1", title: "Ratios", course: "Math 7A", type: "test", date: "2027-02-11" },
    { id: "2", title: "Canción \u{1F3B5}", course: "Música", type: "project", date: "2027-02-04" },
  ],
};

test("the shared calendar survives its link, without any student code", async () => {
  const link = await calendarLink(PAGE, school);
  const shared = await readCalendar(link);
  assert.deepEqual(shared.classes, ["Math 7A", "Música"]);
  assert.deepEqual(
    shared.work.map(({ title, course, type, date }) => [title, course, type, date]),
    school.work.map(({ title, course, type, date }) => [title, course, type, date]),
  );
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
  assert.deepEqual(readOne(link), {
    type: "request",
    id: "r1",
    share: "abc",
    date: "2027-02-11",
    pick: "",
    harms: [],
    busy: [],
    days: [],
    own: null,
  });
});

test("one phone counts once, and another school's requests are refused", () => {
  let asked = school;
  for (const [id, date] of [
    ["r1", "2027-02-11"],
    ["r1", "2027-02-11"],
    ["r2", "2027-02-11"],
    ["r3", "2027-02-04"],
  ])
    asked = addRequest(asked, { id, share: "abc", date });
  assert.deepEqual(requestedDays(asked), [
    { date: "2027-02-11", count: 2 },
    { date: "2027-02-04", count: 1 },
  ]);
  assert.equal(addRequest(asked, { id: "r4", share: "other", date: "2027-02-11" }), null);
  assert.deepEqual(
    requestedDays(removeRequests(asked, "2027-02-11")).map(({ date }) => date),
    ["2027-02-04"],
  );
});

// Art and Bio share a day, so offers for that day move one of them.
const busy = {
  ...school,
  courses: { Art: ["S1", "S2"], Bio: ["S1", "S2"] },
  closedDays: [],
  work: ["Art", "Bio"].map((course) => ({
    id: course,
    title: `${course} test`,
    course,
    type: "test",
    date: "2027-02-11",
  })),
};

test("offers travel with the calendar, and students vote on them", async () => {
  const offers = makeOffers(busy, { today: "2027-02-01" });
  assert.ok(offers.length > 0 && offers.every((offer) => offer.date === "2027-02-11"));
  const shared = await readCalendar(await calendarLink(PAGE, busy, offers));
  assert.deepEqual(
    shared.offers.map(({ id, moves }) => [id, moves[0].to]),
    offers.map(({ id, step }) => [id, step[0].to]),
  );

  let voted = addOffers(busy, offers);
  const vote = (id, pick, harms) => {
    voted = addRequest(voted, { id, share: "abc", date: "2027-02-11", pick, harms });
  };
  vote("r1", offers[1].id, []);
  vote("r2", offers[1].id, [offers[0].id]);
  assert.deepEqual(
    votesFor(voted, "2027-02-11", "2027-01-29").map(({ offer, picks, harms }) => [offer.id, picks, harms]),
    [
      [offers[1].id, 2, 0],
      [offers[0].id, 0, 1],
    ],
  );
  const moved = { ...voted, work: voted.work.map((item) => ({ ...item, date: "2027-02-12" })) };
  assert.deepEqual(votesFor(moved, "2027-02-11", "2027-01-29"), []); // those offers no longer fit
});

test("several messages pasted together are all read", () => {
  const two = ["r1", "r2"]
    .map((id) => `Hi! ${requestLink(PAGE, { id, share: "abc", date: "2027-02-11" })}`)
    .join("\n\n");
  assert.deepEqual(
    readLinks(`${two} #answer=broken`).map(({ id }) => id),
    ["r1", "r2"],
  );
});

test("sharing again keeps the same offers, so votes from both links add up", () => {
  const first = makeOffers(busy, { today: "2027-02-01" });
  let shared = addOffers(busy, first);
  const again = makeOffers(shared, { today: "2027-02-01" });
  assert.deepEqual(
    again.map((offer) => offer.id),
    first.map((offer) => offer.id),
  );
  shared = { ...addOffers(shared, again), shareId: "abc" };
  assert.equal(shared.offers.length, first.length);
  for (const id of ["r1", "r2"])
    shared = addRequest(shared, { id, share: "abc", date: "2027-02-11", pick: first[0].id, harms: [] });
  assert.equal(picksFor(shared, first[0]), 2);
});

test("an offer somebody voted for is never forgotten", () => {
  const [voted] = makeOffers(busy, { today: "2027-02-01" });
  const many = Array.from({ length: 150 }, (_, number) => ({ ...voted, id: `x${number}` }));
  const asked = addRequest(addOffers({ ...busy, shareId: "abc" }, [voted]), {
    id: "r1",
    share: "abc",
    date: voted.date,
    pick: voted.id,
    harms: [],
  });
  const later = addOffers(asked, many);
  assert.ok(later.offers.some((offer) => offer.id === voted.id));
  assert.equal(later.offers.length, 101);
});

test("the QR code of a big school still has changes to vote on, and every one of them is whole", async () => {
  const courses = Object.fromEntries(
    Array.from({ length: 40 }, (_, index) => [
      `Subject ${index}`,
      Array.from({ length: 30 }, (unused, s) => `S${(s * 7 + index * 11) % 300}`),
    ]),
  );
  const work = Array.from({ length: 200 }, (_, index) => ({
    id: `w${index}`,
    title: `Chapter ${index} test`,
    course: `Subject ${(index * 17) % 40}`,
    type: /** @type {const} */ ("test"),
    date: addDays("2027-02-01", Math.floor(index / 5) + 2 * Math.floor(index / 25)),
  }));
  const big = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS, shareId: "abc" };
  const offers = makeOffers(big, { today: "2027-01-20" });
  const choices = { offers, moves: openMoves(big, { today: "2027-01-20" }) };
  assert.ok((await calendarLink(PAGE, big, offers, choices.moves)).length > MOST_IN_A_QR_CODE);
  const short = await shortLink(PAGE, big, choices, "2027-01-20");
  assert.ok(short && short.hasVotes && short.link.length <= MOST_IN_A_QR_CODE);
  const shared = await readCalendar(short.link);
  assert.ok(shared && shared.offers.length > 0);
  for (const { moves } of shared.offers)
    for (const { test: number } of moves) assert.ok(shared.work.some((item) => item.test === number));
  const none = await shortLink(PAGE, big, { offers: [], moves: [] }, "2027-01-20");
  assert.equal(none?.hasVotes, false); // the page says so
});

test("a message that was cut short is noticed, in its own line", () => {
  const whole = `Yes! ${answerLink("https://crunch.test/", { id: "a", reply: "yes" })}`;
  const cut = `Could it be lighter? ${whole.slice(0, -9)}`;
  assert.deepEqual(damagedLines([whole, "hello", cut].join("\n")), [cut]);
  assert.deepEqual(damagedLines(whole), []);
});

test("links made before links had a version still open", async () => {
  const old = JSON.parse(readFileSync(new URL("old-links.json", import.meta.url), "utf8"));
  const [ask] = readLinks(old.ask);
  assert.deepEqual(
    [ask.title, ask.swap, ask.near, ask.together],
    ["Poster", "Cells", [["2027-02-10", "Quiz", 8]], true],
  );
  assert.match(ask.form, /^https:\/\/docs\.google\.com\/forms/);
  assert.deepEqual(readLinks(old.answer)[0].meets, [1, 3]);
  const [request] = readLinks(old.request);
  assert.deepEqual([request.own.to, request.busy, request.days], ["2027-02-15", ["o3"], ["2027-02-12"]]);
  const calendar = await readCalendar(old.calendar);
  assert.deepEqual(calendar?.offers[0].moves, [{ test: 0, to: "2027-02-12" }]);
  assert.equal((await readCalendar(old["calendar before forms"]))?.form, "");
  assert.ok(calendar?.work.every((item) => !item.kept));
});

test("a link from a newer CrunchCast is never half read", async () => {
  const link = answerLink("", { id: "q", reply: "yes" });
  assert.equal(readLinks(link).length, 1);
  const newer = link.replace("=v2.", "=v3.");
  assert.deepEqual([readLinks(newer), isFromTheFuture(newer), isFromTheFuture(link)], [[], true, false]);
  assert.equal(await readCalendar("#calendar=v3.abc"), null);
});
