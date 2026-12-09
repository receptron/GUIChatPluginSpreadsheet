import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { autoFilterOf, filterBesideTables, sheetsAsWritten, withAutoFilter, withFilterColumnsXml } from "../../src/vue/xlsxAutoFilter.js";
import { csvFileOf } from "../../src/vue/csvDownload.js";
import type { SheetData } from "../../src/engine/types.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.ts";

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
    assert.deepEqual(autoFilterOf(texts, [{ col: 0, shown: ["West"] }], []), { ref: "A1:C4", filters: [{ col: 0, shown: ["West"] }], hiddenRows: [2] });
    assert.equal(autoFilterOf(texts, [], []), null);
    assert.equal(autoFilterOf(texts, [{ col: 5, shown: [] }], [])?.ref, "A1:F4");
    assert.equal(autoFilterOf([], [{ col: 0, shown: [] }], [])?.ref, "A1");
  });
});

describe("withAutoFilter", () => {
  it("marks the filter's rows hidden and leaves the layout's holes as holes", () => {
    const layoutRows: XLSX.RowInfo[] = [];
    layoutRows[1] = { hpt: 30 };
    layoutRows[1_048_575] = { hidden: true };
    const written = withAutoFilter({ "!ref": "A1:A4", "!rows": layoutRows }, { ref: "A1:A4", filters: [], hiddenRows: [1, 3] });
    const rows = written["!rows"] ?? [];
    assert.deepEqual(Object.keys(rows), ["1", "3", "1048575"]);
    assert.deepEqual([rows[1], rows[3], rows[1_048_575]], [{ hpt: 30, hidden: true }, { hidden: true }, { hidden: true }]);
    assert.deepEqual(written["!autofilter"], { ref: "A1:A4" });
  });

  it("writes no range for hidden rows alone, and no rows where there were none", () => {
    const written = withAutoFilter({ "!ref": "A1:A2" }, { ref: null, filters: [], hiddenRows: [] });
    assert.deepEqual([written["!autofilter"], written["!rows"]], [undefined, []]);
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

describe("withFilterColumnsXml with a condition", () => {
  it("writes it as Excel's custom filter, operators by Excel's names, and=\"1\" only for and, the kept texts left out", () => {
    const xml = withFilterColumnsXml('<autoFilter ref="A1:C4"/>', [
      { col: 1, shown: [""], condition: { first: { operator: ">=", value: "20" }, second: { join: "and", test: { operator: "<>", value: 'a"&*' } } } },
      { col: 2, shown: [], condition: { first: { operator: "<", value: "x" }, second: { join: "or", test: { operator: "<=", value: "\t" } } } },
      { col: 0, shown: [], condition: { first: { operator: "=", value: "a*" }, second: null } },
    ]);
    assert.equal(
      xml,
      '<autoFilter ref="A1:C4">' +
        '<filterColumn colId="0"><customFilters><customFilter operator="equal" val="a*"/></customFilters></filterColumn>' +
        '<filterColumn colId="1"><customFilters and="1"><customFilter operator="greaterThanOrEqual" val="20"/><customFilter operator="notEqual" val="a&quot;&amp;*"/></customFilters></filterColumn>' +
        '<filterColumn colId="2"><customFilters><customFilter operator="lessThan" val="x"/><customFilter operator="lessThanOrEqual" val="&#9;"/></customFilters></filterColumn>' +
        "</autoFilter>",
    );
  });
});

describe("xlsxBytes with an active filter", () => {
  it("writes a condition as Excel's custom filter, hiding the rows that do not meet it", () => {
    const condition = { first: { operator: ">" as const, value: "6" }, second: { join: "and" as const, test: { operator: "<>" as const, value: "20" } } };
    const bytes = xlsxBytes([SALES], { ...OPTIONS, filters: [[{ col: 1, shown: [], condition }]] });
    const xml = sheetXml(bytes, 0);
    assert.match(
      xml,
      /<filterColumn colId="1"><customFilters and="1"><customFilter operator="greaterThan" val="6"\/><customFilter operator="notEqual" val="20"\/><\/customFilters><\/filterColumn>/,
    );
    assert.deepEqual(
      [...xml.matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [3, 4],
    );
  });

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

  it("writes a filter kept month-first as a day-first download shows its dates, hiding the same rows", () => {
    const dated: SpreadsheetSheet = {
      name: "Dated",
      data: [[{ v: "Date" }], [{ v: "=DATE(2025,3,4)" }], [{ v: "=DATE(2025,12,1)" }], [{ v: "=DATE(2025,3,4)" }]],
    };
    const kept = { filters: [[{ col: 0, shown: ["03/04/2025"] }]] };
    const hiddenRows = (bytes: Uint8Array): number[] => [...sheetXml(bytes, 0).matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1]));
    const dayFirst = xlsxBytes([dated], { ...OPTIONS, preferDDMMYYYY: true, ...kept });
    assert.match(sheetXml(dayFirst, 0), /<filter val="04\/03\/2025"\/>/);
    assert.deepEqual(hiddenRows(dayFirst), [3]);
    const monthFirst = xlsxBytes([dated], { ...OPTIONS, ...kept });
    assert.match(sheetXml(monthFirst, 0), /<filter val="03\/04\/2025"\/>/);
    assert.deepEqual(hiddenRows(monthFirst), [3]);
  });

  it("writes a lone surrogate in a filter as the cell is written, U+FFFD, so the part stays valid XML and still matches", () => {
    const bytes = xlsxBytes([{ name: "S", data: [[{ v: "H" }], [{ v: "a\uD800b" }], [{ v: "c" }]] }], {
      ...OPTIONS,
      filters: [[{ col: 0, shown: ["a\uD800b"] }]],
    });
    const xml = sheetXml(bytes, 0);
    assert.match(xml, /<filter val="a\uFFFDb"\/>/);
    assert.match(xml, /<c r="A2"[^>]*><v>a\uFFFDb<\/v><\/c>/);
    assert.doesNotMatch(xml, /[\uD800-\uDFFF]/);
    assert.deepEqual(
      [...xml.matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [3],
    );
  });

  it("writes a tab, line feed and carriage return in a filter as character references, which an attribute keeps", () => {
    const shown = "a\tb\nc\rd";
    const bytes = xlsxBytes([{ name: "S", data: [[{ v: "H" }], [{ v: shown }], [{ v: "x" }]] }], { ...OPTIONS, filters: [[{ col: 0, shown: [shown] }]] });
    const xml = sheetXml(bytes, 0);
    assert.match(xml, /<filter val="a&#9;b&#10;c&#13;d"\/>/);
    assert.doesNotMatch(xml, /<filter val="[^"]*[\t\n\r]/);
  });

  it("writes a filter of a workbook with its own date order in that order, whichever order the viewer reads", () => {
    const dated: SpreadsheetSheet = {
      name: "Dated",
      data: [[{ v: "Date" }], [{ v: "=DATE(2025,3,4)" }], [{ v: "=DATE(2025,12,1)" }], [{ v: "=DATE(2025,3,4)" }]],
      settings: { dateOrder: "DMY" },
    };
    const kept = { filters: [[{ col: 0, shown: ["04/03/2025"] }]] };
    const hiddenRows = (bytes: Uint8Array): number[] => [...sheetXml(bytes, 0).matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1]));
    [false, true].forEach((preferDDMMYYYY) => {
      const bytes = xlsxBytes([dated], { ...OPTIONS, preferDDMMYYYY, ...kept });
      assert.match(sheetXml(bytes, 0), /<filter val="04\/03\/2025"\/>/, `viewer day-first ${preferDDMMYYYY}`);
      assert.deepEqual(hiddenRows(bytes), [3], `viewer day-first ${preferDDMMYYYY}`);
    });
  });

  it("writes a protected sheet's protection before its autoFilter, as the sheet part's schema orders them", () => {
    const xml = sheetXml(xlsxBytes([{ ...SALES, protection: true }], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }]] }), 0);
    const protection = xml.indexOf("<sheetProtection");
    assert.ok(protection > 0, "protection written");
    assert.ok(xml.indexOf("<autoFilter") > protection, "autoFilter after protection");
    assert.match(xml, /<filterColumn colId="0"><filters><filter val="West"\/><\/filters><\/filterColumn>/);
  });

  it("writes a filter beside the sheet's layout: rows the layout hides and rows the filter hides are both hidden, the pane frozen", () => {
    const laidOut: SpreadsheetSheet = { ...SALES, rows: [{ row: "3", hidden: true }], columns: [{ column: "A", width: 120 }], freeze: { rows: 1, columns: 0 } };
    const bytes = xlsxBytes([laidOut], { ...OPTIONS, filters: [[{ col: 0, shown: ["West", ""] }]] });
    const xml = sheetXml(bytes, 0);
    assert.deepEqual(
      [...xml.matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [3],
    );
    assert.match(xml, /<pane [^>]*ySplit="1"/);
    assert.ok(xml.indexOf("<pane") < xml.indexOf("<sheetData"), "pane in sheetViews before the data");
    assert.match(xml, /<autoFilter ref="A1:B5"><filterColumn colId="0"><filters blank="1"><filter val="West"\/><\/filters><\/filterColumn><\/autoFilter>/);
    assert.match(xml, /<col [^>]*min="1" max="1"[^>]*customWidth="1"/);
    const filteredToo = xlsxBytes([laidOut], { ...OPTIONS, filters: [[{ col: 0, shown: ["East"] }]] });
    assert.deepEqual(
      [...sheetXml(filteredToo, 0).matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [2, 3, 4, 5],
    );
  });

  it("keeps a sheet's notes beside its filter", () => {
    const noted: SpreadsheetSheet = { ...SALES, notes: [{ cell: "A2", text: "Biggest region" }] };
    const read = XLSX.read(xlsxBytes([noted], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }]] }), { type: "array" });
    const sheet = read.Sheets["Sales"];
    assert.deepEqual(sheet?.["!autofilter"], { ref: "A1:B5" });
    assert.equal(sheet?.["A2"]?.c?.[0]?.t, "Biggest region");
  });

  it("writes a filter before the sheet's data validation, as the sheet part's schema orders them", () => {
    const validated: SpreadsheetSheet = { ...SALES, validations: [{ range: "B2:B4", type: "wholeNumber", operator: ">=", value: 0 }] };
    const xml = sheetXml(xlsxBytes([validated], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }]] }), 0);
    const validation = xml.indexOf("<dataValidations");
    assert.ok(validation > 0, "validation written");
    assert.ok(xml.indexOf("</autoFilter>") > 0 && xml.indexOf("</autoFilter>") < validation, "autoFilter before dataValidations");
  });

  it("writes the filter's database name beside the workbook's own defined names", () => {
    const named: SpreadsheetSheet = { ...SALES, names: [{ name: "Amounts", refersTo: "=Sales!$B$2:$B$4" }] };
    const read = XLSX.read(xlsxBytes([named], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }]] }), { type: "array" });
    const names = read.Workbook?.Names ?? [];
    assert.match(names.find((name) => name.Name === "Amounts")?.Ref ?? "", /Sales!\$B\$2:\$B\$4/);
    assert.match(names.find((name) => name.Name === "_xlnm._FilterDatabase")?.Ref ?? "", /Sales!\$A\$1:\$B\$5/);
    assert.equal(names.filter((name) => name.Name === "_xlnm._FilterDatabase").length, 1);
    assert.deepEqual(read.Sheets["Sales"]?.["!autofilter"], { ref: "A1:B5" });
  });

  it("writes no sheet AutoFilter where it meets a written table, which has its own, but still saves the rows it hides", () => {
    const tabled: SpreadsheetSheet = { ...SALES, tables: [{ name: "Sales", range: "A1:B4" }] };
    const bytes = xlsxBytes([tabled], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }]] });
    const xml = sheetXml(bytes, 0);
    assert.doesNotMatch(xml, /<autoFilter/);
    assert.match(xml, /<tableParts count="1">/);
    assert.deepEqual(
      [...xml.matchAll(/<row r="(\d+)"[^>]*hidden="1"/g)].map((match) => Number(match[1])),
      [3, 5],
    );
    const read = XLSX.read(bytes, { type: "array" });
    assert.equal(
      read.Workbook?.Names?.find((name) => name.Name === "_xlnm._FilterDatabase"),
      undefined,
    );
  });

  it("keeps the sheet AutoFilter when the written table is on another sheet", () => {
    const keys: SpreadsheetSheet = { name: "Keys", data: [[{ v: "Key" }], [{ v: "a" }]], tables: [{ name: "Keys", range: "A1:A2" }] };
    const bytes = xlsxBytes([SALES, keys], { ...OPTIONS, filters: [[{ col: 0, shown: ["West"] }], []] });
    assert.match(sheetXml(bytes, 0), /<autoFilter ref="A1:B5"><filterColumn colId="0">/);
    assert.match(sheetXml(bytes, 1), /<tableParts count="1">/);
  });
});

