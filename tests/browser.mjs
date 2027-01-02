// Opens the real page in a browser and clicks through it the way a person would.
// It needs Playwright, so it is separate from npm test. See .github/workflows/test.yml.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

// Each check gets its own fresh page, so they can be shared out: PART=1/3, 2/3 and 3/3 run side by side.
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const PORT = 5198 + part;
const server = spawn("node", ["scripts/serve.js"], { env: { ...process.env, PORT } });
await new Promise((resolve) => server.stdout.once("data", resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM }); // unset means the one Playwright installed

// ONLY="a game" npm run test:browser runs just the checks with those words in their name.
const { ONLY = "" } = process.env;
let count = 0;

async function check(name, run, options = {}) {
  count += 1;
  if (!name.includes(ONLY) || count % parts !== part % parts) return;
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
    ...options,
  }); // motion has its own check below
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector(".work");
  await run(page);
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`ok  ${name}`);
}

const headline = (page) => page.locator("#headline").innerText();
// The numbers a person can really see, not just what is in the page.
const visibleCounts = (page) => page.locator(".count:visible").allInnerTexts();
// Like a real paste, all at once. "fill" takes seconds for a big school.
const paste = (page, text) =>
  page.locator("#paste-box").evaluate((box, value) => {
    box.value = value;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);

async function openMenu(page, item) {
  await page.click("#menu summary");
  await page.click(item);
}

try {
  await check("the overload numbers come back after looking at a test", async (page) => {
    const before = await visibleCounts(page);
    await page.locator(".work", { hasText: "Still life" }).first().click();
    assert.equal((await visibleCounts(page)).filter(Boolean).length, 0);
    await page.keyboard.press("Escape");
    assert.deepEqual(await visibleCounts(page), before);
    await page.locator(".work", { hasText: "Still life" }).first().click();
    await page.locator("#panel .option").first().click();
    assert.ok((await visibleCounts(page)).some((text) => Number(text) > 0));
  });

  await check("dragging a test does what the preview said, and undo puts it back", async (page) => {
    const before = await visibleCounts(page);
    const target = page.locator('[data-date="2027-02-08"]');
    await page.locator(".work", { hasText: "Still life" }).first().hover();
    await page.mouse.down();
    await target.hover();
    await target.hover();
    const promised = (await target.locator(".preview").innerText()).replace("−", "");
    await page.mouse.up();
    assert.match(await page.locator("#toast").textContent(), new RegExp(`: ${promised} fewer`));
    await page.click("#undo");
    assert.deepEqual(await visibleCounts(page), before);
  });

  await check("the best moves lower the total, and undo with the plan open is safe", async (page) => {
    await page.click("#find-moves");
    const [now, after] = (await page.locator(".before-after").innerText()).match(/\d+/g).map(Number);
    assert.ok(after < now / 2);
    await page.click("#apply-plan");
    await page.click("#find-moves");
    await page.waitForSelector("#move-0");
    await page.keyboard.press("Control+z");
    assert.ok(await page.locator("#panel").isHidden());
    assert.match(await headline(page), /106 of 120/);
  });

  await check("a messy school loads, and says what it skipped", async (page) => {
    await openMenu(page, "#open-load");
    await paste(page, "Spring roster\nStudent\tPeriod 1\tPeriod 2\nS1\tBio\tArt\nS2\tbio\tArt");
    await page.click("#load-next");
    await paste(
      page,
      "Title\tClass\tType\tDate\nCells\tBIO\tUnit Test\t2-Mar\nPoster\tArt\tMidterm\tMar 2nd\nPage 9\tBio\tHomework\t3-Mar\nTrip\tBio\ttest\tsoon",
    );
    assert.ok(await page.locator("#load-next").isDisabled()); // "Homework" needs an answer first
    await page.click("#leave-out");
    await page.fill("#no-school", "Mar 5");
    await page.click("#load-next");
    assert.match(await headline(page), /2 of 2 students/);
    assert.match(await page.locator("#subline").innerText(), /2 rows left out/);
    assert.match(await page.locator(".day.closed").innerText(), /No school/);
  });

  await check("your own school opens on its first busy month", async (page) => {
    const date = new Date(Date.now() + 5 * 864e5); // soon, so before the sample's February if it is still January
    if (date.getUTCDay() % 6 === 0) date.setUTCDate(date.getUTCDate() + 2);
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt");
    await page.click("#load-next");
    await paste(
      page,
      ["Bio", "Art"].map((name) => `Midterm\t${name}\ttest\t${date.toISOString().slice(0, 10)}`).join("\n"),
    );
    await page.click("#load-next");
    assert.match(await headline(page), /1 of 1 students/);
  });

  await check("new class lists for the same school keep the tests", async (page) => {
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt");
    await page.click("#load-next");
    const date = new Date(Date.now() + 9 * 864e5);
    if (date.getUTCDay() % 6 === 0) date.setUTCDate(date.getUTCDate() + 2);
    const day = date.toISOString().slice(0, 10);
    await paste(page, `Midterm\tBio\ttest\t${day}\nEssay\tArt\ttest\t${day}`);
    await page.click("#load-next");
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt\nS2\tBio");
    await page.click("#load-next");
    assert.equal(await page.locator("#load-next").innerText(), "Change only the class lists");
    await page.click("#load-next");
    assert.equal(await page.locator("#calendar-page .work").count(), 2);
    await page.click("#tab-students");
    assert.match(await page.locator("#students-page").innerText(), /S2/);
  });

  await check("the sample opens as a student and as a teacher, whose answer can be added", async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const open = async (/** @type {string} */ id) => {
      const [tab] = await Promise.all([page.context().waitForEvent("page"), page.click(id)]);
      await tab.waitForURL(/#/);
      return tab;
    };
    const student = await open("#try-student");
    await student.waitForSelector("#ask-2027-02-11"); // its classes are picked already
    const teacher = await open("#try-teacher");
    await teacher.click("#reply-yes");
    await teacher.click("#copy-answer");
    const answer = await teacher.evaluate(() => navigator.clipboard.readText());
    await page.fill("#paste-answer", answer);
    await page.click("#add-answer");
    assert.match(await page.locator("#panel").innerText(), /Said yes/);
  });

  await check("the keyboard keeps its place after a move", async (page) => {
    await page.locator(".work", { hasText: "Still life" }).first().focus();
    await page.keyboard.press("Enter");
    await page.locator("#panel .option").first().focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.innerText.split("\n")[0]), "Still life");
  });

  await check("clearing the date of a new test is safe", async (page) => {
    await page.click("#new-test");
    await page.fill("#draft-date", "");
    assert.match(await page.locator("#draft-result").innerText(), /Choose a date/);
    await page.fill("#draft-date", "2027-02-24");
    assert.match(await page.locator("#draft-result").innerText(), /Wed, Feb 24/);
  });

  await check("a test opened from a student still moves for every class", async (page) => {
    await page.click("#tab-students");
    await page.click("#student-S001");
    assert.match(await page.locator(".work", { hasText: "Ratios test" }).first().innerText(), /Math 7A, 7B/);
  });

  await check("a teacher can answer an ask on another device, and the plan follows", async (page) => {
    await page.click("#trade");
    await page.click("#ask-teachers");
    assert.match(await page.locator("#open-asks").innerText(), /0 of 2/);
    await page.click("#find-moves");
    await page.click("#ask-teachers");
    assert.match(await page.locator("#open-asks").innerText(), /0 of 9/);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

    // Each teacher opens their link in a browser that has never seen this school.
    const answer = async (index, reply, day) => {
      await page.locator(".ask [id^=copy-]").nth(index).click();
      const text = await clipboard();
      assert.doesNotMatch(text, /S\d{3}/);
      const phone = await browser.newContext({
        viewport: { width: 390, height: 844 },
        permissions: ["clipboard-read", "clipboard-write"],
      });
      const teacher = await phone.newPage();
      await teacher.goto(text.match(/http\S+/)[0]);
      assert.equal(await teacher.locator("#calendar-page").isVisible(), false);
      await teacher.click(`#reply-${reply}`);
      if (day) await teacher.locator("#ask-page fieldset input").first().check();
      await teacher.click("#copy-answer");
      const back = await teacher.evaluate(() => navigator.clipboard.readText());
      await phone.close();
      return back;
    };
    const answers = [
      await answer(0, "yes"),
      await answer(1, "yes"),
      await answer(2, "yes"),
      await answer(3, "no"),
      await answer(4, "days", true),
    ];
    for (const text of answers) {
      await page.fill("#paste-answer", text);
      await page.click("#add-answer");
    }
    assert.match(await page.locator("#open-asks").innerText(), /5 of 9/);
    await page.locator("[id^=accept-]", { hasText: "swap" }).click();
    assert.match(await page.locator("#toast").textContent(), /Dates traded: \d+ fewer/);
    await page.locator("[id^=accept-]").first().click();
    await page.locator("#panel [id^=choice-]").first().click();
    await page.locator("[id^=replan-]").click();
    await page.waitForSelector("#panel h2:text('Better dates')"); // plans are made in the background
  });

  await check(
    "a refused move keeps the other answers, and mixed swap answers never make things worse",
    async (page) => {
      await page.click("#trade");
      await page.click("#ask-teachers");
      await page.click("#find-moves");
      await page.click("#ask-teachers");
      const asks = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks);
      const swap = asks.filter((ask) => ask.swap);
      const reply = async (ask, value, dates = []) => {
        await page.fill(
          "#paste-answer",
          `http://localhost/#answer=${Buffer.from(JSON.stringify([ask.id, value, dates])).toString("base64url")}`,
        );
        await page.click("#add-answer");
      };
      const [first, second] = asks.filter((ask) => !ask.swap);
      await reply(first, "yes");
      await reply(second, "no");
      await page.click(`#replan-${second.step}`);
      await page.click("#ask-teachers");
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks);
      assert.equal(after.find((ask) => ask.id === first.id).reply, "yes");
      assert.ok(!after.some((ask) => ask.ids[0] === second.ids[0]));

      await reply(swap[0], "yes");
      await reply(swap[1], "days", ["2027-02-10", "2027-02-17", "2027-02-22"]);
      for (const text of await page.locator("#panel .ask .option").allInnerTexts())
        assert.doesNotMatch(text, /more overloaded/);
      await page.click(`#replan-${swap[0].step}`);
      await page.waitForSelector("#panel h2:text('Better dates')"); // plans are made in the background
    },
  );

  await check("an answer opened as a link is added, and a strange one is refused", async (page) => {
    await page.click("#find-moves");
    await page.click("#ask-teachers");
    const id = await page.evaluate(
      () => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks.find((ask) => !ask.swap).id,
    );
    const link = (value) =>
      `http://localhost:${PORT}/#answer=${Buffer.from(JSON.stringify(value)).toString("base64url")}`;
    await page.goto(link([id, "yes", []]));
    await page.waitForSelector("[id^=accept-]");
    assert.equal(new URL(page.url()).hash, "");
    await page.goto(link(["nobody", "yes", []]));
    await page.waitForFunction(() => /different school/.test(document.querySelector("#toast").textContent));
  });

  await check("a student sees their own days and asks for a lighter one, without saying who they are", async (page) => {
    await page.click("#tab-students");
    await page.click("#share-students");
    await page.waitForSelector("#share-dialog[open]");
    const link = await page.locator("#open-student").getAttribute("href");
    await page.keyboard.press("Escape");

    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const student = await phone.newPage();
    await student.goto(link);
    assert.equal(await student.locator("#calendar-page").isVisible(), false);
    for (const name of ["Math 7A", "Science 7A", "Spanish 7"])
      await student.locator(".class-picker label", { hasText: name }).click();
    await student.click("#show-mine");
    assert.match(await student.locator("h1:visible").innerText(), /You have 1 overloaded day/);
    await student.click("#ask-2027-02-11");
    await student.locator(".choice", { hasText: "Clears this day for you" }).first().click();
    await student.click("#copy-request");
    const request = await student.evaluate(() => navigator.clipboard.readText());
    assert.doesNotMatch(request, /Math|Science|Spanish/);
    assert.equal(await student.evaluate(() => document.documentElement.scrollWidth), 390);
    await student.reload(); // the classes are remembered on this device
    assert.match(await student.locator("h1:visible").innerText(), /You have 1 overloaded day/);

    await page.goto(request.match(/http\S+/)[0]);
    assert.match(await page.locator(".requests .option").first().innerText(), /14 picked this/);
    await page.locator(".requests .option").first().click();
    const [now, after] = (await page.locator(".before-after").innerText()).match(/\d+/g).map(Number);
    assert.ok(after < now);
    await page.click("#ask-teachers");
    const asks = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks);
    assert.ok(asks.every((ask) => ask.picked === 14));

    // The school makes the change and shares the calendar again, and the student is told.
    assert.match(await page.locator(".requests .asked").first().innerText(), /already asked/);
    const yes = asks.map(({ id }) => Buffer.from(JSON.stringify([id, "yes", []])).toString("base64url"));
    await page.fill("#paste-answer", yes.map((text) => `#answer=${text}`).join(" "));
    await page.click("#add-answer");
    await page.locator("[id^=accept-]").first().click();
    await page.click("#open-asks");
    await page.click("#share-again");
    await page.waitForFunction((old) => document.querySelector("#open-student").href !== old, link);
    await student.goto("about:blank");
    await student.goto(await page.locator("#open-student").getAttribute("href"));
    assert.match(await student.locator(".my-news").innerText(), /You asked about Thu, Feb 11/);
    await phone.close();
  });

  await check("a student with no bad days can object to a change that would give them one", async (page) => {
    await page.click("#tab-students");
    await page.click("#share-students");
    await page.waitForSelector("#share-dialog[open]");
    const link = await page.locator("#open-student").getAttribute("href");
    await page.keyboard.press("Escape");
    const student = await page.context().newPage();
    await student.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await student.goto(link);
    for (const name of ["English 7A", "History 7B"])
      await student.locator(".class-picker label", { hasText: name }).click();
    await student.click("#show-mine");
    assert.match(await student.locator("h1:visible").innerText(), /None of your days/);
    await student.locator("summary", { hasText: "would overload you" }).click();
    await student.click("#copy-objection");
    const text = await student.evaluate(() => navigator.clipboard.readText());
    await student.goto("about:blank");
    await page.goto(text.match(/http\S+/)[0]);
    await page.click("#find-moves");
    await page.waitForSelector("#move-0");
    assert.match(
      await page.locator("#panel").innerText(),
      /Ancient Rome test.* would overload 10 of the students who wrote/,
    );
    const problem = page.locator("#panel .bad-news", { hasText: "it still does" });
    assert.equal(await problem.count(), 0);
    await page.locator("#panel .moves label", { hasText: "Poetry reading" }).locator("input").uncheck();
    assert.equal(await problem.count(), 1); // that move took the problem away
    await page.click("#ignore-votes");
    await page.waitForSelector("#ignore-votes[aria-pressed=true]");
    assert.match(await page.locator(".choices").innerText(), /13 votes followed/);
  });

  await check("a game or a show is a reason too, and only for a student who takes that class", async (page) => {
    await page.click("#tab-students");
    await page.click("#share-students");
    await page.waitForSelector("#share-dialog[open]");
    const link = await page.locator("#open-student").getAttribute("href");
    await page.keyboard.press("Escape");
    const student = await page.context().newPage();
    await student.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await student.goto(link);
    await student.locator(".class-picker label", { hasText: "English 7A" }).click();
    await student.click("#show-mine");
    assert.equal(await student.locator("#objections").count(), 0); // no change is about their class
    await student.click("#change-classes");
    await student.locator(".class-picker label", { hasText: "Art 8" }).click();
    await student.click("#show-mine");
    await student.locator("#objections summary").click();
    assert.ok(await student.locator("#copy-objection").isDisabled()); // nothing to say yet
    await student.locator(".busy-days label", { hasText: "Mon, Feb 8" }).click();
    await student.click("#copy-objection");
    const text = await student.evaluate(() => navigator.clipboard.readText());
    await student.goto("about:blank");
    await page.goto(text.match(/http\S+/)[0]);
    await page.click("#close-panel");
    await page.locator(".work", { hasText: "Still life" }).first().click();
    const monday = page.locator("#pick-2027-02-08");
    assert.match(await monday.innerText(), /8 students have a game, show or trip then/); // 7 in the sample
  });

  await check("a student's own idea reaches the other students as a change to vote for", async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const share = async () => {
      await page.evaluate(() => document.querySelector("#open-share").click());
      await page.waitForSelector("#share-dialog[open]");
      const link = await page.locator("#open-student").getAttribute("href");
      await page.keyboard.press("Escape");
      return link;
    };
    const student = await page.context().newPage();
    const open = async (link) => {
      await student.goto("about:blank");
      await student.goto(link);
    };
    await open(await share());
    for (const name of ["Art 8", "Math 8A"]) await student.locator(".class-picker label", { hasText: name }).click();
    await student.click("#show-mine");
    await student.click("#ask-2027-02-11");
    const idea = await student
      .locator("#own-idea option", { hasText: "Still life to Wed, Feb 17: helps" })
      .getAttribute("value");
    await student.selectOption("#own-idea", idea);
    await student.click("#copy-request");
    const text = await student.evaluate(() => navigator.clipboard.readText());
    await page.goto(text.match(/http\S+/)[0]);
    assert.match(await page.locator(".requests").innerText(), /Still life \(Art 8\) to Wed, Feb 17/);
    await open(await share());
    await student.click("#ask-2027-02-11");
    assert.match(await student.locator(".ask-box").innerText(), /A student thought of this/);
    assert.equal(await student.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });

  await check(
    "students see what teachers are being asked about, and a column of requests is pasted at once",
    async (page) => {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.click("#find-moves");
      await page.click("#ask-teachers");
      await page.evaluate(() => document.querySelector("#open-share").click());
      await page.waitForSelector("#share-dialog[open]");
      const link = await page.locator("#open-student").getAttribute("href");
      await page.keyboard.press("Escape");
      const student = await page.context().newPage();
      await student.goto(link);
      for (const name of ["Math 7A", "Science 7A", "Spanish 7"])
        await student.locator(".class-picker label", { hasText: name }).click();
      await student.click("#show-mine");
      await student.click("#ask-2027-02-11");
      const box = student.locator(".ask-box");
      assert.match(await box.innerText(), /Clears this day for you\s+The teachers are being asked about this/);
      assert.doesNotMatch(await box.innerText(), /No single change/);
      await student.click("#copy-request");
      const text = await student.evaluate(() => navigator.clipboard.readText());
      const other = text.replace(/#request=v2\.([\w-]+)/, (_, packed) => {
        const message = JSON.parse(Buffer.from(packed, "base64url").toString());
        message[0] = "other-2027-02-11";
        return `#request=v2.${Buffer.from(JSON.stringify(message)).toString("base64url")}`;
      });
      await page.fill("#paste-answer", `${text}\n${other}`);
      await page.click("#add-answer");
      assert.match(await page.locator("#toast").innerText(), /2 messages added/);
      assert.match(await page.locator(".requests").innerText(), /16 students asked/);
    },
  );

  await check("a class's lesson days are set in its panel, or come with the teacher's answer", async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.click("#trade");
    await page.click("#ask-teachers");
    await page.locator("[id^=copy-]:not(#copy-all)").first().click();
    const ask = await page.evaluate(() => navigator.clipboard.readText());
    const teacher = await page.context().newPage();
    await teacher.goto(ask.match(/http\S+/)[0]);
    await teacher.click("#lesson-days");
    await teacher.uncheck("#lesson-1");
    await teacher.click("#reply-no");
    await teacher.click("#copy-answer");
    await page.goto((await teacher.evaluate(() => navigator.clipboard.readText())).match(/http\S+/)[0]);
    await page.click("#close-panel");
    await page.locator(".work", { hasText: "Ratios test" }).first().click();
    await page.click("#more-options");
    assert.deepEqual([await page.isChecked("#meets-1"), await page.isChecked("#meets-2")], [false, true]);
    await page.uncheck("#meets-2");
    assert.equal(await page.isChecked("#meets-2"), false);
    assert.doesNotMatch((await page.locator("#panel .options").allInnerTexts()).join(), /(Mon|Tue), Feb/);
  });

  await check("a saved school, an ask and another tab don't trip over each other", async (page) => {
    await page.locator(".work", { hasText: "Still life" }).first().click();
    await page.locator("#panel .option").first().click();
    await page.click("#find-moves");
    await page.click("#ask-teachers");
    const teacher = await page.context().newPage();
    const errors = [];
    teacher.on("pageerror", (error) => errors.push(error.message));
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks[0].id);
    await teacher.goto(
      `http://localhost:${PORT}/#answer=${Buffer.from(JSON.stringify([id, "yes", []])).toString("base64url")}`,
    );
    await page.waitForFunction(() => /1 of/.test(document.querySelector("#open-asks").textContent));
    assert.ok(await page.locator("#panel").isVisible());
    await page.click("#undo"); // undoes the move, and keeps the answer
    assert.match(await page.locator("#open-asks").innerText(), /1 of/);
    const ask = Buffer.from(JSON.stringify(["a", "Cells", "Bio", "2027-02-11", "2027-02-12", 9, 0, "", []])).toString(
      "base64url",
    );
    await teacher.goto(`http://localhost:${PORT}/?teacher#ask=${ask}`);
    await teacher.waitForSelector("#reply-yes");
    await page.click("#find-moves");
    await page.click("#apply-plan");
    assert.match(await teacher.locator("h1:visible").innerText(), /Could Cells move/);
    assert.deepEqual(errors, []);
  });

  await check("links that were sent keep working after undo, and after loading a corrected sheet", async (page) => {
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt");
    await page.click("#load-next");
    const table = (extra) =>
      `Title\tClass\tType\tDate\nCells\tBio\ttest\t2027-02-11\nVases\tArt\ttest\t2027-02-11${extra}`;
    await paste(page, table(""));
    await page.click("#load-next");
    await page.click("#find-moves");
    await page.click("#ask-teachers");
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks[0].id);
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt");
    await page.click("#load-next");
    await paste(page, table("\nPoster\tArt\tproject\t2027-02-25"));
    await page.click("#load-next");
    await page.click("#open-asks");
    await page.fill("#paste-answer", `#answer=${Buffer.from(JSON.stringify([id, "yes", []])).toString("base64url")}`);
    await page.click("#add-answer");
    await page.locator("[id^=accept-]").click();
    assert.match(await headline(page), /Nobody is overloaded/);
  });

  await check("the next month is added without loading the class lists again", async (page) => {
    await openMenu(page, "#open-load");
    assert.ok(await page.locator("#keep-lists").isHidden()); // the sample's classes are nobody's
    await paste(page, "Student\tClass\tSection\nS1\tMath\tA\nS2\tMath\tB");
    await page.click("#load-next");
    await paste(page, "Title\tClass\tType\tDate\nRatios\tMath A\ttest\t2027-02-11");
    await page.click("#load-next");
    await openMenu(page, "#open-load");
    await page.click("#keep-lists");
    await paste(page, "Title\tClass\tType\tDate\nState exam\tAll\ttest\t2027-03-11");
    await page.click("#load-next");
    const { work, courses } = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")));
    assert.deepEqual(
      work.map((item) => item.date),
      ["2027-02-11", "2027-03-11"],
    );
    assert.deepEqual(courses.Everyone, ["S1", "S2"]);
    assert.match(await page.locator("#month").innerText(), /March/); // what was added is on the page
  });

  await check("a backup brings a whole school back", async (page) => {
    await page.click("#menu summary");
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#save-backup")]);
    await page.click("#find-moves");
    await page.click("#apply-plan");
    assert.match(await headline(page), /^(?!106)/);
    await openMenu(page, "#open-load");
    await page.setInputFiles("#load-file", {
      name: "crunchcast-backup.json",
      mimeType: "application/json",
      buffer: await readFile(await file.path()),
    });
    await page.waitForFunction(() => document.querySelector("#headline").textContent.startsWith("106"));
  });

  await check("opening the share window tells nobody, and a yes that needs other moves says so", async (page) => {
    await page.locator("#find-moves").click();
    await page.click("#stop-1");
    assert.equal(await page.locator(".moves input:checked").count(), 2);
    await page.click("#stop-5");
    await page.click("#ask-teachers");
    const asks = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).asks);
    const yes = asks
      .map(({ id }) => `#answer=${Buffer.from(JSON.stringify([id, "yes", []])).toString("base64url")}`)
      .join(" ");
    await page.fill("#paste-answer", yes);
    await page.click("#add-answer");
    assert.doesNotMatch(await page.locator("#panel").innerText(), /calendar has changed/);
    await page.click("#accept-all");
    await page.waitForSelector("#copy-news");
    await openMenu(page, "#open-share");
    await page.waitForSelector("#share-dialog[open]");
    await page.click("#share-dialog .close-dialog");
    assert.ok(await page.locator("#copy-news").isVisible());
    await openMenu(page, "#open-share");
    await page.waitForSelector("#share-dialog[open]");
    await page.click("#show-share-qr");
    await page.click("#share-dialog .close-dialog");
    assert.ok(await page.locator("#copy-news").isHidden());
  });

  await check("a link that was cut short says so, and shows nobody else's calendar", async (page) => {
    for (const [hash, place] of [
      ["#ask=abc", "#ask-page"],
      ["#calendar=abc", "#student-page"],
    ]) {
      await page.goto("about:blank");
      await page.goto(`http://localhost:${PORT}/${hash}`);
      await page.waitForSelector(`${place} h1`);
      assert.match(await page.locator("h1:visible").innerText(), /This link is incomplete/);
    }
  });

  await check("loaded work can be corrected, and left out rows are listed", async (page) => {
    await page.locator(".work", { hasText: "Still life" }).first().click();
    await page.click("#more-options");
    await page.fill("#edit-title", "Still life painting");
    await page.selectOption("#edit-type", "quiz");
    await page.click("#save-edit");
    assert.match(await page.locator(".work", { hasText: "Still life painting" }).first().innerText(), /Art 8/);
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio");
    await page.click("#load-next");
    await paste(page, "Title\tClass\tType\tDate\nCells\tBio\ttest\t2027-02-11\nTrip\tBio\ttest\tsoon");
    await page.click("#load-next");
    await page.click("#show-skipped");
    assert.match(await page.locator("#panel").innerText(), /Row 3/);
  });

  await check(
    "with motion on, fast clicks still end in the right place",
    async (page) => {
      const before = await visibleCounts(page);
      await page.locator(".work", { hasText: "Still life" }).first().click();
      await page.locator("#panel .option").first().click();
      await page.waitForFunction(() => /Still life moved/.test(document.querySelector("#toast").textContent));
      await page.click("#undo");
      await page.click("#tab-students");
      await page.click("#tab-calendar");
      await page.click("#find-moves");
      await page.click("#ask-teachers");
      await page.waitForSelector("[id^=copy-]");
      await page.keyboard.press("Escape");
      await page.waitForFunction(
        () => document.querySelector("#panel").hidden && !document.querySelector(".work[style*=transition]"),
      );
      assert.deepEqual(await visibleCounts(page), before);
    },
    { reducedMotion: "no-preference" },
  );

  await check(
    "A and B days, a strange period heading and merged cells load, and a holiday is asked about",
    async (page) => {
      await page.click("#use-own");
      const rows = ["S1\tAlgebra\tRed\tA", "\tArt\tBlue\tB", "S2\tAlgebra\tRed\tA", "\tArt\tBlue\tB"];
      const more = ["S3\tAlgebra\tBlue\tA", "\tArt\tBlue\tB", "S4\tAlgebra\tBlue\tA", "\tArt\tBlue\tB"];
      await paste(page, ["Student\tCourse\tTrack\tMeets", ...rows, ...more].join("\n"));
      assert.ok(await page.isChecked("#fill-blanks"));
      await page.click("#use-section");
      assert.match(await page.locator("#load-result").innerText(), /4 students in 3 classes/);
      assert.ok(await page.isDisabled("#load-next")); // nobody knows yet when the A days are
      await page.fill("#first-a-day", "2027-02-01");
      await page.locator("#first-a-day").dispatchEvent("change");
      await page.click("#load-next");
      await paste(page, "Title\tClass\tType\tDate\nCells\tAlgebra Red\ttest\t2027-02-11\nVase\tArt\ttest\t2027-02-12");
      assert.match(await page.locator("#load-result").innerText(), /2 deadlines/);
      await page.click("#load-next");
      assert.match(await page.locator("#day-2027-02-02").innerText(), /B/);
      await page.click("#find-moves");
      await page.waitForSelector("#move-0");
      assert.match(await page.locator("#panel").innerText(), /Is there school on Mon, Feb 15, Presidents' Day/);
      await page.click("#closed-2027-02-15");
      await page.waitForFunction(() => !/Is there school/.test(document.querySelector("#panel").innerText));
      assert.match(await page.locator('[data-date="2027-02-15"]').innerText(), /No school/);
    },
  );

  await check("one failed job in the background doesn't stop the next one", async (page) => {
    let workers = 0;
    page.on("worker", () => (workers += 1));
    const answers = await page.evaluate(async () => {
      const { runInBackground } = await import("/src/ui/background.js");
      const school = {
        courses: {},
        work: [],
        closedDays: [],
        settings: { limit: 4, points: { quiz: 1, project: 2, test: 3 } },
      };
      const day = { day: "2027-02-01", today: "2027-01-20", skip: [] };
      const run = (from) => runInBackground("planDay", from, day).catch((error) => error.message);
      const failed = await run(null);
      const replaced = run(school);
      return [failed.length > 0, await run(school), await replaced];
    });
    assert.deepEqual(answers, [true, { steps: [] }, "A newer job took its place."]);
    assert.equal(workers, 2); // the second job was stopped with its worker
  });

  await check("the rule can count one day at a time", async (page) => {
    await openMenu(page, "#open-settings");
    await page.uncheck("#count-day-before");
    await page.click("#settings-form .main");
    assert.match(await page.locator("#rule").innerText(), /due that day\./);
  });

  await check("a short class name finds its class, and a new school can ask its students", async (page) => {
    await openMenu(page, "#open-load");
    const list = ["A1", "A2", "A3"].flatMap((name) => [`${name}\tBio - Lee`, `${name}\tArt`, `${name}\tArt History`]);
    await paste(page, ["Student\tClass", ...list].join("\n"));
    await page.click("#load-next");
    const day = new Date(Date.now() + 10 * 864e5);
    while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
    await paste(page, `Title\tClass\tType\tDate\nCells\tBio\ttest\t${day.toISOString().slice(0, 10)}`);
    await page.click("#load-next"); // no question is left open
    await page.locator(".work", { hasText: "Bio - Lee" }).waitFor();
    await page.click("#ask-students");
    await page.waitForSelector("#share-dialog[open]");
    // A student with nothing overloaded can still say which days don't suit them.
    const student = await page.context().newPage();
    await student.goto(await page.locator("#open-student").getAttribute("href"));
    await student.locator(".class-picker label", { hasText: "Art History" }).click();
    await student.click("#show-mine");
    await student.fill("#add-busy", day.toISOString().slice(0, 10));
    await student.locator("#add-busy").dispatchEvent("change");
    assert.ok(await student.locator("#copy-objection").isEnabled());
  });

  await check("a wall calendar and short class names load without typing a list", async (page) => {
    await openMenu(page, "#open-load");
    await paste(page, ["Student\tClass", "A1\tBiology", "A1\tWorld History", "A2\tBiology"].join("\n"));
    await page.click("#load-next");
    const first = new Date(Date.now() + 20 * 864e5); // the first Monday after that
    while (first.getUTCDay() !== 1) first.setUTCDate(first.getUTCDate() + 1);
    const numbers = [0, 1, 2, 3, 4].map((day) => new Date(first.getTime() + day * 864e5).getUTCDate());
    await paste(page, `Mon\tTue\tWed\tThu\tFri\n${numbers.join("\t")}\n\tCells test (Bio)\t\tWorld Hist: Rome essay\t`);
    assert.match(await page.locator("#load-result").innerText(), /2 deadlines[^]*nearest month that fits/);
    await page.click("#load-next");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("crunchcast-school-v1")).work);
    assert.deepEqual(saved.map((item) => `${item.title}, ${item.course}, ${item.type}`).sort(), [
      "Cells test, Biology, test",
      "Rome essay, World History, project",
    ]);
  });

  await check("with a form, a student's request and a teacher's answer are one press away", async (page) => {
    const form = "https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.1=REQUEST";
    await page.evaluate(() => document.querySelector("#share-students").click());
    await page.click("#form-setup summary");
    await page.fill("#form-link", "https://docs.google.com/forms/d/e/abc/viewform");
    await page.keyboard.press("Tab");
    assert.match(await page.locator("#form-problem").innerText(), /pre-filled link/);
    await page.fill("#form-link", form);
    await page.click("#copy-share"); // at once, which waits until the link has the form in it
    await page.locator("#form-problem", { hasText: "In use" }).waitFor();
    const link = await page.locator("#open-student").getAttribute("href");
    await page.locator("#share-dialog .close-dialog").click();
    const sent = async (/** @type {import("playwright").Page} */ tab, /** @type {string} */ button) => {
      await tab.evaluate(() => (window.open = (url) => ((window.sentTo = String(url)), null)));
      await tab.click(button);
      return new URL(await tab.evaluate(() => window.sentTo)).searchParams.get("entry.1");
    };
    const student = await page.context().newPage();
    await student.goto(link);
    await student.locator(".class-picker label", { hasText: "Algebra 1" }).click();
    await student.locator(".class-picker label", { hasText: "English 7B" }).click();
    await student.click("#show-mine");
    const [file] = await Promise.all([student.waitForEvent("download"), student.click("#save-calendar")]);
    assert.equal(file.suggestedFilename(), "my-tests.ics");
    await student.locator("[id^=ask-2]").first().click();
    assert.match(await sent(student, "#send-request"), /#request=/);
    const [teacher] = await Promise.all([page.context().waitForEvent("page"), page.click("#try-teacher")]);
    await teacher.click("#reply-yes");
    const answer = await sent(teacher, "#send-answer");
    assert.match(answer, /^Yes, .*#answer=/);
  });

  await check("replies to the form arrive by themselves, and a sheet that isn't published says so", async (page) => {
    let sheet = "Timestamp,Message\n";
    await page.route("https://docs.google.com/**", (route) =>
      route.fulfill({ body: sheet, contentType: "text/csv", headers: { "access-control-allow-origin": "*" } }),
    );
    await page.evaluate(() => document.querySelector("#share-students").click());
    await page.click("#form-setup summary");
    await page.fill("#form-link", "https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.1=REQUEST");
    await page.click("#replies-setup summary");
    await page.fill("#replies-link", "https://docs.google.com/spreadsheets/d/abc/edit");
    await page.keyboard.press("Tab");
    assert.match(await page.locator("#replies-problem").innerText(), /Publish to web/);
    await page.fill("#replies-link", "https://docs.google.com/spreadsheets/d/e/abc/pubhtml");
    await page.keyboard.press("Tab");
    await page.locator("#replies-problem", { hasText: "It works" }).waitFor();
    await page.locator("#share-dialog .close-dialog").click();
    const [teacher] = await Promise.all([page.context().waitForEvent("page"), page.click("#try-teacher")]);
    await teacher.click("#reply-no");
    await teacher.evaluate(() => (navigator.clipboard.writeText = async (text) => void (window.copied = text)));
    await teacher.click("#copy-answer");
    sheet += `1/2/2027,"${(await teacher.evaluate(() => window.copied)).replaceAll('"', '""')}"\n`;
    await teacher.close();
    await page.click("#open-asks");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // coming back to the tab
    await page.locator("#panel .bad-news", { hasText: "Said no" }).waitFor();
    assert.match(await page.locator("#inbox").innerText(), /Your form was read at/);
    sheet = "<!doctype html>Sign in";
    await page.click("#check-replies");
    await page.locator("#inbox.bad-news", { hasText: "isn't published" }).waitFor();
  });

  await check("the card about the students opens the plan that follows their votes", async (page) => {
    await page.click("#student-plan");
    await page.locator("#panel h2", { hasText: "Better dates" }).waitFor();
  });

  await check("a big school gets its best changes too, and only its own classes are counted", async (page) => {
    await openMenu(page, "#open-load");
    const students = Array.from(
      { length: 450 },
      (_, index) => `S${index}\tAlg 2\t${1 + (index % 3)}\nS${index}\tArt\t1`,
    );
    await paste(page, ["Student\tCourse\tPeriod", ...students].join("\n"));
    await page.click("#load-next");
    const soon = new Date(Date.now() + 14 * 864e5);
    while ([0, 6].includes(soon.getUTCDay())) soon.setUTCDate(soon.getUTCDate() + 1);
    const day = soon.toISOString().slice(0, 10);
    await paste(page, `Title\tClass\tType\tDate\nRatios\tAlg 2\t\t${day}\nPoem\tArt\t\t${day}`);
    // Every section of the course is filled in, and each title without a type has its own question.
    for (const title of ["Ratios", "Poem"])
      await page
        .locator("label", { hasText: `"${title}" has no type` })
        .locator("select")
        .selectOption("test");
    await page.click("#load-next");
    await page.locator("#best-move").waitFor();
  });

  await check("the keyboard never gets lost after a menu, a dialog or a button that goes away", async (page) => {
    const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.localName);
    await page.locator("#menu summary").focus();
    await page.keyboard.press("Enter");
    await page.locator("#open-help").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    assert.equal(await focused(), "summary");
    await page.locator("#work-w2").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    assert.equal(await focused(), "work-w2");
  });

  await check(
    "on a phone the month fits, and a tap moves a test",
    async (page) => {
      const isTooWide = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(await isTooWide(), false);
      await page.click("#day-2027-02-11");
      await page.locator("#panel .due", { hasText: "Still life" }).click();
      assert.equal(await isTooWide(), false);
      assert.ok(await page.locator("#day-2027-02-16").isVisible()); // the month stays in view above the sheet
      await page.click("#day-2027-02-16"); // there is no dragging, so a tap moves it
      assert.match(await page.locator("#toast").textContent(), /Still life moved to Tue, Feb 16: 35 fewer/);
      assert.match(await page.locator('[data-date="2027-02-16"]').innerText(), /Still life/);
    },
    { viewport: { width: 390, height: 844 } },
  );
} finally {
  await browser.close();
  server.kill();
}
