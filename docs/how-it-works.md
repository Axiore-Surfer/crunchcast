# How CrunchCast works in detail

The rule itself is explained in the [README](../README.md#how-it-works).

## Rating dates and planning a month

To rate a date, CrunchCast lifts the work out of the calendar and puts it down there, for every student in that class ([`src/effects.js`](../src/effects.js)). A move can only change four days for a student: the old date, the new date and the day after each. Checking just those four is what keeps it quick. A test compares this shortcut with a full recount on random schools. The best date has the fewest overloaded days. Ties go to the date that is kindest to the student who has it worst, then to the one that leaves the fewest points over the limit, then to the one that piles least on students who are already overloaded, then to the one closest to the teacher's choice, and then to the later date.

To plan a month, CrunchCast first puts in what students voted for, if it still helps. Each vote is checked against the calendar and the limits as they are now. An objection is checked against the finished plan: if the students it was about would still get a new overloaded day, that move is ruled out and the plan is made again. Then it takes the single best move, applies it, and repeats, up to seven tests in all. This is called a greedy search. It is easy to follow, but early choices can turn out badly. So it goes over the plan again: it takes each move out and fills the gap with something else, now that the others are known. Then it starts again up to seven times, each time without one of the moves it took first. A second plan starts with the best swap and fills in the rest the same way, and CrunchCast keeps whichever leaves the fewest overloaded days. No move is taken that adds days with more than two tests' worth, so a few light days are never cleared by piling up a terrible one.

That can still miss the perfect plan, but not by much. [A test](../tests/search.test.js) compares it with every possible plan on small schools, where that can be checked. `npm run bench` tries 100 larger made-up schools, with 2,188 overloaded days in all. Plans leave 39 of them. A much slower search that tries thousands of random changes leaves 28. Very big schools get fewer fresh starts, so nobody waits long.

It stops at seven because every move means asking a teacher. The steps that do the most come first, so a planner can stop early. On the sample, without the votes, the plan goes from 189 overloaded days to 36. One step is a trade, because the lab for one Cells test is booked and can't move.

To find a swap, it tries trading each test on an overloaded day with every test up to a week away, and keeps one only if it beats the best date either test could move to alone. A test checks this against every possible pair on random schools. In a very big school it starts from the 100 tests with the most overloaded students, and [another test](../tests/trades.test.js) checks that a school of 1,440 students still gets its best trade.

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

The same script times a made-up school of 1,500 students and 900 tests: about three seconds if the tests are spread over a term, and four to five if they are all in one month, on the machine it was written on. With 200 votes it makes two plans, one that follows them and one that doesn't, so it takes about twice as long. A slower computer can take twice as long. In a school that full, seven moves only help a little, so the page says to look again once they have moved. That happens in a [background worker](../src/worker.js), so the page keeps working. If one job fails there, only that job is lost, a newer job replaces an older one, and a plan that is ready late never replaces what somebody opened in the meantime. After each move, only tests whose students were affected are tried again.

## What each file does

| File                                    | Job                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/load.js`                           | The rule: counts points and finds overloaded days                                                                                      |
| `src/effects.js`                        | What a move does to every student                                                                                                      |
| `src/suggest.js`                        | Which dates are allowed, and which are best                                                                                            |
| `src/trades.js`                         | Finds two tests that should trade dates                                                                                                |
| `src/highlights.js`                     | The best single move and the best trade, shown first, and the question worth asking students                                           |
| `src/plan.js`                           | Picks the moves and swaps for a month or a day                                                                                         |
| `src/dates.js`                          | Calendar maths                                                                                                                         |
| `src/types.js`                          | The shape of the data, which `npm run types` checks in every file of the app                                                           |
| `src/csv.js`, `src/layout.js`           | Reads pasted cells or files, and guesses which column is which                                                                         |
| `src/importer.js`, `src/class-names.js` | Turns the rows into classes and tests, and explains the ones it can't use                                                              |
| `src/wall-calendar.js`                  | Reads a Monday to Friday calendar, or lines like "Feb 11 - Biology test"                                                               |
| `src/merge.js`                          | Adds next month to a school that is already loaded                                                                                     |
| `src/calendar-file.js`                  | A student's own tests as a file for their calendar app                                                                                 |
| `src/table-shapes.js`                   | Turns grids, ticks and a column for each class into plain lists                                                                        |
| `src/read-dates.js`                     | Reads dates in the many ways people write them                                                                                         |
| `src/links.js`                          | Packs a question, an answer or a request into a link, and checks what comes back                                                       |
| `src/calendar-link.js`                  | The same for the calendar that students open                                                                                           |
| `src/letters.js`                        | Letters that are safe in a link, and its version number                                                                                |
| `src/short-link.js`                     | A part of a big calendar that fits in a QR code                                                                                        |
| `src/asks.js`, `src/answers.js`         | Keeps track of questions to teachers, and decides what to do with the answers                                                          |
| `src/kept-links.js`                     | Keeps links that were already sent working after a change, an undo or a new spreadsheet                                                |
| `src/requests.js`                       | Counts what students ask for, vote for and suggest                                                                                     |
| `src/form.js`, `src/replies.js`         | The form that collects replies, and reading them from its published sheet                                                              |
| `src/votes.js`                          | What the votes and busy days do to a plan                                                                                              |
| `src/weeks.js`                          | The weekly limit                                                                                                                       |
| `src/timetable.js`                      | The days a class meets, and A and B days                                                                                               |
| `src/jobs.js`, `src/worker.js`          | The slow sums, and the worker that runs them away from the page                                                                        |
| `src/words.js`                          | Wording that many places share                                                                                                         |
| `src/sample.js`                         | The made-up sample school, with made-up votes                                                                                          |
| `src/holidays.js`                       | US holidays, kept free until somebody says there is school                                                                             |
| `src/my-days.js`                        | The sums on a student's own device                                                                                                     |
| `src/students.js`                       | Lists, searches and sorts students                                                                                                     |
| `src/store.js`                          | Saves in the browser, with undo, and repairs a damaged save                                                                            |
| `src/app.js`, `src/actions/`            | What is open, and everything a person can do: planning, asking and editing                                                             |
| `src/main.js`                           | Starts the app and connects the buttons                                                                                                |
| `src/ui/`                               | Draws each part of the page                                                                                                            |
| `vendor/qrcode.js`                      | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 by Kazuhiko Arase (MIT), which turns a link into a QR code |
| `tests/`                                | Checks the rule, the suggestions, the import, the votes, every action, and the real page in a browser                                  |
