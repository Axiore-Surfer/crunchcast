import test from "node:test";
import assert from "node:assert/strict";
import { classNames, DEFAULT_SETTINGS, groupWork, withEveryone, withoutSection } from "../src/load.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { decodeFile, parseTable, toCsv } from "../src/csv.js";
import { changedDates, addToSchool, exportWork } from "../src/merge.js";
import { ALL_SECTIONS, dateOrder, importClassLists, importWork, SKIP, UNTYPED } from "../src/importer.js";
import {
  CLASS_LIST_FIELDS,
  mayBeHeadings,
  withKnownHeadings,
  findType,
  guessLayout,
  guessWorkLayout,
  WORK_FIELDS,
} from "../src/layout.js";
import { sectionsOf } from "../src/class-names.js";
import { isNamedLists, isWeekGrid, readGrid, readTicks, unstackClasses } from "../src/table-shapes.js";
import { cleanDate, importDays, readDate } from "../src/read-dates.js";

const NOW = "2026-12-31"; // fixed, so the tests still pass next year
const COURSES = { "Math 7A": ["S1"], "Art, 7": ["S1"] };

function readLists(text) {
  const rows = parseTable(text);
  return importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
}
function readWork(text, order) {
  const rows = parseTable(text);
  return importWork(rows, guessLayout(rows, WORK_FIELDS), COURSES, { order, now: NOW });
}
const datesOf = (...dates) =>
  "title,course,type,date\n" + dates.map((date, index) => `T${index},Math 7A,quiz,"${date}"`).join("\n");

test("CSV handles quotes, commas and Windows endings", () => {
  assert.deepEqual(parseTable('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n'), [
    ["a", "b"],
    ["x, y", 'say "hi"'],
  ]);
});

test("cells copied from a spreadsheet are read", () => {
  assert.deepEqual(parseTable('S1\tMath 7A\nS2\t"two\nlines"'), [
    ["S1", "Math 7A"],
    ["S2", "two\nlines"],
  ]);
  assert.deepEqual(parseTable('S1\t12" ruler'), [["S1", '12" ruler']]);
  assert.deepEqual(parseTable("a;b\n1;2"), [
    ["a", "b"],
    ["1", "2"],
  ]);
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
  const layout = { headerRow: 0, wide: true, columns: { student: 1, course: 2 } };
  const { courses: lists } = importClassLists(rows, layout);
  assert.deepEqual(lists, { "Math 7A": ["S1", "S2"], "Art 7": ["S1"] });
});

test("bad rows are skipped and explained, good rows are kept", () => {
  const { work, problems } = readWork(
    [
      "title,course,type,date,fixed",
      "Algebra,math 7a,Exam,2027-02-10,yes",
      "Mystery,Biology,test,2027-02-10,",
      "Song,Math 7A,concert,2027-02-10,",
      "Late,Math 7A,quiz,2027-02-30,",
      "Weekend,Math 7A,quiz,2027-02-13,",
      "Odd,Math 7A,constructor,2027-02-10,",
    ].join("\n"),
  );
  assert.deepEqual(work, [
    { id: "w2", title: "Algebra", course: "Math 7A", type: "test", date: "2027-02-10", fixed: true },
  ]);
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
  const dates = readWork(
    datesOf("10 Feb 2027", "Feb 10, 2027", "Wednesday, February 10, 2027", "Wed, 10-Feb-2027"),
  ).work;
  assert.deepEqual(
    dates.map((item) => item.date),
    Array(4).fill("2027-02-10"),
  );
});

test("exported work can be imported again unchanged", () => {
  const work = [
    { id: "w2", title: 'The "Big" one', course: "Art, 7", type: "project", date: "2027-02-10", fixed: true },
  ];
  assert.deepEqual(readWork(exportWork(work)).work, work);
});

test("dates the way Excel shows them are read", () => {
  const read = (now, ...dates) => {
    const rows = parseTable(datesOf(...dates));
    return importWork(rows, guessLayout(rows, WORK_FIELDS), COURSES, { now }).work.map((item) => item.date);
  };
  assert.deepEqual(
    read("2026-12-31", "2-Mar-27", "2-Mar", "Mar 2", "2027-03-02 00:00", "2027/3/2"),
    Array(5).fill("2027-03-02"),
  );
  assert.deepEqual(read("2026-12-31", "3/2/2027 9:00 AM", "3/16"), ["2027-03-02", "2027-03-16"]);
  assert.deepEqual(read("2027-01-10", "15-Dec", "15-Jan"), ["2026-12-15", "2027-01-15"]);
  assert.deepEqual(read("2027-01-10", "2-Foo", "30-Feb", "soon"), []);
});

