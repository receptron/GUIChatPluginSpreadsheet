// Excel tables moved with inserted and deleted rows and columns (#1176).
// The generated checks print their seed; rerun one with TABLE_SHIFT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";
import { shiftedTables } from "../../src/core/tableShift.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { TableSpec } from "../../src/engine/tables.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const ON_DATA = { sheet: "Data", sheetNames: ["Data", "Summary"] };
const change = (sheet: string, axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});
const sales = (range: string, totalsRow?: boolean): TableSpec => ({ name: "Sales", range, ...(totalsRow === undefined ? {} : { totalsRow }) });
const shift = (table: TableSpec, at: SheetAxisChange): TableSpec[] => shiftedTables([table], ON_DATA, at);

describe("shiftedTables — rows", () => {
  it("moves a table down when rows are inserted above it or at its header row", () => {
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "insert", 1, 2)), [sales("B5:D10")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "insert", 3)), [sales("B4:D9")]);
  });
  it("grows a table when rows are inserted among its data rows, and leaves it when they go just below it", () => {
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "insert", 4, 2)), [sales("B3:D10")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "insert", 9)), [sales("B3:D8")]);
  });
  it("grows the data, not the totals, when rows are inserted at the totals row", () => {
    assert.deepEqual(shift(sales("B3:D8", true), change("Data", "row", "insert", 8)), [sales("B3:D9", true)]);
  });
  it("shrinks a table when data rows are deleted, and moves it up when rows above it are", () => {
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "delete", 5, 2)), [sales("B3:D6")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "delete", 1, 2)), [sales("B1:D6")]);
  });
  it("removes a table whose header row or every row is deleted", () => {
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "delete", 3)), []);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "delete", 2, 3)), []);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "row", "delete", 1, 10)), []);
  });
  it("drops the totals row when its row is deleted, so the last data row stays data", () => {
    assert.deepEqual(shift(sales("B3:D8", true), change("Data", "row", "delete", 8)), [sales("B3:D7", false)]);
    assert.deepEqual(shift(sales("B3:D8", true), change("Data", "row", "delete", 5)), [sales("B3:D7", true)]);
  });
});

describe("shiftedTables — columns, other sheets and what is kept", () => {
  it("moves, grows and shrinks a table with columns, and removes it when all its columns go", () => {
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "column", "insert", 1)), [sales("C3:E8")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "column", "insert", 3)), [sales("B3:E8")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "column", "delete", 3)), [sales("B3:C8")]);
    assert.deepEqual(shift(sales("B3:D8"), change("Data", "column", "delete", 2, 3)), []);
  });
  it("leaves a table alone when another sheet changes", () => {
    assert.deepEqual(shift(sales("B3:D8", true), change("Summary", "row", "delete", 3, 6)), [sales("B3:D8", true)]);
    assert.deepEqual(shift(sales("B3:D8"), change("Summary", "column", "insert", 1)), [sales("B3:D8")]);
  });
  it("keeps the `$` of an anchored range, the other fields, and an entry that is not a table", () => {
    const styled = { name: "Sales", range: "$B$3:$D$8", totalsRow: false };
    assert.deepEqual(shiftedTables([styled], ON_DATA, change("Data", "row", "insert", 1)), [{ ...styled, range: "$B$4:$D$9" }]);
    const odd = JSON.parse('[{"name":"Odd"}, 7]');
    assert.deepEqual(shiftedTables(odd, ON_DATA, change("Data", "row", "insert", 1)), odd);
  });
  it("gives an empty list back for no tables", () => {
    assert.deepEqual(shiftedTables([], ON_DATA, change("Data", "row", "delete", 1)), []);
  });
});

// ---- through the workbook: what the table's formulas read after each change ----

/** Data holds Sales at B3:D6 (Region, Amount, Note) with a totals row at B7; Summary sums its Amount column. */
const workbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [[], [], [null, "Region", "Amount", "Note"], [null, "N", 10], [null, "S", 20], [null, "E", 30], [null, "Total", "=SUBTOTAL(109,Sales[Amount])"]],
    tables: [{ name: "Sales", range: "B3:D7", totalsRow: true }],
  },
  { name: "Summary", data: [["=SUM(Sales[Amount])", "=ROWS(Sales[#Data])"]] },
];
const summary = (sheets: SpreadsheetSheet[] | string): unknown[] => {
  assert.ok(typeof sheets !== "string", String(sheets));
  return calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated[1]?.[0]?.slice(0, 2) ?? [];
};
const changed = (at: SheetAxisChange): unknown[] => summary(withAxisChange(workbook(), at));

