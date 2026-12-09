// What the tool's reply says about a workbook's tables, and how explaining a cell and listing the cells that read one
// read through a structured reference.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TABLES_LISTED, tableListing, tableListingNote } from "../../src/core/tableNotes.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { dependentCells } from "../../src/core/dependentCells.js";
import { explainCells } from "../../src/core/explainCells.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet } from "./writtenSheet.js";
import { readSheets } from "../../src/core/sheetGuards.js";

const SALES: SpreadsheetSheet = {
  ...sheet("Data", [
    ["Region", "Amount", "Double"],
    ["East", 10, "=[@Amount]*2"],
    ["West", 30, "=Sales[@Amount]*2"],
    ["Total", "=SUBTOTAL(109,Sales[Amount])", ""],
  ]),
  tables: [{ name: "Sales", range: "A1:C4", totalsRow: true }],
};
const REPORT = sheet("Report", [["=SUM(Sales[Amount])", "=Sales[[#Totals],[Amount]]"]]);

describe("the reply about tables", () => {
  it("lists each table with its range and columns, and the ones that cannot be used", () => {
    const sheets: SpreadsheetSheet[] = [SALES, { ...REPORT, tables: [{ name: "A1", range: "A1:B2" }] }];
    assert.equal(
      tableListingNote(tableListing(sheets)),
      ' Tables: Sales on "Data" A1:C4 (columns Region, Amount, Double; a totals row). These tables could not be used, and structured references to them show #NAME?: A1 on sheet "Report" (a table name starts with a letter or _, then letters, digits, . and _, and is not a cell reference, R, C, TRUE or FALSE).',
    );
  });

  it("names an entry not shaped like a table, and is empty for a workbook without tables", () => {
    const malformed =
      readSheets([
        { ...REPORT, tables: [{ name: "T" }] },
        { ...REPORT, name: "R2", tables: "T" },
      ]) ?? [];
    assert.deepEqual(tableListing(malformed).problems, ['sheet "Report": 1 entry is not { name, range, totalsRow? }', 'sheet "R2": tables is not a list']);
    assert.equal(tableListingNote(tableListing([REPORT])), "");
  });

  it("counts the tables past the ones it lists", () => {
    const many = Array.from({ length: TABLES_LISTED + 2 }, (_, index) => ({ name: `T${index}x`, range: `A${index * 2 + 1}:A${index * 2 + 2}` }));
    assert.match(tableListingNote(tableListing([{ ...sheet("S", []), tables: many }])), /; and 2 more\.$/);
  });

  it("is in the tool's reply, and a structured reference to an unusable table shows #NAME?", async () => {
    const bad = {
      ...sheet("S", [
        ["x", "=SUM(Bad[x])"],
        [1, ""],
      ]),
      tables: [{ name: "Bad", range: "A1:A1" }],
    };
    const result = await executeSpreadsheet({}, { title: "t", sheets: [SALES, REPORT, bad] });
    assert.match(result.message ?? "", /Tables: Sales on "Data" A1:C4/);
    assert.match(result.message ?? "", /Bad on sheet "S" \(a table needs a header row/);
    assert.match(result.message ?? "", /S!B1.*#NAME\?/);
  });
});

describe("explaining and tracing through a table", () => {
  it("reads the A1 cells a structured reference stands for", () => {
    const [explained] = explainCells([SALES, REPORT], ["Report!A1"]);
    assert.match(explained ?? "", /^Report!A1 = 40, from =SUM\(Sales\[Amount\]\)\. It reads Data!B2:B3/);
    assert.match(explainCells([SALES, REPORT], ["Data!C3"])[0] ?? "", /It reads B3/);
  });

  it("finds the cells that read a table's cell through a structured reference, @ on its own row only", () => {
    const traced = dependentCells([SALES, REPORT], ["Data!B2"])[0] ?? "";
    assert.match(traced, /C2 = 20, from =\[@Amount\]\*2/);
    assert.match(traced, /Report!A1 = 40/);
    assert.doesNotMatch(traced, /C3 = /);
  });
});

describe("a workbook written with bare cells", () => {
  it("reads bare header cells as column names, and a LET name over a table's name as the LET value", () => {
    const bare = {
      name: "S",
      tables: [{ name: "T", range: "A1:B3" }],
      data: [
        ["x", "y", "=SUM(T[y])", "=LET(T,99,T+1)"],
        [2, 3],
        [4, 5],
      ],
    };
    const sheets = readSheets([bare]) ?? [];
    const [sum, shadowed] = explainCells(sheets, ["S!C1", "S!D1"]);
    assert.match(sum ?? "", /^S!C1 = 8,/);
    assert.match(shadowed ?? "", /^S!D1 = 100,/);
    assert.deepEqual(tableListing(sheets).listed, ['T on "S" A1:B3 (columns x, y)']);
  });
});