test("a heading is never loaded as a student", () => {
  const known = guessLayout(parseTable("Name\tCode\tClass\nAnn\tS1\tMath"), CLASS_LIST_FIELDS);
  assert.deepEqual(known, { headerRow: 0, columns: { student: 1, course: 2 } });
  const unknown = guessLayout(parseTable("Pupil\tGroup\nS1\tMath\nS2\tMath"), CLASS_LIST_FIELDS);
  assert.deepEqual(unknown, { headerRow: 0, columns: { student: -1, course: -1 } });
  assert.equal(guessLayout(parseTable("Ann\tMath\nBo\tMath"), CLASS_LIST_FIELDS).headerRow, -1);
});

test("files from older Excel keep their accents, and workbooks are explained", () => {
  assert.equal(decodeFile(new Uint8Array([68, 105, 99, 116, 0xe9, 101])), "Dictée");
  assert.equal(decodeFile(new TextEncoder().encode("Dictée")), "Dictée");
  assert.equal(decodeFile(new Uint8Array([0xff, 0xfe, 0xe9, 0])), "é");
  assert.throws(() => decodeFile(new Uint8Array([0x50, 0x4b, 3, 4])), /save it as CSV/);
});

test("class names match whatever their capitals and spaces", () => {
  assert.deepEqual(readLists("student,class\nS1,Biology\nS2,biology\nS3,BIOLOGY ").courses, {
    Biology: ["S1", "S2", "S3"],
  });
  assert.equal(readWork("title,course,type,date\nCells,math  7A,test,2027-02-10").work[0].course, "Math 7A");
});

test("everyday words for types are understood, and other words are asked about", () => {
  const types = (...names) => names.map(findType);
  assert.deepEqual(types("Unit Test", "Midterm", "quizzes", "Lab Report", "FINAL EXAM"), [
    "test",
    "test",
    "quiz",
    "project",
    "test",
  ]);
  assert.deepEqual(types("concert", "constructor", "contest"), [null, null, null]);
  const rows = parseTable("title,course,type,date\nPage 9,Math 7A,Homework,2027-02-10");
  const layout = guessLayout(rows, WORK_FIELDS);
  assert.deepEqual(importWork(rows, layout, COURSES, { now: NOW }).unknownTypes, ["homework"]);
  assert.equal(importWork(rows, layout, COURSES, { now: NOW, types: { homework: "quiz" } }).work[0].type, "quiz");
});

test("ordinals and short weekdays are read, and words that only start like a month are not", () => {
  assert.deepEqual(
    readWork(
      datesOf("16th March 2027", "Tues Mar 16 2027", "Tues, March 16th, 2027", "Sept 14 2027", "Marble 2 2027"),
    ).work.map((item) => item.date),
    ["2027-03-16", "2027-03-16", "2027-03-16", "2027-09-14"],
  );
});

test("a repeated row is not counted twice", () => {
  const { work, problems } = readWork("title,course,type,date\nT,Math 7A,quiz,2027-02-10\nt,math 7a,quiz,10 Feb 2027");
  assert.equal(work.length, 1);
  assert.match(problems[0], /repeat/);
});

test("headings are found under a title row, and periods mean one row per student", () => {
  const rows = parseTable("Spring roster\t\t\nStudent\tPeriod 1\tPeriod 2\nS1\tMath\tArt");
  const layout = guessLayout(rows, CLASS_LIST_FIELDS);
  assert.deepEqual(layout, { headerRow: 1, wide: true, classColumns: [1, 2], columns: { student: 0, course: 1 } });
  assert.deepEqual(importClassLists(rows, layout).courses, { Math: ["S1"], Art: ["S1"] });
});

test("typed no-school days are read", () => {
  const { days, problems } = importDays(
    "Jan 18, 2027, 2027-02-15, Feb 16; soon, 2/3, Mar 5-9, Apr 1 to Apr 2",
    null,
    "2026-12-31",
  );
  assert.deepEqual(days, [
    "2027-01-18",
    "2027-02-15",
    "2027-02-16",
    "2027-03-05",
    "2027-03-08",
    "2027-03-09",
    "2027-04-01",
    "2027-04-02",
  ]);
  assert.equal(problems.length, 2);
  assert.deepEqual(importDays("2/3/2027", "month").days, ["2027-02-03"]);
});

test("a title that starts like a formula survives a download", () => {
  assert.deepEqual(parseTable(toCsv([["-5 to 5", "=SUM"]])), [["-5 to 5", "=SUM"]]);
});

test("only the period columns are classes, and student codes match in any case", () => {
  const rows = parseTable("Student,Period 1,Period 2,Grade\nS1,Math,Art,7\ns1,Bio,,7");
  assert.deepEqual(importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses, {
    Math: ["S1"],
    Art: ["S1"],
    Bio: ["S1"],
  });
});

test("without a type column, the title gives the type", () => {
  assert.equal(readWork("title,class,date\nRatios quiz,math-7a,2027-02-10").work[0].type, "quiz");
});

