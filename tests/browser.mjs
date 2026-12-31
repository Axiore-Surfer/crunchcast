// Opens the real page in a browser and clicks through it the way a person would.
// It needs Playwright, so it is separate from npm test. See .github/workflows/test.yml.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const PORT = 5199;
const server = spawn("node", ["scripts/serve.js"], { env: { ...process.env, PORT } });
await new Promise((resolve) => server.stdout.once("data", resolve));
const browser = await chromium.launch();

async function check(name, run, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, ...options });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector(".work");
  await run(page);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`ok  ${name}`);
}

const headline = (page) => page.locator("#headline").innerText();
// The numbers a person can really see, not just what is in the page.
const visibleCounts = (page) => page.locator(".count:visible").allInnerTexts();
const paste = (page, text) => page.fill("#paste-box", text);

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
    await page.keyboard.press("Control+z");
    assert.ok(await page.locator("#panel").isHidden());
    assert.match(await headline(page), /106 of 120/);
  });

  await check("a messy school loads, and says what it skipped", async (page) => {
    await openMenu(page, "#open-load");
    await paste(page, "Spring roster\nStudent\tPeriod 1\tPeriod 2\nS1\tBio\tArt\nS2\tbio\tArt");
    await page.click("#load-next");
    await paste(page, "Title\tClass\tType\tDate\nCells\tBIO\tUnit Test\t2-Mar\nPoster\tArt\tMidterm\tMar 2nd\nPage 9\tBio\tHomework\t3-Mar\nTrip\tBio\ttest\tsoon");
    await page.fill("#no-school", "Mar 5");
    await page.click("#load-next");
    assert.match(await headline(page), /2 of 2 students/);
    assert.match(await page.locator("#subline").innerText(), /2 rows could not be read/);
    assert.match(await page.locator(".day.closed").innerText(), /No school/);
  });

  await check("your own school opens on its first busy month", async (page) => {
    const date = new Date(Date.now() + 5 * 864e5); // soon, so before the sample's February if it is still January
    if (date.getUTCDay() % 6 === 0) date.setUTCDate(date.getUTCDate() + 2);
    await openMenu(page, "#open-load");
    await paste(page, "Student\tClass\nS1\tBio\nS1\tArt");
    await page.click("#load-next");
    await paste(page, ["Bio", "Art"].map((name) => `Midterm\t${name}\ttest\t${date.toISOString().slice(0, 10)}`).join("\n"));
    await page.click("#load-next");
    assert.match(await headline(page), /1 of 1 students/);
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

  await check("the rule can count one day at a time", async (page) => {
    await openMenu(page, "#open-settings");
    await page.uncheck("#count-day-before");
    await page.click("#settings-form .main");
    assert.match(await page.locator("#rule").innerText(), /due that day\./);
  });

  await check("a phone never scrolls sideways", async (page) => {
    await page.locator(".work", { hasText: "Still life" }).first().click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  }, { viewport: { width: 390, height: 844 } });
} finally {
  await browser.close();
  server.kill();
}