describe("filterBesideTables", () => {
  const filter = { ref: "A1:C5", filters: [{ col: 0, shown: ["West"] }], hiddenRows: [2] };
  const area = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

  it("keeps the filter when no area meets its range, and drops its range and columns when one does", () => {
    assert.equal(filterBesideTables(filter, []), filter);
    assert.equal(filterBesideTables(filter, [area(5, 0, 6, 1), area(0, 3, 2, 4)]), filter);
    assert.deepEqual(filterBesideTables(filter, [area(4, 2, 9, 9)]), { ref: null, filters: [], hiddenRows: [2] });
    assert.deepEqual(filterBesideTables(filter, [area(0, 0, 0, 0)]), { ref: null, filters: [], hiddenRows: [2] });
    assert.equal(filterBesideTables(null, [area(0, 0, 9, 9)]), null);
  });

  it("drops the range exactly when a generated area shares a cell with it", () => {
    const random = seededRandom(1311);
    Array.from({ length: 500 }, () => {
      const [top, left] = [Math.floor(random() * 8), Math.floor(random() * 6)];
      const box = area(top, left, top + Math.floor(random() * 3), left + Math.floor(random() * 3));
      const shares = box.top <= 4 && box.left <= 2;
      assert.equal(filterBesideTables(filter, [box])?.ref === null, shares, JSON.stringify(box));
    });
  });
});

