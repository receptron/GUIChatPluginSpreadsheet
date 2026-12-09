// Opening an .xlsx reads a sheet's AutoFilter back as its active filter view (#1321), end to end: workbooks Excel saved
// (fixtures/xlsx-filters from Formulon and fixtures/xlsx from IronCalc; see their NOTICE files), and this plugin's own
// Excel download.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { filteredEngineSheetsOf, openingFilters } from "../../src/core/filteredEngineSheets.js";
import { readSheetViews } from "../../src/core/filterViews.js";
import { AUTO_FILTER_VIEW, withImportedAutoFilters } from "../../src/core/xlsxAutoFilterImport.js";
import { xlsxAutoFilterNote } from "../../src/core/xlsxAutoFilterNote.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, readBook } from "./xlsxBooks.js";
import { handHidden, openingHidden, rowsOf } from "./openingRows.js";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const FIXTURES = new URL("./fixtures/xlsx-filters/", import.meta.url);
const IRONCALC = new URL("./fixtures/xlsx/", import.meta.url);
const fixture = (name: string, folder: URL = FIXTURES): Uint8Array => new Uint8Array(readFileSync(new URL(name, folder)));

const opened = async (bytes: Uint8Array): Promise<{ sheets: SpreadsheetSheet[]; note: string }> =>
  openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }));

/** The rows each sheet hides when the file is read without its AutoFilter: every hidden row, hidden by hand. */
const hiddenWithoutFilters = (bytes: Uint8Array): number[][] => workbookImport(readBook(bytes)).sheets.map(handHidden);

const VALUE_LIST_SHEETS = [
  "val_multi_a_c",
  "val_blank_eq",
  "val_case_apple",
  "val_num_text5",
  "val_num_in_num_col_eq5",
  "val_numtext_in_num_col",
  "cus_tilde_star",
  "cus_eq_empty_str",
  "val_dates_list",
];

