// Opening an .xlsx reads a sheet's AutoFilter back as its active filter view (#1321), end to end: workbooks Excel saved
// (fixtures/xlsx-filters from Formulon and fixtures/xlsx from IronCalc; see their NOTICE files), and this plugin's own
// Excel download.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "agentcalc/internal/functions/index";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { filteredEngineSheetsOf, openingFilters } from "../../src/core/filteredEngineSheets.js";
import { readSheetViews } from "../../src/core/filterViews.js";
import { AUTO_FILTER_VIEW, withImportedAutoFilters } from "../../src/core/xlsxAutoFilterImport.js";
import { xlsxAutoFilterNote } from "../../src/core/xlsxAutoFilterNote.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { calculateSheet } from "agentcalc/internal/index";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, readBook } from "./xlsxBooks.js";
import { handHidden, openingHidden, rowsOf } from "./openingRows.js";
import { pick, seededRandom } from "./seededRandom.ts";

const FIXTURES = new URL("./fixtures/xlsx-filters/", import.meta.url);
const IRONCALC = new URL("./fixtures/xlsx/", import.meta.url);
const fixture = (name: string, folder: URL = FIXTURES): Uint8Array => new Uint8Array(readFileSync(new URL(name, folder)));

const opened = async (bytes: Uint8Array): Promise<{ sheets: SpreadsheetSheet[]; note: string }> =>
  openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }));

/** The rows each sheet hides when the file is read without its AutoFilter: every hidden row, hidden by hand. */
const hiddenWithoutFilters = (bytes: Uint8Array): number[][] => workbookImport(readBook(bytes)).sheets.map(handHidden);

const READ_SHEETS = [
  "val_multi_a_c",
  "val_blank_eq",
  "val_nonblank",
  "val_case_apple",
  "val_num_text5",
  "val_num_in_num_col_eq5",
  "val_numtext_in_num_col",
  "cus_wild_a_star",
  "cus_wild_q_b",
  "cus_wild_star_b_star",
  "cus_tilde_star",
  "cus_ne_x",
  "cus_ne_a_star",
  "cus_and_gt2_lt5",
  "cus_or_lt2_gt8",
  "cus_text_gt_b",
  "cus_eq_empty_str",
  "cus_contains_text_on_num_col",
  "cus_between_via_and_dates",
  "val_dates_list",
];

/** The view an opened sheet's AutoFilter becomes, filtering column A by `condition` alone. */
const viewOf = (condition: Record<string, unknown>) => [{ name: "AutoFilter", filters: [{ column: "A", condition }] }];

/** The conditions of the view `sheet` opens with, by column. */
const conditionsOf = (sheet: SpreadsheetSheet | undefined) => readSheetViews(sheet ?? {}).active?.filters.map(({ col, condition }) => ({ col, condition }));

