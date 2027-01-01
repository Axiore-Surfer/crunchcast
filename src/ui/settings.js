// The "Change the rule" window.

const $ = (selector) => document.querySelector(selector);

function openSettings(app) {
  const { limit, points, countDayBefore } = app.school.settings;
  $("#limit").value = limit;
  $("#count-day-before").checked = countDayBefore;
  for (const type of Object.keys(points)) $(`#points-${type}`).value = points[type];
  $("#settings-dialog").showModal();
}

function saveSettings(app) {
  const number = (id) => Number($(id).value);
  app.changeSettings({
    limit: number("#limit"),
    countDayBefore: $("#count-day-before").checked,
    points: { quiz: number("#points-quiz"), project: number("#points-project"), test: number("#points-test") },
  });
}

export function setUpSettings(app) {
  $("#open-settings").onclick = () => openSettings(app);
  $("#settings-form").onsubmit = () => saveSettings(app);
  $("#two-tests").onclick = () => { // any mix heavier than two tests goes over 6
    Object.entries({ quiz: 1, project: 2, test: 3 }).forEach(([type, points]) => { $(`#points-${type}`).value = points; });
    $("#limit").value = 6;
    $("#count-day-before").checked = false;
  };
}
