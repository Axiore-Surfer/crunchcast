# CrunchCast

**See which students a test date would overload, and find a better one before you announce it.**

Teachers pick test dates on their own, so nobody notices when three of them land on the same students. Some schools have a rule for it: at [Wootton High School](https://woottoncommonsense.com/11569/news/new-rule-allows-students-to-move-assessments-when-there-are-more-than-two-a-day-teachers-manage-logistics/), students with more than two assessments in a day can move the third, and a teacher there says finding time to move tests can be very difficult. CrunchCast puts every class on one calendar, counts the students who are overloaded each day, and suggests moves that help the most.

Built for Cosmo Hacks 2026, theme "Tech for Student & Community Life", Middle and High School division.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```
npm start     # then open http://localhost:5173
npm test
```

To run the linter and the browser test, which clicks through the real page:

```
npm ci
npx playwright install chromium
npm run lint
npm run test:browser
```

[GitHub Actions](.github/workflows/test.yml) runs all of it on every push.

It opens with a made-up sample school of 120 students. To use your own, open the **School** menu, choose **Load your school**, and paste two tables from Excel or Google Sheets: your class lists, then your tests and projects. CrunchCast guesses which column is which, and you can correct it. It reads most date styles, understands words like "midterm" or "lab report", asks about types and classes it doesn't know, and tells you which rows it skipped. CSV files like the ones in [`data/sample`](data/sample) work too. Excel workbooks don't open directly, so paste the cells or save as CSV.

## What you can do

- **Drag any work** to another day. The same test for several classes moves together, or you can pick one class. While you hold it, every day shows how many crunch days that move would add or remove.
- **Select any work** to get up to three better dates.
- **Find the best moves** for the month, see how many students each one helps or hurts, untick any that won't suit a teacher, and apply the rest.
- **Swap two tests** that do more by trading dates than either could alone. In the sample, moving the Ratios test or the Cells test alone saves 4 crunch days at best. Trading their dates saves 25.
- **Ask the teachers.** Every planned move becomes a link or a QR code. The teacher opens it, sees how many students it helps, and answers yes, no, or which other days would work. Their answer comes back as a link too, and the plan follows it. If they can't do that day, CrunchCast plans around them and keeps what everyone else agreed to. No accounts and no server.
- **Try a new test** for one or more classes before announcing it.
- **Open the Students tab** to see every student with their classes. Search by student or class, sort by overloaded days, and select a student to see their month and which tests to move.
- **Mark no-school days**, while loading or on the calendar. Work left on one is moved first.
- **Change the rule** to match your school, from the **School** menu.

## How it works

Work has points: quiz 1, project 2, test 3. A student's load is the points due today plus the points due yesterday. If something is due and the load is above 4, that is a **crunch day**. These numbers are a starting guess that a school can change, not a research result. Friday's work doesn't count toward Monday, because the weekend is time to catch up. A school that only limits one day at a time can switch the day before off. For "at most two tests a day", choose "at most two tests a day" in the same window.

To rate a date, CrunchCast lifts the work out of the calendar and puts it down there, for every student in that class ([`src/suggest.js`](src/suggest.js)). A move can only change four days for a student: the old date, the new date and the day after each. Checking just those four is what keeps it quick. A test compares this shortcut with a full recount on random schools. The best date has the fewest crunch days. Ties go to the date that is kindest to the student who has it worst, then to the one that leaves the fewest points over the limit, then to the one that piles least on students who are already overloaded, then to the one closest to the teacher's choice, and then to the later date.

To plan a month, it takes the single best move, applies it, and repeats up to five times. This is called a greedy search. It is easy to check, but it can miss a better combination. It stops at five because every move means asking a teacher, and you can press the button again for more. A move that clears no crunch day yet still counts if it makes one lighter. That matters when three tests share a day, because moving the first one isn't enough on its own. Dates are tried up to a week away and inside the same month. On the sample it goes from 189 crunch days to 60. Moving a test earlier leaves less time to prepare, so every move says how many school days it shifts, and a plan can be limited to later dates. That plan reaches 87. The same test for several classes of a subject always moves together, so nobody sees the questions early, and past or fixed work stays put. A made-up school of 1,500 students and 900 tests is planned in about a second. After each move, only tests whose students were affected are tried again.

| File | Job |
| --- | --- |
| `src/load.js` | The rule: counts points and finds crunch days |
| `src/suggest.js` | Tries dates, ranks them and plans a month |
| `src/dates.js` | Calendar maths |
| `src/csv.js`, `src/importer.js` | Reads pasted cells or files, guesses the columns and explains bad rows |
| `src/read-dates.js` | Reads dates in the many ways people write them |
| `src/asks.js` | Puts a question or an answer in a link, and keeps track of replies |
| `src/students.js` | Lists, searches and sorts students |
| `src/store.js` | Saves in the browser, with undo, and repairs a damaged save |
| `src/app.js` | What is open, and everything a person can do |
| `src/main.js` | Starts the app and connects the buttons |
| `src/ui/` | Draws each part of the page |
| `vendor/qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 by Kazuhiko Arase (MIT), which turns a link into a QR code |
| `tests/` | Checks the rule, the suggestions and the import |

Moving one test at a time can get stuck, so CrunchCast then looks for a swap. It starts from the 20 tests with the most overloaded students, tries trading each with every test up to a week away, and keeps a swap only if it beats the best either test could do alone.

### How asking works without a server

The question is written into the link itself, after the `#`. Browsers never send that part to a website, so only people with the link can read it ([`src/asks.js`](src/asks.js)). It holds the test, the classes, the dates and how many students are affected. It never holds student codes, and groups under five are only called "a few". The numbers in it are true even if every other teacher says no. If a move only helps together with others, the page says so. The answer is a second link that the teacher sends back. Everything in a link is checked before it is used, and nothing moves until the planner agrees, because anyone who has a link could answer it.

## What already exists

Schools can already buy shared assessment calendars. [Studyo](https://studyo.co/en/features), for example, warns teachers about overloaded students and shows who is affected before they publish. Its page doesn't mention suggesting other dates. CrunchCast concentrates on that next step: a forecast on every day while you hold a test, and a short plan for the month that a person can edit, swaps, and a way to ask the teachers. It is free, and it works from a pasted spreadsheet.

## Privacy

The lists you paste or load stay in your browser. CrunchCast has no server and no accounts. Use codes instead of names. The page's font comes from Google Fonts.

## Limits

- Changes are not shared live between teachers. One person loads everyone's dates, and asks each teacher with a link.
- Links only open on other devices if CrunchCast is on a website, not on `localhost`.
- An answer has to come back to the browser that asked.
- Suggestions stay inside the months you load work for, because CrunchCast can't know about work nobody has entered.
- It assumes a Monday to Friday school week.
- It doesn't know which days a class meets, so check that on a rotating timetable.
- Holidays are not known until someone marks them.
- The downloaded file has the dates only, not the class lists, no-school days or rule.
- No school has used it yet.

## AI disclosure

Claude (Anthropic), used through Claude Code, helped choose the idea, plan the design, and write the code, tests, sample data and this README. The visual redesign also followed design guidance from [Impeccable](https://github.com/pbakaus/impeccable), an open-source skill for AI coding tools.

## License

[MIT](LICENSE)