describe("an Excel-saved workbook with one AutoFilter of each kind", () => {
  it("opens every sheet showing the rows Excel shows, value lists as the active view, every other kind named", async () => {
    const bytes = fixture("auto_filter_kinds.xlsx");
    const { sheets, note } = await opened(bytes);
    const before = hiddenWithoutFilters(bytes);
    sheets.forEach((sheet, index) => assert.deepEqual(openingHidden(sheets, index), before[index], sheet.name));
    const withView = sheets.filter((sheet) => readSheetViews(sheet).active !== null).map((sheet) => sheet.name);
    assert.deepEqual(withView, VALUE_LIST_SHEETS);
    sheets
      .filter((sheet) => withView.includes(sheet.name))
      .forEach((sheet) => {
        assert.equal(sheet.activeFilterView, AUTO_FILTER_VIEW);
        assert.equal(sheet.rows, undefined, `${sheet.name} keeps no row hidden by hand`);
      });
    assert.match(note, /The AutoFilter of "val_multi_a_c", "val_blank_eq", .* opens as the sheet's active filter view "AutoFilter"\./);
    assert.match(
      note,
      /AutoFilters not read, their rows kept hidden as the file has them: "val_nonblank" \(custom, top 10, colour, icon, dynamic or date filters\)/,
    );
  });

  it("reads Excel's value lists as Excel matches them: ignoring case, a blank as the empty text", async () => {
    const { sheets } = await opened(fixture("auto_filter_kinds.xlsx"));
    const filtersOf = (name: string): unknown => sheets.find((sheet) => sheet.name === name)?.filterViews;
    assert.deepEqual(filtersOf("val_case_apple"), [{ name: "AutoFilter", filters: [{ column: "A", values: ["Apple", "apple", "APPLE"] }] }]);
    assert.deepEqual(filtersOf("val_multi_a_c"), [{ name: "AutoFilter", filters: [{ column: "A", values: ["a", "ab"] }] }]);
    assert.deepEqual(filtersOf("val_blank_eq"), [{ name: "AutoFilter", filters: [{ column: "A", values: [""] }] }]);
  });

  it("leaves the rows a filter hides out of SUBTOTAL's rows as filtered, not hidden by hand", async () => {
    const { sheets } = await opened(fixture("auto_filter_kinds.xlsx"));
    const index = sheets.findIndex((sheet) => sheet.name === "val_multi_a_c");
    const engineSheet = filteredEngineSheetsOf(sheets, NO_CUSTOM_FUNCTIONS)[index];
    assert.deepEqual(rowsOf(engineSheet?.filteredRows ?? []), [2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    assert.equal(engineSheet?.hiddenRows, undefined);
  });
});

describe("IronCalc's tables.xlsx", () => {
  // The view keeps "" too: the rows below the table show with column A blank, and a view filters every row.
  it("opens Table16's value list as its sheet's view, names Table4's custom filter, and shows the rows Excel shows", async () => {
    const bytes = fixture("tables.xlsx", IRONCALC);
    const { sheets, note } = await opened(bytes);
    assert.match(
      note,
      / The filter of each Excel table here opens as its sheet's active filter view, named after the table: "Table16" on "Functions Filters"\./,
    );
    assert.match(
      note,
      / Filters of Excel tables not read, their rows kept hidden as the file has them: "Table4" \(custom, top 10, colour, icon, dynamic or date filters\)\./,
    );
    assert.doesNotMatch(note, /AutoFilter/);
    const before = hiddenWithoutFilters(bytes);
    sheets.forEach((sheet, index) => assert.deepEqual(openingHidden(sheets, index), before[index], sheet.name));
    const withView = sheets.filter((sheet) => sheet.activeFilterView !== undefined);
    assert.deepEqual(
      withView.map(({ name, activeFilterView, filterViews }) => ({ name, activeFilterView, filterViews })),
      [
        {
          name: "Functions Filters",
          activeFilterView: "Table16",
          filterViews: [{ name: "Table16", filters: [{ column: "A", values: ["Germany", "Spain", ""] }] }],
        },
      ],
    );
    assert.equal(withView[0]?.rows, undefined);
  });
});

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const SALES: SpreadsheetSheet = {
  name: "Sales",
  data: [
    [{ v: "Region" }, { v: "Amount" }, { v: "When" }],
    [{ v: "West" }, { v: 1000, f: "#,##0" }, { v: 45672, f: "mm/dd/yyyy" }],
    [{ v: "East" }, { v: 20 }, { v: 45700, f: "mm/dd/yyyy" }],
    [{ v: "West" }, { v: 5 }, { v: 45672, f: "mm/dd/yyyy" }],
    [{ v: "North" }, { v: 7 }, { v: 45701, f: "mm/dd/yyyy" }],
  ],
  filterViews: [
    {
      name: "Mine",
      filters: [
        { column: "A", values: ["West", "North"] },
        { column: "C", values: ["01/15/2025"] },
      ],
    },
  ],
  activeFilterView: "Mine",
};

/** `sheets` written by the Excel download with the filters they open with. */
const downloaded = (sheets: SpreadsheetSheet[], preferDDMMYYYY = false): Uint8Array =>
  xlsxBytes(sheets, { ...OPTIONS, preferDDMMYYYY, filters: openingFilters(sheets) });

describe("the Excel download opened again", () => {
  it("comes back with the same active view and no row hidden by hand, in either date order", async () => {
    await Promise.all(
      [false, true].map(async (dayFirst) => {
        const { sheets, note } = await opened(downloaded([SALES, { name: "Other", data: [[{ v: 1 }]] }], dayFirst));
        const [sales, other] = sheets;
        assert.deepEqual(sales?.filterViews, [
          {
            name: "AutoFilter",
            filters: [
              { column: "A", values: ["West", "North"] },
              { column: "C", values: ["01/15/2025"] },
            ],
          },
        ]);
        assert.equal(sales?.activeFilterView, "AutoFilter");
        assert.equal(sales?.rows, undefined);
        assert.equal(other?.filterViews, undefined);
        assert.match(note, / The AutoFilter of "Sales" opens as the sheet's active filter view "AutoFilter"\./);
      }),
    );
  });

  it("comes back with a filter keeping no value", async () => {
    const sheet: SpreadsheetSheet = { ...SALES, filterViews: [{ name: "None", filters: [{ column: "A", values: [] }] }], activeFilterView: "None" };
    const { sheets } = await opened(downloaded([sheet]));
    assert.deepEqual(sheets[0]?.filterViews, [{ name: "AutoFilter", filters: [{ column: "A", values: [] }] }]);
    assert.equal(sheets[0]?.rows, undefined);
    assert.deepEqual(openingHidden(sheets, 0), [1, 2, 3, 4]);
  });

  it("keeps a row hidden by hand that the filter keeps, and one past the data", async () => {
    const sheet: SpreadsheetSheet = {
      ...SALES,
      rows: [
        { row: "2", hidden: true },
        { row: "9", hidden: true },
      ],
    };
    const { sheets } = await opened(downloaded([sheet]));
    assert.deepEqual(sheets[0]?.rows, [
      { row: "2", hidden: true },
      { row: "9", hidden: true },
    ]);
    assert.deepEqual(openingHidden(sheets, 0), [1, 2, 4, 8]);
  });
});

describe("downloaded and opened again over generated sheets", () => {
  const SEED = 1321;
  const CASES = 40;
  const WORDS = ["a", "b", "c", ""];

  it(`opens showing the rows the file shows, with the view the download wrote (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const cases = Array.from({ length: CASES }, (): SpreadsheetSheet => {
      const width = 1 + Math.floor(random() * 3);
      const body = Array.from({ length: 1 + Math.floor(random() * 8) }, () => Array.from({ length: width }, () => ({ v: pick(random, WORDS) })));
      const filters = Array.from({ length: width }, (_, col) => col)
        .filter(() => random() < 0.6)
        .map((col) => ({ column: String.fromCharCode(65 + col), values: WORDS.filter(() => random() < 0.5) }));
      const hidden = body.map((_, row) => row + 2).filter(() => random() < 0.2);
      const header = Array.from({ length: width }, (_, col) => ({ v: `H${col}` }));
      return {
        name: "S",
        data: [header, ...body],
        ...(filters.length === 0 ? {} : { filterViews: [{ name: "V", filters }], activeFilterView: "V" }),
        ...(hidden.length === 0 ? {} : { rows: hidden.map((row) => ({ row: String(row), hidden: true })) }),
      };
    });
    await Promise.all(
      cases.map(async (original, index) => {
        const bytes = downloaded([original]);
        const { sheets } = await opened(bytes);
        const label = `case ${index}: ${JSON.stringify(original)}`;
        assert.deepEqual(openingHidden(sheets, 0), hiddenWithoutFilters(bytes)[0], label);
        if (original.rows === undefined && original.filterViews !== undefined) assert.deepEqual(openingHidden(sheets, 0), openingHidden([original], 0), label);
      }),
    );
  });
});

describe("a filter range that stops above the sheet's last rows", () => {
  const PARTS: Record<string, string> = {
    "xl/workbook.xml": '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  };
  const partsWith = (ref: string): Record<string, string> => ({
    ...PARTS,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData/><autoFilter ref="${ref}"><filterColumn colId="0"><filters><filter val="a"/></filters></filterColumn></autoFilter></worksheet>`,
  });
  const SHEET: SpreadsheetSheet = { name: "S", data: [[{ v: "H" }], [{ v: "a" }], [{ v: "x" }]], rows: [{ row: "3", hidden: true }] };
  const read = (ref: string) => {
    const parts = partsWith(ref);
    return withImportedAutoFilters([SHEET], (part) => parts[part] ?? "");
  };

  it("is not read when the view would hide a row below it, which Excel's filter leaves hidden by hand", () => {
    const { sheets, report } = read("A1:A2");
    assert.equal(sheets[0], SHEET);
    assert.deepEqual(report.notRead, [{ sheet: "S", problem: "range" }]);
  });

  it("is read when its range covers the rows the view hides", () => {
    const { sheets, report } = read("A1:A3");
    assert.deepEqual(report.read, ["S"]);
    assert.equal(sheets[0]?.rows, undefined);
    assert.equal(sheets[0]?.activeFilterView, AUTO_FILTER_VIEW);
  });
});

describe("xlsxAutoFilterNote", () => {
  it("says nothing when the file holds no filter, and lists the first few of many", () => {
    assert.equal(xlsxAutoFilterNote({ read: [], notRead: [], tablesRead: [], tablesNotRead: [] }), "");
    const many = Array.from({ length: 12 }, (_, index) => `S${index}`);
    const note = xlsxAutoFilterNote({
      read: many,
      notRead: [
        { sheet: "R", problem: "range" },
        { sheet: "V", problem: "view" },
      ],
      tablesRead: [{ table: "T", sheet: "S" }],
      tablesNotRead: [
        { table: "U", problem: "another" },
        { table: "W", problem: "criteria" },
      ],
    });
    assert.match(note, /"S9", and 2 more opens as/);
    assert.match(
      note,
      /"R" \(its range does not start at row 1, the header row of a view, or stops above rows the filter would hide\), "V" \(the sheet cannot open with a filter view\)\./,
    );
    assert.match(note, /named after the table: "T" on "S"\./);
    assert.match(
      note,
      /: "U" \(its sheet holds another filter, and a sheet opens with one filter view\), "W" \(custom, top 10, colour, icon, dynamic or date filters\)\.$/,
    );
  });
});
