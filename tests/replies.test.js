// Replies that arrive by themselves from the form's published sheet.

import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { toCsv } from "../src/csv.js";
import { runJob } from "../src/jobs.js";
import { answerLink, requestLink } from "../src/links.js";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { whatHappened } from "../src/my-days.js";
import { repliesProblem, repliesUrl, unreadReplies } from "../src/replies.js";
import { createStore, repair } from "../src/store.js";

const SHEET = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTabc_9/pubhtml?gid=12&single=true";
const DAY = "2099-02-11";
const school = {
  courses: { Art: ["A"], Bio: ["A"], Math: ["A"] },
  work: [
    { id: "w1", title: "Poster", course: "Art", type: "test", date: DAY },
    { id: "w2", title: "Cells", course: "Bio", type: "test", date: DAY },
  ],
  closedDays: [],
  settings: DEFAULT_SETTINGS,
  shareId: "s",
  repliesLink: SHEET,
  asks: [
    {
      id: "q",
      step: "1",
      ids: ["w1"],
      from: DAY,
      to: "2099-02-13",
      title: "Poster",
      classes: "Art",
      helped: 1,
      hurt: 0,
      swap: null,
      dates: [],
      together: false,
      wanted: 0,
      reply: null,
      replyDates: [],
    },
  ],
};
const ask = (id) => `Could it be lighter? ${requestLink("https://crunch.test/", { id, share: "s", date: DAY })}`;
const answer = (reply) => `${reply}, fine, "really". ${answerLink("https://crunch.test/", { id: "q", reply })}`;
const sheetOf = (...messages) => toCsv([["Timestamp", "Your message"], ...messages.map((text) => ["1/2/2099", text])]);

function start() {
  globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem: () => {} });
  const said = [];
  const sheet = { text: sheetOf(), asked: "", fails: false };
  const page = new Proxy(
    {
      runInBackground: async (name, next, options) => runJob(name, next, options),
      tellWhile: (message, work) => work,
      tell: (message) => said.push(message),
      fetchText: async (url) => {
        sheet.asked = url;
        if (sheet.fails) throw new Error("no network");
        return sheet.text;
      },
    },
    { get: (own, name) => own[name] ?? (() => {}) },
  );
  const app = createApp(
    createStore(() => {}),
    /** @type {any} */ (page),
  );
  app.openSchool(/** @type {any} */ (school));
  return { app, said, sheet };
}

test("only a published Google Sheet is read, as CSV", () => {
  const csv = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTabc_9/pub?gid=12&single=true&output=csv";
  assert.equal(repliesUrl(SHEET), csv);
  assert.equal(repliesUrl(csv), csv);
  for (const bad of [
    "",
    null,
    SHEET.replace("https", "http"),
    SHEET.replace("docs.google.com", "docs.google.com.evil.test"),
    SHEET.replace("docs.google.com", "docs.google.com:8443"),
    SHEET.replace("docs.google.com", "me@evil.test"),
    "https://docs.google.com/spreadsheets/d/abc/edit",
  ])
    assert.equal(repliesUrl(bad), "", String(bad));
  assert.match(repliesProblem("https://docs.google.com/spreadsheets/d/abc/edit"), /Publish to web/);
  assert.equal(repair({ ...school, repliesLink: "https://evil.test/", seen: [1] })?.school.repliesLink, undefined);
});

test("each reply is read once, and changing your mind back counts", () => {
  const first = unreadReplies(sheetOf(answer("yes"), answer("no")));
  assert.equal(first.fresh.length, 2);
  const again = unreadReplies(sheetOf(answer("yes"), answer("no"), answer("yes")), first.seen);
  assert.equal(again.fresh.length, 1);
  assert.equal(unreadReplies(sheetOf(answer("yes")), again.seen).fresh.length, 0);
});

test("new replies arrive without closing what is open, and a removed request stays removed", async () => {
  const { app, said, sheet } = start();
  sheet.text = sheetOf(ask("a"), answer("yes"));
  app.open({ day: DAY });
  await app.checkReplies({ isQuiet: true });
  assert.match(sheet.asked, /output=csv$/);
  assert.equal(app.view.day, DAY);
  assert.deepEqual([app.school.requests?.length, app.school.asks?.[0].reply], [1, "yes"]);
  assert.deepEqual(said, ["2 messages added."]);
  app.removeRequests(DAY);
  await app.checkReplies({ isQuiet: true });
  assert.equal(app.school.requests?.length, 0);
  assert.equal(said.length, 1); // nothing new, so nothing is said
  sheet.text = sheetOf(ask("a"), answer("yes"), ask("b"));
  await app.checkReplies({ isQuiet: true, isBusy: () => true });
  assert.equal(app.school.requests?.length, 0); // it waits
  await app.checkReplies({ isQuiet: true });
  assert.equal(app.school.requests?.length, 1);
});

test("a sheet that can't be read says so, and replies for another school aren't lost quietly", async () => {
  const { app, said, sheet } = start();
  sheet.fails = true;
  await app.checkReplies();
  assert.match(app.inbox.problem, /couldn't be reached/);
  sheet.fails = false;
  sheet.text = "<!DOCTYPE html><title>Sign in</title>";
  await app.checkReplies();
  assert.match(app.inbox.problem, /isn't published/);
  sheet.text = sheetOf(requestLink("", { id: "x", share: "other", date: DAY }));
  await app.checkReplies({ isQuiet: true });
  assert.match(said.at(-1) ?? "", /different school/);
  assert.equal(app.inbox.problem, "");
});

test("students hear when a teacher was asked and kept the date, until it moves after all", async () => {
  const { app } = start();
  app.receive(answer("no"));
  app.planAround(/** @type {any} */ (app.school.asks?.[0]));
  const seenBy = async () => (await readCalendar(await calendarLink("", app.school)))?.work ?? [];
  const asked = { date: DAY, work: school.work };
  const { kept, moved, isClear } = whatHappened(asked, await seenBy(), DEFAULT_SETTINGS);
  assert.deepEqual([kept.map(({ title }) => title), moved, isClear], [["Poster"], [], false]);
  app.toggleFixed(["w1"]);
  assert.equal(whatHappened(asked, await seenBy(), DEFAULT_SETTINGS).kept.length, 0);
});
