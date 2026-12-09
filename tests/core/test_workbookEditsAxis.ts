// The insertRows, deleteRows, insertColumns and deleteColumns edits: references follow on every sheet,
// the call's own earlier writes and clears move with the cells, and the conflicts that refuse a call.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { WorkbookEditResult } from "../../src/core/workbookEdits.js";
import { readEdits } from "../../src/core/editRequests.js";
import { editCallsOn } from "./editCalls.js";
import { formulasRewritten, indexBefore, movedArea, movedPlace } from "../../src/core/axisEditTracking.js";
import { EXCEL_ROWS } from "../../src/engine/excelGrid.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SheetAxisChange } from "../../src/engine/referenceShift.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const workbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "Region" }, { v: "Units" }],
      [{ v: "North" }, { v: 7 }],
      [{ v: "South" }, { v: 9 }],
      [{ v: "Total" }, { v: "=SUM(B2:B3)" }],
    ],
  },
  { name: "Summary", data: [[{ v: "=Data!B4" }, { v: "=Data!B2" }]] },
];

const { edits, applied, refused } = editCallsOn(workbook);

const valueAt = (result: WorkbookEditResult, sheet: number, row: number, col: number): unknown => {
  const cell = result.sheets[sheet]?.data[row]?.[col];
  return cell !== null && typeof cell === "object" ? cell.v : cell;
};

describe("reading the axis edits", () => {
  it("reads each op with its range, and refuses one without a range", () => {
    assert.deepEqual(edits([{ op: "insertRows", range: "Data!3:4" }]), [{ op: "insertRows", range: "Data!3:4" }]);
    assert.deepEqual(edits([{ op: "deleteColumns", range: "B" }]), [{ op: "deleteColumns", range: "B" }]);
    assert.match(readEdits([{ op: "deleteRows" }]).problems.join(), /"range" is .*not text/);
  });
});

describe("insertRows and deleteRows", () => {
  it("inserts rows inside a range, growing it and moving every sheet's references", () => {
    const result = applied([{ op: "insertRows", range: "Data!3" }]);
    assert.equal(valueAt(result, 0, 4, 1), "=SUM(B2:B4)");
    assert.equal(valueAt(result, 1, 0, 0), "=Data!B5");
    assert.equal(valueAt(result, 1, 0, 1), "=Data!B2");
    assert.deepEqual(result.changes, ["inserted 1 row(s) at Data!3:3, rewriting 2 formula(s)"]);
  });

  it("deletes rows, shrinking ranges and making a reference to a deleted cell #REF!", () => {
    const result = applied([{ op: "deleteRows", range: "Data!2" }]);
    assert.equal(valueAt(result, 0, 2, 1), "=SUM(B2:B2)");
    assert.equal(valueAt(result, 1, 0, 0), "=Data!B3");
    assert.equal(valueAt(result, 1, 0, 1), "=Data!#REF!");
  });

  it("reads a range without a sheet as the first sheet's", () => {
    const result = applied([{ op: "insertRows", range: "1:2" }]);
    assert.equal(valueAt(result, 0, 2, 0), "Region");
    assert.deepEqual(result.changes, ["inserted 2 row(s) at Data!1:2, rewriting 3 formula(s)"]);
  });

  it("names a sheet that needs quotes as Excel writes it", () => {
    const result = applied([{ op: "deleteRows", range: "'Q 1'!1" }], [{ name: "Q 1", data: [[1], [2]] }]);
    assert.deepEqual(result.changes, ["deleted 1 row(s) at 'Q 1'!1:1, rewriting 0 formula(s)"]);
    assert.deepEqual(result.sheets[0]?.data, [[2]]);
  });
});

