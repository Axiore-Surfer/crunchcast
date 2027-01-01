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
} from "../asks.js";
import { formatDate } from "../dates.js";
import { newId, readLinks } from "../links.js";
import { classNames } from "../load.js";
import { addOffers, addRequest, ideasToShare, picksFor, removeRequests } from "../requests.js";
import { stepKey } from "../plan.js";
import { stepProblem } from "../suggest.js";
import { plural } from "../words.js";

export function askingActions(app, store, page) {
  return {
    askTeachers() {
      const describe = (move) => {
        const items = app.school.work.filter((item) => move.ids.includes(item.id));
        return { title: items[0].title, type: items[0].type, classes: classNames(items) };
      };
      const { laterOnly, picks } = app.openedPlan();
      const { settings } = app.school;
      const school = laterOnly ? { ...app.school, settings: { ...settings, maxEarlier: 0 } } : app.school; // so no earlier day is offered
      const asks = makeAsks(school, app.pickedSteps(), app.today, describe, (step) => picks.get(stepKey(step)) ?? 0);
      app.forgetOpen();
      app.view = { ...app.view, asks: { qr: null } };
      store.keep({ ...addAsks(app.school, asks), told: app.school.told ?? datesNow(app.school) });
    },
    showAsks: () => app.open({ asks: { qr: null } }),
    showQr(id) {
      app.view.asks = { qr: id };
      page.draw(app);
    },
    copy: page.copyText,
    // Takes one link, or many messages pasted together.
    receive(text) {
      const messages = readLinks(text).filter(({ type }) => type !== "ask");
      if (messages.length === 0)
        return page.tell("That isn't an answer or a request from CrunchCast. Paste the whole message.");
      let { school } = app;
      let added = 0;
      for (const message of messages) {
        const next = message.type === "request" ? addRequest(school, message, app.today) : addAnswer(school, message);
        if (next) added += 1;
        school = next ?? school;
      }
      const strange = messages.length - added;
      if (added === 0)
        return page.tell("That belongs to a different school or browser. Open it where the link was made.");
      app.forgetOpen();
      app.view = { ...app.view, page: "calendar", asks: { qr: null } };
      store.keep(school);
      const what =
        messages.length === 1
          ? messages[0].type === "request"
            ? "Request added."
            : "Answer added."
          : `${plural(added, "message")} added.`;
      return page.tell(strange ? `${what} ${strange} belonged to a different school or browser.` : what);
    },
    // Carries out a step, on the days the teachers agreed to.
    acceptStep(number, step) {
      const problem = stepProblem(app.school, step, app.today);
      if (problem) return page.tell(problem);
      const { title } = app.school.work.find((item) => step[0].ids.includes(item.id));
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
    planAround(ask) {
      store.change(keepDate(app.school, ask));
      app.showPlan();
    },
    removeAsk: (number) => store.change(removeStep(app.school, number)),

    removeRequests: (date) => store.keep(removeRequests(app.school, date)),

    // ---- Sharing the calendar with students ----
    // Gets the school ready to share, and returns the changes students can vote on. The id
    // lets CrunchCast tell this school's requests from another's.
    prepareShare() {
      const options = { today: app.today, skip: askedIds(app.school) };
      return app.compute("makeOffers", [app.school, options], (found) => {
        const ideas = ideasToShare(app.school, options.today, options.skip);
        const offers = [...new Map([...ideas, ...found].map((offer) => [offer.id, offer])).values()];
        store.keep({ ...addOffers(app.school, offers), shareId: app.school.shareId ?? newId() });
        return offers.map((offer) => ({ ...offer, picks: picksFor(app.school, offer) }));
      });
    },
    // Everyone has heard about the dates as they are now.
    markTold: () => store.keep({ ...app.school, told: datesNow(app.school) }),
  };
}
