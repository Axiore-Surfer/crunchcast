// The "Change the rule" window.

import { formatDate, monthOf } from "../dates.js";
import { crunchReport, TWO_TESTS } from "../load.js";
import { $, element } from "./dom.js";

/** @typedef {import("../types.js").Settings} Settings */
/** @typedef {import("../types.js").App} App */

const number = (/** @type {string} */ id) => Number(element("input", id).value);

function typedSettings() {
  return {
    limit: number("#limit"),
    maxEarlier: number("#max-earlier"),
    weekLimit: number("#week-limit"),
    countDayBefore: element("input", "#count-day-before").checked,
    points: { quiz: number("#points-quiz"), project: number("#points-project"), test: number("#points-test") },
  };
}

function fillIn(/** @type {Settings} */ { limit, points, countDayBefore, maxEarlier, weekLimit = 0 }) {
  element("input", "#limit").value = String(limit);
  element("input", "#max-earlier").value = String(maxEarlier);
  element("input", "#week-limit").value = String(weekLimit);
  element("input", "#count-day-before").checked = countDayBefore;
  for (const [type, value] of Object.entries(points)) element("input", `#points-${type}`).value = String(value);
}

// A and B days, or null if every week is the same.
function typedRotation() {
  const days = Number(element("select", "#rotation-days").value);
  return days > 0 ? { days, first: element("input", "#rotation-first").value } : null;
}

// The date is only asked for when days rotate.
function showRotation() {
  const isOn = Number(element("select", "#rotation-days").value) > 0;
  $("#rotation-field").hidden = !isOn;
  element("input", "#rotation-first").required = isOn;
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
    element("select", "#rotation-days").value = String(rotation?.days ?? 0);
    element("input", "#rotation-first").value = rotation?.first ?? `${app.view.month}-01`;
    showRotation();
    showResult(app);
    element("dialog", "#settings-dialog").showModal();
  };
  $("#settings-form").oninput = () => {
    showRotation();
    showResult(app);
  };
  $("#settings-form").onsubmit = () => {
    app.changeSettings(typedSettings(), typedRotation());
  };
  $("#two-tests").onclick = () => {
    fillIn({ ...typedSettings(), ...TWO_TESTS });
    showResult(app);
  };
}
