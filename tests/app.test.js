// What a person can do, tested without a browser. The page is replaced by one that only
// writes down what it was told.

import { stepKey } from "../src/effects.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "../src/app.js";
import { isCalledOff } from "../src/asks.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { answerLink, requestLink } from "../src/links.js";
import { runJob } from "../src/jobs.js";
import { crunchReport } from "../src/load.js";
import { votesFor } from "../src/requests.js";
import { objectionsIn } from "../src/votes.js";
import { addSampleVotes, readSample } from "../src/sample.js";
import { createStore } from "../src/store.js";

const read = (name) => readFileSync(new URL(`../data/sample/${name}.csv`, import.meta.url), "utf8");

function start() {
  const saved = {};
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (key) => saved[key] ?? null,
    setItem: (key, value) => (saved[key] = value),
  });
  const said = [];
  const nothing = () => {};
  const page = {
    draw: nothing,
    drawSmoothly: nothing,
    showPanel: nothing,
    previewFor: nothing,
    previewSelected: nothing,
    clearPreview: nothing,
    tell: (message) => said.push(message),
    copyText: nothing,
    tellWhile: (message, work) => work,
    runInBackground: async (name, school, options) => runJob(name, school, options),
  };
  const app = createApp(
    createStore(() => {}),
    page,
  );
  app.openSchool(addSampleVotes(readSample(read("class-lists"), read("work"))));
  return { app, said, total: () => crunchReport(app.school).total };
}
const find = (app, title) => app.school.work.find((item) => item.title === title);

test("the planner can follow the votes or not, and sees what each choice leads to", async () => {
  const { app } = start();
  await app.showPlan();
  const { choices, steps } = app.openedPlan();
  const counts = ({ left, granted, overruled }) => ({ left, granted, overruled });
  assert.deepEqual(counts(choices?.following), { left: 43, granted: 22, overruled: 0 });
  assert.deepEqual(counts(choices?.ignoring), { left: 36, granted: 13, overruled: 7 });
  // the change 9 students objected to is fine, because another test makes room
  const [objection] = objectionsIn(app.school, steps, app.refusedOffers());
  assert.deepEqual([objection.harms, objection.isSolved], [9, true]);
  const alone = objectionsIn(app.school, [objection.offer.step], app.refusedOffers());
  assert.equal(alone[0].isSolved, false);
  app.followVotes(false); // nothing is worked out again
  assert.equal(app.view.plan?.withVotes, false);
  const switched = app.view.plan?.steps;
  await app.showPlan({ withVotes: false });
  assert.deepEqual(app.view.plan?.steps, switched);
  app.followVotes(true);
  assert.deepEqual(app.view.plan?.steps, steps);
});

test("a change teachers are being asked about stays on the students' calendar", async () => {
  const { app } = start();
  await app.showPlan();
  const [step] = app.openedPlan().steps;
  app.askTeachers();
  const shared = await app.prepareShare();
  const asked = shared?.offers.filter((offer) => offer.asked) ?? [];
  assert.ok(asked.some((offer) => stepKey(offer.step) === stepKey(step)));
  assert.equal(new Set(shared?.offers.map((offer) => offer.id)).size, shared?.offers.length);
  const calendar = await readCalendar(await calendarLink("https://x.org/", app.school, shared?.offers));
  assert.equal(calendar?.offers.filter((offer) => offer.asked).length, asked.length);
});

test("only moving tests later holds for the plan and for the days offered to teachers", async () => {
  const { app } = start();
  await app.showPlan({ laterOnly: true });
  app.askTeachers();
  assert.ok(app.school.asks.length > 0);
  for (const ask of app.school.asks) for (const day of [ask.to, ...ask.dates]) assert.ok(day > ask.from);
});

test("teachers are asked, they answer, and the agreed moves can be made and undone", async () => {
  const { app, said, total } = start();
  const before = total();
  await app.showPlan({ withVotes: false });
  app.askTeachers();
  const links = app.school.asks.map(({ id }) => answerLink("http://x/", { id, reply: "yes" }));
  app.receive(links.join("\n"));
  assert.equal(said.at(-1), `${links.length} messages added.`);
  app.acceptAll();
  assert.equal(total(), 36);
  assert.equal(app.school.asks.length, 0);
  app.undo();
  assert.equal(total(), before);
  assert.equal(app.school.asks.length, links.length); // the answers are kept
});

test("a vote for a change the teachers were asked about never throws their answers away", () => {
  const { app, said } = start();
  const [{ offer, picks }] = votesFor(app.school, "2027-02-11", app.today);
  app.planOffer(offer, picks);
  app.askTeachers();
  const links = app.school.asks.map(({ id }) => answerLink("http://x/", { id, reply: "yes" }));
  app.receive(links.join("\n"));
  const { asks } = app.school;
  app.closePanel();
  app.planOffer(offer, picks);
  assert.match(said.at(-1), /already asked/);
  assert.equal(app.view.plan, null);
  assert.deepEqual(app.school.asks, asks);
});

test("plans are made in the background, and an answer for an old calendar is dropped", async () => {
  const { app, said } = start();
  const list = Array.from({ length: 300 }, (_, number) => `X${number}`);
  app.openSchool({ ...app.school, isSample: false, courses: { ...app.school.courses, Choir: list } });
  app.view.month = "2027-02";
  await app.showPlan();
  assert.ok((app.view.plan?.steps.length ?? 0) > 0);
  app.closePanel();
  const waiting = app.showPlan();
  app.toggleClosed("2027-02-26");
  await waiting;
  assert.equal(app.view.plan, null);
  assert.match(said.at(-1), /calendar changed/);
});

