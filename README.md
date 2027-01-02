# CrunchCast

**Students vote on which test should move, two teachers trade dates, and nobody needs an account.**

Teachers pick test dates on their own, so nobody notices when three of them land on the same students. CrunchCast puts every class on one calendar, counts the students who are overloaded each day, and finds the moves and trades that help the most. Then it helps people agree on them: students can ask for a lighter day, and teachers can answer, just by opening a link.

![A month with crowded days in red. Two teachers could trade the Ratios test and the Cells test, which takes 189 overloaded days to 164.](docs/trade.jpg)

On a phone, from left to right: the person planning the month, a student choosing a change, and a teacher being asked.

![The calendar, a student's overloaded day with changes to vote for, and the question a teacher gets.](docs/phones.jpg)

Built for Cosmo Hacks 2026, theme "Tech for Student & Community Life", Middle and High School division.

## The problem

Some schools have a rule against too many tests in a day: at [Wootton High School](https://woottoncommonsense.com/11569/news/new-rule-allows-students-to-move-assessments-when-there-are-more-than-two-a-day-teachers-manage-logistics/), students with more than two assessments in a day can move the third, and a teacher there says finding time to move tests can be very difficult. At [Harvard-Westlake](https://hwchronicle.com/54020/uncategorized/prefects-implement-orange-sheet-system/), a student with three tests in a day had to collect a signature from each of those teachers to move one. [Townsend Harris](https://thhsclassic.com/22229/news/new-daily-testing-calendar-debuts-leading-to-a-petition-and-reports-of-multiple-tests-every-day/) gave each group of subjects its own testing days instead. Students reported more days with several tests, and started a petition. A fixed rule can't see which students share which classes.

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

It opens with a made-up sample school of 120 students, some of whom have voted. To use your own, press **Use my own school** and paste two tables from Excel or Google Sheets: your class lists, then your tests. Each step has an example to fill in.

Most tables work as they are. CrunchCast works out the columns from the headings and from what is in them, and you can correct it. It reads:

- lists, wall calendars, grids, ticks under each class, a column for each class, and lines like "Feb 11 - Biology test"
- most ways to write a date, with or without a year, and words like "midterm" or "lab report"
- short class names such as "ENG 9", section and period columns, merged cells, and days like "MWF" or "A day"

It asks about anything it isn't sure of before it loads, and says which rows were left out and why. Excel workbooks don't open directly, so paste the cells or save as CSV.

## What you can do

**Plan**

- **Drag any test** to another day, or tap it on a phone. Every day shows how many overloaded days that move would add or remove. Select a test for up to three better dates.
- **Trade two dates.** Some clashes can't be fixed by moving one test. In the sample, moving the Ratios test or the Cells test alone, within a week, saves 4 overloaded days at best. Trading their dates saves 25.
- **Find better dates** for the month. In the sample, seven tests can take 189 overloaded days to 36, or to 41 without a trade. A bar chart shows what is left after each one, so you can choose how many teachers to bother.
- **Add a test** and see its effect before announcing it.
- **See every student** in the Students tab, with their classes, overloaded days and month.

**Let students have a say**

- **Votes.** Share the calendar as a link or QR code. A student picks their classes, sees their own overloaded days, and votes for a change or suggests one. They can also object, or mark a day when they have a **game, show or trip**, which no test calendar knows about. The request never says who asked, and vote counts only show after voting.
- **A plan that follows the votes.** What students picked goes in first, and the rest is planned around it. That can cost something: in the sample it leaves 43 overloaded days instead of 36. The page puts both side by side, and the planner decides. A change needs five votes to count, and is left out if more voters are against it ([`src/votes.js`](src/votes.js)).
- **News.** When the calendar is shared again, they see whether the test moved, its teacher is being asked, or its teacher **kept the date**.

**Get an answer from teachers**

- **Ask by link.** Every planned move becomes a link, an email or a QR code. The teacher sees what else their students have due, how many it helps and how many asked, and answers yes, no, or another day. A date they agreed to is never moved again. If they say no, CrunchCast plans around them and keeps what everyone else agreed to.
- **Collect every reply in one Google Form.** Paste the form's link once, and students and teachers get a **Send** button. Publish its Google Sheet and new replies **arrive by themselves** while CrunchCast is open, usually within a few minutes. Or paste the column, which also works with Microsoft Forms ([`src/form.js`](src/form.js), [`src/replies.js`](src/replies.js)). There is still no server.

**Fit it to your school**

- **Change the rule**, and see what it would mean before you save. Weeks have a limit too: four tests and projects at first, which is what [BB&N](https://vanguard.bbns.org/5620/on-campus/testing-limits/) allows.
- **Keep to the days a class meets**, with rotating timetables from A and B days up to A to F, no-school days and US holidays.
- **Add the next month** without loading class lists again. A test with a new date is moved, not added twice. A backup file moves everything to another computer.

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

To plan a month, CrunchCast puts in what students voted for, then keeps taking the move that helps most, up to seven tests, because every move means asking a teacher. Then it goes back over the plan to repair early choices, and also tries a plan that starts with a trade. Suggestions never take away too much time to prepare, never push more students over the weekly limit, and keep sections of one course together.

It is not always perfect, but it is close. On 100 made-up schools with 2,188 overloaded days (`npm run bench`), its plans leave 39 of them. A much slower search leaves 28. For small schools, [a test](tests/search.test.js) checks it against every possible plan. A school of 1,500 students and 900 tests takes about three to five seconds, in the background.

**[How it works in detail](docs/how-it-works.md)** has the search step by step, every limit, how often a trade matters, and what each file does.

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
