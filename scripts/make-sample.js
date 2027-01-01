// Writes the made-up sample school in data/sample. Run it with: npm run sample
// The same seed always gives the same school.

import { writeFileSync } from "node:fs";
import { toCsv } from "../src/csv.js";

let seed = 62;
function random() {
  // a small, repeatable random number generator
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const pick = (/** @type {any[]} */ list) => list[Math.floor(random() * list.length)];

// Every student takes one class from each row.
const TIMETABLE = {
  7: [
    ["Math 7A", "Math 7B", "Math 7C"],
    ["Science 7A", "Science 7B", "Science 7C"],
    ["English 7A", "English 7B", "English 7C"],
    ["History 7A", "History 7B"],
    ["Spanish 7", "French 7"],
    ["Art 7", "Music 7", "Coding 7"],
  ],
  8: [
    ["Math 8A", "Math 8B", "Algebra 1"],
    ["Science 8A", "Science 8B", "Science 8C"],
    ["English 8A", "English 8B", "English 8C"],
    ["History 8A", "History 8B"],
    ["Spanish 8", "French 8"],
    ["Art 8", "Music 8", "Coding 8"],
  ],
};

const classLists = [["student", "course"]];
for (let number = 1; number <= 120; number += 1) {
  const student = "S" + String(number).padStart(3, "0");
  for (const choices of TIMETABLE[number <= 60 ? 7 : 8]) classLists.push([student, pick(choices)]);
}

// Each teacher chose sensible dates for their own classes. Nobody saw the others.
const WORK = [
  ["Ratios quiz", "quiz", "02-02", "Math 7A", "Math 7B", "Math 7C"],
  ["Ratios test", "test", "02-11", "Math 7A", "Math 7B"],
  ["Ratios test", "test", "02-17", "Math 7C"],
  ["Cells quiz", "quiz", "02-04", "Science 7A", "Science 7B", "Science 7C"],
  ["Cells test", "test", "02-11", "Science 7A"], // its lab is booked, so it can't move
  ["Cells test", "test", "02-16", "Science 7B", "Science 7C"],
  ["Novel essay", "project", "02-05", "English 7A", "English 7B", "English 7C"],
  ["Poetry reading", "project", "02-23", "English 7A", "English 7B", "English 7C"],
  ["Map quiz", "quiz", "02-11", "History 7A"],
  ["Ancient Rome test", "test", "02-19", "History 7A"],
  ["Ancient Rome test", "test", "02-25", "History 7B"],
  ["Unit 3 test", "test", "02-26", "Spanish 7", "French 7"],
  ["Self-portrait", "project", "02-24", "Art 7"],
  ["Recital", "project", "02-18", "Music 7"],
  ["Maze game", "project", "02-09", "Coding 7"],
  ["Linear equations test", "test", "02-10", "Math 8A", "Math 8B"],
  ["Quadratics test", "test", "02-04", "Algebra 1"],
  ["Graphs quiz", "quiz", "02-22", "Math 8A", "Math 8B", "Algebra 1"],
  ["Forces test", "test", "02-10", "Science 8A"],
  ["Forces test", "test", "02-12", "Science 8B", "Science 8C"],
  ["Bridge build", "project", "02-24", "Science 8A", "Science 8B", "Science 8C"],
  ["Argument essay", "project", "02-08", "English 8A", "English 8B", "English 8C"],
  ["Revolution test", "test", "02-05", "History 8A"],
  ["Revolution test", "test", "02-19", "History 8B"],
  ["Unit 4 test", "test", "02-18", "Spanish 8", "French 8"],
  ["Still life", "project", "02-11", "Art 8"],
  ["Recital", "project", "02-18", "Music 8"],
  ["Weather app", "project", "02-26", "Coding 8"],
];

const work = [["title", "course", "type", "date", "fixed"]];
for (const [title, type, date, ...courses] of WORK) {
  for (const course of courses)
    work.push([
      title,
      course,
      type,
      "2027-" + date,
      title === "Recital" || (title === "Cells test" && course === "Science 7A") ? "yes" : "",
    ]);
}

const folder = new URL("../data/sample/", import.meta.url);
writeFileSync(new URL("class-lists.csv", folder), toCsv(classLists));
writeFileSync(new URL("work.csv", folder), toCsv(work));
console.log(`Wrote ${classLists.length - 1} class list rows and ${work.length - 1} pieces of work.`);
