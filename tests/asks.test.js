import { rateStep } from "../src/effects.js";
import test from "node:test";
import assert from "node:assert/strict";
import { answerLink, askLink, describeCount, readLinks } from "../src/links.js";
import { addAnswer, addAsks, askSteps, isOutOfDate, makeAsks, removeStep } from "../src/asks.js";
import { askedIds, expectedSchool, keepDate, stepOptions } from "../src/answers.js";
import { carryLinks, datesNow, keepLinks, movedSince } from "../src/kept-links.js";
import { DEFAULT_SETTINGS } from "../src/load.js";

const readOne = (text) => readLinks(text)[0] ?? null;
const PAGE = "https://example.org/crunchcast/";
const ask = {
  id: "a1",
  step: "s1",
  ids: ["w1"],
  title: "Dictée \u{1F3A8}",
  classes: "Art 8",
  from: "2027-02-11",
  to: "2027-02-08",
  helped: 26,
  hurt: 0,
  swap: null,
  dates: ["2027-02-09"],
  reply: null,
  replyDates: [],
};
const school = {
  courses: { "Art 8": ["S1"] },
  work: [{ id: "w1", title: ask.title, course: "Art 8", date: "2027-02-11" }],
};

test("an ask survives the trip through its link, in any language", () => {
  const { id, title, classes, from, to, helped, hurt, dates } = ask;
  assert.deepEqual(readOne(askLink(PAGE, ask)), {
    type: "ask",
    id,
    title,
    classes,
    from,
    to,
    helped,
    hurt,
    swap: "",
    dates,
    together: false,
    wanted: 0,
    picked: 0,
    near: [],
    busy: 0,
    shifted: 0,
  });
});

test("a teacher sees what else their students have due, and around which date", () => {
  const people = (size) => Array.from({ length: size }, (_, number) => `S${number}`);
  const item = (course, date) => ({
    id: course,
    title: `${course} test`,
    course,
    type: /** @type {const} */ ("test"),
    date,
  });
  const busy = {
    courses: { Art: people(8), Bio: people(6), Coding: ["S1"], Dance: ["Z1"] },
    closedDays: [],
    settings: DEFAULT_SETTINGS,
    work: [
      item("Art", "2027-02-11"),
      item("Bio", "2027-02-11"),
      item("Coding", "2027-02-16"),
      item("Dance", "2027-02-11"),
    ],
  };
  const [made] = makeAsks(busy, [[{ ids: ["Art"], from: "2027-02-11", to: "2027-02-17" }]], "2027-02-01", () => ({
    title: "Art test",
    classes: "Art",
  }));
  assert.deepEqual(made.near, [
    ["2027-02-11", "Bio test, Bio", 6],
    ["2027-02-16", "Coding test, Coding", 1],
  ]);
  assert.deepEqual(readOne(askLink(PAGE, { ...made, near: [["2027-02-11", "Bio test, Bio", 3]] })).near, [
    ["2027-02-11", "Bio test, Bio", 1],
  ]); // "a few"
});

test("an answer is found inside a whole pasted message", () => {
  const link = answerLink(PAGE, { id: "a1", reply: "days", dates: ["2027-02-16"] });
  assert.deepEqual(readOne(`Hi! It could move to Tuesday. ${link} Thanks`), {
    type: "answer",
    id: "a1",
    reply: "days",
    dates: ["2027-02-16"],
    meets: [],
  });
});

test("a link never says exactly how many when the group is small", () => {
  const small = readOne(askLink(PAGE, { ...ask, helped: 3, hurt: 2 }));
  assert.deepEqual([small.helped, small.hurt], [1, 1]);
  assert.deepEqual([0, 1, 4, 5].map(describeCount), ["nobody", "a few students", "a few students", "5 students"]);
});

test("links that were damaged or made up are refused", () => {
  const pack = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  for (const text of [
    "",
    "hello",
    "#ask=",
    "#ask=abc",
    "#answer=%%%",
    `#answer=${pack(["a1", "maybe", []])}`,
    `#answer=${pack(["a1", "days", ["2027-02-31"]])}`,
    `#answer=${pack({ id: "a1" })}`,
    `#ask=${pack(["a1", "T", "C", "2027-02-11", "soon", 1, 1, "", []])}`,
    `#ask=${pack(["a1", "T".repeat(500), "C", "2027-02-11", "2027-02-12", 1, 1, "", []])}`,
  ]) {
    assert.equal(readOne(text), null, text);
  }
});