test("a plan never replaces what somebody opened while it was made", async () => {
  const { app } = start();
  const plan = app.showPlan();
  app.startDraft("2027-02-10");
  app.nameDraft("Atoms test");
  await plan;
  assert.equal(app.view.plan, null);
  assert.equal(app.openedDraft().title, "Atoms test");
  app.closePanel();
  const february = app.showPlan();
  app.showMonth("2027-03");
  await february;
  assert.equal(app.view.plan, null);
  const [first, second] = [app.showPlan(), app.showPlan({ laterOnly: true })]; // the last one counts
  await Promise.all([first, second]);
  assert.equal(app.openedPlan().laterOnly, true);
});

test("a move to a weekend, a holiday or the past is refused with a reason", () => {
  const { app, said, total } = start();
  const before = total();
  const { id } = find(app, "Still life");
  for (const [date, reason] of [
    ["2027-02-13", /weekend/],
    ["2027-02-15", /no school/],
    ["2027-01-04", /passed/],
  ]) {
    app.move([id], date);
    assert.match(said.at(-1), /** @type {RegExp} */ (reason));
  }
  assert.equal(total(), before);
  app.move([id], "2027-02-08");
  assert.match(said.at(-1), /Still life moved to Mon, Feb 8: \d+ fewer overloaded days/);
});

test("a locked test stays put, and a new one can be added and deleted", () => {
  const { app } = start();
  const { id, date } = find(app, "Still life");
  app.toggleFixed([id]);
  app.move([id], "2027-02-08");
  assert.equal(find(app, "Still life").date, date);

  app.startDraft("2027-02-22");
  app.updateDraft({ courses: ["Math 7A", "Math 7B"] });
  app.nameDraft("  ");
  app.addDraft();
  const added = app.school.work.filter((item) => item.title === "Untitled");
  assert.deepEqual(
    added.map((item) => item.course),
    ["Math 7A", "Math 7B"],
  );
  app.deleteWork(added.map((item) => item.id));
  assert.equal(find(app, "Untitled"), undefined);
});

test("a link from another school changes nothing", () => {
  const { app, said } = start();
  const { school } = app;
  app.receive(answerLink("http://x/", { id: "stranger", reply: "yes" }));
  assert.match(said.at(-1), /different school/);
  app.receive("hello");
  assert.match(said.at(-1), /isn't an answer/);
  assert.equal(app.school, school);
});

test("moving a test by hand to a day its class doesn't meet, or a day of a game, says so", () => {
  const { app, said } = start();
  app.setMeetingDays(["Art 8"], [1, 3, 5], "weekdays");
  const art = find(app, "Still life");
  app.move([art.id], "2027-02-09");
  assert.match(said.at(-1), /Art 8 doesn't meet on a Tuesday/);
  app.undo();
  app.move([art.id], "2027-02-08");
  assert.match(said.at(-1), /7 students have a game, show or trip then/);
});

test("when one teacher of a trade says no, nobody is asked to answer the other half", () => {
  const { app } = start();
  const trade = app.school.offers?.find(({ step }) => step.length === 2);
  app.openPlan({ steps: [trade?.step ?? []] });
  app.askTeachers();
  const [first, second] = app.school.asks ?? [];
  assert.equal(isCalledOff(app.school, second), false);
  app.receive(answerLink("https://x.org/", { id: first.id, reply: "no" }));
  const [refused, other] = app.school.asks ?? [];
  assert.deepEqual([isCalledOff(app.school, refused), isCalledOff(app.school, other)], [false, true]);
});

test("a message that was here already is counted as that", () => {
  const { app, said } = start();
  const request = (/** @type {string} */ phone) =>
    requestLink("https://x.org/", { id: `${phone}-2027-02-11`, share: app.school.shareId ?? "", date: "2027-02-11" });
  app.receive(`${request("new1")} ${request("new1")}`);
  assert.equal(said.at(-1), "1 message added. 1 already here.");
  app.receive(request("new1"));
  assert.equal(said.at(-1), "That request was already here.");
  app.receive(request("new2"));
  assert.equal(said.at(-1), "Request added.");
});

test("a school of your own never gets the sample's made-up votes, even with the same class names", () => {
  const { app } = start();
  assert.ok((app.school.requests ?? []).length > 0);
  const { courses, settings } = app.school;
  app.replaceSchool({ courses, settings, work: [], closedDays: [] });
  assert.deepEqual([app.school.requests ?? [], app.school.offers ?? [], app.school.shareId], [[], [], undefined]);
});

test("a trade students voted for stays on the table after another test moves", async () => {
  const { app } = start();
  const trade = app.school.offers?.find(({ step }) => step.length === 2);
  const isThere = async () => {
    const shared = await app.prepareShare();
    return shared?.offers.some(({ id, picks }) => id === trade?.id && (picks ?? 0) >= 5);
  };
  assert.ok(await isThere());
  app.move(
    app.school.work.filter(({ title }) => title === "Still life").map(({ id }) => id),
    "2027-02-16",
  );
  assert.ok(await isThere());
});

test("removed requests come back with undo, beside the ones that arrived since", () => {
  const { app } = start();
  const before = app.school.requests?.map(({ id }) => id).sort();
  app.removeRequests("2027-02-11");
  assert.ok((app.school.requests?.length ?? 0) < (before?.length ?? 0));
  assert.ok(app.canUndo);
  app.undo();
  assert.deepEqual(app.school.requests?.map(({ id }) => id).sort(), before);
});