test("one cell can name several classes, and unknown classes are asked about", () => {
  const lists = { "Math 7A": ["S1"], "Math 7B": ["S2"], Bio: ["S1"] };
  const rows = parseTable(
    "title\tclass\ttype\tdate\nRatios\tMath 7A, 7B\ttest\t2027-02-10\nCells\tBiology\ttest\t2027-02-10",
  );
  const layout = guessLayout(rows, WORK_FIELDS);
  const first = importWork(rows, layout, lists, { now: NOW });
  assert.deepEqual(
    first.work.map((item) => [item.id, item.course]),
    [
      ["w2", "Math 7A"],
      ["w2-1", "Math 7B"],
    ],
  );
  assert.deepEqual(first.unknownClasses, ["biology"]);
  assert.equal(importWork(rows, layout, lists, { now: NOW, classes: { biology: "Bio" } }).work[2].course, "Bio");
});

test("a list with one column per class is turned around, and other lists are left alone", () => {
  const rows = unstackClasses(parseTable("Math\tArt\nS1\tS2\nS2\t\nS3\tS1"));
  assert.deepEqual(importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses, {
    Math: ["S1", "S2", "S3"],
    Art: ["S2", "S1"],
  });
  const usual = parseTable("Student\tP1\tP2\nS1\tMath\tArt\nS2\tArt\tMath");
  assert.equal(unstackClasses(usual), usual);
});

test("spaced, packed and Excel-number dates are read", () => {
  const { work } = readWork(datesOf("2 / 16 / 2027", "Tue 16 Feb 2027 9am", "20270216", "46434"));
  assert.deepEqual(
    work.map((item) => item.date),
    Array(4).fill("2027-02-16"),
  );
});

test("codes and classes that differ only by where the dash is stay apart", () => {
  const { courses: lists } = readLists("student,class\n1-12,Math 1-12\n11-2,Math 11-2\n1-1,Art 7\n11,Art-7");
  assert.deepEqual(lists, { "Math 1-12": ["1-12"], "Math 11-2": ["11-2"], "Art 7": ["1-1", "11"] });
});

test("students with the same last name stay apart", () => {
  assert.deepEqual(readLists("Last Name,First Name,Class\nLee,Ana,Math\nLee,Ben,Math").courses, {
    Math: ["Ana Lee", "Ben Lee"],
  });
});

test("a grade column doesn't make a normal list look like one column per class", () => {
  const rows = parseTable("student id,class,grade\n1,Math,7\n7,Art,7");
  assert.equal(unstackClasses(rows), rows);
});

test("doubtful dates are refused, not guessed", () => {
  assert.deepEqual(readWork(datesOf("early March", "2072-02-10")).work, []);
  assert.match(readWork(datesOf("2072-02-10")).problems[0], /Check the year/);
  assert.deepEqual(
    readWork(datesOf("Feb. 10, 2027", "10 Feb. 2027", "Wed 2/10/2027", "2/16/2027")).work.map((item) => item.date),
    ["2027-02-10", "2027-02-10", "2027-02-10", "2027-02-16"],
  );
});

test("no-school days can be ranges with a name", () => {
  assert.deepEqual(importDays("Spring break Mar 22-24, 3/15-3/16, Labor Day 9/7, Jan 18", "month", NOW).days, [
    "2027-03-22",
    "2027-03-23",
    "2027-03-24",
    "2027-03-15",
    "2027-03-16",
    "2026-09-07",
    "2027-01-18",
  ]);
});

test("a class with all its student codes in one cell is split, but a name with a comma is not", () => {
  const rows = [
    ["Course Title", "Students"],
    ["Bio", "A1, A2, A3"],
    ["Art", "Smith, John"],
  ];
  assert.deepEqual(importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses, {
    Bio: ["A1", "A2", "A3"],
    Art: ["Smith, John"],
  });
});

test("work with no type is asked about instead of lost", () => {
  const rows = [
    ["Title", "Class", "Type", "Date"],
    ["Chapter 4", "Bio", "", "2027-02-11"],
  ];
  const layout = guessLayout(rows, WORK_FIELDS);
  assert.deepEqual(importWork(rows, layout, { Bio: ["A1"] }, { now: "2027-01-15" }).unknownTypes, [
    `${UNTYPED}Chapter 4`,
  ]);
  assert.equal(
    importWork(rows, layout, { Bio: ["A1"] }, { now: "2027-01-15", types: { [`${UNTYPED}Chapter 4`]: "test" } }).work[0]
      .type,
    "test",
  );
});

test("no-school days can be written as two whole dates", () => {
  const read = (text) => importDays(text, "month", "2027-01-15").days;
  assert.deepEqual(read("Feb 22–Feb 24"), ["2027-02-22", "2027-02-23", "2027-02-24"]);
  assert.equal(read("12/21/2026-1/1/2027").length, 10);
});

test("a stray quote doesn't swallow the rows below it", () => {
  assert.deepEqual(parseTable('"Hamlet essay\tEnglish\n"Hamlet" quiz\tEnglish\n"two\nlines"\tArt'), [
    ['"Hamlet essay', "English"],
    ['"Hamlet" quiz', "English"],
    ["two\nlines", "Art"],
  ]);
});