test("an answer lands on its own ask, and only in the school that asked", () => {
  const asked = addAsks(school, [ask]);
  assert.equal(addAnswer(asked, { id: "a1", reply: "yes", dates: [] }).asks[0].reply, "yes");
  assert.equal(addAnswer(asked, { id: "zz", reply: "yes", dates: [] }), null);
  assert.equal(addAnswer(school, { id: "a1", reply: "yes", dates: [] }), null);
});

test("asking again replaces the whole old step, and a step is removed whole", () => {
  const swap = addAsks(school, [ask, { ...ask, id: "a2", ids: ["w2"] }]);
  assert.equal(askSteps(swap).length, 1);
  assert.deepEqual(removeStep(swap, "s1").asks, []);
  assert.deepEqual(
    addAsks(swap, [{ ...ask, id: "a3", step: "s2" }]).asks.map((item) => item.id),
    ["a3"],
  );
});

test("an ask is out of date once the test has moved or gone", () => {
  assert.equal(isOutOfDate(school, ask), false);
  assert.equal(isOutOfDate({ ...school, work: [{ ...school.work[0], date: "2027-02-12" }] }, ask), true);
  assert.equal(isOutOfDate({ ...school, work: [] }, ask), true);
  for (const change of [{ title: "Other" }, { fixed: true }, { type: "quiz" }]) {
    assert.equal(
      isOutOfDate({ ...school, work: [{ ...school.work[0], type: "test", ...change }] }, { ...ask, type: "test" }),
      true,
    );
  }
});

// ---- Answers that don't all agree ----

// Art and Bio clash on the 11th for five students, and Bio and Chem on the 16th for three.
const everyone = ["S1", "S2", "S3", "S4", "S5"];
const test3 = (course, date) => ({ id: course, title: `${course} test`, course, type: "test", date });
const mixed = {
  courses: { Art: everyone, Bio: everyone, Chem: ["S1", "S2", "S3"], Dance: ["S1", "S2", "S3"] },
  work: [
    test3("Art", "2027-02-11"),
    test3("Bio", "2027-02-11"),
    test3("Chem", "2027-02-16"),
    test3("Dance", "2027-02-16"),
  ],
  closedDays: [],
  settings: DEFAULT_SETTINGS,
};
const move = (id, from, to) => ({ ids: [id], from, to });
const describe = (step) => ({ title: `${step.ids[0]} test`, classes: step.ids[0] });
const askAll = (steps) => addAsks(mixed, makeAsks(mixed, steps, "2027-02-01", describe));
const answer = (from, index, reply, dates = []) => addAnswer(from, { id: from.asks[index].id, reply, dates });
const always = () => true;

test("the number in an ask is true even if every other teacher says no", () => {
  const steps = [[move("Art", "2027-02-11", "2027-02-09")], [move("Chem", "2027-02-16", "2027-02-18")]];
  for (const made of askAll(steps).asks) assert.equal(made.helped, rateStep(mixed, [made]).helped);
});

test("a move that only helps after another one says so", () => {
  // Chem can only go to the 11th once Art and Bio have both been split up.
  const [, second] = askAll([
    [move("Art", "2027-02-11", "2027-02-09")],
    [move("Art", "2027-02-09", "2027-02-09")],
  ]).asks;
  assert.equal(second.together, true);
  assert.equal(readOne(askLink(PAGE, second)).together, true);
});

test("when one teacher of a swap gives other days, both halves are rated together", () => {
  const swap = askAll([[move("Art", "2027-02-11", "2027-02-16"), move("Chem", "2027-02-16", "2027-02-11")]]);
  const half = answer(swap, 0, "yes");
  assert.equal(stepOptions(half, half.asks, always), null); // still waiting
  const both = answer(half, 1, "days", ["2027-02-18", "2027-02-11"]);
  const options = stepOptions(both, both.asks, always);
  assert.deepEqual(
    options.map(({ change }) => change),
    [...options].map(({ change }) => change).sort((a, b) => a - b),
  );
  const split = options.find(({ step }) => step.length === 2 && step[1].to === "2027-02-18");
  assert.equal(split.change, rateStep(mixed, split.step).change);
  assert.ok(options.every(({ step }) => step.length > 0));
  assert.ok(
    stepOptions(both, both.asks, (date) => date !== "2027-02-18").every(({ step }) =>
      step.every((part) => part.to !== "2027-02-18"),
    ),
  );
});

