import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/csv.js";
import { exportWork, importClassLists, importWork } from "../src/importer.js";

const courses = { "Math 7A": ["S1"], "Art, 7": ["S1"] };

test("CSV handles quotes, commas, blank lines and Windows endings", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n'), [["a", "b"], ["x, y", 'say "hi"']]);
});

test("class lists accept other column names and ignore repeats", () => {
  const result = importClassLists("Student ID,Class\nS1,Math 7A\nS1,Math 7A\nS2,\n");
  assert.deepEqual(result.courses, { "Math 7A": ["S1"] });
  assert.deepEqual(result.problems, ["Line 4: needs both a student and a course."]);
});

test("a missing column is explained", () => {
  assert.throws(() => importClassLists("name,class\n"), /Missing: student/);
});

test("bad rows are skipped and explained, good rows are kept", () => {
  const { work, problems } = importWork([
    "title,course,type,date,fixed",
    "Algebra,Math 7A,Exam,2027-02-10,yes",
    "Mystery,Biology,test,2027-02-10,",
    "Song,Math 7A,concert,2027-02-10,",
    "Late,Math 7A,quiz,2027-02-30,",
    "Weekend,Math 7A,quiz,2027-02-13,",
    "Odd,Math 7A,constructor,2027-02-10,",
  ].join("\n"), courses);
  assert.deepEqual(work, [{ id: "w2", title: "Algebra", course: "Math 7A", type: "test", date: "2027-02-10", fixed: true }]);
  assert.equal(problems.length, 5);
});

test("slash dates use a clear date in the file to find the order", () => {
  const read = (...dates) => importWork(
    "title,course,type,date\n" + dates.map((date) => `T,Math 7A,quiz,${date}`).join("\n"), courses);
  assert.deepEqual(read("2/3/2027", "2/16/2027").work.map((item) => item.date), ["2027-02-03", "2027-02-16"]);
  assert.deepEqual(read("3/2/2027", "16/2/2027").work.map((item) => item.date), ["2027-02-03", "2027-02-16"]);
  assert.match(read("2/3/2027").problems[0], /two different dates/);
});

test("exported work can be imported again unchanged", () => {
  const work = [{ id: "w2", title: 'The "Big" one', course: "Art, 7", type: "project", date: "2027-02-10", fixed: true }];
  assert.deepEqual(importWork(exportWork(work), courses).work, work);
});
