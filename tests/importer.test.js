import test from "node:test";
import assert from "node:assert/strict";
import { decodeFile, parseTable } from "../src/csv.js";
import {
  CLASS_LIST_FIELDS, dateOrder, exportWork, guessLayout, importClassLists, importWork, WORK_FIELDS,
} from "../src/importer.js";

const courses = { "Math 7A": ["S1"], "Art, 7": ["S1"] };

function readLists(text) {
  const rows = parseTable(text);
  return importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
}
function readWork(text, order) {
  const rows = parseTable(text);
  return importWork(rows, guessLayout(rows, WORK_FIELDS), courses, order);
}
const datesOf = (...dates) => "title,course,type,date\n" + dates.map((date) => `T,Math 7A,quiz,"${date}"`).join("\n");

test("CSV handles quotes, commas and Windows endings", () => {
  assert.deepEqual(parseTable('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n'), [["a", "b"], ["x, y", 'say "hi"']]);
});

test("cells copied from a spreadsheet are read", () => {
  assert.deepEqual(parseTable('S1\tMath 7A\nS2\t"two\nlines"'), [["S1", "Math 7A"], ["S2", "two\nlines"]]);
  assert.deepEqual(parseTable('S1\t12" ruler'), [["S1", '12" ruler']]);
  assert.deepEqual(parseTable("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
});

test("class lists accept other headings and ignore repeats", () => {
  const result = readLists("Student ID,Class\nS1,Math 7A\nS1,Math 7A\n\nS2,\n");
  assert.deepEqual(result.courses, { "Math 7A": ["S1"] });
  assert.deepEqual(result.problems, ["Row 5: needs both a student and a class."]);
});

test("a pasted list without headings keeps its first row", () => {
  assert.deepEqual(readLists("S1\tMath 7A\nS2\tMath 7A").courses, { "Math 7A": ["S1", "S2"] });
});

test("one row per student with a column per class works", () => {
  const rows = parseTable("Name\tID\tPeriod 1\tPeriod 2\nAnn\tS1\tMath 7A\tArt 7\nBo\tS2\tMath 7A\t");
  const layout = { hasHeader: true, wide: true, columns: { student: 1, course: 2 } };
  const { courses: lists } = importClassLists(rows, layout);
  assert.deepEqual(lists, { "Math 7A": ["S1", "S2"], "Art 7": ["S1"] });
});

test("bad rows are skipped and explained, good rows are kept", () => {
  const { work, problems } = readWork([
    "title,course,type,date,fixed",
    "Algebra,math 7a,Exam,2027-02-10,yes",
    "Mystery,Biology,test,2027-02-10,",
    "Song,Math 7A,concert,2027-02-10,",
    "Late,Math 7A,quiz,2027-02-30,",
    "Weekend,Math 7A,quiz,2027-02-13,",
    "Odd,Math 7A,constructor,2027-02-10,",
  ].join("\n"));
  assert.deepEqual(work, [{ id: "w2", title: "Algebra", course: "Math 7A", type: "test", date: "2027-02-10", fixed: true }]);
  assert.equal(problems.length, 5);
});

test("number dates use a clear date in the table to find the order", () => {
  const read = (...dates) => readWork(datesOf(...dates)).work.map((item) => item.date);
  assert.deepEqual(read("2/3/2027", "2/16/2027"), ["2027-02-03", "2027-02-16"]);
  assert.deepEqual(read("3/2/2027", "16.2.27"), ["2027-02-03", "2027-02-16"]);
});

test("unclear number dates wait for the person to choose", () => {
  const rows = parseTable(datesOf("2/3/2027"));
  assert.equal(dateOrder(rows, guessLayout(rows, WORK_FIELDS)), "unclear");
  assert.match(readWork(datesOf("2/3/2027")).problems[0], /two different dates/);
  assert.equal(readWork(datesOf("2/3/2027"), "month").work[0].date, "2027-02-03");
  assert.equal(readWork(datesOf("2/3/2027"), "day").work[0].date, "2027-03-02");
});

test("dates with month names are read", () => {
  const dates = readWork(datesOf("10 Feb 2027", "Feb 10, 2027", "Wednesday, February 10, 2027", "Wed, 10-Feb-2027")).work;
  assert.deepEqual(dates.map((item) => item.date), Array(4).fill("2027-02-10"));
});

test("exported work can be imported again unchanged", () => {
  const work = [{ id: "w2", title: 'The "Big" one', course: "Art, 7", type: "project", date: "2027-02-10", fixed: true }];
  assert.deepEqual(readWork(exportWork(work)).work, work);
});

test("dates the way Excel shows them are read", () => {
  const read = (now, ...dates) => {
    const rows = parseTable(datesOf(...dates));
    return importWork(rows, guessLayout(rows, WORK_FIELDS), courses, undefined, now).work.map((item) => item.date);
  };
  assert.deepEqual(read("2026-12-31", "2-Mar-27", "2-Mar", "Mar 2", "2027-03-02 00:00", "2027/3/2"), Array(5).fill("2027-03-02"));
  assert.deepEqual(read("2026-12-31", "3/2/2027 9:00 AM", "3/16"), ["2027-03-02", "2027-03-16"]);
  assert.deepEqual(read("2027-01-10", "15-Dec", "15-Jan"), ["2026-12-15", "2027-01-15"]);
  assert.deepEqual(read("2027-01-10", "2-Foo", "30-Feb", "soon"), []);
});

test("a heading is never loaded as a student", () => {
  const known = guessLayout(parseTable("Name\tCode\tClass\nAnn\tS1\tMath"), CLASS_LIST_FIELDS);
  assert.deepEqual(known, { hasHeader: true, columns: { student: 1, course: 2 } });
  const unknown = guessLayout(parseTable("Pupil\tGroup\nS1\tMath\nS2\tMath"), CLASS_LIST_FIELDS);
  assert.deepEqual(unknown, { hasHeader: true, columns: { student: -1, course: -1 } });
  assert.equal(guessLayout(parseTable("Ann\tMath\nBo\tMath"), CLASS_LIST_FIELDS).hasHeader, false);
});

test("files from older Excel keep their accents, and workbooks are explained", () => {
  assert.equal(decodeFile(new Uint8Array([68, 105, 99, 116, 0xe9, 101])), "Dictée");
  assert.equal(decodeFile(new TextEncoder().encode("Dictée")), "Dictée");
  assert.equal(decodeFile(new Uint8Array([0xff, 0xfe, 0xe9, 0])), "é");
  assert.throws(() => decodeFile(new Uint8Array([0x50, 0x4b, 3, 4])), /save it as CSV/);
});
