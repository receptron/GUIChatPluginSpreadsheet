// A table's new rows through the edits: rows appended right below a table join it, and rows a table gains by an
// append or an insert get its calculated columns' formulas. The run prints its seed; rerun one with TABLE_GROWTH_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { majorityKeyIndex } from "../../src/core/calculatedColumns.js";
import { appendGrowth, rowInsertGrowth } from "../../src/core/tableGrowth.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { readEdits } from "../../src/core/editRequests.js";
import { pluginCore } from "../../src/core/plugin.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { forTrials, pick } from "../engine/seededRandom.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import type { SpreadsheetEditArgs, SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import type { TableSpec } from "../../src/engine/tables.js";

type Grid = (string | number | null)[][];

const cellsOf = (grid: Grid): StorableCell[][] => grid.map((row) => row.map((value) => (value === null ? null : { v: value })));

const sheetOf = (grid: Grid, tables: TableSpec[], name = "Data"): SpreadsheetSheet => ({ name, data: cellsOf(grid), tables });

const SALES: Grid = [
  ["Price", "Qty", "Amt"],
  [2, 3, "=[@Price]*[@Qty]"],
  [4, 5, "=Sales[[#This Row],[Price]]*[@[Qty]]"],
];
const salesBook = (tables: TableSpec[] = [{ name: "Sales", range: "A1:C3" }]): SpreadsheetSheet[] => [
  sheetOf(SALES, tables),
  { name: "Sum", data: cellsOf([["=SUM(Sales[Amt])", "=ROWS(Sales)"]]) },
];

/** The edits applied, or a failure naming the problems. */
function edited(sheets: SpreadsheetSheet[], edits: unknown[]): { sheets: SpreadsheetSheet[]; changes: string[] } {
  const read = readEdits(edits);
  if (read.problems.length > 0) throw new Error(read.problems.join("; "));
  const outcome = applyWorkbookEdits(sheets, read.requests);
  if (!outcome.ok) throw new Error(outcome.problems.join("; "));
  return outcome;
}

const values = (sheets: SpreadsheetSheet[], sheet: number): unknown[][] => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated[sheet] ?? [];

const stored = (sheet: SpreadsheetSheet | undefined, row: number, col: number): unknown => {
  const cell = sheet?.data[row]?.[col];
  return cell !== null && typeof cell === "object" ? cell.v : cell;
};

describe("majorityKeyIndex", () => {
  it("finds the first row of the form filling more than half the rows", () => {
    assert.equal(majorityKeyIndex(["a", "b", "a"]), 0);
    assert.equal(majorityKeyIndex([null, "a", "a"]), 1);
    assert.equal(majorityKeyIndex(["a"]), 0);
  });

  it("finds none in no rows, rows without formulas, or a tie", () => {
    assert.equal(majorityKeyIndex([]), null);
    assert.equal(majorityKeyIndex([null, null]), null);
    assert.equal(majorityKeyIndex(["a", "b"]), null);
    assert.equal(majorityKeyIndex(["a", null]), null);
  });
});

describe("appendRows right below a table", () => {
  it("grows the table and fills its calculated column, whose spellings of one reference are one form", () => {
    const { sheets, changes } = edited(salesBook(), [{ op: "appendRows", sheet: "Data", rows: [[{ v: 10 }, { v: 10 }]] }]);
    assert.deepEqual(sheets[0]?.tables, [{ name: "Sales", range: "A1:C4" }]);
    assert.equal(stored(sheets[0], 3, 2), "=[@Price]*[@Qty]");
    assert.deepEqual(values(sheets, 1)[0], [126, 3]);
    assert.deepEqual(changes, ["table Sales grew to A1:C4", "filled calculated column Amt of table Sales into C4"]);
  });

  it("grows by every appended row and keeps a value the append writes into the calculated column", () => {
    const rows = [
      [{ v: 1 }, { v: 1 }],
      [{ v: 2 }, { v: 2 }, { v: 99 }],
      [{ v: 3 }, { v: 3 }],
    ];
    const { sheets, changes } = edited(salesBook(), [{ op: "appendRows", sheet: "Data", rows }]);
    assert.deepEqual(sheets[0]?.tables, [{ name: "Sales", range: "A1:C6" }]);
    assert.deepEqual(
      values(sheets, 0)
        .slice(3)
        .map((row) => row[2]),
      [1, 99, 9],
    );
    assert.ok(changes.includes("filled calculated column Amt of table Sales into C4, C6"));
  });

  it("copies an A1 formula as Excel copies it, and keeps the cell's format", () => {
    const grid: Grid = [
      ["Price", "Qty", "Amt"],
      [2, 3, "=A2*B2"],
      [4, 5, "=A3*B3"],
    ];
    const sheet = sheetOf(grid, [{ name: "T", range: "A1:C3" }]);
    const { sheets } = edited([sheet], [{ op: "appendRows", sheet: "Data", rows: [[{ v: 6 }, { v: 7 }, { f: "0.0" }]] }]);
    assert.deepEqual(sheets[0]?.data[3]?.[2], { v: "=A4*B4", f: "0.0" });
  });

  it("gives a filled cell the format and style of the cell its formula comes from, where it has none", () => {
    const amount = (row: number) => ({ v: `=A${row}*B${row}`, f: "0.00", s: { bold: true } });
    const sheet: SpreadsheetSheet = {
      name: "Data",
      data: [cellsOf([["Price", "Qty", "Amt"]])[0] ?? [], [{ v: 2 }, { v: 3 }, amount(2)], [{ v: 4 }, { v: 5 }, amount(3)]],
      tables: [{ name: "T", range: "A1:C3" }],
    };
    const { sheets } = edited(
      [sheet],
      [
        {
          op: "appendRows",
          sheet: "Data",
          rows: [
            [{ v: 6 }, { v: 7 }],
            [{ v: 1 }, { v: 1 }, { f: "0.0" }],
          ],
        },
      ],
    );
    assert.deepEqual(sheets[0]?.data[3]?.[2], { v: "=A4*B4", f: "0.00", s: { bold: true } });
    assert.deepEqual(sheets[0]?.data[4]?.[2], { v: "=A5*B5", f: "0.0", s: { bold: true } });
  });

  it("fills a formula reading a whole column of another table, the same in every row as written", () => {
    const local = sheetOf(
      [
        ["Price", "Qty", "Amt"],
        [2, 3, "=SUM(Other[Price])"],
        [4, 5, "=SUM(Other[Price])"],
      ],
      [{ name: "Local", range: "A1:C3" }],
    );
    const other = sheetOf([["Price"], [10], [20]], [{ name: "Other", range: "A1:A3" }], "O");
    const { sheets } = edited([local, other], [{ op: "appendRows", sheet: "Data", rows: [[{ v: 6 }, { v: 7 }]] }]);
    assert.equal(stored(sheets[0], 3, 2), "=SUM(Other[Price])");
    assert.equal(values(sheets, 0)[3]?.[2], 30);
  });

  it("leaves a column without one formula in most rows unfilled, though the table grows", () => {
    const grid: Grid = [
      ["Price", "Qty", "Amt"],
      [2, 3, 6],
      [4, 5, "=A3*B3"],
    ];
    const { sheets, changes } = edited([sheetOf(grid, [{ name: "T", range: "A1:C3" }])], [{ op: "appendRows", sheet: "Data", rows: [[{ v: 1 }]] }]);
    assert.deepEqual(sheets[0]?.tables, [{ name: "T", range: "A1:C4" }]);
    assert.equal(stored(sheets[0], 3, 2), undefined);
    assert.deepEqual(changes, ["table T grew to A1:C4"]);
  });

  it("does not grow a table with a totals row, one not starting in column A, or one with rows between", () => {
    const totals = edited(salesBook([{ name: "Sales", range: "A1:C3", totalsRow: true }]), [{ op: "appendRows", sheet: "Data", rows: [[{ v: 1 }]] }]);
    assert.deepEqual(totals.sheets[0]?.tables, [{ name: "Sales", range: "A1:C3", totalsRow: true }]);
    const shifted = edited(
      [
        sheetOf(
          SALES.map((row) => [null, ...row]),
          [{ name: "Sales", range: "B1:D3" }],
        ),
      ],
      [{ op: "appendRows", sheet: "Data", rows: [[{ v: 1 }]] }],
    );
    assert.deepEqual(shifted.sheets[0]?.tables, [{ name: "Sales", range: "B1:D3" }]);
    const below = edited(
      [sheetOf([...SALES, [null], ["note"]], [{ name: "Sales", range: "A1:C3" }])],
      [{ op: "appendRows", sheet: "Data", rows: [[{ v: 1 }]] }],
    );
    assert.deepEqual(below.sheets[0]?.tables, [{ name: "Sales", range: "A1:C3" }]);
    [totals, shifted, below].forEach(({ changes }) => assert.ok(changes.every((change) => !change.startsWith("table"))));
  });

  it("does not fill a cell inside an array formula", () => {
    const sheet = { ...sheetOf([...SALES, [null, null, "=SEQUENCE(1)"]], [{ name: "Sales", range: "A1:C3" }]), arrayFormulas: ["C4:C5"] };
    const growth = appendGrowth([sheet], 0, 4, 1);
    assert.deepEqual(growth.fills, []);
  });

  it("keeps the range as written but for its end row, and writes it plainly when its end row is not its last", () => {
    const grownTo = (range: string): string | undefined => appendGrowth(salesBook([{ name: "Sales", range }]), 0, 3, 2).tables?.[0]?.range;
    assert.equal(grownTo("$A$1:$C$3"), "$A$1:$C$5");
    assert.equal(grownTo(" a1:c3 "), "a1:c5");
    assert.equal(grownTo("C3:A1"), "A1:C5");
  });

  it("changes nothing on a sheet without tables or for no rows", () => {
    assert.deepEqual(appendGrowth([sheetOf(SALES, [])], 0, 3, 1), { tables: null, fills: [], changes: [] });
    assert.deepEqual(appendGrowth(salesBook(), 0, 3, 0), { tables: null, fills: [], changes: [] });
    assert.deepEqual(appendGrowth([], 0, 3, 1), { tables: null, fills: [], changes: [] });
  });
});

describe("insertRows inside a table", () => {
  it("fills the calculated column into the inserted rows, which a later edit of the call may still write", () => {
    const edits = [
      { op: "insertRows", range: "Data!3:4" },
      { op: "setRows", cell: "Data!A3", rows: [[{ v: 1 }, { v: 1 }, { v: 50 }]] },
    ];
    const { sheets, changes } = edited(salesBook(), edits);
    assert.deepEqual(sheets[0]?.tables, [{ name: "Sales", range: "A1:C5" }]);
    assert.deepEqual(
      values(sheets, 0).map((row) => row[2]),
      ["Amt", 6, 50, 0, 20],
    );
    assert.ok(changes.includes("filled calculated column Amt of table Sales into C3:C4"));
  });

  it("fills nothing for rows inserted above the header or right below the table", () => {
    const above = edited(salesBook(), [{ op: "insertRows", range: "Data!1:1" }]);
    assert.equal(stored(above.sheets[0], 0, 2), undefined);
    const below = edited(salesBook(), [{ op: "insertRows", range: "Data!4:4" }]);
    assert.equal(stored(below.sheets[0], 3, 2), undefined);
    assert.deepEqual(rowInsertGrowth([], 0, 1, 1), { tables: null, fills: [], changes: [] });
  });

  it("fills rows inserted at a totals row, above it", () => {
    const book = salesBook([{ name: "Sales", range: "A1:C4", totalsRow: true }]);
    book[0]?.data.push(cellsOf([["Total", null, "=SUBTOTAL(109,[Amt])"]])[0] ?? []);
    const { sheets } = edited(book, [{ op: "insertRows", range: "Data!4:4" }]);
    assert.equal(stored(sheets[0], 3, 2), "=[@Price]*[@Qty]");
    assert.equal(stored(sheets[0], 4, 2), "=SUBTOTAL(109,[Amt])");
  });
});

describe("table growth through the tool call", () => {
  const path = "artifacts/spreadsheets/2026/12/00112233445566ab.json";
  const relPath = path.slice("artifacts/".length);
  const args = (edits: unknown[]): SpreadsheetEditArgs => Object.assign({ title: "Sales", path, edits: [] }, { edits });

  it("saves the grown table and its filled column, and the reply names both", async () => {
    const files = memoryFiles({ [relPath]: JSON.stringify(salesBook()) });
    const result = await pluginCore.execute(hostContext(files), args([{ op: "appendRows", sheet: "Data", rows: [[{ v: 10 }, { v: 10 }]] }]));
    const saved: SpreadsheetSheet[] = JSON.parse(files.store.get(relPath) ?? "[]");
    assert.deepEqual(saved[0]?.tables, [{ name: "Sales", range: "A1:C4" }]);
    assert.equal(stored(saved[0], 3, 2), "=[@Price]*[@Qty]");
    assert.match(result.message ?? "", /Table Sales grew to A1:C4/u);
    assert.match(result.message ?? "", /Sum!A1: 26 -> 126/u);
  });

  it("leaves the file as it was when another edit of the call is refused", async () => {
    const files = memoryFiles({ [relPath]: JSON.stringify(salesBook()) });
    const before = files.store.get(relPath);
    const refused = pluginCore.execute(
      hostContext(files),
      args([
        { op: "appendRows", sheet: "Data", rows: [[{ v: 10 }, { v: 10 }]] },
        { op: "set", cell: "Nowhere!A1", v: 1 },
      ]),
    );
    await assert.rejects(refused, /nothing was written: edit 2 \(set\): the workbook has no sheet named "Nowhere"/u);
    assert.equal(files.store.get(relPath), before);
  });
});

const SEED = Number(process.env["TABLE_GROWTH_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 200;
const MAX_ROWS = 5;

describe(`appended rows in a generated table (seed ${SEED})`, () => {
  it("each joins the table, and each blank calculated cell answers Price times Qty of its own row", () => {
    forTrials(SEED, TRIALS, (random) => {
      const count = 1 + Math.floor(random() * MAX_ROWS);
      const spelling = (row: number): string => pick(random, ["=[@Price]*[@Qty]", `=A${row}*B${row}`, "=Sales[[#This Row],[Price]]*Sales[[#This Row],[Qty]]"]);
      const grid: Grid = [["Price", "Qty", "Amt"], ...Array.from({ length: count }, (_, index) => [index, index + 1, spelling(index + 2)])];
      const appended = Array.from({ length: 1 + Math.floor(random() * MAX_ROWS) }, () => [{ v: Math.floor(random() * 10) }, { v: Math.floor(random() * 10) }]);
      const { sheets } = edited([sheetOf(grid, [{ name: "Sales", range: `A1:C${count + 1}` }])], [{ op: "appendRows", sheet: "Data", rows: appended }]);
      assert.deepEqual(sheets[0]?.tables, [{ name: "Sales", range: `A1:C${count + 1 + appended.length}` }], `seed ${SEED}`);
      values(sheets, 0)
        .slice(1)
        .forEach((row) => assert.equal(row[2], Number(row[0]) * Number(row[1]), `seed ${SEED}: ${JSON.stringify(row)}`));
    });
  });
});
