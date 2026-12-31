# CrunchCast

**See which students a test date would overload, and find a better one before you announce it.**

Teachers pick test dates on their own, so nobody notices when three of them land on the same students. CrunchCast puts every class on one calendar, counts the students who are overloaded each day, and suggests moves that help the most.

Built for Cosmo Hacks 2026, theme "Tech for Student & Community Life", Middle and High School division.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```
npm start     # then open http://localhost:5173
npm test
```

It opens with a made-up sample school of 120 students. To use your own, open the **School** menu, choose **Load your school**, and paste two tables from Excel or Google Sheets: your class lists, then your tests and projects. CrunchCast guesses which column is which, and you can correct it. CSV files like the ones in [`data/sample`](data/sample) work too.

## What you can do

- **Drag any work** to another day. The same test for several classes moves together, or you can pick one class. While you hold it, every day shows how many crunch days that move would add or remove.
- **Select any work** to get up to three better dates.
- **Find the best moves** for the month, untick any that won't suit a teacher, and apply the rest.
- **Try a new test** before announcing it.
- **Open the Students tab** to see every student with their classes. Search by student or class, sort by overloaded days, and select a student to see their month.
- **Change the rule** to match your school, from the **School** menu.

## How it works

Work has points: quiz 1, project 2, test 3. A student's load is the points due today plus the points due yesterday. If something is due and the load is above 4, that is a **crunch day**. These numbers are a starting guess that a school can change, not a research result.

To rate a date, CrunchCast moves the work there and counts again for every student in that class ([`src/suggest.js`](src/suggest.js)). The best date has the fewest crunch days. Ties go to the date closest to the teacher's choice.

To plan a month, it takes the single best move, applies it, and repeats up to five times. This is called a greedy search. It is fast and easy to check, but it can miss a better combination.

| File | Job |
| --- | --- |
| `src/load.js` | The rule: counts points and finds crunch days |
| `src/suggest.js` | Tries dates, ranks them and plans a month |
| `src/dates.js` | Calendar maths |
| `src/csv.js`, `src/importer.js` | Reads pasted cells or files, guesses the columns and explains bad rows |
| `src/students.js` | Lists, searches and sorts students |
| `src/store.js` | Saves in the browser, with undo |
| `src/ui/`, `src/main.js` | Draws the page and handles clicks |
| `tests/` | Checks the rule, the suggestions and the import |

## Privacy

The lists you paste or load stay in your browser. CrunchCast has no server and no accounts. Use codes instead of names. The page's font comes from Google Fonts.

## Limits

- Changes are not shared live between teachers. One person can load everyone's dates, or pass the downloaded file on.
- Suggestions stay between the first and last dates you load, because CrunchCast can't know about work nobody has entered.
- It assumes a Monday to Friday school week.

## AI disclosure

Claude (Anthropic), used through Claude Code, helped choose the idea, plan the design, and write the code, tests, sample data and this README. The visual redesign also followed design guidance from [Impeccable](https://github.com/pbakaus/impeccable), an open-source skill for AI coding tools.

## License

[MIT](LICENSE)