describe("sheetsAsWritten", () => {
  const sheets: SheetData[] = [
    { name: "A", data: [] },
    { name: "B", data: [], hiddenRows: [{ first: 0, last: 0 }] },
    { name: "C", data: [] },
  ];

  it("filters the rows under a written AutoFilter, hides them by hand where the file keeps none, and leaves the rest as they were", () => {
    const written = sheetsAsWritten(sheets, [{ ref: "A1:B9", filters: [], hiddenRows: [3, 1, 2] }, { ref: null, filters: [], hiddenRows: [4] }, null]);
    assert.deepEqual(written[0], { name: "A", data: [], filteredRows: [{ first: 1, last: 3 }] });
    assert.deepEqual(written[1], {
      name: "B",
      data: [],
      hiddenRows: [
        { first: 0, last: 0 },
        { first: 4, last: 4 },
      ],
    });
    assert.equal(written[2], sheets[2]);
    assert.equal(sheetsAsWritten(sheets, [{ ref: "A1", filters: [], hiddenRows: [] }])[0], sheets[0]);
  });

  it("counts a row hidden by hand inside the AutoFilter's range as filtered, not one in its header or below it", () => {
    const hiddenRows = [
      { first: 0, last: 0 },
      { first: 5, last: 5 },
      { first: 8, last: 9 },
    ];
    const handHidden: SheetData = { name: "A", data: [], hiddenRows };
    const [under] = sheetsAsWritten([handHidden], [{ ref: "A1:B9", filters: [], hiddenRows: [2] }]);
    assert.deepEqual(under?.filteredRows, [
      { first: 2, last: 2 },
      { first: 5, last: 5 },
      { first: 8, last: 8 },
    ]);
    assert.deepEqual(under?.hiddenRows, hiddenRows);
    assert.deepEqual(sheetsAsWritten([handHidden], [{ ref: "A1:B9", filters: [], hiddenRows: [] }])[0]?.filteredRows, [
      { first: 5, last: 5 },
      { first: 8, last: 8 },
    ]);
    assert.equal(sheetsAsWritten([handHidden], [{ ref: null, filters: [], hiddenRows: [] }])[0], handHidden);
  });
});