test("the last type word in a title wins", () => {
  assert.deepEqual(["Essay test", "Final project", "Lab practical exam", "Quiz", "Exam essay"].map(findType), [
    "test",
    "project",
    "test",
    "quiz",
    "project",
  ]);
});

test("a separate section column keeps sections apart", () => {
  const lists = [
    ["Student ID", "Course", "Section"],
    ["S1", "Math 8", "A"],
    ["S2", "Math 8", "B"],
    ["S3", "Art 8 A", "A"],
  ];
  const { courses } = importClassLists(lists, guessLayout(lists, CLASS_LIST_FIELDS));
  assert.deepEqual(courses, { "Math 8 A": ["S1"], "Math 8 B": ["S2"], "Art 8 A": ["S3"] });
  const tests = [
    ["Title", "Course", "Section", "Type", "Date"],
    ["Ratios", "Math 8", "B", "test", "2027-02-11"],
    ["Lines", "Math 8A", "", "test", "2027-02-12"],
  ];
  const { work } = importWork(tests, guessLayout(tests, WORK_FIELDS), courses, { now: "2027-01-10" });
  assert.deepEqual(
    work.map((item) => item.course),
    ["Math 8 B", "Math 8 A"],
  );
});

test("work for the whole school counts once for each student", () => {
  const tests = [
    ["Title", "Class", "Type", "Date"],
    ["State exam", "All", "test", "2027-02-11"],
  ];
  const courses = { Art: ["S1", "S2"], Bio: ["S1"] };
  const { work } = importWork(tests, guessLayout(tests, WORK_FIELDS), courses, { now: "2027-01-10" });
  assert.deepEqual(
    work.map((item) => item.course),
    ["Everyone"],
  );
  assert.deepEqual(withEveryone(courses, work).Everyone, ["S1", "S2"]);
  assert.deepEqual(withEveryone(withEveryone(courses, work), []), courses);
});

test("a new month is added to a loaded school, and nothing else is lost", () => {
  const item = (id, course, date) => ({ id, title: "Cells", course, type: /** @type {const} */ ("test"), date });
  const old = {
    courses: { Art: ["S1"], Bio: ["S1"] },
    work: [item("w1", "Art", "2027-02-11"), item("w2", "Bio", "2027-02-12")],
    closedDays: ["2027-02-15"],
    settings: DEFAULT_SETTINGS,
    shareId: "abc",
  };
  const loaded = {
    courses: { Art: ["S1", "S2"] },
    work: [item("w1", "Art", "2027-03-11"), item("w2", "Art", "2027-02-11")],
    closedDays: ["2027-03-01"],
  };
  const { school, added, repeats, dropped } = addToSchool(old, loaded, "new");
  assert.deepEqual([added, repeats, dropped], [1, 1, 1]);
  assert.deepEqual(
    school.work.map(({ id, date }) => [id, date]),
    [
      ["w1", "2027-02-11"],
      ["new-w1", "2027-03-11"],
    ],
  );
  assert.deepEqual(school.closedDays, ["2027-02-15", "2027-03-01"]);
  assert.deepEqual([school.courses.Art, school.shareId], [["S1", "S2"], "abc"]);
});

const load = (text) => {
  const rows = parseTable(text);
  return importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses;
};

test("a period column splits a course, unless it is only when the class meets", () => {
  const split = load("ID,Course,Period\nS1,Math 7,1\nS2,Math 7,2\nS3,Art,4");
  assert.deepEqual(split, { "Math 7 (1)": ["S1"], "Math 7 (2)": ["S2"], Art: ["S3"] });
  assert.deepEqual(load("ID,Course,Period\nS1,Math 7A,1\nS2,Math 7B,2"), { "Math 7A": ["S1"], "Math 7B": ["S2"] });
  // S1 is in Math twice, so the periods are only times.
  assert.deepEqual(load("ID,Course,Period\nS1,Math,1\nS1,Math,3\nS2,Math,1"), { Math: ["S1", "S2"] });
});

test("a test can name its period, every section, or a course without sections", () => {
  const found = load("ID,Course,Period\nS1,Math 7,1\nS2,Math 7,2\nS3,Art,4");
  const rows = parseTable(
    "Title,Course,Period,Type,Date\nA,Math 7,2,test,2027-02-11\nB,Math 7,all,test,2027-02-12\nC,All Math 7,,test,2027-02-16\nD,Math 7,,test,2027-02-17",
  );
  const read = (classes) => importWork(rows, guessLayout(rows, WORK_FIELDS), found, { now: NOW, classes });
  const classesOf = (result, title) => result.work.filter((item) => item.title === title).map((item) => item.course);
  assert.deepEqual(classesOf(read({}), "A"), ["Math 7 (2)"]);
  for (const title of ["B", "C"]) assert.deepEqual(classesOf(read({}), title), ["Math 7 (1)", "Math 7 (2)"]);
  assert.deepEqual(read({}).unknownClasses, ["math 7"]); // asked about, never guessed
  assert.deepEqual(classesOf(read({ "math 7": ALL_SECTIONS }), "D"), ["Math 7 (1)", "Math 7 (2)"]);
  assert.deepEqual(sectionsOf("Math 7", ["Math 7 - Jones", "Math 70", "Math 7B"]), ["Math 7 - Jones", "Math 7B"]);
});

