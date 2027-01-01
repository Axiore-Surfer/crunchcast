// Draws the Students tab: a table to search and sort.

import { listStudents, searchStudents, sortStudents } from "../students.js";
import { $, $$, h } from "./dom.js";
import { plural } from "../words.js";

const MOST_ROWS = 300; // keeps typing quick in a very large school
let sort = { by: "student", descending: false };
let all = [];

function row(entry, query, app) {
  return h(
    "tr",
    {},
    h(
      "td",
      {},
      h(
        "button",
        { class: "code", id: `student-${entry.student}`, onclick: () => app.selectStudent(entry.student) },
        entry.student,
      ),
    ),
    h(
      "td",
      { class: "class-list" },
      entry.classes
        .map((name, index) => [
          index > 0 && ", ",
          query && name.toLowerCase().includes(query) ? h("mark", {}, name) : name,
        ])
        .flat(),
    ),
    h("td", { "data-label": "Number of classes" }, String(entry.classes.length)),
    h("td", { "data-label": "Overloaded days" }, String(entry.overloaded)),
  );
}

function drawRows(app) {
  const query = $("#student-search").value.trim().toLowerCase();
  const found = sortStudents(searchStudents(all, query), sort);
  $("#student-count").textContent =
    found.length === 0
      ? "No student or class matches that."
      : found.length > MOST_ROWS
        ? `Showing the first ${MOST_ROWS} of ${found.length} students. Search to narrow the list.`
        : plural(found.length, "student");
  $("#student-table").hidden = found.length === 0;
  $("#student-table tbody").replaceChildren(...found.slice(0, MOST_ROWS).map((entry) => row(entry, query, app)));
  $$("[data-sort]").forEach((button) => {
    const active = button.dataset.sort === sort.by;
    button.closest("th").setAttribute("aria-sort", !active ? "none" : sort.descending ? "descending" : "ascending");
  });
}

export function drawStudents(app) {
  all = listStudents(app.school);
  drawRows(app);
}

export function setUpStudents(app) {
  $("#student-search").oninput = () => drawRows(app);
  $$("[data-sort]").forEach((button) => {
    button.onclick = () => {
      const by = button.dataset.sort;
      // A second click flips the order. Numbers start with the highest.
      sort = by === sort.by ? { by, descending: !sort.descending } : { by, descending: by !== "student" };
      drawRows(app);
    };
  });
}