describe("the answers a filtered download writes", () => {
  const totals: SpreadsheetSheet = { ...SALES, data: [...SALES.data, [null, { v: "=SUBTOTAL(9,B2:B4)" }], [null, { v: "=SUBTOTAL(109,B2:B4)" }]] };
  const west = { ...OPTIONS, filters: [[{ col: 0, shown: ["West", ""] }]] };

  it("leaves the filtered rows out of SUBTOTAL 9 and 109, as Excel calculates the file", () => {
    const read = XLSX.read(xlsxBytes([totals], west), { type: "array" }).Sheets["Sales"];
    assert.deepEqual([read?.["B5"]?.v, read?.["B6"]?.v, read?.["B7"]?.v], [1025, 1005, 1005]);
  });

  it("counts them in SUBTOTAL 9 beside a table, where the file keeps them as rows hidden by hand", () => {
    const tabled: SpreadsheetSheet = { ...totals, tables: [{ name: "Sales", range: "A1:B4" }] };
    const read = XLSX.read(xlsxBytes([tabled], west), { type: "array" }).Sheets["Sales"];
    assert.deepEqual([read?.["B6"]?.v, read?.["B7"]?.v], [1025, 1005]);
  });

  it("leaves them out of the CSV of the sheet, and counts every row without a filter", () => {
    const csv = (options: Omit<Parameters<typeof csvFileOf>[3], "withFormulas">): string =>
      csvFileOf([totals], 0, "T", { ...options, withFormulas: false })?.text ?? "";
    assert.match(csv(west), /\r\n,1005\r\n,1005/);
    assert.match(csv(OPTIONS), /\r\n,1025\r\n,1025/);
  });
});
