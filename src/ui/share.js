// The "Share with students" window.

import { calendarLink } from "../links.js";
import { thisPage } from "./asks.js";
import { h } from "./dom.js";
import { drawQr } from "./qr.js";

const $ = (selector) => document.querySelector(selector);
const MOST_IN_A_QR_CODE = 1800; // letters. More than this and a phone can't scan it from a screen

async function openShare(app) {
  app.shareId();
  const link = await calendarLink(thisPage(), app.school);
  $("#copy-share").onclick = () => app.copy(link);
  $("#open-student").href = link;
  $("#share-local").hidden = !["localhost", "127.0.0.1", ""].includes(location.hostname);
  $("#share-qr").replaceChildren(link.length <= MOST_IN_A_QR_CODE
    ? drawQr(link, "QR code that opens the calendar for students")
    : h("p", { class: "soft" }, "This calendar is too big for a QR code, so send the link."));
  $("#share-dialog").showModal();
}

export function setUpShare(app) {
  $("#open-share").onclick = () => openShare(app);
  $("#share-students").onclick = () => openShare(app);
}
