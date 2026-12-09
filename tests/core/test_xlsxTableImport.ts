// Opening an .xlsx reads its tables back (#1310): the table parts, which of them are kept, the formulas reading them,
// and a file openpyxl writes (no cached values, no dynamic-array flag) answering what LibreOffice recalculates for it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/engine/functions/index.js";
import { keptTables, relatedPart, tablePartOf, tablePartsOfSheet, type TablePart } from "../../src/core/xlsxTableImport.js";
import { importedFormula } from "../../src/core/xlsxFormulaImport.js";
import { importedCell } from "../../src/core/xlsxCellImport.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { engineSheetsOf } from "../../src/core/engineSheets.js";
import { tableSetOf } from "../../src/engine/tables.js";
import { calculateSheet } from "../../src/engine/index.js";
import { parseSingleCellRef } from "../../src/engine/formulaRefs.js";
import { bytesFiles } from "./xlsxBooks.js";

const NO_NAMES: ReadonlySet<string> = new Set();

const PART = (attributes: string, columns: string): string =>
  `<?xml version="1.0"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" ${attributes}><autoFilter ref="A1:B3"/><tableColumns count="2">${columns}</tableColumns></table>`;

describe("table parts read from the package", () => {
  it("resolves a relationship's target from its source, or from the root", () => {
    assert.equal(relatedPart("xl/worksheets/sheet1.xml", "../tables/table1.xml"), "xl/tables/table1.xml");
    assert.equal(relatedPart("xl/worksheets/sheet1.xml", "/xl/tables/table2.xml"), "xl/tables/table2.xml");
    assert.equal(relatedPart("xl/worksheets/sheet1.xml", "./t.xml"), "xl/worksheets/t.xml");
    assert.equal(relatedPart("xl/worksheets/sheet1.xml", "../../xl/tables/My%20Table.xml"), "xl/tables/My Table.xml");
  });

  it("reads the display name, range, totals and header rows and column names, escapes and a `>` in a value read", () => {
    const xml = PART(
      'name="Table_1" displayName="Sales" ref="A1:B4" totalsRowCount="1"',
      '<tableColumn id="1" name="Line_x000a_Break"/><tableColumn id="2" name="Totals []^&amp;*@#$,,&lt;>" totalsRowFunction="sum"/>',
    );
    assert.deepEqual(tablePartOf(xml), { name: "Sales", range: "A1:B4", totalsRow: true, header: true, columns: ["Line\nBreak", "Totals []^&*@#$,,<>"] });
    assert.deepEqual(tablePartOf(PART('name="T" ref="A1:B3" headerRowCount="0" totalsRowShown="0"', "")), {
      name: "T",
      range: "A1:B3",
      totalsRow: false,
      header: false,
      columns: [],
    });
    assert.equal(tablePartOf(PART('name="T"', "")), null);
    assert.equal(tablePartOf("<worksheet/>"), null);
    const prefixed = `<!-- <table displayName="Comment" ref="Z1:Z2"> --><x:table xmlns:x="m" displayName='Quoted' ref='A1:A2'><x:tableColumns><![CDATA[<tableColumn name="no"/>]]><x:tableColumn name='one'/></x:tableColumns></x:table>`;
    assert.deepEqual(tablePartOf(prefixed), { name: "Quoted", range: "A1:A2", totalsRow: false, header: true, columns: ["one"] });
  });

  it("finds a sheet's tables by its relationships of the table type only", () => {
    const texts: Record<string, string> = {
      "xl/worksheets/_rels/sheet2.xml.rels":
        '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table3.xml"/></Relationships>',
      "xl/tables/table3.xml": PART('displayName="T3" ref="A1:B3"', '<tableColumn id="1" name="a"/><tableColumn id="2" name="b"/>'),
      "xl/comments1.xml": PART('displayName="NotATable" ref="A1:B3"', ""),
    };
    const read = (part: string): string => texts[part] ?? "";
    assert.deepEqual(
      tablePartsOfSheet("xl/worksheets/sheet2.xml", read).map((table) => table.name),
      ["T3"],
    );
    assert.deepEqual(tablePartsOfSheet("xl/worksheets/sheet1.xml", read), []);
  });
});