test("a test that got a new date is moved, not added twice", () => {
  const item = (id, title, date) => ({ id, title, course: "Art", type: /** @type {const} */ ("test"), date });
  const old = {
    courses: { Art: ["S1"] },
    work: [item("w1", "Unit 3", "2027-02-11"), item("w2", "Weekly", "2027-02-04"), item("w3", "Weekly", "2027-02-12")],
    closedDays: [],
    settings: DEFAULT_SETTINGS,
  };
  const loaded = {
    courses: old.courses,
    work: [item("w1", "Unit 3", "2027-02-16"), item("w2", "Weekly", "2027-02-19")],
    closedDays: [],
  };
  const { school, added, moved } = addToSchool(old, loaded, "new", { updateDates: true });
  assert.deepEqual([added, moved], [1, 1]); // "Weekly" is there twice, so it is a new one
  assert.deepEqual(
    school.work.map(({ id, date }) => [id, date]),
    [
      ["w1", "2027-02-16"],
      ["w2", "2027-02-04"],
      ["w3", "2027-02-12"],
      ["new-w2", "2027-02-19"],
    ],
  );
  assert.equal(addToSchool(old, loaded, "new").added, 2);
});

test("sections from a period column move together", () => {
  const courses = load("ID,Course,Period\nS1,Biology,2\nS2,Biology,6\nS3,Biology,Red 1");
  assert.deepEqual(Object.keys(courses), ["Biology (2)", "Biology (6)", "Biology (Red 1)"]);
  const rows = parseTable("Title,Course,Period,Type,Date\nCells,Biology,all,test,2027-02-11");
  const { work } = importWork(rows, guessLayout(rows, WORK_FIELDS), courses, { now: NOW });
  assert.equal(groupWork(work, courses).length, 1);
  assert.equal(classNames(work), "Biology (2), (6), (Red 1)");
  assert.equal(withoutSection("Math (Honors)"), "Math (Honors)"); // another course, not a section
});

test("the type column beats the title, and a choice beats the title too", () => {
  const rows = parseTable(
    "Title,Class,Type,Date\nUnit 3 Test,Bio,Summative,2027-02-11\nTest corrections,Bio,Homework,2027-02-12\nPage 9,Bio,Homework,2027-02-16",
  );
  const layout = guessLayout(rows, WORK_FIELDS);
  const read = (types) => importWork(rows, layout, { Bio: ["A1"] }, { now: NOW, types });
  const first = read({});
  assert.deepEqual(first.unknownTypes, ["summative", "homework"]);
  assert.deepEqual(first.unanswered.types, ["homework"]); // "Page 9" doesn't say what it is
  assert.equal(first.work[0].type, "test");
  assert.deepEqual(
    read({ homework: "quiz" }).work.map(({ type }) => type),
    ["test", "quiz", "quiz"],
  );
  const skipped = read({ homework: SKIP });
  assert.deepEqual([skipped.work.length, skipped.unanswered.types.length], [1, 0]);
});

test("one student with a double lesson doesn't merge anybody's periods", () => {
  const list = ["S1,Math 8,1", "S2,Math 8,1", "S3,Math 8,2", "S4,Math 8,2", "S1,Study Hall,5", "S1,Study Hall,6"];
  const rows = parseTable(["Student,Class,Section Number", ...list].join("\n"));
  const { courses, merged } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  assert.deepEqual(Object.keys(courses), ["Math 8 (1)", "Math 8 (2)", "Study Hall"]);
  assert.deepEqual(merged, ["Study Hall (2 periods)"]);
});

test("headings are found however a school system writes them", () => {
  const one = { "Math 7 (1)": ["S1"], "Math 7 (2)": ["S2"] };
  for (const headings of ["Student_Number,Course_Name,Section_Number", "Student #,Course,Sec #", "ID,Class Name,Per."])
    assert.deepEqual(load(`${headings}\nS1,Math 7,1\nS2,Math 7,2`), one, headings);
  for (const headings of ["Last,First,Class", "Student Last Name,Student First Name,Course"])
    assert.deepEqual(load(`${headings}\nLee,Ann,Art\nLee,Bo,Art`), { Art: ["Ann Lee", "Bo Lee"] }, headings);
});

