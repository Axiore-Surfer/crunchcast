// The "Change the rule" window.

import { formatDate, monthOf } from "../dates.js";
import { crunchReport, TWO_TESTS } from "../load.js";
import { $ } from "./dom.js";

const number = (id) => Number($(id).value);

function typedSettings() {
  return {
    limit: number("#limit"),
    maxEarlier: number("#max-earlier"),
    weekLimit: number("#week-limit"),
    countDayBefore: $("#count-day-before").checked,
    points: { quiz: number("#points-quiz"), project: number("#points-project"), test: number("#points-test") },
  };
}

function fillIn({ limit, points, countDayBefore, maxEarlier, weekLimit = 0 }) {
  $("#limit").value = limit;
  $("#max-earlier").value = maxEarlier;
  $("#week-limit").value = weekLimit;
  $("#count-day-before").checked = countDayBefore;
  for (const type of Object.keys(points)) $(`#points-${type}`).value = points[type];
}

// Shows what the rule would mean before it is saved.
function showResult(app) {
  const { studentsByDay } = crunchReport({ ...app.school, settings: typedSettings() });
  const students = new Set(
    [...studentsByDay].filter(([date]) => monthOf(date) === app.view.month).flatMap(([, list]) => list),
  );
  $("#settings-result").textContent =
    `With this rule, ${students.size} of ${app.studentCount} students are overloaded in ${formatDate(app.view.month + "-01", { month: "long" })}.`;
}

export function setUpSettings(app) {
  $("#open-settings").onclick = () => {
    fillIn(app.school.settings);
    showResult(app);
    $("#settings-dialog").showModal();
  };
  $("#settings-form").oninput = () => showResult(app);
  $("#settings-form").onsubmit = () => app.changeSettings(typedSettings());
  $("#two-tests").onclick = () => {
    fillIn({ ...typedSettings(), ...TWO_TESTS });
    showResult(app);
  };
}