describe("insertColumns and deleteColumns", () => {
  it("inserts columns, moving the cells and the references to them", () => {
    const result = applied([{ op: "insertColumns", range: "Data!A:B" }]);
    assert.equal(valueAt(result, 0, 3, 3), "=SUM(D2:D3)");
    assert.equal(valueAt(result, 1, 0, 0), "=Data!D4");
    assert.deepEqual(result.changes, ["inserted 2 column(s) at Data!A:B, rewriting 3 formula(s)"]);
  });

  it("deletes a column, making references to it #REF!", () => {
    const result = applied([{ op: "deleteColumns", range: "Data!B" }]);
    assert.deepEqual(result.sheets[0]?.data[3], [{ v: "Total" }]);
    assert.equal(valueAt(result, 1, 0, 0), "=Data!#REF!");
  });
});

describe("axis edits and defined names", () => {
  const named = (): SpreadsheetSheet[] => {
    const [data, summary] = workbook();
    const names = [
      { name: "Units", refersTo: "=Data!$B$2:$B$3" },
      { name: "Total", refersTo: "=Data!$B$4" },
      { name: "Rate", refersTo: "=0.5" },
    ];
    return [
      { ...(data ?? { name: "Data", data: [] }), names },
      { ...(summary ?? { name: "Summary", data: [] }), data: [[{ v: "=SUM(Units)" }, { v: "=Total*Rate" }]] },
    ];
  };
  const definitions = (result: WorkbookEditResult): unknown[] => (result.sheets[0]?.names ?? []).map((spec) => spec.refersTo);
  const summaryValues = (result: WorkbookEditResult): unknown[] => calculatedWorkbook(result.sheets, NO_CUSTOM_FUNCTIONS).calculated[1]?.[0] ?? [];

  it("grows a name's range when rows are inserted inside it, and moves a name past the insert", () => {
    const result = applied(
      [
        { op: "insertRows", range: "Data!3:3" },
        { op: "set", cell: "Data!B3", v: 4 },
      ],
      named(),
    );
    assert.deepEqual(definitions(result), ["=Data!$B$2:$B$4", "=Data!$B$5", "=0.5"]);
    assert.deepEqual(summaryValues(result), [20, 10]);
  });

  it("leaves a name alone when rows are inserted below it", () => {
    assert.deepEqual(definitions(applied([{ op: "insertRows", range: "Data!6:7" }], named())), ["=Data!$B$2:$B$3", "=Data!$B$4", "=0.5"]);
  });

  it("shrinks a name's range when some of its rows are deleted", () => {
    const result = applied([{ op: "deleteRows", range: "Data!3:3" }], named());
    assert.deepEqual(definitions(result), ["=Data!$B$2:$B$2", "=Data!$B$3", "=0.5"]);
    assert.deepEqual(summaryValues(result), [7, 3.5]);
  });

  it("makes a name #REF! when every cell it refers to is deleted, and calculates #REF! where it is read", () => {
    const result = applied([{ op: "deleteRows", range: "Data!2:3" }], named());
    assert.deepEqual(definitions(result), ["=Data!#REF!", "=Data!$B$2", "=0.5"]);
    // The total's own formula summed the deleted rows, so it is #REF! too, as in Excel.
    assert.deepEqual(
      summaryValues(result).map((value) => String(value)),
      ["#REF!", "#REF!"],
    );
  });

  it("moves a name with inserted columns, and makes it #REF! when its column is deleted", () => {
    assert.deepEqual(definitions(applied([{ op: "insertColumns", range: "Data!A:A" }], named())), ["=Data!$C$2:$C$3", "=Data!$C$4", "=0.5"]);
    assert.deepEqual(definitions(applied([{ op: "deleteColumns", range: "Data!B:B" }], named())), ["=Data!#REF!", "=Data!#REF!", "=0.5"]);
  });

  it("leaves a name on another sheet's cells alone when this sheet's rows move", () => {
    const sheets = named();
    const result = applied([{ op: "insertRows", range: "Summary!1:1" }], sheets);
    assert.deepEqual(definitions(result), ["=Data!$B$2:$B$3", "=Data!$B$4", "=0.5"]);
    assert.deepEqual(calculatedWorkbook(result.sheets, NO_CUSTOM_FUNCTIONS).calculated[1]?.[1], [16, 8]);
  });
});

