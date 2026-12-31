import test from "node:test";
import assert from "node:assert/strict";
import { addAnswer, addAsks, answerLink, askLink, askSteps, describeCount, isOutOfDate, readLink, removeStep } from "../src/asks.js";

const PAGE = "https://example.org/crunchcast/";
const ask = { id: "a1", step: "s1", ids: ["w1"], title: "Dictée \u{1F3A8}", classes: "Art 8", from: "2027-02-11", to: "2027-02-08", helped: 26, hurt: 0, swap: null, dates: ["2027-02-09"], reply: null, replyDates: [] };
const school = { courses: { "Art 8": ["S1"] }, work: [{ id: "w1", title: "Dictée", course: "Art 8", date: "2027-02-11" }] };

test("an ask survives the trip through its link, in any language", () => {
  const { id, title, classes, from, to, helped, hurt, dates } = ask;
  assert.deepEqual(readLink(askLink(PAGE, ask)), { type: "ask", id, title, classes, from, to, helped, hurt, swap: "", dates });
});

test("an answer is found inside a whole pasted message", () => {
  const link = answerLink(PAGE, { id: "a1", reply: "days", dates: ["2027-02-16"] });
  assert.deepEqual(readLink(`Hi! It could move to Tuesday. ${link} Thanks`), { type: "answer", id: "a1", reply: "days", dates: ["2027-02-16"] });
});

test("a link never says exactly how many when the group is small", () => {
  const small = readLink(askLink(PAGE, { ...ask, helped: 3, hurt: 2 }));
  assert.deepEqual([small.helped, small.hurt], [1, 1]);
  assert.deepEqual([0, 1, 4, 5].map(describeCount), ["nobody", "a few students", "a few students", "5 students"]);
});

test("links that were damaged or made up are refused", () => {
  const pack = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  for (const text of ["", "hello", "#ask=", "#ask=abc", "#answer=%%%", `#answer=${pack(["a1", "maybe", []])}`, `#answer=${pack(["a1", "days", ["2027-02-31"]])}`,
    `#answer=${pack({ id: "a1" })}`, `#ask=${pack(["a1", "T", "C", "2027-02-11", "soon", 1, 1, "", []])}`, `#ask=${pack(["a1", "T".repeat(500), "C", "2027-02-11", "2027-02-12", 1, 1, "", []])}`]) {
    assert.equal(readLink(text), null, text);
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
  assert.deepEqual(addAsks(swap, [{ ...ask, id: "a3", step: "s2" }]).asks.map((item) => item.id), ["a3"]);
});

test("an ask is out of date once the test has moved or gone", () => {
  assert.equal(isOutOfDate(school, ask), false);
  assert.equal(isOutOfDate({ ...school, work: [{ ...school.work[0], date: "2027-02-12" }] }, ask), true);
  assert.equal(isOutOfDate({ ...school, work: [] }, ask), true);
});
