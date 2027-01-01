// The "Share with students" window.

import { addDays, formatDate } from "../dates.js";
import { askLink, calendarLink } from "../links.js";
import { crunchReport } from "../load.js";
import { thisPage } from "./asks.js";
import { $, h } from "./dom.js";
import { drawQr } from "./qr.js";
import { readMine, saveMine } from "./student-memory.js";

/** @typedef {import("../types.js").App} App */

const MOST_IN_A_QR_CODE = 1800; // letters. More than this and a phone can't scan it from a screen

// A big school's calendar doesn't fit in a QR code, but the first few weeks with tests may.
async function shortLink(/** @type {App} */ app, /** @type {string} */ full) {
  if (full.length <= MOST_IN_A_QR_CODE) return null;
  const ahead = app.school.work.filter((item) => item.date >= app.today);
  const first = ahead.map((item) => item.date).sort()[0] ?? app.today; // next month, if this one is empty
  for (const days of [28, 21, 14, 7, 4]) {
    const last = addDays(first, days);
    const work = ahead.filter((item) => item.date <= last);
    const link = await calendarLink(thisPage(), { ...app.school, work });
    if (work.length > 0 && link.length <= MOST_IN_A_QR_CODE) return { link, last };
  }
  return null;
}

async function openShare(/** @type {App} */ app) {
  const found = await app.prepareShare();
  if (!found) return; // the calendar changed while it was being worked out
  const link = await calendarLink(thisPage(), app.school, found.offers, found.moves);
  // Nobody has heard the new dates until the link is used, so opening this window isn't enough.
  $("#copy-share").onclick = () => {
    app.copy(link);
    app.markTold();
  };
  $("#open-student").href = link;
  $("#open-student").onclick = () => app.markTold();
  $("#share-qr").hidden = true;
  $("#show-share-qr").hidden = false;
  $("#show-share-qr").onclick = () => {
    $("#share-qr").hidden = false;
    $("#show-share-qr").hidden = true;
    app.markTold();
  };
  $("#share-local").hidden = !["localhost", "127.0.0.1", ""].includes(location.hostname);
  const small = await shortLink(app, link);
  const room = Math.min(464, innerWidth - 88); // inside the window
  $("#share-qr").replaceChildren(
    link.length <= MOST_IN_A_QR_CODE
      ? drawQr(link, "QR code that opens the calendar for students", room)
      : small
        ? h(
            "div",
            {},
            drawQr(small.link, "QR code that opens the calendar for students", room),
            h(
              "p",
              { class: "soft" },
              `The whole calendar is too big for a QR code, so this one only goes up to ${formatDate(small.last)}. The link has everything.`,
            ),
          )
        : h("p", { class: "soft" }, "This calendar is too big for a QR code, so send the link."),
  );
  $("#share-dialog").showModal();
}

export function setUpShare(/** @type {App} */ app) {
  $("#open-share").onclick = () => openShare(app);
  $("#share-students").onclick = () => openShare(app);
}

// On the sample school, one press shows what a student or a teacher gets, in a new tab. The tab is
// opened first, because a browser blocks one that opens after a wait.
export function setUpTours(/** @type {App} */ app) {
  const openIn = async (/** @type {() => Promise<string | null>} */ findLink) => {
    const tab = window.open("", "_blank");
    const link = await findLink();
    if (!tab) return app.copy(link ?? "");
    if (link) tab.location.href = link;
    else tab.close();
    return undefined;
  };
  $("#try-student").onclick = () =>
    openIn(async () => {
      const found = await app.prepareShare();
      if (!found) return null;
      const { shareId = "", courses } = app.school;
      // This made-up student is overloaded on the first day there are changes for.
      const student = crunchReport(app.school).studentsByDay.get(found.offers[0]?.date)?.[0] ?? "";
      const classes = Object.keys(courses).filter((course) => courses[course].includes(student));
      const mine = readMine(shareId);
      if (mine.classes.length === 0) saveMine(shareId, { ...mine, classes });
      return calendarLink(thisPage(), app.school, found.offers, found.moves);
    });
  // A real question about the first step of the plan, so the answer can be pasted back.
  $("#try-teacher").onclick = () =>
    openIn(async () => {
      if (!app.school.asks?.some((ask) => !ask.reply)) {
        await app.showPlan();
        if (!app.view.plan?.steps.length) return null;
        app.chooseFirst(2);
        app.askTeachers();
      }
      const ask = app.school.asks?.find(({ reply }) => !reply);
      return ask ? askLink(thisPage(), ask) : null;
    });
}
