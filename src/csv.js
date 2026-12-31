// Reads and writes tables: CSV files, and cells copied from Excel or Google Sheets.

// Copied cells are separated by tabs. Files use commas, or semicolons in some countries.
function findSeparator(text) {
  const firstLine = text.split("\n", 1)[0];
  if (firstLine.includes("\t")) return "\t";
  return firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
}

// Turns text into rows of cells. Handles "quoted, cells", doubled quotes
// and Windows line endings. Blank rows are kept, so row numbers match the spreadsheet.
export function parseTable(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  const endCell = () => { row.push(cell.trim()); cell = ""; };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separator = findSeparator(input);
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "") quoted = true;
    else if (char === separator) endCell();
    else if (char === "\n") endRow();
    else cell += char;
  }
  endRow();
  while (rows.length > 0 && rows.at(-1).every((value) => value === "")) rows.pop();
  return rows;
}

function writeCell(value) {
  let text = String(value ?? "");
  // A cell starting with one of these could run as a formula in a spreadsheet.
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows) {
  return rows.map((row) => row.map(writeCell).join(",")).join("\n") + "\n";
}
