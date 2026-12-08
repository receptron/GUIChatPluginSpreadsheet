// The edit ops inserting and deleting rows and columns: in order with the other edits, the cells
// earlier edits wrote or cleared moving with them, and the problems that refuse a whole call.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits, type WorkbookEditResult } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const workbook = (): SpreadsheetSheet[] => [
  { name: "Data", data: [[{ v: "Item" }, { v: "Amount" }], [{ v: "A" }, { v: 10 }], [{ v: "B" }, { v: 20 }]] },
  { name: "Summary", data: [[{ v: "Total" }, { v: "=SUM(Data!B2:B3)" }]] },
];

const outcomeOf = (raw: unknown[], sheets: SpreadsheetSheet[] = workbook()) => {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, [], "the edits are readable");
  return applyWorkbookEdits(sheets, read.requests);
};

const applied = (raw: unknown[], sheets?: SpreadsheetSheet[]): WorkbookEditResult => {
  const outcome = outcomeOf(raw, sheets);
  assert.ok(outcome.ok, outcome.ok ? "" : outcome.problems.join(" | "));
  return outcome;
};

const refused = (raw: unknown[], sheets?: SpreadsheetSheet[]): string => {
  const outcome = outcomeOf(raw, sheets);
  assert.equal(outcome.ok, false, "expected the edits to be refused");
  return outcome.ok ? "" : outcome.problems.join(" | ");
};

describe("insertRows, deleteRows, insertColumns, deleteColumns", () => {
  it("inserts rows inside a range another sheet reads, growing the range, and fills them in a later edit", () => {
    const result = applied([
      { op: "insertRows", range: "Data!3" },
      { op: "setRows", cell: "Data!A3", rows: [["C", 5]] },
    ]);
    assert.deepEqual(result.sheets[0]?.data[2], [{ v: "C" }, { v: 5 }]);
    assert.deepEqual(result.sheets[0]?.data[3], [{ v: "B" }, { v: 20 }]);
    assert.deepEqual(result.sheets[1]?.data[0]?.[1], { v: "=SUM(Data!B2:B4)" });
    assert.deepEqual(result.changes, ['inserted rows 3:3 of "Data", moving every reference to the cells after them']);
    assert.deepEqual(result.written, [
      { sheet: "Data", row: 2, col: 0 },
      { sheet: "Data", row: 2, col: 1 },
    ]);
  });

  it("deletes columns on the first sheet when no sheet is named, turning references to them into #REF!", () => {
    const result = applied([{ op: "deleteColumns", range: "B" }]);
    assert.deepEqual(result.sheets[0]?.data, [[{ v: "Item" }], [{ v: "A" }], [{ v: "B" }]]);
    assert.deepEqual(result.sheets[1]?.data[0]?.[1], { v: "=SUM(Data!#REF!)" });
    assert.match(result.changes[0] ?? "", /deleted columns B:B of "Data"/);
  });

  it("moves a cell an earlier edit wrote, so the reply names where it now is", () => {
    const result = applied([
      { op: "set", cell: "Data!B3", v: 30 },
      { op: "insertRows", range: "Data!1:2" },
      { op: "insertColumns", range: "Data!A" },
    ]);
    assert.deepEqual(result.written, [{ sheet: "Data", row: 4, col: 2 }]);
    assert.deepEqual(result.sheets[0]?.data[4]?.[2], { v: 30 });
  });

  it("splits a cleared area that rows are inserted into: a write to a new row is not a conflict, one to a moved cleared cell is", () => {
    applied([
      { op: "clear", range: "Data!B2:B3" },
      { op: "insertRows", range: "Data!3" },
      { op: "set", cell: "Data!B3", v: 1 },
    ]);
    assert.match(
      refused([
        { op: "clear", range: "Data!B2:B3" },
        { op: "insertRows", range: "Data!3" },
        { op: "set", cell: "Data!B4", v: 1 },
      ]),
      /edits 1 and 3 conflict: edit 1 clears Data!B4/,
    );
  });

  it("refuses deleting a row an earlier edit wrote, and leaves the cleared cells it deletes", () => {
    assert.match(
      refused([
        { op: "set", cell: "Data!A2", v: "x" },
        { op: "deleteRows", range: "Data!2" },
      ]),
      /edits 1 and 2 conflict: edit 1 writes Data!A2 and edit 2 deletes its row/,
    );
    const result = applied([
      { op: "clear", range: "Data!A2:B2" },
      { op: "deleteRows", range: "Data!2" },
    ]);
    assert.deepEqual(result.cleared, []);
  });

  it("refuses a range that is not rows or columns, a missing sheet, and a change off the grid", () => {
    assert.match(refused([{ op: "insertRows", range: "Data!A1" }]), /edit 1 \(insertRows\): "Data!A1" is not rows/);
    assert.match(refused([{ op: "deleteColumns", range: "Data!2:3" }]), /is not columns/);
    assert.match(refused([{ op: "insertRows", range: "Nope!2" }]), /no sheet named "Nope"/);
    assert.match(refused([{ op: "insertRows", range: "Data!1:1048576" }]), /push written cells past/);
  });

  it("reads the range field like any other text field", () => {
    const read = readEdits([{ op: "insertRows" }, { op: "deleteColumns", range: 3 }]);
    assert.equal(read.requests.length, 0);
    assert.equal(read.problems.length, 2);
  });
});