const part = (name: string, range: string, columns: string[], extra: Partial<TablePart> = {}): TablePart => ({
  name,
  range,
  totalsRow: false,
  header: true,
  columns,
  ...extra,
});

describe("keptTables: which of a file's tables are kept", () => {
  const sheets = [
    {
      name: "Data",
      data: [
        ["Region", "Amount", "", '="2024"'],
        ["East", 10, "", 1],
        ["West", 20, "", 2],
      ],
    },
  ];

  it("keeps a table whose header cells give its column names, with its totals row", () => {
    const kept = keptTables(sheets, new Map([["Data", [part("Sales", "A1:B3", ["Region", "Amount"], { totalsRow: true })]]]));
    assert.deepEqual([...kept.tables.keys()], ["SALES"]);
    assert.deepEqual(kept.specs.get("Data"), [{ name: "Sales", range: "A1:B3", totalsRow: true }]);
    assert.deepEqual(kept.refused, []);
  });

  it("refuses one without a header row, one the engine refuses, and one whose header cells read as other names", () => {
    const kept = keptTables(
      sheets,
      new Map([
        [
          "Data",
          [
            part("NoHeader", "A2:B3", ["Column1", "Column2"], { header: false }),
            part("Sales", "A1:B3", ["Region", "Amount"]),
            part("Overlap", "B1:C3", ["Amount", "Column2"]),
            part("Years", "D1:D3", ["2024"]),
          ],
        ],
      ]),
    );
    assert.deepEqual([...kept.tables.keys()], ["SALES"]);
    assert.deepEqual(
      kept.refused.map((table) => table.name),
      ["NoHeader", "Overlap", "Years"],
    );
    assert.match(kept.refused[2]?.reason ?? "", /"Column1" is read here as a column other than "2024"/);
  });
});

