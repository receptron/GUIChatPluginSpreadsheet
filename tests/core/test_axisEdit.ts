// Rows and columns inserted into or deleted from one sheet: cells move, and every formula on every
// sheet follows them. The generated checks print their seed; rerun one with AXIS_EDIT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { readSheets } from "../../src/core/sheetGuards.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const sheetsOrProblem = (sheets: SpreadsheetSheet[], change: SheetAxisChange): SpreadsheetSheet[] => {
  const result = withAxisChange(sheets, change);
  if (typeof result === "string") assert.fail(result);
  return result;
};

const change = (sheet: string, axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});

const workbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [1, 2],
      [3, { v: 4, f: "0.0", s: { bold: true } }],
      ["=SUM(A1:A2)", "=B2*2"],
    ],
  },
  { name: "Summary", data: [["=Data!A3", "=SUM(Data!B1:B2)"]] },
];

describe("withAxisChange", () => {
  it("inserts rows, moving cells with their formats and styles and every formula on every sheet", () => {
    const [data, summary] = sheetsOrProblem(workbook(), change("data", "row", "insert", 2));
    assert.deepEqual(data?.data, [[1, 2], [], [3, { v: 4, f: "0.0", s: { bold: true } }], ["=SUM(A1:A3)", "=B3*2"]]);
    assert.deepEqual(summary?.data, [["=Data!A4", "=SUM(Data!B1:B3)"]]);
  });

  it("deletes columns, dropping their cells and making references to them #REF!", () => {
    const [data, summary] = sheetsOrProblem(workbook(), change("Data", "column", "delete", 2));
    assert.deepEqual(data?.data, [[1], [3], ["=SUM(A1:A2)"]]);
    assert.deepEqual(summary?.data, [["=Data!A3", "=SUM(Data!#REF!)"]]);
  });

  it("inserts columns as blank cells only into rows that reach them", () => {
    const [data] = sheetsOrProblem([{ name: "S", data: [[1], [1, 2, 3]] }], change("S", "column", "insert", 2, 2));
    assert.deepEqual(data?.data, [[1], [1, null, null, 2, 3]]);
  });

  it("moves references when the changed rows lie past the written cells", () => {
    const [data] = sheetsOrProblem([{ name: "S", data: [["=A20"]] }], change("S", "row", "delete", 5, 3));
    assert.deepEqual(data?.data, [["=A17"]]);
  });

  it("does not change the workbook it is given", () => {
    const sheets = workbook();
    const before = structuredClone(sheets);
    sheetsOrProblem(sheets, change("Data", "row", "delete", 1));
    assert.deepEqual(sheets, before);
  });

  it("refuses a missing sheet, a place off the grid, a count below one, and a delete past the grid", () => {
    const sheets = workbook();
    assert.match(String(withAxisChange(sheets, change("Nope", "row", "insert", 1))), /no sheet named "Nope"/);
    assert.match(String(withAxisChange(sheets, change("Data", "row", "insert", 0))), /not on the sheet's grid/);
    assert.match(String(withAxisChange(sheets, change("Data", "column", "insert", 16385))), /not on the sheet's grid/);
    assert.match(String(withAxisChange(sheets, change("Data", "row", "insert", 1, 0))), /whole number from 1/);
    assert.match(String(withAxisChange(sheets, change("Data", "row", "insert", 1, 1.5))), /whole number from 1/);
    assert.match(String(withAxisChange(sheets, change("Data", "row", "delete", 1048576, 2))), /run past/);
    assert.ok(Array.isArray(withAxisChange(sheets, change("Data", "row", "delete", 1048576, 1))));
  });

  it("refuses an insert that would push a written cell past the grid, as Excel does", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[1, "", ""]] }];
    assert.match(String(withAxisChange(sheets, change("S", "column", "insert", 1, 16384))), /push written cells or notes past/);
    assert.ok(Array.isArray(withAxisChange(sheets, change("S", "column", "insert", 1, 16383))));
    assert.ok(Array.isArray(withAxisChange(sheets, change("S", "column", "insert", 2, 16384))));
    const wide: SpreadsheetSheet[] = [{ name: "S", data: [["", "", 1]] }];
    assert.match(String(withAxisChange(wide, change("S", "column", "insert", 1, 16382))), /push written cells or notes past/);
    assert.ok(Array.isArray(withAxisChange(wide, change("S", "row", "insert", 1, 1048575))));
    assert.match(String(withAxisChange(wide, change("S", "row", "insert", 1, 1048576))), /push written cells or notes past/);
  });
});

// Generated workbooks: two sheets of numbers and formulas reading cells, ranges and the other sheet.
const SIZE = 6;
const SHEET_NAMES = ["Data", "Other"];
const ROUNDS = 150;
// Each round of the value check calculates two workbooks.
const CALCULATED_ROUNDS = 40;

