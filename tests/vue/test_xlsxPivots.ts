// A pivot in the Excel download: written as the values it draws beside an Excel pivot table over its source
// (xlsxPivotTables.ts), and a GETPIVOTDATA over it as its answer.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { needsPatch, workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const SHEETS: SpreadsheetSheet[] = [
  {
    name: "Data",
    data: [
      ["Region", "Sales"],
      ["East", 10],
      ["West", 20],
      ["East", 5],
    ],
  },
  {
    name: "Report",
    data: [['=GETPIVOTDATA("Sales",B2,"Region","East")']],
    pivots: [{ source: "Data!A1:B4", at: "B2", rows: ["Region"], values: ["Sales"] }],
  },
];

describe("a pivot in the Excel download", () => {
  it("is written as the values it draws, and GETPIVOTDATA as its answer", () => {
    const book = XLSX.read(XLSX.write(workbookForExcel(SHEETS, OPTIONS), { type: "buffer", bookType: "xlsx" }), { cellFormula: true });
    const report = book.Sheets["Report"] ?? {};
    const cell = (address: string) => ({ v: report[address]?.v, f: report[address]?.f });
    assert.deepEqual(cell("A1"), { v: 15, f: undefined });
    assert.deepEqual(cell("B2"), { v: "Region", f: undefined });
    assert.deepEqual(cell("C2"), { v: "Sales", f: undefined });
    assert.deepEqual(cell("B3"), { v: "East", f: undefined });
    assert.deepEqual(cell("C3"), { v: 15, f: undefined });
    assert.deepEqual(cell("C4"), { v: 20, f: undefined });
    assert.deepEqual(cell("C5"), { v: 35, f: undefined });
  });

  it("writes a pivot over a header-only source as its headers and an empty grand total, no error", () => {
    const headerOnly: SpreadsheetSheet[] = [
      { name: "Data", data: [["Region", "Sales"]] },
      {
        name: "Report",
        data: [['=GETPIVOTDATA("Sales",B2,"Region","East")']],
        pivots: [{ source: "Data!A1:B1", at: "B2", rows: ["Region"], values: ["Sales"] }],
      },
    ];
    const book = XLSX.read(XLSX.write(workbookForExcel(headerOnly, OPTIONS), { type: "buffer", bookType: "xlsx" }), { cellFormula: true });
    const sheet = book.Sheets["Report"] ?? {};
    const value = (address: string): unknown => (sheet[address]?.t === "e" ? sheet[address]?.w : sheet[address]?.v);
    assert.deepEqual(["A1", "B2", "C2", "B3", "C3"].map(value), ["#REF!", "Region", "Sales", "合計", undefined]);
  });

  it("takes the Download through the package patch when a sheet has a pivot, and not without one", () => {
    assert.equal(needsPatch(SHEETS, OPTIONS), true);
    assert.equal(needsPatch([{ name: "Data", data: [["Region"]] }], OPTIONS), false);
  });

  it("adds a pivot table part and its cache definition to the package", () => {
    const [data, report] = SHEETS;
    assert.ok(data && report);
    const styled: SpreadsheetSheet[] = [{ name: data.name, data: [[{ v: "Region", s: { bold: true } }, "Sales"], ...data.data.slice(1)] }, report];
    const files = XLSX.read(xlsxBytes(styled, OPTIONS), { type: "array", bookFiles: true });
    const paths = Object.keys(Reflect.get(files, "files") ?? {});
    assert.deepEqual(paths.filter((path) => /pivot/i.test(path)).toSorted(), [
      "xl/pivotCache/pivotCacheDefinition1.xml",
      "xl/pivotTables/_rels/pivotTable1.xml.rels",
      "xl/pivotTables/pivotTable1.xml",
    ]);
  });
});