test("a column for each class is read, even if no student is in two of them", () => {
  const read = (text) => {
    const rows = unstackClasses(parseTable(text));
    return importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses;
  };
  assert.deepEqual(read("Math 7A,Math 7B\nS001,S003\nS002,S004"), {
    "Math 7A": ["S001", "S002"],
    "Math 7B": ["S003", "S004"],
  });
  assert.deepEqual(read("S001,Math 7A\nS002,Math 7B"), { "Math 7A": ["S001"], "Math 7B": ["S002"] });
});

test("a table with one row per student is read, however it shows the classes", () => {
  const read = (/** @type {string} */ text) => {
    const rows = unstackClasses(readTicks(parseTable(text)));
    return importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS)).courses;
  };
  const expected = { "Math 7A": ["S1", "S2"], "Art 7": ["S1"], "Science 7B": ["S2"] };
  // a subject in each heading
  assert.deepEqual(read("Student,Grade,Math,Elective\nS1,7,Math 7A,Art 7\nS2,7,Math 7A,Science 7B"), expected);
  // a tick under each class
  assert.deepEqual(read("Student,Grade,Math 7A,Art 7,Science 7B\nS1,7,x,x,\nS2,7,X,,x"), expected);
  assert.deepEqual(read("Student,Math 7A,Art 7,Science 7B\nS1,Yes,Yes,No\nS2,Yes,No,Yes"), expected);
  // all of them in one cell
  assert.deepEqual(read('Student,Classes\nS1,"Math 7A, Art 7"\nS2,"Math 7A; Science 7B"'), expected);
  // a comma can also be part of a name
  assert.deepEqual(read('Student,Class\nS1,"English, Honors"\nS1,Art\nS2,Art'), {
    "English, Honors": ["S1"],
    Art: ["S1", "S2"],
  });
  // an email or a name is not a class
  assert.deepEqual(read("Student ID,Name,Email,Class\n1,Ann,a@x.org,Art\n2,Bo,b@x.org,Art"), { Art: ["1", "2"] });
});

test("a grid of dates and classes becomes a list, and any other table is left alone", () => {
  const courses = ["Math 7A", "Science 7B", "Art 7"];
  const down = parseTable("Date,Math 7A,Science 7B\n2/11/2027,Ratios test,\n2/16/2027,,Cells test; Cells quiz");
  const across = parseTable("Class,2/11/2027,2/16/2027\nMath 7A,Ratios test,\nScience 7B,,Cells test; Cells quiz");
  for (const table of [down, across]) {
    const rows = readGrid(table, courses, NOW);
    const { work, problems } = importWork(
      rows,
      guessLayout(rows, WORK_FIELDS),
      { "Math 7A": ["S1"], "Science 7B": ["S1"] },
      { order: "month", now: NOW },
    );
    assert.deepEqual(work.map(({ title, course, type, date }) => [title, course, type, date]).sort(), [
      ["Cells quiz", "Science 7B", "quiz", "2027-02-16"],
      ["Cells test", "Science 7B", "test", "2027-02-16"],
      ["Ratios test", "Math 7A", "test", "2027-02-11"],
    ]);
    assert.deepEqual(problems, []);
  }
  const list = parseTable("When,What,For\n2027-02-11,Ratios test,Math 7A\n2027-02-12,Cells test,Science 7B");
  assert.equal(readGrid(list, courses, NOW), list);
});

test("period 01 is period 1, and U.S. History is US History", () => {
  const courses = { "US History (1)": ["S1"] };
  const rows = parseTable("Title,Class,Section,Type,Date\nUnit test,U.S. History,01,test,2027-02-11");
  assert.equal(importWork(rows, guessLayout(rows, WORK_FIELDS), courses, { now: NOW }).work.length, 1);
  const lists = readLists("Student,Class\nS01,Art\nS1,Art");
  assert.equal(lists.courses.Art.length, 2); // but two student codes stay two students
});

test("a table of tests is read by what is in its columns, whatever the headings say", () => {
  const courses = { Algebra: ["S1"], Bio: ["S1"], Art: ["S1"], "Math 7A": ["S1"] };
  const now = "2027-02-01";
  const read = (text) => {
    const rows = parseTable(text);
    const { work } = importWork(rows, guessWorkLayout(rows, Object.keys(courses), now), courses, { now });
    return work.map(({ title, course, type, date }) => [title, course, type, date].join(", "));
  };
  const cells = "Cells test, Bio, test, 2027-03-24";
  assert.deepEqual(read("Class,Test,Date\nBio,Cells test,Mar 24"), [cells]);
  assert.deepEqual(read("Date,Class,What\nMar 24,Bio,Cells test"), [cells]);
  assert.deepEqual(read("Subject,Assessment,Due\nBio,Cells test,Mar 24"), [cells]);
  assert.deepEqual(read("Cells test,Bio,Mar 24"), [cells]); // no headings at all
  assert.deepEqual(read("Bio,Cells test,test,Mar 24"), [cells]);
  assert.deepEqual(read("Cells test,Bio,test,Mar 24"), [cells]);
  assert.deepEqual(read("Teacher,Course,Name,Type,Due date\nLee,Bio,Cells test,test,Mar 24"), [cells]);
  // A title can name a class too. The heading decides then.
  assert.deepEqual(read("Date,Title,Class\nMar 24,Art,Bio"), []);
  assert.deepEqual(read("Date,Title,Class\nMar 24,Art test,Bio"), ["Art test, Bio, test, 2027-03-24"]);
});