describe("a formula reading a kept table", () => {
  const { tables } = tableSetOf([
    {
      name: "Data",
      tables: [{ name: "Sales", range: "A1:C4" }],
      data: [
        ["Region", "Amount", "Q'#"],
        ["E", 1, 2],
        ["W", 3, 4],
        ["N", 5, 6],
      ],
    },
  ]);
  const reading = (row: number, col: number) => ({ tables, refused: new Set(["RAW"]), cell: { sheet: "Data", row, col } });
  const legacy = (f: string, row: number, col: number) => importedCell({ t: "n", v: 0, f }, NO_NAMES, reading(row, col)).cell;

  it("is kept in Excel's stored spelling, with its A1 form beside it", () => {
    assert.deepEqual(importedFormula("SUM(Sales[[#This Row],[Amount]:[Q'''#]])", NO_NAMES, reading(1, 4)), {
      formula: "=SUM(Sales[[#This Row],[Amount]:[Q'''#]])",
      resolved: "=SUM(B2:C2)",
    });
    assert.deepEqual(importedFormula("_xlfn.CONCAT(Sales[#Headers])", NO_NAMES, reading(0, 5)), {
      formula: "=CONCAT(Sales[#Headers])",
      resolved: "=CONCAT(A1:C1)",
    });
  });

  it("is kept as its saved value when it reads a table not kept, or another workbook too", () => {
    assert.deepEqual(importedFormula("SUM(Other[Amount])", NO_NAMES, reading(1, 4)), { blocker: "table", names: [] });
    assert.deepEqual(importedFormula("SUM(Sales[Amount])", NO_NAMES), { blocker: "table", names: [] });
    assert.deepEqual(importedFormula("Sales[@Amount]+[1]Sheet1!A1", NO_NAMES, reading(1, 4)), { blocker: "external", names: [] });
    assert.deepEqual(importedFormula("ROWS(Raw)+ROWS(Sales)", NO_NAMES, reading(1, 4)), { blocker: "table", names: [] });
    assert.deepEqual(importedFormula("ROWS(Sales)+Raw!A1", NO_NAMES, reading(1, 4)), { formula: "=ROWS(Sales)+Raw!A1", resolved: "=ROWS(A2:C4)+Raw!A1" });
    assert.deepEqual(importedFormula("Sales", NO_NAMES, reading(1, 4)), { formula: "=Sales", resolved: "=A2:C4" });
    assert.deepEqual(importedFormula("Sales!A1+1", NO_NAMES, reading(1, 4)), { formula: "=Sales!A1+1" });
  });

  it("reads a defined name outside the brackets only: a column spelled like a name is the column", () => {
    assert.deepEqual(importedFormula("SUM(Sales[Amount])", new Set(["AMOUNT"]), reading(1, 4)), { formula: "=SUM(Sales[Amount])", resolved: "=SUM(B2:B4)" });
    assert.deepEqual(importedFormula("Amount*SUM(Sales[Amount])", new Set(["AMOUNT"]), reading(1, 4)), { blocker: "name", names: ["Amount"] });
  });

  it("saved without the dynamic-array flag, takes Excel 365's `@` on its A1 form, or keeps its references when it needs none", () => {
    assert.deepEqual(legacy("Sales[Amount]", 2, 4), { v: "=@B2:B4" });
    assert.deepEqual(legacy("Sales", 2, 4), { v: "=@A2:C4" });
    assert.deepEqual(legacy("ROWS(Sales)", 2, 4), { v: "=ROWS(Sales)" });
    assert.deepEqual(legacy("SUM(Sales[Amount])*Sales[[#This Row],[Amount]]", 2, 4), { v: "=SUM(Sales[Amount])*Sales[[#This Row],[Amount]]" });
  });
});

// openpyxl_tables.xlsx's formulas recalculated by LibreOffice (headless, recalculating on load), read with openpyxl.
const LIBREOFFICE_ANSWERS: Readonly<Record<string, number | string>> = {
  "Data!D2": 20,
  "Data!D3": 90,
  "Data!D4": 20,
  "Data!F3": 30,
  "Data!F4": 54,
  "Data!B5": 45,
  "Data!D5": 130,
  "Report!D1": 45,
  "Report!D2": 7,
  "Report!D3": "#VALUE!",
  "Report!D4": 315,
};

describe("a file openpyxl writes, opened", () => {
  it("reads both tables and keeps every formula, each answering what LibreOffice recalculates", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/xlsx/openpyxl_tables.xlsx", import.meta.url)));
    const opened = await openedWorkbook({ file: "artifacts/uploads/o.xlsx" }, bytesFiles({ "uploads/o.xlsx": bytes }));
    assert.deepEqual(
      opened.sheets.map((sheet) => sheet.tables),
      [[{ name: "Sales", range: "A1:D5", totalsRow: true }], [{ name: "Items", range: "A1:B3" }]],
    );
    assert.match(opened.note, /Excel tables read as the sheets' tables: "Sales", "Items"\./);
    const engineSheets = engineSheetsOf(opened.sheets);
    const values = new Map(engineSheets.map((sheet) => [sheet.name, calculateSheet(sheet, engineSheets, { skipFormatting: true }).data]));
    const answers = Object.keys(LIBREOFFICE_ANSWERS).map((address) => {
      const [sheet = "", cell = ""] = address.split("!");
      const at = parseSingleCellRef(cell);
      const value = at === null ? undefined : values.get(sheet)?.[at.row]?.[at.col];
      return [address, typeof value === "object" && value !== null && "code" in value ? value.code : value];
    });
    assert.deepEqual(Object.fromEntries(answers), LIBREOFFICE_ANSWERS);
  });
});
