// The form that collects everybody's messages.

import test from "node:test";
import assert from "node:assert/strict";
import { keepLinks } from "../src/kept-links.js";
import { fillForm, formProblem, isFormLink } from "../src/form.js";
import { calendarLink, readCalendar } from "../src/calendar-link.js";
import { askLink, readLinks, requestLink } from "../src/links.js";
import { DEFAULT_SETTINGS } from "../src/load.js";
import { repair } from "../src/store.js";

const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSabc/viewform?usp=pp_url&entry.123=REQUEST";
const MESSAGE = { id: "a-no", share: "s", date: "2027-02-11", pick: "-", days: ["2027-02-12"] };

test("only a pre-filled link to a real form site is used", () => {
  assert.ok(isFormLink(FORM));
  assert.ok(isFormLink("https://forms.office.com/Pages/ResponsePage.aspx?id=abc&r1=REQUEST"));
  for (const bad of [
    "",
    null,
    "REQUEST",
    "javascript:alert('?REQUEST')",
    "https://docs.google.com.evil.com/forms/x?a=REQUEST",
    "https://docs.google.com/document/d/x?a=REQUEST",
    FORM.replace("https", "http"),
    FORM.replace("REQUEST", ""),
  ])
    assert.equal(isFormLink(bad), false, String(bad));
  assert.match(formProblem(FORM.replace("REQUEST", "")), /pre-filled/);
  assert.match(formProblem("https://example.com"), /isn't a link/);
});

test("a message goes into the form and comes back out of its column", () => {
  const text = `Could Thursday be lighter? & more: 100% ${requestLink("https://crunch.test/", MESSAGE)}`;
  const filled = new URL(fillForm(FORM, text));
  assert.equal(filled.searchParams.get("entry.123"), text);
  const column = ["Your message", text, text.replaceAll('"', '""')].join("\n");
  assert.deepEqual(
    readLinks(column).map(({ id, days }) => [id, days]),
    [
      ["a-no", ["2027-02-12"]],
      ["a-no", ["2027-02-12"]],
    ],
  );
});

test("students and teachers get the form with their link, but never one from another site", async () => {
  const school = {
    courses: { Art: ["A"] },
    work: [{ id: "w1", title: "Poster", course: "Art", type: "test", date: "2027-02-11" }],
    closedDays: [],
    settings: DEFAULT_SETTINGS,
    shareId: "s",
  };
  const formIn = async (formLink) => (await readCalendar(await calendarLink("", { ...school, formLink })))?.form;
  assert.equal(await formIn(FORM), FORM);
  assert.equal(await formIn(undefined), "");
  assert.equal(await formIn("https://evil.test/?REQUEST"), "");
  const ask = {
    id: "q",
    title: "Poster",
    classes: "Art",
    from: "2027-02-11",
    to: "2027-02-12",
    helped: 9,
    hurt: 0,
    dates: [],
  };
  assert.equal(readLinks(askLink("", { ...ask, form: FORM }))[0].form, FORM);
  assert.equal(readLinks(askLink("", { ...ask, form: "https://evil.test/?REQUEST" }))[0].form, undefined);
  assert.equal(repair({ ...school, formLink: "https://evil.test/?REQUEST" })?.school.formLink, undefined);
  assert.equal(keepLinks(school, { ...school, formLink: FORM }).formLink, FORM); // undo keeps it
});
