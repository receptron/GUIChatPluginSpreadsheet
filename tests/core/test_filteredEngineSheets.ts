import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filteredEngineSheetsOf, openingFilters, rowsFilteredOut, withFilteredRows } from "../../src/core/filteredEngineSheets.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { calculatedRange } from "../../src/core/rangeValues.js";
import { calculationErrors } from "../../src/core/calculationErrors.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { isRowHiddenIn } from "../../src/engine/hiddenRows.js";
import type { SheetData } from "../../src/engine/types.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.ts";

const bare = (name: string): SheetData => ({ name, data: [[{ v: 1 }]] });

describe("withFilteredRows", () => {
  it("gives each sheet its rows as spans, and leaves a sheet with none as it was", () => {
    const sheets = [bare("A"), bare("B"), bare("C"), { ...bare("D"), hiddenRows: [{ first: 0, last: 0 }] }];
    const filtered = withFilteredRows(sheets, [new Set([3, 1, 2, 7]), undefined, new Set()]);
    assert.deepEqual(filtered[0]?.filteredRows, [
      { first: 1, last: 3 },
      { first: 7, last: 7 },
    ]);
    assert.equal(filtered[1], sheets[1]);
    assert.equal(filtered[2], sheets[2]);
    assert.equal(filtered[3], sheets[3]);
    assert.deepEqual(withFilteredRows([], [new Set([1])]), []);
  });

  it("counts a sheet's hand-hidden rows below the header as filtered while it filters, and drops what is no row", () => {
    const hiddenRows = [
      { first: 0, last: 0 },
      { first: 4, last: 4 },
    ];
    const [sheet] = withFilteredRows([{ ...bare("A"), hiddenRows }], [[-1, 2.5, 6]]);
    assert.deepEqual(sheet?.hiddenRows, hiddenRows);
    assert.deepEqual(sheet?.filteredRows, [
      { first: 4, last: 4 },
      { first: 6, last: 6 },
    ]);
    assert.deepEqual(withFilteredRows([{ ...bare("A"), hiddenRows }], [[]])[0]?.filteredRows, [{ first: 4, last: 4 }]);
  });

  it("leaves a sheet without a filter as it was, whatever it hides by hand, for generated sheets", () => {
    const seed = 1346;
    const random = seededRandom(seed);
    Array.from({ length: 200 }).forEach(() => {
      const hiddenRows = Array.from({ length: Math.floor(random() * 4) }, () => {
        const first = Math.floor(random() * 10);
        return { first, last: first + Math.floor(random() * 3) };
      });
      const sheets = [{ ...bare("A"), hiddenRows }, bare("B")];
      const filtered = withFilteredRows(sheets, [undefined, undefined]);
      assert.ok(
        filtered.every((sheet, index) => sheet === sheets[index]),
        `seed ${seed}`,
      );
      const rows = new Set(Array.from({ length: Math.floor(random() * 4) }, () => Math.floor(random() * 12)));
      const [withFilter] = withFilteredRows(sheets, [rows]);
      Array.from({ length: 16 }, (_, row) => row).forEach((row) => {
        const expected = rows.has(row) || (row > 0 && isRowHiddenIn(hiddenRows, row));
        assert.equal(isRowHiddenIn(withFilter?.filteredRows, row), expected, `seed ${seed}, row ${row}`);
      });
    });
  });

  it("filters exactly the rows it is given, for generated sets", () => {
    const seed = 1315;
    const random = seededRandom(seed);
    Array.from({ length: 100 }, () => new Set(Array.from({ length: Math.floor(random() * 20) }, () => Math.floor(random() * 30)))).forEach((rows) => {
      const [sheet] = withFilteredRows([bare("A")], [rows]);
      Array.from({ length: 32 }, (_, row) => row).forEach((row) =>
        assert.equal(isRowHiddenIn(sheet?.filteredRows, row), rows.has(row), `seed ${seed}, row ${row}`),
      );
    });
  });
});

describe("rowsFilteredOut", () => {
  it("matches each sheet's filters against its texts, reading the texts only of a sheet with filters", () => {
    const read: number[] = [];
    const texts = [["Region"], ["West"], ["East"], ["West"]];
    const rows = rowsFilteredOut(
      [[{ col: 0, shown: ["West"] }], [], [{ col: 0, shown: [] }]],
      (index) => {
        read.push(index);
        return texts;
      },
      () => [],
    );
    assert.deepEqual(rows, [new Set([2]), undefined, new Set([1, 2, 3])]);
    assert.deepEqual(read, [0, 2]);
  });
});

