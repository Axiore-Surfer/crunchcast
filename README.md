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

`npm run test:browser` also clicks through the real page. It needs Playwright, and [GitHub Actions](.github/workflows/test.yml) runs it on every push.

It opens with a made-up sample school of 120 students. To use your own, open the **School** menu, choose **Load your school**, and paste two tables from Excel or Google Sheets: your class lists, then your tests and projects. CrunchCast guesses which column is which, and you can correct it. It reads most date styles, understands words like "midterm" or "lab report", asks about types and classes it doesn't know, and tells you which rows it skipped. CSV files like the ones in [`data/sample`](data/sample) work too. Excel workbooks don't open directly, so paste the cells or save as CSV.

## What you can do

- **Drag any work** to another day. The same test for several classes moves together, or you can pick one class. While you hold it, every day shows how many crunch days that move would add or remove.
- **Select any work** to get up to three better dates.
- **Find the best moves** for the month, see how many students each one helps or hurts, untick any that won't suit a teacher, and apply the rest.
- **Try a new test** for one or more classes before announcing it.
- **Open the Students tab** to see every student with their classes. Search by student or class, sort by overloaded days, and select a student to see their month and which tests to move.
- **Mark no-school days**, while loading or on the calendar. Work left on one is moved first.
- **Change the rule** to match your school, from the **School** menu.

## How it works

Work has points: quiz 1, project 2, test 3. A student's load is the points due today plus the points due yesterday. If something is due and the load is above 4, that is a **crunch day**. These numbers are a starting guess that a school can change, not a research result. Friday's work doesn't count toward Monday, because the weekend is time to catch up. A school that only limits one day at a time can switch the day before off. For "at most two tests a day", choose "at most two tests a day" in the same window.

To rate a date, CrunchCast lifts the work out of the calendar and puts it down there, for every student in that class ([`src/suggest.js`](src/suggest.js)). A move can only change four days for a student: the old date, the new date and the day after each. Checking just those four is what keeps it quick. A test compares this shortcut with a full recount on random schools. The best date has the fewest crunch days. Ties go to the date that is kindest to the student who has it worst, then to the one that piles least on students who are already overloaded, then to the one closest to the teacher's choice, and then to the later date.

To plan a month, it takes the single best move, applies it, and repeats up to five times. This is called a greedy search. It is easy to check, but it can miss a better combination. It stops at five because every move means asking a teacher, and you can press the button again for more. Dates are tried up to a week away and inside the same month. On the sample it goes from 189 crunch days to 60. Moving a test earlier leaves less time to prepare, so every move says how many school days it shifts, and a plan can be limited to later dates. That plan reaches 87. The same test for several classes of a subject always moves together, so nobody sees the questions early, and past or fixed work stays put. A made-up school of 1,500 students and 900 tests is planned in about a second.

| File | Job |
| --- | --- |
| `src/load.js` | The rule: counts points and finds crunch days |
| `src/suggest.js` | Tries dates, ranks them and plans a month |
| `src/dates.js` | Calendar maths |
| `src/csv.js`, `src/importer.js` | Reads pasted cells or files, guesses the columns and explains bad rows |
| `src/read-dates.js` | Reads dates in the many ways people write them |
| `src/students.js` | Lists, searches and sorts students |
| `src/store.js` | Saves in the browser, with undo |
| `src/ui/`, `src/main.js` | Draws the page and handles clicks |
| `tests/` | Checks the rule, the suggestions and the import |

## What already exists

Schools can already buy shared assessment calendars. [Studyo](https://studyo.co/en/features), for example, warns teachers about overloaded students and shows who is affected before they publish. Its page doesn't mention suggesting other dates. CrunchCast concentrates on that next step: a forecast on every day while you hold a test, and a short plan for the month that a person can edit. It is free, and it works from a pasted spreadsheet.

## Privacy

The lists you paste or load stay in your browser. CrunchCast has no server and no accounts. Use codes instead of names. The page's font comes from Google Fonts.

## Limits

- Changes are not shared live between teachers. One person can load everyone's dates, or pass the downloaded file on.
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
