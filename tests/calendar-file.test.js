import test from "node:test";
import assert from "node:assert/strict";
import { calendarFile } from "../src/calendar-file.js";

const NOW = "20270120T080000Z";
const ESSAY = { title: "Essay; part 1, draft", course: "English", type: "project", date: "2027-02-28" };

test("a student's tests become all-day events that end the next day", () => {
  const text = calendarFile([ESSAY], NOW);
  for (const line of [
    "DTSTART;VALUE=DATE:20270228",
    "DTEND;VALUE=DATE:20270301",
    "SUMMARY:Essay\\; part 1\\, draft (English)",
  ])
    assert.ok(text.split("\r\n").includes(line), line);
});

test("an event keeps its id when its date changes, and twins have their own", () => {
  const idsIn = (work) => [...calendarFile(work, NOW).matchAll(/UID:(.*)/g)].map((match) => match[1]);
  assert.deepEqual(idsIn([ESSAY]), idsIn([{ ...ESSAY, date: "2027-02-03" }]));
  assert.equal(new Set(idsIn([ESSAY, ESSAY])).size, 2);
});

test("long names are folded without breaking a letter", () => {
  const title = "é".repeat(100);
  const text = calendarFile([{ ...ESSAY, title }], NOW);
  assert.ok(text.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75));
  assert.ok(text.replaceAll("\r\n ", "").includes(title));
});

test("a quiz keeps its id after an earlier one with the same name has passed", () => {
  const quizzes = ["2027-02-05", "2027-02-20"].map((date) => ({ ...ESSAY, title: "Vocab quiz", date }));
  const idsIn = (text) => [...text.matchAll(/UID:(.*)/g)].map((match) => match[1]);
  assert.deepEqual(idsIn(calendarFile(quizzes, NOW, "2027-02-10")), [idsIn(calendarFile(quizzes, NOW))[1]]);
});
