import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { autoFilterOf, withFilterColumnsXml } from "../../src/vue/xlsxAutoFilter.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const sheetXml = (bytes: Uint8Array, index: number): string => {
  const found: string[] = [];
  rewrittenPackage(bytes, (read) => {
    found.push(read(`xl/worksheets/sheet${index + 1}.xml`) ?? "");
    return new Map();
  });
  return found[0] ?? "";
};

const SALES: SpreadsheetSheet = {
  name: "Sales",
  data: [
    [{ v: "Region" }, { v: "Amount" }],
    [{ v: "West" }, { v: 1000, f: "#,##0" }],
    [{ v: "East" }, { v: 20 }],
    [{ v: "West" }, { v: 5 }],
    [null, { v: "=SUM(B2:B4)" }],
  ],
};

describe("autoFilterOf", () => {
  it("covers the used range from the header, and lists the rows the filter hides", () => {
    const texts = [["R", "A"], ["West", "1"], ["East"], ["West", "3", "x"]];
    assert.deepEqual(autoFilterOf(texts, [{ col: 0, shown: ["West"] }]), { ref: "A1:C4", filters: [{ col: 0, shown: ["West"] }], hiddenRows: [2] });
    assert.equal(autoFilterOf(texts, []), null);
    assert.equal(autoFilterOf(texts, [{ col: 5, shown: [] }])?.ref, "A1:F4");
    assert.equal(autoFilterOf([], [{ col: 0, shown: [] }])?.ref, "A1");
  });
});

describe("withFilterColumnsXml", () => {
  it('writes each column\'s kept values, a blank as blank="1", escaping what XML cannot hold', () => {
    const xml = withFilterColumnsXml('<sheetData/><autoFilter ref="A1:C4"/><x/>', [
      { col: 2, shown: ["a<b", "", "\u0001"] },
      { col: 0, shown: [] },
    ]);
    assert.equal(
      xml,
      '<sheetData/><autoFilter ref="A1:C4"><filterColumn colId="0"><filters></filters></filterColumn><filterColumn colId="2"><filters blank="1"><filter val="a&lt;b"/><filter val="_x0001_"/></filters></filterColumn></autoFilter><x/>',
    );
    assert.equal(withFilterColumnsXml("<sheetData/>", [{ col: 0, shown: [] }]), "<sheetData/>");
    assert.equal(withFilterColumnsXml('<autoFilter ref="A1"/>', []), '<autoFilter ref="A1"/>');
  });
});

describe("xlsxBytes with an active filter", () => {
  it("writes the autoFilter, its columns and the hidden rows, as Excel saves a filtered sheet, matching shown text", () => {
    const bytes = xlsxBytes([SALES, { name: "Other", data: [[{ v: 1 }]] }], { ...OPTIONS, filters: [[{ col: 1, shown: ["1,000", "5"] }]] });
    const read = XLSX.read(bytes, { type: "array" });
    const sales = read.Sheets["Sales"];
    assert.deepEqual(sales?.["!autofilter"], { ref: "A1:B5" });
    assert.deepEqual(
      [...sheetXml(bytes, 0).matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [3, 5],
    );
    assert.equal(read.Sheets["Other"]?.["!autofilter"], undefined);
    assert.match(
      sheetXml(bytes, 0),
      /<autoFilter ref="A1:B5"><filterColumn colId="1"><filters><filter val="1,000"\/><filter val="5"\/><\/filters><\/filterColumn><\/autoFilter>/,
    );
    assert.equal(read.Sheets["Sales"]?.["B5"]?.v, 1025);
    assert.match(read.Workbook?.Names?.find((name) => name.Name === "_xlnm._FilterDatabase")?.Ref ?? "", /Sales!\$A\$1:\$B\$5/);
  });

  it("writes no autoFilter without one", () => {
    const read = XLSX.read(xlsxBytes([SALES], OPTIONS), { type: "array" });
    assert.equal(read.Sheets["Sales"]?.["!autofilter"], undefined);
  });
});
