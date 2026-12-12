// A cut sheet's array formulas, data tables, Excel tables, row entries and frozen rows kept to the rows it loaded (loadedRowsClip.ts), checked
// by hand, over generated ranges, and through a file whose array formula crosses the cut. Rerun the generated cases
// with LOADED_ROWS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { clippedRange, withinLoadedRows, withinLoadedRowsOf } from "../../src/core/loadedRowsClip.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { calculateSheet } from "../../src/engine/index.js";
import { parseRangeBounds } from "../../src/engine/formulaRefs.js";
import { bytesFiles, xlsxBytes } from "./xlsxBooks.js";
import { forTrials, type Random } from "../engine/seededRandom.js";

const SEED = Number(process.env["LOADED_ROWS_SEED"] ?? "1562");
const TRIALS = 2_000;
const MAX_ROW = 60;

describe("clippedRange", () => {
  it("leaves a range inside or ending at the cut, and cuts one crossing it at the last loaded row", () => {
    assert.equal(clippedRange("A1:B9", 10), "A1:B9");
    assert.equal(clippedRange("A1:B10", 10), "A1:B10");
    assert.equal(clippedRange("$A$5:$C$12", 10), "A5:C10");
    assert.equal(clippedRange("'My Sheet'!B10:B11", 10), "'My Sheet'!B10:B10");
  });

  it("gives none for a range past the cut or left with fewer rows than it needs, and leaves a malformed one", () => {
    assert.equal(clippedRange("A11:A12", 10), null);
    assert.equal(clippedRange("A10:B12", 10, 2), null);
    assert.equal(clippedRange("A9:B12", 10, 2), "A9:B10");
    assert.deepEqual(
      ["A0:A300000", "A0:A5", "A1:A1048577", "A1:XFE2", "XFE1:XFE20"].map((range) => clippedRange(range, 10)),
      [null, null, null, null, null],
    );
    assert.deepEqual(
      ["A1:XFD2", "XFD1:XFD20"].map((range) => clippedRange(range, 10)),
      ["A1:XFD2", "XFD1:XFD10"],
    );
    assert.deepEqual(
      ["", "A1:", "Sheet!", "Rate"].map((range) => clippedRange(range, 10)),
      ["", "A1:", "Sheet!", "Rate"],
    );
  });
});

const arraySheet = (name: string) => ({ name, data: [], arrayFormulas: ["A1:A20"] });

describe("withinLoadedRows", () => {
  it("cuts array formulas, data tables and row entries at the loaded rows, leaving the rest of the sheet", () => {
    const sheet = {
      name: "S",
      data: [[1]],
      arrayFormulas: ["A1:A3", "B4:B12", "C11:C12"],
      dataTables: [{ range: "D1:E5", columnInput: "A1" }, { range: "D9:E12", rowInput: "A1" }, { range: "D10:E12", columnInput: "A1" }, "odd"],
      rows: [{ row: "2", height: 30 }, { row: "8:14", hidden: true }, { row: "10:11", hidden: true }, { row: "11", height: 9 }, { row: 3 }],
      merges: ["A20:B21"],
    };
    assert.deepEqual(withinLoadedRows(sheet, 10), {
      name: "S",
      data: [[1]],
      arrayFormulas: ["A1:A3", "B4:B10"],
      dataTables: [{ range: "D1:E5", columnInput: "A1" }, { range: "D9:E10", rowInput: "A1" }, "odd"],
      rows: [{ row: "2", height: 30 }, { row: "8:10", hidden: true }, { row: "10", hidden: true }, { row: 3 }],
    });
  });

  it("cuts Excel tables and merges at the loaded rows, a cut table losing its totals row, and stops frozen rows there", () => {
    const sheet = {
      name: "S",
      data: [],
      tables: [
        { name: "Whole", range: "A1:B10", totalsRow: true },
        { name: "Long", range: "C1:D300000", totalsRow: true },
        { name: "Header", range: "E10:F12" },
        { name: "Past", range: "G11:H12" },
      ],
      freeze: { rows: 300000, columns: 2 },
      merges: ["A1:A300000", "B10:C12", "D10:D11", "E2:F3"],
    };
    assert.deepEqual(withinLoadedRows(sheet, 10), {
      name: "S",
      data: [],
      tables: [
        { name: "Whole", range: "A1:B10", totalsRow: true },
        { name: "Long", range: "C1:D10" },
      ],
      freeze: { rows: 10, columns: 2 },
      merges: ["A1:A10", "B10:C10", "E2:F3"],
    });
    assert.deepEqual(withinLoadedRows({ name: "S", data: [], freeze: { rows: 3, columns: 0 } }, 10).freeze, { rows: 3, columns: 0 });
    assert.equal(withinLoadedRows({ name: "S", data: [], freeze: "odd" }, 10).freeze, "odd");
  });

  it("leaves out a data table whose input cell, or a scenario whose changing cell, is past the cut", () => {
    const sheet = {
      name: "S",
      data: [],
      dataTables: [
        { range: "A1:B3", columnInput: "A100" },
        { range: "A1:B3", rowInput: "$C$1", columnInput: "C10" },
        { range: "D1:E3", rowInput: "D11" },
        { range: "F1:G3", columnInput: " a100 " },
        { range: "F1:G3", rowInput: "$f$11" },
      ],
      scenarios: [
        { name: "Near", values: { A1: 1, $B$10: 2 } },
        { name: "Far", values: { A1: 1, A100: 2 } },
        { name: "Lower", values: { a1: 1, $b$11: 2 } },
        "odd",
      ],
    };
    assert.deepEqual(withinLoadedRows(sheet, 10), {
      name: "S",
      data: [],
      dataTables: [{ range: "A1:B3", rowInput: "$C$1", columnInput: "C10" }],
      scenarios: [{ name: "Near", values: { A1: 1, $B$10: 2 } }, "odd"],
    });
  });

  it("keeps a data table or scenario whose input is no cell on the grid, for its reader to refuse", () => {
    const sheet = {
      name: "S",
      data: [],
      dataTables: [
        { range: "A1:B3", columnInput: "A2000000" },
        { range: "A1:B3", rowInput: "A1:A100" },
        { range: "A1:B3", rowInput: 7 },
      ],
      scenarios: [{ name: "Odd", values: { "Other!A100": 1, A2000000: 2, a1: 3 } }],
    };
    assert.deepEqual(withinLoadedRows(sheet, 10), sheet);
  });

  it("leaves a sheet and a range alone for a row count that is not one", () => {
    const sheet = { name: "S", data: [], arrayFormulas: ["A1:A20"] };
    [Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY, 2_000_000].forEach((rows) => {
      assert.equal(withinLoadedRows(sheet, rows), sheet, String(rows));
      assert.equal(clippedRange("A1:A5", rows), "A1:A5", String(rows));
    });
  });

  it("leaves out a field nothing is left of, and keeps a field that is not a list as it is", () => {
    const sheet = { name: "S", data: [], arrayFormulas: ["A11:A12"], dataTables: [{ range: "B11:C12" }], rows: [{ row: "11" }] };
    assert.deepEqual(withinLoadedRows(sheet, 10), { name: "S", data: [] });
    assert.deepEqual(withinLoadedRows({ name: "S", data: [], dataTables: "x", rows: null }, 10), { name: "S", data: [], dataTables: "x", rows: null });
  });

  it("cuts only the sheets the report says were cut", () => {
    const report = [
      { name: "Cut", rows: 10, totalRows: 30 },
      { name: "Whole", rows: 10, totalRows: 10 },
    ];
    const clipped = withinLoadedRowsOf([arraySheet("Cut"), arraySheet("Whole"), arraySheet("Unlisted")], report);
    assert.deepEqual(
      clipped.map((each) => each.arrayFormulas),
      [["A1:A10"], ["A1:A20"], ["A1:A20"]],
    );
  });
});

