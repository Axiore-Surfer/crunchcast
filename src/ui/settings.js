// The "Change the rule" window.

import { formatDate, monthOf } from "../dates.js";
import { crunchReport, TWO_TESTS } from "../load.js";
import { $ } from "./dom.js";

/** @typedef {import("../types.js").Settings} Settings */
/** @typedef {import("../types.js").App} App */

const number = (/** @type {string} */ id) => Number($(id).value);

function typedSettings() {
  return {
    limit: number("#limit"),
    maxEarlier: number("#max-earlier"),
    weekLimit: number("#week-limit"),
    countDayBefore: $("#count-day-before").checked,
    points: { quiz: number("#points-quiz"), project: number("#points-project"), test: number("#points-test") },
  };
}

function fillIn(/** @type {Settings} */ { limit, points, countDayBefore, maxEarlier, weekLimit = 0 }) {
  $("#limit").value = limit;
  $("#max-earlier").value = maxEarlier;
  $("#week-limit").value = weekLimit;
  $("#count-day-before").checked = countDayBefore;
  for (const [type, value] of Object.entries(points)) $(`#points-${type}`).value = value;
}

// A and B days, or null if every week is the same.
function typedRotation() {
  const days = number("#rotation-days");
  return days > 0 ? { days, first: $("#rotation-first").value } : null;
}

// The date is only asked for when days rotate.
function showRotation() {
  const isOn = number("#rotation-days") > 0;
  $("#rotation-field").hidden = !isOn;
  $("#rotation-first").required = isOn;
}

// Shows what the rule would mean before it is saved.
function showResult(/** @type {App} */ app) {
  const { studentsByDay } = crunchReport({ ...app.school, settings: typedSettings() });
  const students = new Set(
    [...studentsByDay].filter(([date]) => monthOf(date) === app.view.month).flatMap(([, list]) => list),
  );
  $("#settings-result").textContent =
    `With this rule, ${students.size} of ${app.studentCount} students are overloaded in ${formatDate(app.view.month + "-01", { month: "long" })}.`;
}

export function setUpSettings(/** @type {App} */ app) {
  $("#open-settings").onclick = () => {
    fillIn(app.school.settings);
    const { rotation } = app.school;
    $("#rotation-days").value = rotation?.days ?? 0;
    $("#rotation-first").value = rotation?.first ?? `${app.view.month}-01`;
    showRotation();
    showResult(app);
    $("#settings-dialog").showModal();
  };
  $("#settings-form").oninput = () => {
    showRotation();
    showResult(app);
  };
  $("#settings-form").onsubmit = () => {
    app.setRotation(typedRotation());
    app.changeSettings(typedSettings());
  };
  $("#two-tests").onclick = () => {
    fillIn({ ...typedSettings(), ...TWO_TESTS });
    showResult(app);
  };
}
