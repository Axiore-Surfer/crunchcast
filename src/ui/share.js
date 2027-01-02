// The "Share with students" window.

import { formatDate } from "../dates.js";
import { calendarLink } from "../calendar-link.js";
import { askLink } from "../links.js";
import { crunchReport } from "../load.js";
import { formProblem } from "../form.js";
import { repliesProblem } from "../replies.js";
import { MOST_IN_A_QR_CODE, shortLink } from "../short-link.js";
import { thisPage } from "./asks.js";
import { $, element, h } from "./dom.js";
import { drawQr } from "./qr.js";
import { readMine, saveMine } from "./student-memory.js";

/** @typedef {import("../types.js").App} App */

// Saves the form that collects messages as soon as its link is pasted, and makes the calendar's link
// again with the form in it. Until that is done, the old link can't be copied.
function setUpForm(/** @type {App} */ app) {
  const box = element("input", "#form-link");
  const say = (/** @type {string} */ text) => ($("#form-problem").textContent = text);
  const use = async (/** @type {string} */ link) => {
    if (link === (app.school.formLink ?? "")) return;
    element("button", "#copy-share").disabled = true;
    element("a", "#open-student").removeAttribute("href");
    $("#show-share-qr").hidden = true;
    $("#share-qr").hidden = true;
    app.setFormLink(link);
    await openShare(app, true);
  };
  box.value = app.school.formLink ?? "";
  say(app.school.formLink ? "In use. Students and teachers get a Send button." : "");
  box.oninput = () => {
    const link = box.value.trim();
    say("");
    if (link === "" || formProblem(link) === "") use(link);
  };
  box.onchange = () => {
    const link = box.value.trim();
    if (link) say(formProblem(link) || "In use. Students and teachers get a Send button.");
  };
}

// The sheet where that form keeps its replies. It is read at once, so a wrong link shows right away.
function setUpReplies(/** @type {App} */ app) {
  const box = element("input", "#replies-link");
  const say = (/** @type {string} */ text) => ($("#replies-problem").textContent = text);
  const show = () => say(app.inbox.problem || (app.inbox.checked && "It works. New replies arrive by themselves."));
  box.value = app.school.repliesLink ?? "";
  $("#replies-setup").hidden = !app.school.formLink && !app.school.repliesLink; // it reads that form's replies
  show();
  box.onchange = async () => {
    const link = box.value.trim();
    const problem = link && repliesProblem(link);
    if (problem) return say(problem);
    app.setRepliesLink(link);
    say(link && "Reading the sheet.");
    await app.checkReplies({ isQuiet: true });
    if (box.value.trim() === link) show();
    return undefined;
  };
}

let latest = 0; // the newest time the link was asked for

async function openShare(/** @type {App} */ app, isUpdate = false) {
  const number = (latest += 1);
  const found = await app.prepareShare();
  if (!found || number !== latest) return; // the calendar changed while it was being worked out
  if (isUpdate && !element("dialog", "#share-dialog").open) return; // closed in the meantime, so it stays closed
  const link = await calendarLink(thisPage(), app.school, found.offers, found.moves);
  // Nobody has heard the new dates until the link is used, so opening this window isn't enough.
  element("button", "#copy-share").disabled = false;
  element("button", "#copy-share").onclick = () => {
    app.copy(link);
    app.markTold();
  };
  element("a", "#open-student").href = link;
  element("a", "#open-student").onclick = () => app.markTold();
  $("#share-qr").hidden = true;
  $("#show-share-qr").hidden = false;
  $("#show-share-qr").onclick = () => {
    $("#share-qr").hidden = false;
    $("#show-share-qr").hidden = true;
    app.markTold();
  };
  $("#share-local").hidden = !["localhost", "127.0.0.1", ""].includes(location.hostname);
  const small = link.length > MOST_IN_A_QR_CODE ? await shortLink(thisPage(), app.school, found, app.today) : null;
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
              `The whole calendar is too big for a QR code, so this one only goes up to ${formatDate(small.last)}${small.hasVotes ? "" : ", without changes to vote on"}. The link has everything.`,
            ),
          )
        : h("p", { class: "soft" }, "This calendar is too big for a QR code, so send the link."),
  );
  setUpForm(app);
  setUpReplies(app);
  if (!element("dialog", "#share-dialog").open) element("dialog", "#share-dialog").showModal();
}

export function setUpShare(/** @type {App} */ app) {
  $("#open-share").onclick = () => openShare(app);
  $("#share-students").onclick = () => openShare(app);
  $("#ask-students").onclick = () => openShare(app);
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
      return ask ? askLink(thisPage(), { ...ask, form: app.school.formLink }) : null;
    });
}