/** A generated range: its corners anywhere on the first rows and columns, written either way round. */
function generatedRange(random: Random): string {
  const [rowA, rowB] = [1 + Math.floor(random() * MAX_ROW), 1 + Math.floor(random() * MAX_ROW)];
  const [colA, colB] = ["ABCDE"[Math.floor(random() * 5)] ?? "A", "ABCDE"[Math.floor(random() * 5)] ?? "A"];
  return `${colA}${Math.min(rowA, rowB)}:${colB}${Math.max(rowA, rowB)}`;
}

describe("clippedRange over generated ranges", () => {
  it(`keeps each range's top-left corner and columns, ends at or above the cut, and leaves one inside it (LOADED_ROWS_SEED=${SEED})`, () => {
    console.log(`LOADED_ROWS_SEED=${SEED}`);
    forTrials(SEED, TRIALS, (random) => {
      const [range, loaded, least] = [generatedRange(random), 1 + Math.floor(random() * MAX_ROW), 1 + Math.floor(random() * 3)];
      const [before, after] = [parseRangeBounds(range), parseRangeBounds(clippedRange(range, loaded, least) ?? "")];
      const message = JSON.stringify({ range, loaded, least });
      if (before === null) return assert.fail(message);
      if (before.endRow <= loaded) return assert.equal(clippedRange(range, loaded, least), range, message);
      if (loaded - before.startRow + 1 < least) return assert.equal(after, null, message);
      assert.deepEqual(after, { ...before, endRow: loaded }, message);
    });
  });
});

describe("opening a cut sheet", () => {
  it("cuts an array formula crossing the cut, so the sheet recalculates to no more rows than it loaded", async () => {
    const last = MAX_IMPORTED_ROWS;
    const bytes = xlsxBytes([
      [
        "Far",
        { "!ref": "A1:A1048576", A1: { t: "n", v: 1 }, A1048576: { t: "n", v: 2 }, [`A${last}`]: { t: "n", v: 1, f: "{1;2;3}", F: `A${last}:A${last + 2}` } },
      ],
    ]);
    const { sheets } = await openedWorkbook({ file: "artifacts/far.xlsx" }, bytesFiles({ "far.xlsx": bytes }));
    assert.deepEqual(sheets[0]?.arrayFormulas, [`A${last}:A${last}`]);
    const engineSheets = sheets.map(toEngineSheet);
    const values = engineSheets[0] && calculateSheet(engineSheets[0], engineSheets, { skipFormatting: true }).data;
    assert.equal(values?.length, last);
    assert.equal(values?.[last - 1]?.[0], 1);
  });
});