test("if one teacher of a swap refuses, the other one's yes is kept when it still helps", () => {
  const swap = askAll([[move("Art", "2027-02-11", "2027-02-09"), move("Chem", "2027-02-16", "2027-02-18")]]);
  const answered = answer(answer(swap, 0, "yes"), 1, "no");
  const kept = keepDate(answered, answered.asks[1]);
  assert.equal(kept.work.find((item) => item.id === "Chem").fixed, true);
  assert.deepEqual(
    kept.asks.map(({ title, reply, swap: partner }) => ({ title, reply, partner })),
    [{ title: "Art test", reply: "yes", partner: null }],
  );
});

test("planning again starts from what teachers were asked, unless they refused", () => {
  const asked = askAll([[move("Art", "2027-02-11", "2027-02-09")], [move("Chem", "2027-02-16", "2027-02-18")]]);
  const answered = answer(answer(asked, 0, "yes"), 1, "days", ["2027-02-19"]);
  assert.equal(expectedSchool(answered).work[0].date, "2027-02-09");
  assert.equal(expectedSchool(answered).work[2].date, "2027-02-16");
  assert.deepEqual(askedIds(answered), ["Art", "Chem"]);
});

test("a corrected spreadsheet keeps every link whose test is still there", () => {
  const asked = {
    ...askAll([[move("Art", "2027-02-11", "2027-02-09")], [move("Chem", "2027-02-16", "2027-02-18")]]),
    shareId: "s",
    requests: [{ id: "r", date: "2027-02-11" }],
  };
  const fresh = {
    ...mixed,
    work: mixed.work.filter((item) => item.id !== "Chem").map((item) => ({ ...item, id: `new-${item.id}` })),
  };
  const { school: carried, lost } = carryLinks(asked, fresh);
  assert.deepEqual(
    carried.asks.map(({ ids }) => ids),
    [["new-Art"]],
  );
  assert.equal(lost, 1);
  assert.equal(carried.shareId, "s");
  assert.equal(carried.requests.length, 1);
  assert.equal(carryLinks(asked, { ...fresh, courses: { Other: ["S1"] } }).school.shareId, undefined);
});

test("undo brings back an old calendar but never an unanswered or forgotten link", () => {
  const asked = { ...askAll([[move("Art", "2027-02-11", "2027-02-09")]]), shareId: "s" };
  const answered = answer(asked, 0, "yes");
  assert.equal(keepLinks(mixed, answered).asks[0].reply, "yes");
  assert.equal(keepLinks(answered, removeStep(answered, answered.asks[0].step)).asks.length, 1); // it was removed by what is being undone
  assert.equal(keepLinks(mixed, answered).shareId, "s");
});

test("people are told only about tests that moved since last time", () => {
  assert.deepEqual(movedSince(mixed), []);
  const told = { ...mixed, told: datesNow(mixed) };
  assert.deepEqual(movedSince(told), []);
  const moved = {
    ...told,
    work: told.work.map((item) => (item.id === "Art" ? { ...item, date: "2027-02-09" } : item)),
  };
  assert.deepEqual(
    movedSince(moved).map(([item]) => item.id),
    ["Art"],
  );
});

test("a link opens however long the names in it are", () => {
  const classes = Array.from({ length: 15 }, (_, index) => `AP United States History (Period ${index}, Room 200)`).join(
    ", ",
  );
  const link = askLink(PAGE, {
    ...ask,
    classes,
    swap: classes,
    title: "x".repeat(400),
    near: Array.from({ length: 8 }, () => ["2027-02-11", classes, 9]),
  });
  const read = readOne(link);
  assert.ok(read);
  assert.match(read.classes, /^AP United States History .*, and more$/);
});
