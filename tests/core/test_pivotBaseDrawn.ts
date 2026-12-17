// A sheet's pivot with a value shown against a base field (Running Total In, Difference From, % Difference From),
// drawn as the sheet is calculated. The numbers are pandas 3.1.2's: pivot_table(aggfunc="sum"), then cumsum along
// Month, less East's row, and the ratio to the previous month less 1. The blank cells are those #1490's decision
// leaves blank: no value, a missing base, the base item itself, and the grand total on the base field's axis.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "agentcalc/internal/functions/index";
import { calculateSheet } from "agentcalc/internal/index";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { engineSheetsOf } from "../../src/core/engineSheets.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const DATA: SpreadsheetSheet = {
  name: "Data",
  data: [
    ["Region", "Month", "Sales"],
    ["East", 1, 10],
    ["West", 1, 20],
    ["East", 2, 5],
    ["West", 2, 7],
    ["East", 3, 3],
  ].map((row) => row.map((v) => ({ v }))),
};

/** The table a pivot of Sales by Region and Month draws with `shown` as its value, its header rows left out. */
function drawn(shown: Record<string, unknown>): unknown[][] {
  const pivots = [{ source: "Data!A1:C6", at: "A1", rows: ["Region"], columns: ["Month"], values: [{ field: "Sales", ...shown }] }];
  const sheets = engineSheetsOf([DATA, { name: "Report", data: [], pivots }]);
  const report = sheets[1];
  if (report === undefined) throw new Error("no report sheet");
  const calculated = calculateSheet(report, sheets, { skipFormatting: true }).data;
  const HEADER_ROWS = 3;
  return calculated.slice(HEADER_ROWS).map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : cell)));
}

const TOTAL = "合計";

const close = (actual: unknown[][], expected: unknown[][]): void => {
  const rounded = (rows: unknown[][]) => rows.map((row) => row.map((cell) => (typeof cell === "number" ? Number(cell.toFixed(12)) : cell)));
  assert.deepEqual(rounded(actual), expected);
};

describe("a pivot shown against a base field, drawn", () => {
  it("draws the plain sums it is built on", () => {
    close(drawn({}), [
      ["East", 10, 5, 3, 18],
      ["West", 20, 7, "", 27],
      [TOTAL, 30, 12, 3, 45],
    ]);
  });

  it("runs a total along Month, a blank cell staying blank, the grand total column blank", () => {
    close(drawn({ showAs: "runningTotalIn", baseField: "Month" }), [
      ["East", 10, 15, 18, ""],
      ["West", 20, 27, "", ""],
      [TOTAL, 30, 42, 45, ""],
    ]);
  });

  it("subtracts East's value, East's own row and the grand total row blank", () => {
    close(drawn({ showAs: "differenceFrom", baseField: "Region", baseItem: "East" }), [
      ["East", "", "", "", ""],
      ["West", 10, 2, "", 9],
      [TOTAL, "", "", "", ""],
    ]);
  });

  it("answers #N/A to GETPIVOTDATA on such a field, and the plain sum without one", () => {
    const lookup = { v: '=GETPIVOTDATA("Sales",A1,"Region","West")' };
    const pivotOf = (shown: Record<string, unknown>) => ({ source: "Data!A1:C6", at: "A1", rows: ["Region"], values: [{ field: "Sales", ...shown }] });
    const answers = [{}, { showAs: "runningTotalIn", baseField: "Region" }].map((shown) => {
      const sheets = engineSheetsOf([DATA, { name: "Report", data: [[{ v: "" }, { v: "" }, { v: "" }, lookup]], pivots: [pivotOf(shown)] }]);
      const report = sheets[1];
      const answer = report === undefined ? null : calculateSheet(report, sheets, { skipFormatting: true }).data[0]?.[3];
      return isSpreadsheetErrorValue(answer) ? answer.code : answer;
    });
    assert.deepEqual(answers, [27, "#N/A"]);
  });

  it("compares with the previous month, the first month blank", () => {
    close(drawn({ showAs: "percentDifferenceFrom", baseField: "Month", baseItem: "(previous)" }), [
      ["East", "", -0.5, -0.4, ""],
      ["West", "", -0.65, "", ""],
      [TOTAL, "", -0.6, -0.75, ""],
    ]);
  });
});
