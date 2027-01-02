// Reads the sheet of replies every minute while the page is open and in front.

import { $, element } from "./dom.js";

/** @typedef {import("../types.js").App} App */

const EVERY = 60_000;
const LONGEST_WAIT = 15_000;

// Sends no cookies, so a sheet only opens here if it is public.
export async function fetchText(/** @type {string} */ url) {
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(LONGEST_WAIT),
  });
  if (!response.ok) throw new Error(`The sheet answered ${response.status}`);
  return response.text();
}

// New replies redraw the page, so they wait while somebody is in the middle of something.
function isBusy(/** @type {App} */ app) {
  const { plan, draft, workIds } = app.view;
  const typing =
    document.activeElement?.matches("input, select, textarea") ||
    ($("#paste-answer") && element("textarea", "#paste-answer").value);
  return Boolean(plan || draft || workIds || typing || document.querySelector("dialog[open], .previewing"));
}

export function watchReplies(/** @type {App} */ app) {
  const check = () => {
    if (app.school?.repliesLink && !document.hidden && !document.body.classList.contains("visiting"))
      app.checkReplies({ isQuiet: true, isBusy: () => isBusy(app) });
  };
  setInterval(check, EVERY);
  document.addEventListener("visibilitychange", check);
  setTimeout(check, 1000); // once the school is open
}
