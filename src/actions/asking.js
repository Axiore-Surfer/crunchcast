// Questions to teachers, requests from students, and the shared calendar.

import { stepKey } from "../effects.js";
import { stepProblem } from "../suggest.js";
import { addAnswer, addAsks, makeAsks, removeStep, setMeetingDays } from "../asks.js";
import { agreedSteps, askedIds, carryOut, keepDate } from "../answers.js";
import { datesNow } from "../kept-links.js";
import { formatDate } from "../dates.js";
import { damagedLines, newId, readLinks } from "../links.js";
import { classNames } from "../load.js";
import { addOffers, addRequest, busyFor, ideaProblem, ideasToShare, picksFor, removeRequests } from "../requests.js";
import { repliesUrl, unreadReplies } from "../replies.js";
import { votesAbout } from "../votes.js";
import { plural } from "../words.js";

/** @typedef {import("../app.js").Page} Page */
/** @typedef {import("../app.js").Store} Store */

/** @typedef {import("../types.js").App} App */
/** @typedef {import("../types.js").Ask} Ask */
/** @typedef {import("../types.js").Move} Move */
/** @typedef {import("../types.js").Offer} Offer */
/** @typedef {import("../types.js").School} School */
/** @typedef {import("../types.js").Step} Step */
/** @typedef {import("../types.js").Work} Work */

// Did a message change nothing? Adding a request again puts it last, so the order doesn't count.
/**
 * @param {School} a
 * @param {School} b
 * @param {"requests" | "asks"} name
 */
function sameItems(a, b, name) {
  const textOf = (/** @type {School} */ school) => (school[name] ?? []).map((item) => JSON.stringify(item)).sort();
  return textOf(a).join() === textOf(b).join();
}

/**
 * @param {App} app
 * @param {Store} store
 * @param {Page} page
 * @returns {import("../types.js").AskingActions}
 */
