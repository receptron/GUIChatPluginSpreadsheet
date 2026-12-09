// Data tables in the Excel download and back (#1091): Excel's data-table formula on the first result cell,
// with Excel's attributes, and an opened file's formula read back as the sheet's `dataTables`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { dataTableFormulaXml, withDataTablesXml } from "../../src/vue/xlsxDataTables.js";
import { readDataTables, type DataTable } from "../../src/engine/dataTables.js";
import { dataTablesInSheetXml, withImportedDataTables, worksheetParts } from "../../src/core/xlsxDataTableImport.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { bytesFiles, filesContext } from "../core/xlsxBooks.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const tableOf = (raw: Record<string, string>): DataTable => {
  const table = readDataTables([raw]).tables[0];
  if (table === undefined) throw new Error("no table read");
  return table;
};

describe("dataTableFormulaXml", () => {
  it("writes each orientation as Excel saves it", () => {
    assert.equal(dataTableFormulaXml(tableOf({ range: "C2:D5", columnInput: "B3" })), '<f t="dataTable" ref="D3:D5" dt2D="0" dtr="0" r1="B3"/>');
    assert.equal(dataTableFormulaXml(tableOf({ range: "C2:F3", rowInput: "B3" })), '<f t="dataTable" ref="D3:F3" dt2D="0" dtr="1" r1="B3"/>');
    assert.equal(
      dataTableFormulaXml(tableOf({ range: "C2:E5", rowInput: "B4", columnInput: "B3" })),
      '<f t="dataTable" ref="D3:E5" dt2D="1" dtr="1" r1="B4" r2="B3"/>',
    );
  });

  it("goes into the first result cell, written or self-closing, and leaves markup without that cell as it is", () => {
    const table = tableOf({ range: "C2:D5", columnInput: "B3" });
    const formula = dataTableFormulaXml(table);
    assert.equal(withDataTablesXml('<c r="D3" s="1"><v>5</v></c>', [table]), `<c r="D3" s="1">${formula}<v>5</v></c>`);
    assert.equal(withDataTablesXml('<c r="D3" s="1"/>', [table]), `<c r="D3" s="1">${formula}</c>`);
    assert.equal(withDataTablesXml('<c r="D30"><v>5</v></c>', [table]), '<c r="D30"><v>5</v></c>');
  });
});

