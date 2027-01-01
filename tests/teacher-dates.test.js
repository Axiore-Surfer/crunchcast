import test from "node:test";
import assert from "node:assert/strict";
import { crunchReport, DEFAULT_SETTINGS } from "../src/load.js";
import { datesLink, readDateSheet, readLinks, workLink } from "../src/links.js";
import { addTeacherDates, checkDate, lighterDays, makeDateSheet, NO_LESSON } from "../src/teacher-dates.js";

const TODAY = "2027-02-01";
const students = ["S1", "S2", "S3", "S4", "S5", "S6"];
const school = {
  shareId: "abc",
  courses: { Math: students, Art: students, Gym: ["S1"] },
  work: [{ id: "1", title: "Ratios", course: "Math", type: "test", date: "2027-02-10" }],
  closedDays: ["2027-02-12"],
  meets: { Gym: [1, 2] },
  settings: DEFAULT_SETTINGS,
};
const sheet = makeDateSheet(school, TODAY);

test("a teacher sees what a date does to each class, the same as the calendar would say", () => {
  const on = (date, type = "test", courses = ["Art"]) => checkDate(sheet, { courses, type, date });
  assert.deepEqual(on("2027-02-10"), [{ course: "Art", hurt: 6 }]);
  assert.deepEqual(on("2027-02-10", "quiz"), [{ course: "Art", hurt: 0 }]);
  assert.deepEqual(on("2027-02-10", "test", ["Art", "Gym"])[1], { course: "Gym", hurt: NO_LESSON }); // a Wednesday
  assert.deepEqual(on("2027-02-12"), []); // no school
  for (const date of sheet.days.slice(0, 15)) {
    const work = [...school.work, { id: "2", title: "New", course: "Art", type: "test", date }];
    const isNew = crunchReport({ ...school, work }).total > crunchReport(school).total;
    assert.equal(on(date)[0].hurt > 0, isNew, date);
  }
  const better = lighterDays(sheet, { courses: ["Art"], type: "test", date: "2027-02-10" });
  assert.equal(better.length, 3);
  assert.ok(better.every(({ date, hurt }) => hurt === 0 && !["2027-02-09", "2027-02-11", "2027-02-12"].includes(date)));
});

test("the link for teachers comes back whole, and says only 'a few' for small groups", async () => {
  const link = await datesLink("https://x.org/", sheet);
  const read = await readDateSheet(link);
  assert.deepEqual(read?.classes, ["Art", "Gym", "Math"]);
  assert.deepEqual(read?.days, sheet.days);
  assert.equal(checkDate(read, { courses: ["Art"], type: "test", date: "2027-02-10" })[0].hurt, 6);
  assert.ok(!link.includes("S1") && !JSON.stringify(read).includes("S1"));
  assert.equal(await readDateSheet(link.slice(0, -20)), null);
  assert.equal(await readDateSheet("https://x.org/#dates="), null);
});

test("a teacher's list goes on the calendar once, and a changed date moves the test", () => {
  const send = (tests, share = "abc", id = "t1") => {
    const [message] = readLinks(`My dates: ${workLink("https://x.org/", { id, share, tests })}`);
    return addTeacherDates(school, message, TODAY);
  };
  const poster = { title: "Poster", type: "project", date: "2027-02-18", courses: ["Art", "Gym"] };
  const sent = send([poster]);
  assert.deepEqual([sent?.added, sent?.moved, sent?.left], [2, 0, 0]);
  const again = addTeacherDates(sent?.school, { id: "t1", share: "abc", tests: [poster] }, TODAY);
  assert.deepEqual([again?.added, again?.school.work.length], [0, 3]);
  const moved = send([{ title: "ratios", type: "test", date: "2027-02-17", courses: ["Math"] }]);
  assert.deepEqual([moved?.added, moved?.moved, moved?.school.work[0].date], [0, 1, "2027-02-17"]);
  const odd = send([
    { ...poster, date: "2027-01-04" },
    { ...poster, courses: ["Chess"] },
    { ...poster, date: "2027-02-20" }, // a Saturday
  ]);
  assert.deepEqual([odd?.added, odd?.left], [0, 5]);
  assert.equal(send([poster], "another school"), null);
  assert.deepEqual(readLinks(workLink("https://x.org/", { id: "t", share: "abc", tests: [] })), []);
});

test("a school with very many classes still gets a link that can be read", async () => {
  const courses = Object.fromEntries(Array.from({ length: 300 }, (_, index) => [`Class ${index}`, students]));
  const big = makeDateSheet({ ...school, courses, work: [] }, TODAY);
  assert.ok(big.days.length >= 5);
  assert.notEqual(await readDateSheet(await datesLink("https://x.org/", big)), null);
});
