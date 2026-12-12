import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { xlsxImportNote } from "../../src/core/xlsxImportNote.js";
import { type ImportedSheetReport, type WorkbookImportReport } from "../../src/core/xlsxWorkbook.js";

const sheet = (name: string, extra: Partial<ImportedSheetReport> = {}): ImportedSheetReport => ({
  name,
  rows: 2,
  totalRows: 2,
  columns: 3,
  formulas: 1,
  hidden: false,
  ...extra,
});
const report = (extra: Partial<WorkbookImportReport> = {}): WorkbookImportReport => ({
  sheets: [sheet("Data")],
  leftOut: [],
  keptAsValues: { external: 0, table: 0, name: 0 },
  definedNames: [],
  namesRead: [],
  date1904: false,
  ...extra,
});
const STYLES = " Cell styles (fonts, fills, borders) and column widths are not kept; values, formulas and number formats are.";

describe("xlsxImportNote: the reply about an opened workbook", () => {
  it("names the Excel tables read, and those kept as plain cells with why", () => {
    const note = xlsxImportNote("f", report(), [], { read: ["Sales", "Items"], refused: [{ name: "Raw", reason: "it has no header row" }] });
    assert.match(note, / Excel tables read as the sheets' tables: "Sales", "Items"\. Excel tables kept as plain cells: "Raw" \(it has no header row\)\./);
    assert.doesNotMatch(xlsxImportNote("f", report(), []), /Excel tables/);
  });

  it("names each sheet with its size, and says styles are not kept", () => {
    assert.equal(xlsxImportNote("artifacts/a.xlsx", report(), []), ` Opened artifacts/a.xlsx: 1 sheet, "Data" (2 rows, 3 columns, 1 formula).${STYLES}`);
    const two = report({ sheets: [sheet("A", { rows: 1, columns: 1, formulas: 0 }), sheet("B")] });
    assert.match(xlsxImportNote("f", two, []), /2 sheets, "A" \(1 row, 1 column, 0 formulas\), "B" \(2 rows, 3 columns, 1 formula\)\./);
  });

  it("tells every change on the way", () => {
    const note = xlsxImportNote(
      "f",
      report({
        sheets: [sheet("Big", { rows: 10, totalRows: 900, hidden: true })],
        leftOut: ["Chart1"],
        keptAsValues: { external: 1, table: 2, name: 3 },
        definedNames: [
          { name: "Rate", reason: "it reads another workbook" },
          { name: "Unused", reason: "it holds only #REF!" },
        ],
        namesRead: ["rate"],
        date1904: true,
      }),
      ["charts", "macros"],
    );
    [
      `Sheets hidden in Excel stay hidden, and a download writes them hidden; the card still shows them: "Big".`,
      `Only the first 10 of the 900 rows of sheet "Big" were loaded: a sheet takes at most 1,000,000 cells and 250,000 rows from a workbook.`,
      `Chart sheets and other sheets without cells were left out: "Chart1".`,
      `1 formula reading other workbooks, 2 formulas using Excel tables' structured references, 3 formulas using defined names ("rate") could not be kept as formulas here`,
      `The workbook's defined names not kept: "Rate" (it reads another workbook), "Unused" (it holds only #REF!).`,
      "The file used the 1904 date system",
      "Not kept from the file: charts, macros.",
    ].forEach((sentence) => assert.ok(note.includes(sentence), sentence));
  });

  it("lists at most ten names, then how many more", () => {
    const names = Array.from({ length: 12 }, (_, index) => ({ name: `N${index}`, reason: "r" }));
    assert.match(xlsxImportNote("f", report({ definedNames: names }), []), /"N9" \(r\), and 2 more\./);
  });
});
