import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, EVERYONE } from "../src/load.js";
import { listStudents, searchStudents, sortStudents } from "../src/students.js";

const list = listStudents({
  courses: { "Math 7A": ["S10", "S2"], "Art 7": ["S2"], "History 7A": ["S2", "S3"] },
  work: [
    { id: "1", title: "A", course: "Math 7A", type: "test", date: "2027-02-10" },
    { id: "2", title: "B", course: "History 7A", type: "test", date: "2027-02-10" },
  ],
  settings: DEFAULT_SETTINGS,
});
const codes = (entries) => entries.map((entry) => entry.student);

test("each student has their classes and overloaded days", () => {
  assert.deepEqual(
    list.find((entry) => entry.student === "S2"),
    { student: "S2", classes: ["Art 7", "History 7A", "Math 7A"], overloaded: 1 },
  );
});

test("search finds students by code or by class, ignoring capitals", () => {
  assert.deepEqual(codes(searchStudents(list, "s10")), ["S10"]);
  assert.deepEqual(codes(searchStudents(list, " math 7a ")).sort(), ["S10", "S2"]);
  assert.equal(searchStudents(list, "").length, 3);
  assert.equal(searchStudents(list, "biology").length, 0);
});

test("sorting works both ways, and codes count like numbers", () => {
  assert.deepEqual(codes(sortStudents(list, { by: "student", descending: false })), ["S2", "S3", "S10"]);
  assert.deepEqual(codes(sortStudents(list, { by: "classes", descending: true })), ["S2", "S3", "S10"]);
  assert.deepEqual(codes(sortStudents(list, { by: "overloaded", descending: false })), ["S3", "S10", "S2"]);
});

test("work for the whole school isn't one of a student's classes", () => {
  const school = {
    courses: { Art: ["S1"], [EVERYONE]: ["S1"] },
    work: [],
    closedDays: [],
    settings: DEFAULT_SETTINGS,
  };
  assert.deepEqual(listStudents(school)[0].classes, ["Art"]);
});
