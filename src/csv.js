// Reads and writes tables: CSV files, and cells copied from Excel or Google Sheets.

// Turns a chosen file into text. Throws an error the person can act on
// if it is a workbook, because those are zipped and hold no plain text.
export function decodeFile(/** @type {ArrayBuffer} */ buffer) {
  const bytes = new Uint8Array(buffer);
  const startsWith = (/** @type {number[]} */ ...start) => start.every((value, index) => bytes[index] === value);
  if (startsWith(0x50, 0x4b) || startsWith(0xd0, 0xcf)) {
    // .xlsx (a zip), or the older .xls
    throw new Error(
      "That is a workbook, which CrunchCast can't open. Copy its cells and paste them above, or save it as CSV and choose that file.",
    );
  }
  if (startsWith(0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes); // how older Excel saves accents
  }
}

// Copied cells are separated by tabs. Files use commas, or semicolons in some countries.
// The first line can be a title on its own, so this looks at the first few.
function findSeparator(/** @type {string} */ text) {
  const start = text.split("\n", 5).join("\n");
  if (start.includes("\t")) return "\t";
  return start.split(";").length > start.split(",").length ? ";" : ",";
}

// Turns text into rows of cells. Handles "quoted, cells", doubled quotes
// and Windows line endings. Blank rows are kept, so row numbers match the spreadsheet.
export function parseTable(/** @type {string} */ text) {
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let cell = "";
  let quoted = false;

  const endCell = () => {
    row.push(cell.trim().replace(/^'(?=[=+\-@])/, "")); // undoes the ' that writeCell adds
    cell = "";
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separator = findSeparator(input);
  // A quoted cell ends with a quote right before a separator or a new line. Otherwise,
  // as in a pasted "Hamlet" essay, the quotes are just part of the text.
  const quotedCell = new RegExp(`[^"]*(?:""[^"]*)*"[ ]*(?:${separator === "\t" ? "\\t" : separator}|\n|$)`, "y");
  const isQuoted = (/** @type {number} */ from) => {
    quotedCell.lastIndex = from;
    return quotedCell.test(input);
  };
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "" && isQuoted(i + 1)) quoted = true;
    else if (char === separator) endCell();
    else if (char === "\n") endRow();
    else cell += char;
  }
  endRow();
  while (rows.length > 0 && rows.at(-1)?.every((value) => value === "")) rows.pop();
  return rows;
}

function writeCell(/** @type {unknown} */ value) {
  let text = String(value ?? "");
  // A cell starting with one of these could run as a formula in a spreadsheet.
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(/** @type {unknown[][]} */ rows) {
  return rows.map((row) => row.map(writeCell).join(",")).join("\n") + "\n";
}