describe("withAxisChange — a table's formulas after the change", () => {
  it("reads the same data after rows or columns are inserted above, beside or at the header", () => {
    assert.deepEqual(summary(workbook()), [60, 3]);
    assert.deepEqual(changed(change("Data", "row", "insert", 1, 2)), [60, 3]);
    assert.deepEqual(changed(change("data", "row", "insert", 3)), [60, 3]);
    assert.deepEqual(changed(change("Data", "column", "insert", 1)), [60, 3]);
    assert.deepEqual(changed(change("Data", "column", "insert", 3)), [60, 3]);
  });
  it("counts the rows inserted among the data rows and at the totals row", () => {
    assert.deepEqual(changed(change("Data", "row", "insert", 5, 2)), [60, 5]);
    assert.deepEqual(changed(change("Data", "row", "insert", 7)), [60, 4]);
  });
  it("loses the deleted data rows, and keeps the last one as data when the totals row is deleted", () => {
    assert.deepEqual(changed(change("Data", "row", "delete", 4)), [50, 2]);
    assert.deepEqual(changed(change("Data", "row", "delete", 7)), [60, 3]);
  });
  it("answers an error, not a number, once the header row or the Amount column is deleted", () => {
    [change("Data", "row", "delete", 3), change("Data", "column", "delete", 3)].forEach((at) =>
      assert.notEqual(typeof changed(at)[0], "number", JSON.stringify(at)),
    );
  });
  it("reads a range padded with spaces as the table reader does, so a deleted header row still removes the table", () => {
    assert.deepEqual(shift(sales(" B3:D8 "), change("Data", "row", "delete", 3)), []);
    assert.deepEqual(shift(sales(" B3:D8 ", true), change("Data", "row", "delete", 8)), [sales(" B3:D7 ", false)]);
  });
  it("keeps a `tables` that is not a list as it is, and still makes the change", () => {
    const odd: SpreadsheetSheet = { name: "Data", data: [[1], [2]], tables: JSON.parse("{}") };
    const result = withAxisChange([odd], change("Data", "row", "insert", 1));
    assert.ok(typeof result !== "string");
    assert.deepEqual(result[0]?.tables, {});
    assert.deepEqual(result[0]?.data[1], [1]);
  });
  it("moves the table through the insertRows and deleteColumns edits too", () => {
    const outcome = applyWorkbookEdits(workbook(), [
      { op: "insertRows", range: "Data!1:2" },
      { op: "deleteColumns", range: "Data!D" },
    ]);
    assert.ok(outcome.ok);
    assert.deepEqual(outcome.sheets[0]?.tables, [{ name: "Sales", range: "B5:C9", totalsRow: true }]);
    assert.deepEqual(summary(outcome.sheets), [60, 3]);
  });
});

// ---- generated: inserting rows or columns and deleting the same ones gives the tables back ----

const ROUNDS = 60;
const baseSeed = Number(process.env["TABLE_SHIFT_SEED"] ?? Date.now() % 1_000_000);
const between = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
const columnLetter = (index: number): string => String.fromCharCode("A".charCodeAt(0) + index - 1);

function randomTable(random: Random): TableSpec {
  const [top, left] = [between(random, 1, 6), between(random, 1, 5)];
  const [bottom, right] = [top + between(random, 1, 6), left + between(random, 0, 4)];
  const pin = pick(random, ["", "$"]);
  const range = `${pin}${columnLetter(left)}${pin}${top}:${pin}${columnLetter(right)}${pin}${bottom}`;
  return { name: "T", range, ...(random() < 0.5 ? {} : { totalsRow: random() < 0.5 }) };
}

describe("shiftedTables — generated", () => {
  it(`inserting rows or columns and then deleting them restores every table (seed ${baseSeed})`, () => {
    Array.from({ length: ROUNDS }, (_round, round) => {
      const random = seededRandom(baseSeed + round);
      const tables = [randomTable(random), randomTable(random)];
      const axis = pick(random, ["row", "column"] as const);
      const [at, count] = [between(random, 1, 14), between(random, 1, 3)];
      const inserted = shiftedTables(tables, ON_DATA, change("Data", axis, "insert", at, count));
      assert.deepEqual(shiftedTables(inserted, ON_DATA, change("Data", axis, "delete", at, count)), tables, `seed ${baseSeed + round}`);
    });
  });
});
