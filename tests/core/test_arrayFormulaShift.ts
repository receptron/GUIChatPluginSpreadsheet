import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { arrayFormulaCut, withArrayFormulasShifted } from "../../src/core/arrayFormulaShift.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const change = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  sheet: "S",
  axis,
  kind,
  at,
  count,
});
const RANGES = ["C2:D5", "F1"];

describe("array formulas when rows or columns are inserted or deleted", () => {
  it("moves a range with its cells when the change is before it, and leaves it when the change is after it", () => {
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("row", "insert", 1, 2)), ["C4:D7", "F3"]);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("row", "insert", 2)), ["C3:D6", "F1"]);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("row", "insert", 6)), ["C2:D5", "F1"]);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("column", "delete", 1, 2)), ["A2:B5", "D1"]);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("column", "insert", 5)), ["C2:D5", "G1"]);
  });

  it("removes a range a delete covers whole", () => {
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("row", "delete", 1, 5)), []);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("column", "delete", 3, 2)), ["D1"]);
    assert.deepEqual(withArrayFormulasShifted(RANGES, change("row", "delete", 1)), ["C1:D4"]);
  });

  it("refuses a change that would cut through a range, and allows one at its edges", () => {
    [
      change("row", "insert", 3),
      change("row", "insert", 5),
      change("row", "delete", 5, 2),
      change("row", "delete", 1, 2),
      change("column", "delete", 4),
    ].forEach((cut) => assert.match(arrayFormulaCut(RANGES, cut) ?? "", /part of the array formula over C2:D5/, JSON.stringify(cut)));
    [
      change("row", "insert", 2),
      change("row", "insert", 6),
      change("row", "delete", 2, 4),
      change("column", "insert", 3),
      change("column", "delete", 5),
    ].forEach((allowed) => assert.equal(arrayFormulaCut(RANGES, allowed), null, JSON.stringify(allowed)));
  });

  it("reads a missing or malformed list as no ranges", () => {
    [undefined, "C2:C5", [3, "nope"]].forEach((written) => {
      assert.equal(arrayFormulaCut(written, change("row", "insert", 3)), null);
      assert.deepEqual(withArrayFormulasShifted(written, change("row", "insert", 3)), []);
    });
  });

  it("goes through withAxisChange: the sheet's ranges move, and a cut is refused", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[null], [null, null, { v: "=1" }]], arrayFormulas: ["C2:C3"] }];
    const moved = withAxisChange(sheets, change("row", "insert", 1));
    assert.ok(typeof moved !== "string");
    assert.deepEqual(moved[0]?.arrayFormulas, ["C3:C4"]);
    assert.match(String(withAxisChange(sheets, change("row", "delete", 3))), /array formula over C2:C3/);
    const plain = withAxisChange([{ name: "S", data: [] }], change("row", "insert", 1));
    assert.ok(typeof plain !== "string" && !("arrayFormulas" in (plain[0] ?? {})));
  });
});