function cellReference(random: Random): string {
  const prefix = random() < 0.3 ? `${pick(random, SHEET_NAMES)}!` : "";
  const dollar = (): string => (random() < 0.3 ? "$" : "");
  const cell = (): string => `${dollar()}${indexToColumn(Math.floor(random() * SIZE))}${dollar()}${1 + Math.floor(random() * SIZE)}`;
  return random() < 0.5 ? `${prefix}${cell()}` : `SUM(${prefix}${cell()}:${cell()})`;
}

function randomCell(random: Random): StorableCell {
  if (random() < 0.5) return Math.floor(random() * 100);
  return `=${cellReference(random)}+${cellReference(random)}`;
}

const randomSheets = (random: Random): SpreadsheetSheet[] =>
  SHEET_NAMES.map((name) => ({ name, data: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => randomCell(random))) }));

const randomChange = (random: Random, kind: SheetAxisChange["kind"]): SheetAxisChange =>
  change(pick(random, SHEET_NAMES), random() < 0.5 ? "row" : "column", kind, 1 + Math.floor(random() * (SIZE + 1)), 1 + Math.floor(random() * 3));

const valuesOf = (sheets: SpreadsheetSheet[]): unknown[][][] => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated;

/** Where a cell of the changed sheet lands after an insert. */
const insertedPlace = (row: number, col: number, insert: SheetAxisChange): [number, number] => {
  const moved = (index: number): number => (index + 1 >= insert.at ? index + insert.count : index);
  return insert.axis === "row" ? [moved(row), col] : [row, moved(col)];
};

const baseSeed = Number(process.env["AXIS_EDIT_SEED"] ?? Date.now() % 1_000_000);

describe(`withAxisChange over generated workbooks (seed ${baseSeed})`, () => {
  it("gives back every cell after inserting rows or columns and deleting the same ones", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: ROUNDS }).forEach(() => {
      const sheets = randomSheets(random);
      const insert = randomChange(random, "insert");
      const restored = sheetsOrProblem(sheetsOrProblem(sheets, insert), { ...insert, kind: "delete" });
      assert.deepEqual(restored, sheets, JSON.stringify(insert));
    });
  });

  it("keeps every calculated value, at the cell's new place, after an insert", () => {
    const random = seededRandom(baseSeed + 1);
    Array.from({ length: CALCULATED_ROUNDS }).forEach(() => {
      const sheets = randomSheets(random);
      const insert = randomChange(random, "insert");
      const [before, after] = [valuesOf(sheets), valuesOf(sheetsOrProblem(sheets, insert))];
      before.forEach((rows, sheet) =>
        rows.forEach((cells, row) =>
          cells.forEach((value, col) => {
            const [newRow, newCol] = SHEET_NAMES[sheet] === insert.sheet ? insertedPlace(row, col, insert) : [row, col];
            assert.deepEqual(after[sheet]?.[newRow]?.[newCol], value, `${JSON.stringify(insert)} ${SHEET_NAMES[sheet]} R${row + 1}C${col + 1}`);
          }),
        ),
      );
    });
  });
});

describe("withAxisChange and defined names", () => {
  const named = (): SpreadsheetSheet[] => [
    {
      name: "Inputs",
      data: [[0.1, 5]],
      names: [
        { name: "TaxRate", refersTo: "=Inputs!$A$1" },
        { name: "Fee", refersTo: "=B1", scope: "sheet" },
        { name: "Label", refersTo: "B1" },
      ],
    },
    { name: "Report", data: [["=100*TaxRate", "=Inputs!Fee", "=Label"]] },
  ];

  it("moves a definition's references with the cells, and leaves a constant as written", () => {
    const moved = sheetsOrProblem(named(), change("Inputs", "row", "insert", 1));
    assert.deepEqual(
      moved[0]?.names?.map((spec) => spec.refersTo),
      ["=Inputs!$A$2", "=B2", "B1"],
    );
    assert.deepEqual(valuesOf(moved)[1]?.[0], valuesOf(named())[1]?.[0]);
  });

  it("is #REF! where the cell a definition reads is deleted", () => {
    const moved = sheetsOrProblem(named(), change("Inputs", "column", "delete", 1));
    assert.deepEqual(
      moved[0]?.names?.map((spec) => spec.refersTo),
      ["=Inputs!#REF!", "=A1", "B1"],
    );
  });

  it("keeps a stored entry that is no name as it is", () => {
    const stored: unknown = [{ name: "Bad", refersTo: 3 }, "loose", { name: "Rate", refersTo: "=A1" }];
    const book = readSheets([{ name: "S", data: [[1]], names: stored }]);
    assert.ok(book);
    const moved = sheetsOrProblem(book, change("S", "row", "insert", 1));
    assert.deepEqual(moved[0]?.names, [{ name: "Bad", refersTo: 3 }, "loose", { name: "Rate", refersTo: "=A2" }]);
  });

  it("leaves a sheet without names without a names field", () => {
    assert.equal("names" in (sheetsOrProblem(named(), change("Inputs", "row", "insert", 1))[1] ?? {}), false);
  });
});