describe("an axis edit among the other edits of a call", () => {
  it("moves a cell an earlier edit wrote, and names it where it ended up", () => {
    const result = applied([
      { op: "set", cell: "Data!C3", v: 5 },
      { op: "insertRows", range: "Data!1" },
    ]);
    assert.equal(valueAt(result, 0, 3, 2), 5);
    assert.deepEqual(result.written, [{ sheet: "Data", row: 3, col: 2 }]);
  });

  it("rewrites a formula an earlier edit wrote, as typing it and then inserting would", () => {
    const result = applied([
      { op: "set", cell: "Summary!C1", v: "=SUM(Data!B2:B3)" },
      { op: "insertRows", range: "Data!3" },
    ]);
    assert.equal(valueAt(result, 1, 0, 2), "=SUM(Data!B2:B4)");
  });

  it("lets a later edit write where the earlier written cell used to be", () => {
    const result = applied([
      { op: "set", cell: "Data!C3", v: 5 },
      { op: "insertRows", range: "Data!1" },
      { op: "set", cell: "Data!C3", v: 6 },
    ]);
    assert.equal(valueAt(result, 0, 2, 2), 6);
    assert.equal(valueAt(result, 0, 3, 2), 5);
  });

  it("refuses a later write onto a cell an earlier edit wrote, now moved", () => {
    const problems = refused([
      { op: "set", cell: "Data!C3", v: 5 },
      { op: "insertColumns", range: "Data!A" },
      { op: "set", cell: "Data!D3", v: 6 },
    ]);
    assert.match(problems.join(), /edits 1 and 3 conflict: edit 1 writes Data!D3/);
  });

  it("refuses deleting a row an earlier edit wrote", () => {
    const problems = refused([
      { op: "set", cell: "Data!C3", v: 5 },
      { op: "deleteRows", range: "Data!2:3" },
    ]);
    assert.deepEqual(problems, ["edit 2 (deleteRows): edits 1 and 2 conflict: edit 1 writes Data!C3 and edit 2 deletes it"]);
  });

  it("lets a delete remove cells an earlier edit cleared, and keeps the clear's remaining cells cleared", () => {
    const result = applied([
      { op: "clear", range: "Data!A2:A4" },
      { op: "deleteRows", range: "Data!2" },
    ]);
    assert.deepEqual(result.cleared, [
      { sheet: "Data", row: 1, col: 0 },
      { sheet: "Data", row: 2, col: 0 },
    ]);
    assert.match(
      refused([
        { op: "clear", range: "Data!A2:A4" },
        { op: "deleteRows", range: "Data!2" },
        { op: "set", cell: "Data!A3", v: 1 },
      ]).join(),
      /conflict/,
    );
  });

  it("splits a cleared area when rows are inserted inside it, so the new cells can be written", () => {
    const result = applied([
      { op: "clear", range: "Data!A2:A3" },
      { op: "insertRows", range: "Data!3" },
      { op: "set", cell: "Data!A3", v: "new" },
    ]);
    assert.equal(valueAt(result, 0, 2, 0), "new");
    assert.match(
      refused([
        { op: "clear", range: "Data!A2:A3" },
        { op: "insertRows", range: "Data!3" },
        { op: "set", cell: "Data!A4", v: 1 },
      ]).join(),
      /conflict/,
    );
  });

  it("refuses deleting a sheet an earlier edit inserted rows into", () => {
    const problems = refused([
      { op: "insertRows", range: "Summary!1" },
      { op: "deleteSheet", sheet: "Summary" },
    ]);
    assert.match(problems.join(), /edits 1 and 2 conflict: edit 1 changes sheet "Summary"/);
  });

  it("gives the workbook back when rows inserted are deleted again", () => {
    const start = workbook();
    const result = applied([
      { op: "insertRows", range: "Data!2:3" },
      { op: "deleteRows", range: "Data!2:3" },
      { op: "insertColumns", range: "Data!B" },
      { op: "deleteColumns", range: "Data!B" },
    ]);
    assert.deepEqual(result.sheets, start);
  });
});