describe("an Excel-saved workbook with one AutoFilter of each kind", () => {
  it("opens every sheet showing the rows Excel shows, value lists and custom filters as the active view, every other kind named", async () => {
    const bytes = fixture("auto_filter_kinds.xlsx");
    const { sheets, note } = await opened(bytes);
    const before = hiddenWithoutFilters(bytes);
    sheets.forEach((sheet, index) => assert.deepEqual(openingHidden(sheets, index), before[index], sheet.name));
    const withView = sheets.filter((sheet) => readSheetViews(sheet).active !== null).map((sheet) => sheet.name);
    assert.deepEqual(withView, READ_SHEETS);
    sheets
      .filter((sheet) => withView.includes(sheet.name))
      .forEach((sheet) => {
        assert.equal(sheet.activeFilterView, AUTO_FILTER_VIEW);
        assert.equal(sheet.rows, undefined, `${sheet.name} keeps no row hidden by hand`);
      });
    assert.match(note, /The AutoFilter of "val_multi_a_c", "val_blank_eq", .* opens as the sheet's active filter view "AutoFilter"\./);
    assert.match(
      note,
      /AutoFilters not read, their rows kept hidden as the file has them: "top_items_3" \(top 10, colour, icon, dynamic, date or unreadable custom filters\)/,
    );
  });

  it("reads Excel's value lists as Excel matches them: ignoring case, a blank as the empty text", async () => {
    const { sheets } = await opened(fixture("auto_filter_kinds.xlsx"));
    const filtersOf = (name: string): unknown => sheets.find((sheet) => sheet.name === name)?.filterViews;
    assert.deepEqual(filtersOf("val_case_apple"), [{ name: "AutoFilter", filters: [{ column: "A", values: ["Apple", "apple", "APPLE"] }] }]);
    assert.deepEqual(filtersOf("val_multi_a_c"), [{ name: "AutoFilter", filters: [{ column: "A", values: ["a", "ab"] }] }]);
    assert.deepEqual(filtersOf("val_blank_eq"), [{ name: "AutoFilter", filters: [{ column: "A", values: [""] }] }]);
  });

  it("reads Excel's custom filters as conditions: one or two tests, joined by and or else by or", async () => {
    const { sheets } = await opened(fixture("auto_filter_kinds.xlsx"));
    const filtersOf = (name: string): unknown => sheets.find((sheet) => sheet.name === name)?.filterViews;
    assert.deepEqual(filtersOf("val_nonblank"), viewOf({ operator: "<>", value: " " }));
    assert.deepEqual(filtersOf("cus_wild_a_star"), viewOf({ operator: "=", value: "a*" }));
    assert.deepEqual(filtersOf("cus_and_gt2_lt5"), viewOf({ operator: ">", value: "2", and: { operator: "<", value: "5" } }));
    assert.deepEqual(filtersOf("cus_or_lt2_gt8"), viewOf({ operator: "<", value: "2", or: { operator: ">", value: "8" } }));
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
  // Each view keeps "" too: the rows below the table show with column A blank, and a view filters every row.
  it("opens Table16's value list and Table4's custom filter as their sheets' views, and shows the rows Excel shows", async () => {
    const bytes = fixture("tables.xlsx", IRONCALC);
    const { sheets, note } = await opened(bytes);
    assert.match(
      note,
      / The filter of each Excel table here opens as its sheet's active filter view, named after the table: "Table4" on "filters", "Table16" on "Functions Filters"\./,
    );
    assert.doesNotMatch(note, /AutoFilter|not read/);
    const before = hiddenWithoutFilters(bytes);
    sheets.forEach((sheet, index) => assert.deepEqual(openingHidden(sheets, index), before[index], sheet.name));
    const withView = sheets.filter((sheet) => sheet.activeFilterView !== undefined);
    assert.deepEqual(
      withView.map(({ name, activeFilterView, filterViews, rows }) => ({ name, activeFilterView, filterViews, rows })),
      [
        {
          name: "filters",
          activeFilterView: "Table4",
          filterViews: [{ name: "Table4", filters: [{ column: "A", values: [""], condition: { operator: ">", value: "20" } }] }],
          // Row 6 holds 45, which meets `> 20`: the file hides it all the same, so it stays hidden by hand.
          rows: [{ row: "6", hidden: true }],
        },
        {
          name: "Functions Filters",
          activeFilterView: "Table16",
          filterViews: [{ name: "Table16", filters: [{ column: "A", values: ["Germany", "Spain", ""] }] }],
          rows: undefined,
        },
      ],
    );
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

/** Downloads each case alone and opens it again; checks it opens with the rows the file hides, then runs `check` on it. */
async function eachReopened(cases: SpreadsheetSheet[], check: (sheets: SpreadsheetSheet[], original: SpreadsheetSheet, label: string) => void): Promise<void> {
  await Promise.all(
    cases.map(async (original, index) => {
      const bytes = downloaded([original]);
      const { sheets } = await opened(bytes);
      const label = `case ${index}: ${JSON.stringify(original)}`;
      assert.deepEqual(openingHidden(sheets, 0), hiddenWithoutFilters(bytes)[0], label);
      check(sheets, original, label);
    }),
  );
}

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
    await eachReopened(cases, (sheets, original, label) => {
      if (original.rows === undefined && original.filterViews !== undefined) assert.deepEqual(openingHidden(sheets, 0), openingHidden([original], 0), label);
    });
  });
});

describe("a condition downloaded and opened again", () => {
  const condition = { operator: ">", value: "6", and: { operator: "<>", value: "20" } };
  const BIG: SpreadsheetSheet = { ...SALES, filterViews: [{ name: "Big", filters: [{ column: "B", condition }] }], activeFilterView: "Big" };

  it("comes back as Excel's custom filter, the same condition showing the same rows", async () => {
    const { sheets, note } = await opened(downloaded([BIG]));
    assert.deepEqual(sheets[0]?.filterViews, [{ name: "AutoFilter", filters: [{ column: "B", condition }] }]);
    assert.equal(sheets[0]?.rows, undefined);
    assert.deepEqual(openingHidden(sheets, 0), [2, 3]);
    assert.deepEqual(openingHidden(sheets, 0), openingHidden([BIG], 0));
    assert.match(note, / The AutoFilter of "Sales" opens as the sheet's active filter view "AutoFilter"\./);
  });

  it("keeps beside the condition the texts it keeps, which the file holds as rows left showing", async () => {
    const sheet: SpreadsheetSheet = { ...BIG, filterViews: [{ name: "Big", filters: [{ column: "B", condition, values: ["20"] }] }] };
    const { sheets } = await opened(downloaded([sheet]));
    assert.deepEqual(sheets[0]?.filterViews, [{ name: "AutoFilter", filters: [{ column: "B", values: ["20"], condition }] }]);
    assert.deepEqual(openingHidden(sheets, 0), [3]);
  });

  it("reads back a character XML cannot hold, which the file codes as _xHHHH_, in a condition and in a value list", async () => {
    const coded = "a\u0001b";
    const data = [
      [{ v: "K" }, { v: "C" }],
      [{ v: coded }, { v: coded }],
      [{ v: "z" }, { v: "z" }],
    ];
    const filters = [
      { column: "A", values: [coded] },
      { column: "B", condition: { operator: "=", value: coded } },
    ];
    const sheet: SpreadsheetSheet = { name: "S", data, filterViews: [{ name: "V", filters }], activeFilterView: "V" };
    const { sheets } = await opened(downloaded([sheet]));
    assert.deepEqual(sheets[0]?.filterViews, [{ name: "AutoFilter", filters }]);
    assert.deepEqual(openingHidden(sheets, 0), [2]);
  });
});

describe("conditions downloaded and opened again over generated sheets", () => {
  const SEED = 1334;
  const CASES = 40;
  const CELLS = [1, 5, 20, 20.5, -3, "a", "B", "ab", "", "a\u0001"];
  const CRITERIA = ["5", "20", "-3", "a", "a*", "?", "b", " ", "a\u0001"];
  const OPERATORS = ["=", "<>", "<", "<=", ">", ">="];

  it(`opens showing the rows the original shows, with the same conditions (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const test = () => ({ operator: pick(random, OPERATORS), value: pick(random, CRITERIA) });
    const cases = Array.from({ length: CASES }, (): SpreadsheetSheet => {
      const body = Array.from({ length: 1 + Math.floor(random() * 8) }, () => [{ v: pick(random, CELLS) }, { v: pick(random, CELLS) }]);
      const filters = [0, 1]
        .filter((col) => col === 0 || random() < 0.7)
        .map((col) => {
          const second = random() < 0.5 ? {} : { [pick(random, ["and", "or"])]: test() };
          return { column: String.fromCharCode(65 + col), condition: { ...test(), ...second }, values: CELLS.filter(() => random() < 0.2).map(String) };
        });
      return { name: "S", data: [[{ v: "H0" }, { v: "H1" }], ...body], filterViews: [{ name: "V", filters }], activeFilterView: "V" };
    });
    await eachReopened(cases, (sheets, original, label) => {
      assert.deepEqual(openingHidden(sheets, 0), openingHidden([original], 0), label);
      assert.deepEqual(conditionsOf(sheets[0]), conditionsOf(original), label);
    });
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
      /: "U" \(its sheet holds another filter, and a sheet opens with one filter view\), "W" \(top 10, colour, icon, dynamic, date or unreadable custom filters\)\.$/,
    );
  });
});

/** Column B's last two answers (SUBTOTAL 9 and 109) on the first of `sheets`, calculated as it opens. */
const lastTotals = (sheets: SpreadsheetSheet[]): unknown[] => {
  const engineSheets = filteredEngineSheetsOf(sheets, NO_CUSTOM_FUNCTIONS);
  const data = engineSheets[0] === undefined ? [] : calculateSheet(engineSheets[0], engineSheets, { skipFormatting: true }).data;
  return data.slice(-2).map((row) => row[1]);
};

/** The answers the file caches in column B's last two of `rows` rows on sheet "S". */
const cachedTotals = (bytes: Uint8Array, rows: number): unknown[] => [rows - 1, rows].map((row) => readBook(bytes).Sheets["S"]?.[`B${row}`]?.v);

describe("SUBTOTAL over a row hidden by hand inside the filter, downloaded and opened again", () => {
  const SEED = 1346;
  const CASES = 30;

  it(`writes the answers the card shows, and opens again to the same ones (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    await Promise.all(
      Array.from({ length: CASES }, async (_case, index) => {
        const body = Array.from({ length: 2 + Math.floor(random() * 6) }, () => [{ v: pick(random, ["a", "b"]) }, { v: Math.floor(random() * 100) }]);
        const last = body.length + 1;
        const sheet: SpreadsheetSheet = {
          name: "S",
          data: [[{ v: "K" }, { v: "N" }], ...body, [null, { v: `=SUBTOTAL(9,B2:B${last})` }], [null, { v: `=SUBTOTAL(109,B2:B${last})` }]],
          filterViews: [{ name: "V", filters: [{ column: "A", values: ["a", ""] }] }],
          activeFilterView: "V",
          rows: body.flatMap((_, row) => (random() < 0.3 ? [{ row: String(row + 2), hidden: true }] : [])),
        };
        const label = `case ${index}: ${JSON.stringify(sheet)}`;
        const shown = lastTotals([sheet]);
        assert.equal(shown[0], shown[1], label);
        const bytes = downloaded([sheet]);
        assert.deepEqual(cachedTotals(bytes, sheet.data.length), shown, label);
        const { sheets } = await opened(bytes);
        assert.deepEqual(lastTotals(sheets), shown, label);
        assert.deepEqual(cachedTotals(downloaded(sheets), sheet.data.length), shown, label);
      }),
    );
  });
});