describe("reading a file's data tables", () => {
  it("finds each worksheet's part through the workbook's relationships, in any order, its name's references read", () => {
    const workbook =
      '<workbook><sheets><sheet name="A &amp; B" sheetId="1" r:id="rId2"/><sheet name="C" sheetId="2" r:id="rId1"/><sheet name="D&#x26;E&#38;&#X3C;" r:id="rId3"/></sheets></workbook>';
    const rels =
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>';
    assert.deepEqual(
      [...worksheetParts(workbook, rels)],
      [
        ["A & B", "xl/worksheets/sheet2.xml"],
        ["C", "xl/worksheets/sheet1.xml"],
        ["D&E&<", "xl/worksheets/sheet3.xml"],
      ],
    );
  });

  it('reads a sheet name holding >, and resolves a target\'s "..", "." and escapes against xl/', () => {
    const workbook = '<workbook><sheets><sheet name="A>B" r:id="rId1"/><sheet name="C" r:id="rId2"/></sheets></workbook>';
    const rels =
      '<Relationships><!-- <Relationship Id="rId2" Target="x.xml"/> --><Relationship Id="rId1" Target="../xl/worksheets/./sheet%201.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>';
    assert.deepEqual(
      [...worksheetParts(workbook, rels)],
      [
        ["A>B", "xl/worksheets/sheet 1.xml"],
        ["C", "xl/worksheets/sheet2.xml"],
      ],
    );
  });

  it("reads each orientation and a single result cell, and skips a formula it cannot read", () => {
    const xml = [
      '<c r="D3"><f t="dataTable" ref="D3:D5" dt2D="0" dtr="0" r1="B3"/><v>1</v></c>',
      '<c r="D9"><f t="dataTable" ref="D9:F9" dtr="1" r1="B3"/></c>',
      '<c r="D12"><f t="dataTable" ref="D12:E14" dt2D="1" dtr="1" r1="B4" r2="B3"/></c>',
      '<c r="A1"><f t="dataTable" ref="A1:B2" r1="C3"/></c>',
      '<c r="D20"><f t="dataTable" ref="D20:E21" dt2D="true" r1="B4"/></c>',
      '<c r="E1"><f>SUM(A1:A3)</f></c>',
      '<c r="H2"><f t="dataTable" ref="H2" dt2D="0" dtr="0" r1="J1"/></c>',
    ].join("");
    assert.deepEqual(dataTablesInSheetXml(xml), [
      { range: "C2:D5", columnInput: "B3" },
      { range: "C8:F9", rowInput: "B3" },
      { range: "C11:E14", rowInput: "B4", columnInput: "B3" },
      { range: "G1:H2", columnInput: "J1" },
    ]);
  });

  it("blanks the result cells, keeping their format, and adds the tables only to the sheets that have them", () => {
    const parts: Record<string, string> = {
      "xl/workbook.xml": '<workbook><sheets><sheet name="S" r:id="rId1"/><sheet name="T" r:id="rId2"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": '<c r="B2"><f t="dataTable" ref="B2:B3" r1="C1"/></c>',
    };
    const sheets: SpreadsheetSheet[] = [
      {
        name: "S",
        data: [
          [null, 1],
          [5, { v: 7, f: "0.0" }],
          [6, 8],
        ],
      },
      { name: "T", data: [[1]] },
    ];
    const read = withImportedDataTables(sheets, (part) => parts[part] ?? "");
    assert.deepEqual(read[0], {
      name: "S",
      data: [
        [null, 1],
        [5, { v: "", f: "0.0" }],
        [6, null],
      ],
      dataTables: [{ range: "A1:B3", columnInput: "C1" }],
    });
    assert.equal(read[1], sheets[1]);
  });
});

const PMT_SHEETS: SpreadsheetSheet[] = [
  {
    name: "Loan",
    data: [[], [null, null, { v: "=PMT(B3/12,B4,-B5)" }, 180, 360], [null, 0.05, 0.04], [null, 360, 0.05], [null, 225000, 0.06]],
    dataTables: [{ range: "C2:E5", rowInput: "B4", columnInput: "B3" }],
  },
  { name: "One", data: [[null, { v: "=A5*2" }, { v: "=A5+1" }], [1], [2], [3], [0]], dataTables: [{ range: "A1:C4", columnInput: "A5" }] },
  { name: "Blank", data: [[null, { v: '=""' }], [1]], dataTables: [{ range: "A1:B2", columnInput: "C1" }] },
];

describe("a data table downloaded and opened again", () => {
  it("is the same table, drawing the same values, a blank first result included", async () => {
    const bytes = xlsxBytes(PMT_SHEETS, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false });
    const files = bytesFiles({ "book.xlsx": bytes });
    await executeSpreadsheet(filesContext(files), { title: "t", xlsx: { file: "artifacts/book.xlsx" } });
    const saved = [...files.store].find(([path]) => path.endsWith(".json"))?.[1];
    const opened: unknown = JSON.parse(new TextDecoder().decode(saved));
    assert.ok(Array.isArray(opened));
    const sheets: SpreadsheetSheet[] = opened;
    assert.deepEqual(
      sheets.map((sheet) => sheet.dataTables),
      PMT_SHEETS.map((sheet) => sheet.dataTables),
    );
    const before = calculatedWorkbook(PMT_SHEETS, NO_CUSTOM_FUNCTIONS).calculated;
    const after = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated;
    assert.deepEqual(
      after[0]?.slice(2).map((row) => row.slice(3, 5)),
      before[0]?.slice(2).map((row) => row.slice(3, 5)),
    );
    assert.deepEqual(
      after[1]?.slice(1, 4).map((row) => row.slice(1, 3)),
      [
        [2, 2],
        [4, 3],
        [6, 4],
      ],
    );
    assert.equal(after[2]?.[1]?.[1], "");
  });
});
