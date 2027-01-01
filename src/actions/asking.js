// Questions to teachers, requests from students, and the shared calendar.

import {
  addAnswer,
  addAsks,
  agreedSteps,
  askedIds,
  carryOut,
  datesNow,
  keepDate,
  makeAsks,
  removeStep,
  setMeetingDays,
} from "../asks.js";
import { formatDate, monthOf } from "../dates.js";
import { newId, readLinks } from "../links.js";
import { classNames } from "../load.js";
import { addOffers, addRequest, busyFor, ideaProblem, ideasToShare, picksFor, removeRequests } from "../requests.js";
import { stepKey } from "../plan.js";
import { stepProblem } from "../suggest.js";
import { addTeacherDates, makeDateSheet } from "../teacher-dates.js";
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

// What teachers' lists added, in a few words: ["3 tests added.", "1 moved."]
function describeDates(/** @type {{ added: number, moved: number, left: number }[]} */ lists) {
  if (lists.length === 0) return [];
  const count = (/** @type {"added" | "moved" | "left"} */ name) => lists.reduce((sum, list) => sum + list[name], 0);
  const [added, moved, left] = [count("added"), count("moved"), count("left")];
  return [
    added > 0 && `${plural(added, "date")} added.`,
    moved > 0 && `${plural(moved, "date")} changed.`,
    added + moved === 0 && left === 0 && "Those dates were already here.",
    left > 0 && `${left} left out, because the date has passed or the class is gone.`,
  ];
}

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
    // The link that asks every teacher which tests they plan. The id lets their lists find the way back.
    prepareDates() {
      if (!app.school.shareId) store.keep({ ...app.school, shareId: newId() });
      return makeDateSheet(app.school, app.today);
    },
    showAsks: () => app.open({ asks: { qr: null } }),
    showQr(/** @type {string | null} */ id) {
      app.view.asks = { qr: id };
      page.draw(app);
    },
    copy: page.copyText,
    // Takes one link, or many messages pasted together.
    receive(/** @type {string} */ text) {
      const messages = readLinks(text).filter(({ type }) => type !== "ask");
      if (messages.length === 0)
        return page.tell("That isn't an answer or a request from CrunchCast. Paste the whole message.");
      let { school } = app;
      let added = 0; // or already here
      let repeats = 0;
      /** @type {(NonNullable<ReturnType<typeof addTeacherDates>> & { first: string })[]} */
      const dates = []; // what teachers' own lists did
      const refused = []; // why a student's own idea can't be done
      for (const message of messages) {
        if (message.type === "work") {
          const sent = addTeacherDates(school, message, app.today);
          if (sent) dates.push({ ...sent, first: message.tests[0].date });
          added += Number(sent !== null);
          school = sent?.school ?? school;
          continue;
        }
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
      if (added === 0)
        return page.tell("That belongs to a different school or browser. Open it where the link was made.");
      app.forgetOpen();
      app.view = { ...app.view, page: "calendar", asks: { qr: null } };
      const [news] = dates.filter((sent) => sent.added + sent.moved > 0);
      if (news) {
        app.view.month = monthOf(news.first); // what was added is what they want to see
        store.change(school); // so it can be undone
      } else store.keep(school);
      const fresh = added - repeats - dates.length;
      const one = messages[0].type === "request" ? "Request" : "Answer";
      const what = [
        ...describeDates(dates),
        messages.length === 1 && fresh === 1 && `${one} added.`,
        messages.length === 1 && repeats === 1 && `That ${one.toLowerCase()} was already here.`,
        messages.length > 1 && fresh > 0 && `${plural(fresh, "message")} added.`,
        messages.length > 1 && repeats > 0 && `${repeats} already here.`,
      ].filter(Boolean);
      const others = strange ? [`${strange} belonged to a different school or browser.`] : [];
      return page.tell([...what, ...refused, ...others].join(" "));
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

    removeRequests: (/** @type {string} */ date) => store.keep(removeRequests(app.school, date)),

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
    // Everyone has heard about the dates as they are now.
    markTold: () => store.keep({ ...app.school, told: datesNow(app.school) }),
  };
}
