// The "Share with students" window.

import { calendarLink } from "../links.js";
import { thisPage } from "./asks.js";
import { $, h } from "./dom.js";
import { drawQr } from "./qr.js";

/** @typedef {import("../types.js").App} App */

const MOST_IN_A_QR_CODE = 1800; // letters. More than this and a phone can't scan it from a screen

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
  $("#share-qr").replaceChildren(
    link.length <= MOST_IN_A_QR_CODE
      ? drawQr(link, "QR code that opens the calendar for students")
      : h("p", { class: "soft" }, "This calendar is too big for a QR code, so send the link."),
  );
  $("#share-dialog").showModal();
}

export function setUpShare(/** @type {App} */ app) {
  $("#open-share").onclick = () => openShare(app);
  $("#share-students").onclick = () => openShare(app);
}