export function askingActions(app, store, page) {
  return {
    askTeachers() {
      const describe = (/** @type {Move} */ move) => {
        const items = app.school.work.filter((item) => move.ids.includes(item.id));
        return { title: items[0].title, type: items[0].type, classes: classNames(items) };
      };
      const { laterOnly, picks } = app.openedPlan();
      const { settings } = app.school;
      const school = laterOnly ? { ...app.school, settings: { ...settings, maxEarlier: 0 } } : app.school; // so no earlier day is offered
      const asks = makeAsks(school, app.pickedSteps(), app.today, describe, (step) => ({
        picks: picks.get(stepKey(step)) ?? 0,
        busy: votesAbout(school, step, app.today)?.busy ?? 0,
      }));
      app.forgetOpen();
      app.view = { ...app.view, asks: { qr: null } };
      store.keep({ ...addAsks(app.school, asks), told: app.school.told ?? datesNow(app.school) });
    },
    showAsks: () => app.open({ asks: { qr: null } }),
    showQr(/** @type {string | null} */ id) {
      app.view.asks = { qr: id };
      page.draw(app);
    },
    copy: page.copyText,
    // Takes one link, or many messages pasted together. "isQuiet" is for replies that arrive by
    // themselves: whatever is open stays open, and only real news is worth a message.
    receive(/** @type {string} */ text, { isQuiet = false } = {}) {
      const messages = readLinks(text).filter(({ type }) => type !== "ask");
      const damaged = damagedLines(text).length;
      const lost = `${plural(damaged, "message")} ${damaged === 1 ? "was" : "were"} cut short, so ask for ${damaged === 1 ? "it" : "them"} again.`;
      if (messages.length === 0 && damaged > 0) return page.tell(lost);
      if (messages.length === 0)
        return page.tell("That isn't an answer or a request from CrunchCast. Paste the whole message.");
      let { school } = app;
      let added = 0; // or already here
      let repeats = 0;
      const refused = []; // why a student's own idea can't be done
      for (const message of messages) {
        const next = message.type === "request" ? addRequest(school, message, app.today) : addAnswer(school, message);
        if (next) added += 1;
        const isSame =
          next && /** @type {const} */ (["requests", "asks"]).every((name) => sameItems(next, school, name));
        if (isSame) repeats += 1;
        const problem = next && message.type === "request" ? ideaProblem(school, message, app.today) : null;
        if (problem) refused.push(`Their own idea can't be done: ${problem}`);
        school = next ?? school;
      }
      const strange = messages.length - added;
      if (isQuiet && repeats === messages.length && damaged === 0) return undefined;
      if (added === 0) return page.tell("That belongs to a different school or browser, or to a question you removed.");
      if (!isQuiet) {
        app.forgetOpen();
        app.view = { ...app.view, page: "calendar", asks: { qr: null } };
      }
      store.keep(school);
      const fresh = added - repeats;
      const one = messages[0].type === "request" ? "Request" : "Answer";
      const what = [
        messages.length === 1 && fresh === 1 && `${one} added.`,
        messages.length === 1 && repeats === 1 && `That ${one.toLowerCase()} was already here.`,
        messages.length > 1 && fresh > 0 && `${plural(fresh, "message")} added.`,
        messages.length > 1 && repeats > 0 && `${repeats} already here.`,
      ].filter(Boolean);
      const others = strange
        ? [`${strange} belonged to a different school or browser, or to a question you removed.`]
        : [];
      return page.tell([...what, ...refused, ...others, ...(damaged > 0 ? [lost] : [])].join(" "));
    },
    // The published sheet of the form's replies, or "" to stop reading one.
    setRepliesLink(/** @type {string} */ link) {
      app.inbox = { checked: "", problem: "" };
      store.keep({ ...app.school, repliesLink: link || undefined });
    },
    // Reads that sheet and adds what is new. Anything unexpected is shown with the time of the last check.
    /** @type {App["checkReplies"]} */
    async checkReplies({ isQuiet = false, isBusy = () => false } = {}) {
      const { repliesLink = "", shareId } = app.school;
      if (!repliesUrl(repliesLink)) return;
      const problem = await page.fetchText(repliesUrl(repliesLink)).then(
        (sheet) => {
          const isSame = app.school.repliesLink === repliesLink && app.school.shareId === shareId;
          if (!isSame || (isQuiet && isBusy())) return null; // next time, then
          if (/^\s*<(!doctype|html)/i.test(sheet)) return "That sheet isn't published any more.";
          const { fresh, seen } = unreadReplies(sheet, app.school.seen);
          if (fresh.length > 0) {
            store.keep({ ...app.school, seen });
            app.receive(fresh.join("\n"), { isQuiet });
          } else if (!isQuiet) page.tell("No new replies.");
          return "";
        },
        () =>
          globalThis.origin === "null" // Google only answers a real website
            ? "Replies can only arrive by themselves when CrunchCast is on a website. Here, paste the column instead."
            : "The sheet couldn't be reached. Check that it is still published, or paste its column here.",
      );
      if (problem === null) return;
      app.inbox = { checked: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), problem };
      if (!isQuiet && problem) page.tell(problem);
      if (app.view.asks && !(isQuiet && isBusy())) page.draw(app);
    },
    // Carries out a step, on the days the teachers agreed to.
    acceptStep(/** @type {string} */ number, /** @type {Step} */ step) {
      const problem = stepProblem(app.school, step, app.today);
      if (problem) return page.tell(problem);
      const title = app.school.work.find((item) => step[0].ids.includes(item.id))?.title;
      return app.changeAndTell(
        carryOut(app.school, number, step),
        step.length > 1 ? "Dates traded" : `${title} moved to ${formatDate(step[0].to)}`,
      );
    },
    agreedSteps: () => agreedSteps(app.school, app.today),
    acceptAll() {
      const steps = app.agreedSteps();
      app.changeAndTell(
        steps.reduce((school, asks) => carryOut(school, asks[0].step, asks), app.school),
        `Made ${plural(steps.flat().length, "move")}`,
      );
    },
    planAround(/** @type {Ask} */ ask) {
      store.change(keepDate(app.school, ask));
      app.showPlan();
    },
    removeAsk: (/** @type {string} */ number) => store.change(removeStep(app.school, number)),

    // On which days these classes meet. Suggestions keep to those days.
    /** @type {App["setMeetingDays"]} */
    setMeetingDays: (courses, days, kind) => store.change(setMeetingDays(app.school, courses, days, kind)),

    removeRequests: (/** @type {string} */ date) => store.change(removeRequests(app.school, date)),

    // ---- Sharing the calendar with students ----
    // Gets the school ready to share, and returns { offers, moves }: the
    // changes students can vote on, and the moves they can suggest. The id
    // lets CrunchCast tell this school's requests from another's.
    prepareShare() {
      const options = { today: app.today, skip: askedIds(app.school) };
      return app.compute("makeShare", app.school, options, ({ offers: found, moves }) => {
        const ideas = ideasToShare(app.school, options.today, options.skip);
        const offers = [...new Map([...ideas, ...found].map((offer) => [offer.id, offer])).values()];
        const asked = new Set(found.filter((offer) => offer.asked).map(({ id }) => id));
        store.keep({ ...addOffers(app.school, offers), shareId: app.school.shareId ?? newId() });
        return {
          moves,
          offers: offers.map((offer) => ({
            ...offer,
            asked: asked.has(offer.id),
            picks: picksFor(app.school, offer),
            busy: busyFor(app.school, offer),
          })),
        };
      });
    },
    // The form that collects everybody's messages, or "" to stop using one.
    setFormLink: (/** @type {string} */ link) => store.keep({ ...app.school, formLink: link || undefined }),
    // Everyone has heard about the dates as they are now.
    markTold: () => store.keep({ ...app.school, told: datesNow(app.school) }),
  };
}