const SALES: SpreadsheetSheet = {
  name: "Sales",
  data: [
    [{ v: "Region" }, { v: "Amount" }],
    [{ v: "West" }, { v: 10 }],
    [{ v: "East" }, { v: 20 }],
    [{ v: "West" }, { v: 30 }],
    [{ v: "Total" }, { v: "=SUBTOTAL(9,B2:B4)" }],
    [{ v: "All" }, { v: "=SUM(B2:B4)" }],
  ],
  filterViews: [{ name: "West", filters: [{ column: "A", values: ["West", "Total", "All"] }] }],
  activeFilterView: "West",
};
const TOTALS: SpreadsheetSheet = { name: "Totals", data: [[{ v: "=SUBTOTAL(109,Sales!B2:B4)" }, { v: "=AGGREGATE(9,4,Sales!B2:B4)" }]] };

describe("openingFilters", () => {
  it("is each sheet's active view's filters, none without one", () => {
    assert.deepEqual(openingFilters([SALES, TOTALS]), [[{ col: 0, shown: ["West", "Total", "All"] }], []]);
  });

  it("is none for a sheet whose active view cannot be read or that has cells merged across rows", () => {
    const unknown = { ...SALES, activeFilterView: "Nowhere" };
    const merged = { ...SALES, merges: ["A5:A6"] };
    assert.deepEqual(openingFilters([unknown, merged, { name: "Empty", data: [] }]), [[], [], []]);
  });
});

describe("filteredEngineSheetsOf", () => {
  it("filters the rows each sheet's active view hides, and none when given no filters", () => {
    const sheets = filteredEngineSheetsOf([SALES, TOTALS], NO_CUSTOM_FUNCTIONS);
    assert.deepEqual(sheets[0]?.filteredRows, [{ first: 2, last: 2 }]);
    assert.equal(sheets[1]?.filteredRows, undefined);
    assert.equal(filteredEngineSheetsOf([SALES, TOTALS], NO_CUSTOM_FUNCTIONS, [[], []])[0]?.filteredRows, undefined);
  });

  it("matches a filter against the texts calculated with no row filtered, so a total never hides its own row", () => {
    const sheet: SpreadsheetSheet = {
      name: "S",
      data: [[{ v: "N" }], [{ v: 10 }], [{ v: 20 }], [{ v: 30 }], [{ v: "=SUBTOTAL(9,A2:A4)" }]],
      filterViews: [{ name: "v", filters: [{ column: "A", values: ["10", "60"] }] }],
      activeFilterView: "v",
    };
    assert.deepEqual(filteredEngineSheetsOf([sheet], NO_CUSTOM_FUNCTIONS)[0]?.filteredRows, [{ first: 2, last: 3 }]);
    assert.equal(calculatedWorkbook([sheet], NO_CUSTOM_FUNCTIONS).calculated[0]?.[4]?.[0], 10);
  });
});

describe("the reply's answers over a filtered sheet", () => {
  it("leaves the rows a sheet's active view hides out of SUBTOTAL and AGGREGATE's odd options, on its sheet and from another", () => {
    const { calculated } = calculatedWorkbook([SALES, TOTALS], NO_CUSTOM_FUNCTIONS);
    assert.deepEqual([calculated[0]?.[4]?.[1], calculated[0]?.[5]?.[1]], [40, 60]);
    assert.deepEqual(calculated[1]?.[0], [40, 60]);
    assert.deepEqual(calculatedRange([SALES, TOTALS], "Totals!A1:B1", NO_CUSTOM_FUNCTIONS), [[40, 60]]);
  });

  it("counts every row once the sheet opens with no view", () => {
    const { calculated } = calculatedWorkbook([{ ...SALES, activeFilterView: null }, TOTALS], NO_CUSTOM_FUNCTIONS);
    assert.equal(calculated[0]?.[4]?.[1], 60);
  });

  it("reports no error a filtered row's error no longer reaches", () => {
    const erring: SpreadsheetSheet = { ...SALES, data: SALES.data.map((row, index) => (index === 2 ? [{ v: "East" }, { v: "=1/0" }] : row)).slice(0, 5) };
    assert.equal(calculationErrors([erring]).count, 1);
    assert.equal(calculationErrors([{ ...erring, activeFilterView: null }]).count, 2);
  });
});
