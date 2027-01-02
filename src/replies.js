// Replies that arrive by themselves. A Google Form keeps its answers in a sheet. If the planner
// publishes that sheet to the web, CrunchCast can read it and add what is new.
//
// A published sheet can be read by anyone who has its link. That is fine for these messages, because they
// never say who sent them, and it is why the steps say not to collect email addresses.

import { LETTERS } from "./letters.js";

const HOST = "docs.google.com";
const PUBLISHED = /^\/spreadsheets\/d\/e\/[\w-]+\/pub(html)?$/;

// Where to read a published sheet, or "" if this isn't the link of one.
export function repliesUrl(/** @type {unknown} */ text) {
  if (typeof text !== "string" || text.length > 400 || !URL.canParse(text)) return "";
  const { protocol, host, pathname, searchParams } = new URL(text);
  if (protocol !== "https:" || host !== HOST || !PUBLISHED.test(pathname)) return "";
  const url = new URL(`https://${HOST}${pathname.replace(/html$/, "")}`);
  const tab = searchParams.get("gid");
  if (tab && /^\d+$/.test(tab)) {
    url.searchParams.set("gid", tab);
    url.searchParams.set("single", "true");
  }
  url.searchParams.set("output", "csv");
  return url.href;
}

// Why a typed link can't be used, in words, or "" if it can.
export function repliesProblem(/** @type {string} */ text) {
  if (repliesUrl(text)) return "";
  if (text.startsWith(`https://${HOST}/spreadsheets/`))
    return "This opens the sheet itself. In the sheet, choose File, Share, Publish to web, and copy the link it gives you.";
  return "This isn't the link of a published Google Sheet.";
}

// A short name for a message, so the ones already read can be remembered without keeping them.
function nameOf(/** @type {string} */ link) {
  let hash = 0xcbf29ce484222325n; // FNV-1a
  for (const letter of link) hash = BigInt.asUintN(64, (hash ^ BigInt(letter.charCodeAt(0))) * 0x100000001b3n);
  return hash.toString(36);
}

// The messages in this sheet that weren't read before, oldest first. What the planner removed stays
// removed. A teacher who says yes, then no, then yes again sent three messages, so repeats are numbered.
/**
 * @param {string} sheet
 * @param {string[]} [seen]
 * @returns {{ fresh: string[], seen: string[] }}
 */
export function unreadReplies(sheet, seen = []) {
  const known = new Set(seen);
  const times = new Map();
  const fresh = [];
  for (const [link] of sheet.matchAll(new RegExp(`#(?:answer|request)=${LETTERS}*`, "g"))) {
    times.set(link, (times.get(link) ?? 0) + 1);
    const name = `${nameOf(link)}.${times.get(link)}`;
    if (known.has(name)) continue;
    known.add(name);
    fresh.push(link);
  }
  return { fresh, seen: [...known] };
}