test("a wall calendar is recognised, so the page can say what to paste instead", () => {
  assert.equal(isWeekGrid([["Mon", "Tue", "Wed", "Thu", "Fri"]]), true);
  assert.equal(isWeekGrid([["Title", "Class", "Type", "Date"]]), false);
});

test("a weekday in front of a date says if the month or the day comes first", () => {
  const layout = { headerRow: -1, columns: { title: 0, course: 1, date: 2 } };
  const order = (...dates) =>
    dateOrder(
      dates.map((date) => ["Quiz", "Math", date]),
      layout,
      "2027-01-29",
    );
  assert.equal(order("Thurs 2/11"), "month"); // November 2 is a Tuesday
  assert.equal(order("Tue 2/11/2027"), "day");
  assert.equal(order("2/11", "3/2"), "unclear");
});

test("a class with its students on one line isn't read as a student's classes", () => {
  assert.ok(isNamedLists(parseTable("Math 7A: Ana, Ben, Cy\nArt 7: Ana, Cy")));
  assert.ok(!isNamedLists(parseTable("Student,Class\nS001,Math: Honors")));
});

test("a time after a date is left out, however it is written", () => {
  for (const text of [
    "Feb 12 at 11:59pm",
    "Feb 12, 11:59 PM",
    "Feb 12, 2027 at 8am",
    "2/12/2027 23:59",
    "Fri 12 Feb 9am",
  ])
    assert.equal(readDate(cleanDate(text), "month", "2027-01-29"), "2027-02-12", text);
  assert.equal(readDate(cleanDate("Feb 12, 2027"), "month", "2026-01-29"), "2027-02-12");
});

test("an answer for work with no type never changes a title that says it", () => {
  const rows = parseTable("Assignment,Class,Due\nCells unit test,Bio,2027-02-10\nVocab check,Bio,2027-02-11");
  const courses = { Bio: ["S1"] };
  const layout = guessLayout(rows, WORK_FIELDS);
  const read = (types) => importWork(rows, layout, courses, { types, now: "2027-01-29" });
  const typesWith = (answer) => read({ [`${UNTYPED}Vocab check`]: answer }).work.map(({ type }) => type);
  assert.deepEqual(typesWith("project"), ["test", "project"]);
  assert.deepEqual(typesWith(SKIP), ["test"]);
  assert.deepEqual(read({}).unanswered.types, [`${UNTYPED}Vocab check`]); // only this one needs an answer
});

test("periods with a word in front are sections of one course", () => {
  for (const name of ["Algebra P1", "Algebra Per. 2", "Algebra Period 3", "Algebra - Block 4", "Algebra Section 5"])
    assert.equal(withoutSection(name), "Algebra", name);
  assert.equal(withoutSection("Algebra 1"), "Algebra 1"); // another course
  for (const name of ["Spanish I", "Spanish V", "AP Physics C"]) assert.equal(withoutSection(name), name);
  assert.equal(withoutSection("Spanish I B"), "Spanish I");
  assert.equal(withoutSection("Group 2"), "Group 2");
});

test("a heading that would count as a student is noticed", () => {
  const layout = { headerRow: -1, columns: { student: 0, course: 1 } };
  const rows = (first) => [first, ["Ana", "Math"], ["Ben", "Math"], ["Cy", "Art"], ["Di", "Art"]];
  assert.ok(mayBeHeadings(rows(["Pupil", "Monday Block"]), layout));
  assert.ok(!mayBeHeadings(rows(["Eve", "Art"]), layout));
  const wide = withKnownHeadings([
    ["Pupil", "Mon", "Tue"],
    ["Ana", "Math", "Art"],
    ["Ben", "Art", "Math"],
  ]);
  const { courses } = importClassLists(wide, guessLayout(wide, CLASS_LIST_FIELDS));
  assert.deepEqual(courses, { Math: ["Ana", "Ben"], Art: ["Ana", "Ben"] });
});

test("a grade in a course name isn't taken for its period", () => {
  const rows = [
    ["Student", "Course", "Period"],
    ...["1", "2", "3"].flatMap((p) => [`S${p}a`, `S${p}b`].map((s) => [s, "Alg 2", p])),
  ];
  const { courses } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  assert.deepEqual(Object.keys(courses), ["Alg 2 (1)", "Alg 2 (2)", "Alg 2 (3)"]);
  const tests = [
    ["Class", "Period", "Title", "Type", "Date"],
    ["Alg 2", "2", "Ratios", "test", "2027-02-10"],
    ["Alg 2", "", "Graphs", "test", "2027-02-11"],
  ];
  const { work, unknownClasses } = importWork(tests, guessLayout(tests, WORK_FIELDS), courses, { now: "2027-01-20" });
  assert.deepEqual(
    work.map(({ course }) => course),
    ["Alg 2 (2)"],
  );
  assert.deepEqual(unknownClasses, ["alg 2"]); // without a period, a person says which
});

