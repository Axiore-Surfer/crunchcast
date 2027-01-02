# CrunchCast

**Students vote on which test should move, two teachers trade dates, and nobody needs an account.**

Teachers pick test dates on their own, so nobody notices when three of them land on the same students. Some schools have a rule for it: at [Wootton High School](https://woottoncommonsense.com/11569/news/new-rule-allows-students-to-move-assessments-when-there-are-more-than-two-a-day-teachers-manage-logistics/), students with more than two assessments in a day can move the third, and a teacher there says finding time to move tests can be very difficult. At [Harvard-Westlake](https://hwchronicle.com/54020/uncategorized/prefects-implement-orange-sheet-system/), a student with three tests in a day had to collect a signature from each of those teachers to move one. [Townsend Harris](https://thhsclassic.com/22229/news/new-daily-testing-calendar-debuts-leading-to-a-petition-and-reports-of-multiple-tests-every-day/) gave each group of subjects its own testing days instead. Students reported more days with several tests, and started a petition. A fixed rule can't see which students share which classes.

CrunchCast puts every class on one calendar, counts the students who are overloaded each day, and finds the moves and trades that help the most. Then it helps people agree on them: students can ask for a lighter day, and teachers can answer, just by opening a link.

![A month with crowded days in red. Two teachers could trade the Ratios test and the Cells test, which takes 189 overloaded days to 164.](docs/trade.jpg)

On a phone, from left to right: the person planning the month, a student choosing a change, and a teacher being asked.

![The calendar, a student's overloaded day with changes to vote for, and the question a teacher gets.](docs/phones.jpg)

Built for Cosmo Hacks 2026, theme "Tech for Student & Community Life", Middle and High School division.

## Try it

**[Look at it in your browser](https://claude.ai/artifact/D89JSpHdyWdEi9nNEbPRHV)**, with a made-up school that is already full. To send links to other people, run it on a website of your own: every file here is static, so fork this repository and turn on GitHub Pages for `main`.

To run it on a computer, you need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```
npm start     # then open http://localhost:5173
npm test
```

To run the linter, the type checker and the browser test, which clicks through the real page:

```
npm ci
npx playwright install chromium
npm run lint
npm run types
npm run test:browser   # or PART=1/3, 2/3 and 3/3 side by side
npm run bench          # checks the numbers below about how good and fast plans are
```

[GitHub Actions](.github/workflows/test.yml) runs all of it on every push, and fails if the plans get worse.

It opens with a made-up sample school of 120 students, some of whom have voted. To use your own, press **Use my own school** and paste two tables from Excel or Google Sheets: your class lists, then your tests and projects. Each step has an example spreadsheet to fill in, and you can skip the second and add tests by hand. **How it works** explains the page in three steps. CrunchCast works out which column is which from the headings and from what is in them, so "Class, Test, Date" works, and so does a table without headings. You can correct it. It reads most date styles, understands words like "midterm" or "lab report", understands a separate section or period column, a column with the days a class meets ("MWF" or "A day"), merged cells, and work for "all" classes. If a column it doesn't know splits a course into groups, it asks whether that is the period. Class lists can have a row for each class a student takes, a row for each student, a column for each class, or a tick under each class. Tests can be a list, a wall calendar with Monday to Friday across the top, lines like "Feb 11 - Biology test", or a grid with dates down the side and a class in each column. Short class names such as "World Hist" or "ENG 9" are matched when only one class fits, and you can change that. It asks which rule your school uses, which US holidays are days off, and about every type and class it doesn't know before it loads anything. It says beside the headline when rows were left out. CSV files like the ones in [`data/sample`](data/sample) work too. Excel workbooks don't open directly, so paste the cells or save as CSV.

## What you can do

- **Drag any work** to another day, or tap it on a phone and pick one. The same test for several classes moves together, or you can pick one class. While you hold it, every day shows how many overloaded days that move would add or remove.
- **Select any work** to get up to three better dates.
- **Find better dates** for the month. In the sample, moving 7 tests can take 189 overloaded days to 36. A bar chart shows what is left after each one, so you can choose how many teachers to bother. Untick any move that won't suit one.
- **Trade two dates.** The best single move and the best trade are the first things on the page, and a picture shows the two tests crossing over. Some clashes can't be fixed by moving one test. In the sample, moving the Ratios test or the Cells test alone, within a week, saves 4 overloaded days at best. Trading their dates saves 25. Without a trade, moving seven tests leaves 41 overloaded days. With it, 36.
- **Let students vote.** Share the calendar as a link or a QR code. A student picks their classes, sees which of their own days are overloaded, and picks the change they want from up to five. If none fits, they can suggest one that others can vote for after the next share. They can also object to a change that would overload them, or mark any day when they have a **game, show or trip**, before they choose anything. No test calendar knows about those evenings. Once five students mark the same day, the calendar shows it, and so does every suggestion to move a test there. The request never says who asked. When the calendar is shared again, they see what became of it: the test moved, its teacher is being asked, or its teacher was asked and **kept the date**. They only see how many picked a change after choosing one themselves, so nobody just follows the crowd. **Add to my calendar** saves their own tests for the calendar app on their phone.
- **Let the votes shape the plan.** What students picked goes in first, and the rest is planned around it. Sometimes that costs something: in the sample, following the votes leaves 43 overloaded days, and ignoring them leaves 36. The page puts both side by side, and the planner decides. The rules are in [`src/votes.js`](src/votes.js): a change needs five votes to count, a phone counts once, and a change that more voters are against than for is left out. If they are against it because it would overload them, it can come back when the rest of the plan takes that problem away. A game or a show stays a reason. In the sample, points alone would put an art test on Monday, February 8. Seven of its students have one then, so CrunchCast suggests Tuesday the 16th.
- **Collect every reply in one Google Form.** Make a form with one question and paste its pre-filled link once, in the share window. Students and teachers then get a **Send** button, which opens the form with their message filled in. Publish the form's Google Sheet to the web, paste that link too, and new replies **arrive by themselves** while CrunchCast is open. It reads the sheet once a minute, and Google can take a few minutes to update it. Or copy the column and paste it, which also works with Microsoft Forms. A reply counts once however often it is read, and one you removed stays removed ([`src/form.js`](src/form.js), [`src/replies.js`](src/replies.js)). CrunchCast still has no server.
- **Ask the teachers.** Every planned move becomes a link, an email you can send as it is, or a QR code. The teacher sees what else their students have due around both dates, how many it helps and how many asked, and answers yes, no, or which other days would work. Their answer comes back as a link too, and the plan follows it. A date a teacher agreed to is never moved again by a later plan. If they can't do that day, CrunchCast plans around them and keeps what everyone else agreed to. No accounts and no server.
- **Add a test** for one or more classes before announcing it. If every day that week is bad, it looks a month around.
- **Open the Students tab** to see every student with their classes. Search by student or class, sort by overloaded days, and select a student to see their month and which tests to move.
- **Mark no-school days**, while loading or on the calendar. Work left on one is moved first. Nothing is suggested on a US holiday until you say whether there is school.
- **Correct loaded work**, and see every row that could not be read.
- **Add the next month** without loading your class lists again. A test that got a new date is moved, not added twice. You can also save a backup file to move to another computer.
- **Keep to the days a class meets.** Set them for a class, paste them with the class lists, or let its teacher tick them in their answer. Rotating timetables work too, from A and B days up to A to F. No suggestion lands on another day.
- **Keep weeks within a limit** too: four tests and projects a week at first, which is what [BB&N](https://vanguard.bbns.org/5620/on-campus/testing-limits/) allows. No suggestion puts more students over it, and the page says who is over it already.
- **Change the rule** to match your school, from the **School** menu. It shows what the new rule would mean before you save.

## Using it at a school

One person runs it: a grade coordinator, an assistant principal, or a teacher who offers. Before a month starts:

1. Paste the class lists, with codes instead of names, and the dates teachers already picked.
2. Press **Find better dates**, untick any that won't work, and send each teacher their link. A plan asks for seven tests at most.
3. Share the calendar with students. Their requests show what the plan missed.
4. Read the replies from your form, accept the answers, then share the new dates.

So a month takes one table of dates, one link for everybody, and the replies that come in. Teachers and students set up nothing.

The class lists only need loading once: next month, choose **Keep my class lists** and paste only the new dates. In between, a teacher with a new test asks that person, who tries it on the calendar before it is announced.

Some schools give every subject its own testing days. Select a test of that subject, open **More options**, and tick those days under "meets on". Suggestions for that class then keep to them.

At Wootton, teachers had a shared calendar for this, and the article above says its use has declined. Asking every teacher to keep checking a calendar is the weak spot, so here only one person does. Everyone else answers one question, in a link, when it concerns them. Whether that lasts longer in a real school is not proven yet.

## How it works

Work has points: quiz 1, project 2, test 3. A student's load is the points due today plus the points due yesterday. If something is due and the load is above 4, that is an **overloaded day**. The day before counts because rest between tests matters: in [a study of AP exams](https://www.nber.org/papers/w18436), students with ten days between two exams passed both about 8% more often than students with one day. The exact points and the limit are a starting guess that a school can change, not a research result. Friday's work doesn't count toward Monday, because the weekend is time to catch up. A school that only limits one day at a time can switch the day before off. For "at most two tests a day", choose that in the same window. The choice matters: in the sample, 6 students break that looser rule, and 106 are overloaded once the day before counts.

So is a plan only good because of the points we picked? Here is the sample's plan, made once with the usual rule and then counted with others ([tested](tests/suggest.test.js)):

| If the rule were | Overloaded days now | After the same seven moves |
| --- | --- | --- |
| Above 4 points in two days (the usual rule) | 189 | 36 |
| Above 3 points in two days | 230 | 144 |
| Above 5 points in two days | 124 | 9 |
| Projects count as much as tests | 217 | 90 |
| At most two pieces of work in two days, of any kind | 25 | 0 |
| Above 4 points in one day | 44 | 15 |
| At most two tests a day | 6 | 0 |

The moves help under every one of them, and a plan made for a school's own rule does better still. This is one made-up school, so it shows that the idea holds up, not what a real school would get.

To rate a date, CrunchCast lifts the work out of the calendar and puts it down there, for every student in that class ([`src/effects.js`](src/effects.js)). A move can only change four days for a student: the old date, the new date and the day after each. Checking just those four is what keeps it quick. A test compares this shortcut with a full recount on random schools. The best date has the fewest overloaded days. Ties go to the date that is kindest to the student who has it worst, then to the one that leaves the fewest points over the limit, then to the one that piles least on students who are already overloaded, then to the one closest to the teacher's choice, and then to the later date.

To plan a month, CrunchCast first puts in what students voted for, if it still helps. Each vote is checked against the calendar and the limits as they are now. An objection is checked against the finished plan: if the students it was about would still get a new overloaded day, that move is ruled out and the plan is made again. Then it takes the single best move, applies it, and repeats, up to seven tests in all. This is called a greedy search. It is easy to follow, but early choices can turn out badly. So it goes over the plan again: it takes each move out and fills the gap with something else, now that the others are known. Then it starts again up to seven times, each time without one of the moves it took first. A second plan starts with the best swap and fills in the rest the same way, and CrunchCast keeps whichever leaves the fewest overloaded days. No move is taken that adds days with more than two tests' worth, so a few light days are never cleared by piling up a terrible one.

That can still miss the perfect plan, but not by much. [A test](tests/search.test.js) compares it with every possible plan on small schools, where that can be checked. `npm run bench` tries 100 larger made-up schools, with 2,188 overloaded days in all. Plans leave 39 of them. A much slower search that tries thousands of random changes leaves 28. Very big schools get fewer fresh starts, so nobody waits long.

It stops at seven because every move means asking a teacher. The steps that do the most come first, so a planner can stop early. On the sample, without the votes, the plan goes from 189 overloaded days to 36. One step is a trade, because the lab for one Cells test is booked and can't move.

To find a swap, it tries trading each test on an overloaded day with every test up to a week away, and keeps one only if it beats the best date either test could move to alone. A test checks this against every possible pair on random schools. In a very big school it starts from the 100 tests with the most overloaded students, and [another test](tests/trades.test.js) checks that a school of 1,440 students still gets its best trade.

How often does a trade matter? In 20 made-up schools (`npm run bench`), 349 tests and projects sat on an overloaded day. For 153 of them, trading did more than any date that test could move to alone. That makes a trade a good answer for one teacher with one test. A plan for the whole month rarely needs one, because it can move other tests instead: none of those 20 plans used one. The sample's plan does, because one of its tests is locked.

A move that clears no overloaded day yet still counts if it makes one lighter. That matters when three tests share a day, because moving the first one isn't enough on its own.

Some limits keep a plan fair:

- Moving a test earlier takes away time to prepare, so a suggestion brings it forward by three school days at most, and never to a day less than three school days away. A school can change the three, and a plan can be limited to later dates.
- A suggestion never puts more students over the weekly limit than it brings back under it, unless a test sits on a no-school day and has nowhere else to go.
- Dates are tried up to a week away. A plan for a month keeps its tests inside that month, unless two tests trade places across its edge.
- The same test for several sections of one course, such as Math 7A and 7B, moves together, so nobody sees the questions early.
- Work that is past, due today or fixed stays put.
- When these limits leave nothing to suggest, the plan names the best move they ruled out and says which limit it breaks.
- A plan that gets every test off a no-school day always beats one that leaves a test there. If no date fits, the page says so.
- With A and B days, a day off moves the rotation along, so the next school day carries on where it was.

The same script times a made-up school of 1,500 students and 900 tests: about three seconds if the tests are spread over a term, and four to five if they are all in one month, on the machine it was written on. With 200 votes it makes two plans, one that follows them and one that doesn't, so it takes about twice as long. A slower computer can take twice as long. In a school that full, seven moves only help a little, so the page says to look again once they have moved. That happens in a [background worker](src/worker.js), so the page keeps working. If one job fails there, only that job is lost, a newer job replaces an older one, and a plan that is ready late never replaces what somebody opened in the meantime. After each move, only tests whose students were affected are tried again.

| File | Job |
| --- | --- |
| `src/load.js` | The rule: counts points and finds overloaded days |
| `src/effects.js` | What a move does to every student |
| `src/suggest.js` | Which dates are allowed, and which are best |
| `src/trades.js` | Finds two tests that should trade dates |
| `src/highlights.js` | The best single move and the best trade, shown first, and the question worth asking students |
| `src/plan.js` | Picks the moves and swaps for a month or a day |
| `src/dates.js` | Calendar maths |
| `src/types.js` | The shape of the data, which `npm run types` checks in every file of the app |
| `src/csv.js`, `src/layout.js` | Reads pasted cells or files, and guesses which column is which |
| `src/importer.js`, `src/class-names.js` | Turns the rows into classes and tests, and explains the ones it can't use |
| `src/wall-calendar.js` | Reads a Monday to Friday calendar, or lines like "Feb 11 - Biology test" |
| `src/merge.js` | Adds next month to a school that is already loaded |
| `src/calendar-file.js` | A student's own tests as a file for their calendar app |
| `src/table-shapes.js` | Turns grids, ticks and a column for each class into plain lists |
| `src/read-dates.js` | Reads dates in the many ways people write them |
| `src/links.js` | Packs a question, an answer or a request into a link, and checks what comes back |
| `src/calendar-link.js` | The same for the calendar that students open |
| `src/letters.js` | Letters that are safe in a link, and its version number |
| `src/short-link.js` | A part of a big calendar that fits in a QR code |
| `src/asks.js`, `src/answers.js` | Keeps track of questions to teachers, and decides what to do with the answers |
| `src/kept-links.js` | Keeps links that were already sent working after a change, an undo or a new spreadsheet |
| `src/requests.js` | Counts what students ask for, vote for and suggest |
| `src/form.js`, `src/replies.js` | The form that collects replies, and reading them from its published sheet |
| `src/votes.js` | What the votes and busy days do to a plan |
| `src/weeks.js` | The weekly limit |
| `src/timetable.js` | The days a class meets, and A and B days |
| `src/jobs.js`, `src/worker.js` | The slow sums, and the worker that runs them away from the page |
| `src/words.js` | Wording that many places share |
| `src/sample.js` | The made-up sample school, with made-up votes |
| `src/holidays.js` | US holidays, kept free until somebody says there is school |
| `src/my-days.js` | The sums on a student's own device |
| `src/students.js` | Lists, searches and sorts students |
| `src/store.js` | Saves in the browser, with undo, and repairs a damaged save |
| `src/app.js`, `src/actions/` | What is open, and everything a person can do: planning, asking and editing |
| `src/main.js` | Starts the app and connects the buttons |
| `src/ui/` | Draws each part of the page |
| `vendor/qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 by Kazuhiko Arase (MIT), which turns a link into a QR code |
| `tests/` | Checks the rule, the suggestions, the import, the votes, every action, and the real page in a browser |

### How asking works without a server

The question is written into the link itself, after the `#`. Browsers never send that part to a website, so only people with the link can read it ([`src/links.js`](src/links.js)). A teacher's link holds the test, the classes, the dates and how many students are affected. It never holds student codes, and groups under five are only called "a few". The numbers in it are true even if every other teacher says no. If a move only helps together with others, the page says so. The answer is a second link that the teacher sends back. The calendar for students holds the tests, dates and rule, squeezed with the browser's own zip tools so it fits in a QR code. The classes a student picks stay on their device. Every link says which version made it, so older links [keep working](tests/links.test.js) and a newer one is never half read. Everything in a link is checked before it is used, and nothing moves until the planner agrees, because anyone who has a link could answer it.

## What already exists

Schools can already buy shared assessment calendars. [Studyo](https://studyo.co/en/features), for example, warns teachers about overloaded students and shows who is affected before they publish. [EvenWeek](https://devpost.com/software/evenweek), another entry in this hackathon, ranks dates by student load, replans tests that are already set, and has a student view. [Schoology](https://smapdx.zendesk.com/hc/en-us/articles/26565108200471-Workload-Planning) shows teachers which students are above a workload limit when they plan an assignment. A school that has it already has the count. What it can add here is the next step: which change helps most, what students want, and a question to the teacher who can make it. [SchoolMind](https://schoolmind.zendesk.com/hc/en-us/articles/360025378511-Calendar-balancing-when-adding-a-new-homework-assignment-or-exam) colors busy days and blocks full ones. [Test Tracker](https://workspace.google.com/marketplace/app/test_tracker/1029950481834) is a paid Google Calendar add-on that checks rosters so students aren't overloaded. [Exam Date Vote](https://www.macaly.com/community/exam-date-vote-slaZXrryl1gf7h8) lets students vote on a date for an exam, and [Assignment Negotiation](https://pedagogicaldesignstudio.lovable.app/negotiate) lets one class vote on a deadline with a live heatmap. Neither page mentions the other tests those students have. In [ClassroomConnections](https://devpost.com/software/classroomconnections), students mark their busiest weekdays for one classroom. Bucknell University has [a tool for its final exams](https://www.insidehighered.com/news/student-success/academic-life/2024/12/18/bucknell-u-students-help-optimize-finals-schedule), where staff drag an exam and see how many students that inconveniences. None of those pages mention two teachers trading dates, votes that change a plan for the whole month, or teachers answering a request. CrunchCast concentrates on that: which change would help, who wants it, and who agrees. It is free, and it works from a pasted spreadsheet.

## Privacy

The lists you paste or load stay in your browser. CrunchCast has no server and no accounts. Use codes instead of names. If you publish your form's sheet so that replies arrive by themselves, anyone with its link can read it, so don't collect email addresses in that form. The page's font comes from Google Fonts.

## Limits

- Changes are not shared live between teachers. One person loads everyone's dates, and asks each teacher with a link.
- Links only open on other devices if CrunchCast is on a website, not on `localhost`.
- Answers and requests have to come back to the browser that asked. A Google Form can bring them in by itself, but only while CrunchCast is open there. Some school Google accounts don't allow publishing a sheet, and then someone pastes its column. It also needs CrunchCast to be on a website, because Google doesn't answer a page opened as a file.
- A shared calendar is a snapshot, so share it again after dates change.
- Nothing stops one person from sending requests from several devices. Treat the count as a hint.
- Suggestions stay inside the months you load work for, because CrunchCast can't know about work nobody has entered.
- It assumes a Monday to Friday school week.
- It takes every class to meet every day until someone says otherwise. Rotating days follow a fixed order, so a school that swaps an A day for a B day by hand can't show that.
- It only knows US federal holidays. Other days off have to be marked.
- A backup holds your class lists, so keep the file somewhere safe.
- No school has used it yet.

## AI disclosure

Claude (Anthropic), used through Claude Code, helped choose the idea, plan the design, and write the code, tests, sample data and this README. The visual redesign also followed design guidance from [Impeccable](https://github.com/pbakaus/impeccable), an open-source skill for AI coding tools.

## License

[MIT](LICENSE)