describe("axis edits that cannot be made", () => {
  it("refuses an unreadable range, an unknown sheet and a grid overflow, naming the edit", () => {
    assert.match(refused([{ op: "insertRows", range: "B2" }]).join(), /edit 1 \(insertRows\): "B2" is not rows/);
    assert.match(refused([{ op: "deleteColumns", range: "Nope!B" }]).join(), /no sheet named "Nope"/);
    const tall: SpreadsheetSheet[] = [{ name: "S", data: [[1]] }];
    assert.match(refused([{ op: "insertRows", range: `S!1:${EXCEL_ROWS}` }], tall).join(), /past the sheet's last row/);
  });

  it("refuses cutting a legacy array formula", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [["=A2:A3*2"], [], []], arrayFormulas: ["A1:A2"] }];
    assert.match(refused([{ op: "deleteRows", range: "S!2" }], sheets).join(), /part of the array formula/);
  });
});

const rows = (kind: SheetAxisChange["kind"], at: number, count: number): SheetAxisChange => ({ sheet: "S", axis: "row", kind, at, count });

describe("axisEditTracking", () => {
  const area = { top: 1, bottom: 4, left: 0, right: 2 };

  it("moves a place, and loses a deleted one", () => {
    assert.deepEqual(movedPlace({ row: 3, col: 1 }, rows("insert", 2, 2)), { row: 5, col: 1 });
    assert.deepEqual(movedPlace({ row: 0, col: 1 }, rows("insert", 2, 2)), { row: 0, col: 1 });
    assert.equal(movedPlace({ row: 3, col: 1 }, rows("delete", 4, 1)), null);
    assert.deepEqual(movedPlace({ row: 3, col: 5 }, { ...rows("delete", 2, 2), axis: "column" }), { row: 3, col: 3 });
  });

  it("moves, splits, shrinks and drops an area", () => {
    assert.deepEqual(movedArea(area, rows("insert", 2, 1)), [{ ...area, top: 2, bottom: 5 }]);
    assert.deepEqual(movedArea(area, rows("insert", 4, 2)), [
      { ...area, top: 1, bottom: 2 },
      { ...area, top: 5, bottom: 6 },
    ]);
    assert.deepEqual(movedArea(area, rows("insert", 6, 1)), [area]);
    assert.deepEqual(movedArea(area, rows("delete", 1, 3)), [{ ...area, top: 0, bottom: 1 }]);
    assert.deepEqual(movedArea(area, rows("delete", 2, 4)), []);
  });

  it("finds the index a cell had before a change, null for an inserted one", () => {
    assert.equal(indexBefore(0, rows("insert", 2, 2)), 0);
    assert.equal(indexBefore(1, rows("insert", 2, 2)), null);
    assert.equal(indexBefore(3, rows("insert", 2, 2)), 1);
    assert.equal(indexBefore(1, rows("delete", 2, 2)), 3);
  });

  it("counts only the formulas whose text changed", () => {
    const before: SpreadsheetSheet[] = [{ name: "S", data: [["=A2"], [1], ["=1+1"]] }];
    const after: SpreadsheetSheet[] = [{ name: "S", data: [["=A3"], [], [1], ["=1+1"]] }];
    assert.equal(formulasRewritten(before, after, rows("insert", 2, 1)), 1);
  });

  it("compares another sheet's formulas cell for cell, as its cells do not move", () => {
    const other: SpreadsheetSheet = { name: "T", data: [[1], ["=1+1"]] };
    const before: SpreadsheetSheet[] = [{ name: "S", data: [[1]] }, other];
    const after: SpreadsheetSheet[] = [{ name: "S", data: [[], [1]] }, other];
    assert.equal(formulasRewritten(before, after, rows("insert", 1, 1)), 0);
  });
});