test("a locked test never moves by itself, even if a new table has another date", () => {
  const item = { id: "1", title: "Lab", course: "Bio", type: "test", date: "2027-02-10", fixed: true };
  const school = { courses: { Bio: ["A1"] }, work: [item], closedDays: [], settings: DEFAULT_SETTINGS };
  const later = { ...item, id: "2", date: "2027-02-12", fixed: false };
  assert.equal(changedDates(school, [later]).size, 0);
  assert.equal(changedDates({ ...school, work: [{ ...item, fixed: false }] }, [later]).size, 1);
});

test("the questions of a form are headings too", () => {
  const rows = [
    ["Timestamp", "What is your name?", "What classes do you take?"],
    ["1/5/2027", "Ada", "Bio, Art"],
    ["1/5/2027", "Ben", "Bio, Math"],
  ];
  const { courses } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  assert.deepEqual(courses, { Bio: ["Ada", "Ben"], Art: ["Ada"], Math: ["Ben"] });
});

test("dates with extra words are read, and a range counts on its first day", () => {
  const rows = [
    "Feb 11 @ 11:59pm",
    "Feb 12 (P3)",
    "Feb 9-10",
    "Feb 16 - Feb 18, 2027",
    "week of Feb 15",
    "sometime",
  ].map((date, index) => [`Test ${index}`, "Art", "test", date]);
  const table = [["Title", "Class", "Type", "Date"], ...rows];
  const { work, ranges, problems } = importWork(
    table,
    guessWorkLayout(table, ["Art"]),
    { Art: ["A"] },
    { now: "2027-01-20" },
  );
  assert.deepEqual(
    work.map(({ date }) => date),
    ["2027-02-11", "2027-02-12", "2027-02-09", "2027-02-16"],
  );
  assert.deepEqual(ranges, ["Test 2 (Feb 9-10)", "Test 3 (Feb 16 - Feb 18, 2027)"]);
  assert.equal(problems.length, 2);
});

test("Spanish 2 and Spanish II are the same class", () => {
  assert.deepEqual(sectionsOf("spanish 2", ["Spanish I", "Spanish II", "Spanish III"]), ["Spanish II"]);
  assert.deepEqual(sectionsOf("spanish iii", ["Spanish 1", "Spanish 2", "Spanish 3"]), ["Spanish 3"]);
  assert.deepEqual(sectionsOf("math 7", ["Math 7A", "Math 7B"]), ["Math 7A", "Math 7B"]);
});

test("first and last names beside a column for each period are one student", () => {
  const rows = [
    ["Last Name", "First Name", "Period 1", "Period 2"],
    ["Lee", "Ann", "Math", "Art"],
    ["Lee", "Bo", "Math", "Gym"],
  ];
  const { courses } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  assert.deepEqual(courses, { Math: ["Ann Lee", "Bo Lee"], Art: ["Ann Lee"], Gym: ["Bo Lee"] });
});

test("a class with a very long name still opens from the students' link", async () => {
  const rows = [
    ["Student", "Class"],
    ["A1", "Advanced ".repeat(30)],
  ];
  const { courses } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  const [course] = Object.keys(courses);
  const work = [{ id: "w", title: "Exam", course, type: "test", date: "2027-02-11" }];
  const school = { courses, work, closedDays: [], settings: DEFAULT_SETTINGS, shareId: "s" };
  assert.deepEqual((await readCalendar(await calendarLink("", school)))?.classes, [course]);
});

test("one unclear date doesn't hold up the clear ones", () => {
  const rows = [
    ["Title", "Class", "Type", "Date"],
    ...["2/3", "Feb 9", "12 Feb", "4/4"].map((date, index) => [`T${index}`, "Art", "test", date]),
  ];
  const { work, problems } = importWork(rows, guessWorkLayout(rows, ["Art"]), { Art: ["A"] }, { now: "2027-01-20" });
  assert.deepEqual(
    work.map(({ title }) => title),
    ["T1", "T2"],
  );
  assert.equal(problems.filter((text) => text.includes("two different dates")).length, 1); // 4/4/2027 is a Sunday
});

test("a total at the bottom of a class list isn't a student", () => {
  const rows = [
    ["ID", "Course Title"],
    ["A1", "Math 7"],
    ["Total", "1 student"],
  ];
  const { courses, problems } = importClassLists(rows, guessLayout(rows, CLASS_LIST_FIELDS));
  assert.deepEqual(courses, { "Math 7": ["A1"] });
  assert.deepEqual(problems, ['Row 3: "Total" looks like a count, not a student.']);
});
