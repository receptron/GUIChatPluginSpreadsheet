// Array formulas under an edit's writes and clears: the guards both ways, and the abnormal inputs.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { arrayClearProblem, arrayWriteProblem, withArrayFormulasCleared } from "../../src/core/arrayFormulaEdit.js";
import type { CellArea } from "../../src/core/errorOrigins.js";

const RANGES = ["B2:C3", "E5"];
const area = (top: number, left: number, bottom: number, right: number): CellArea => ({ sheet: "S", top, left, bottom, right });

describe("arrayWriteProblem", () => {
  it("refuses a value written into an array's covered cell, or a value at its top-left cell", () => {
    assert.match(arrayWriteProblem(RANGES, 2, 2, { v: 9 }) ?? "", /part of the array formula over B2:C3, which Excel does not allow/);
    assert.match(arrayWriteProblem(RANGES, 1, 1, { v: "text" }) ?? "", /over B2:C3/);
    assert.match(arrayWriteProblem(RANGES, 4, 4, { v: 1 }) ?? "", /over E5/);
    assert.match(arrayWriteProblem(RANGES, 2, 1, { v: "=A1" }) ?? "", /over B2:C3/, "a formula in a covered cell is still part of the array");
    assert.match(arrayWriteProblem(RANGES, 1, 2, { v: "=A1" }) ?? "", /over B2:C3/, "a formula on the top row, right of the top-left cell");
  });

  it("lets through a formula at the top-left cell, a format or style alone, and any cell outside the ranges", () => {
    assert.equal(arrayWriteProblem(RANGES, 1, 1, { v: "=A1:B2*2" }), null);
    assert.equal(arrayWriteProblem(RANGES, 2, 2, { f: "0.0%" }), null);
    assert.equal(arrayWriteProblem(RANGES, 2, 2, { s: { bold: true } }), null);
    assert.equal(arrayWriteProblem(RANGES, 0, 0, { v: 1 }), null);
    assert.equal(arrayWriteProblem(RANGES, 3, 3, { v: 1 }), null, "the cell past the range's corner");
    assert.equal(arrayWriteProblem(RANGES, 3, 1, { v: 1 }), null, "the cell below the range");
    assert.equal(arrayWriteProblem(RANGES, 1, 3, { v: 1 }), null, "the cell right of the range");
  });

  it("finds nothing on a sheet without array formulas, or with entries that are not ranges", () => {
    [undefined, null, [], "B2:C3", [5, null, "Sheet!B2:C3", "not a range"]].forEach((arrayFormulas) =>
      assert.equal(arrayWriteProblem(arrayFormulas, 1, 1, { v: 1 }), null),
    );
  });
});

describe("arrayClearProblem and withArrayFormulasCleared", () => {
  it("refuses a clear cutting through an array, naming it", () => {
    assert.match(arrayClearProblem(RANGES, area(2, 2, 2, 2)) ?? "", /over B2:C3.*clear the whole range or none of it/);
    assert.match(arrayClearProblem(RANGES, area(0, 0, 1, 1)) ?? "", /over B2:C3/);
  });

  it("takes a clear covering an array whole, or missing it, and drops only the arrays covered whole", () => {
    assert.equal(arrayClearProblem(RANGES, area(1, 1, 2, 2)), null);
    assert.equal(arrayClearProblem(RANGES, area(0, 0, 9, 9)), null);
    assert.equal(arrayClearProblem(RANGES, area(0, 0, 0, 9)), null);
    assert.deepEqual(withArrayFormulasCleared(RANGES, area(1, 1, 2, 2)), ["E5"]);
    assert.deepEqual(withArrayFormulasCleared(RANGES, area(0, 0, 9, 9)), []);
    assert.deepEqual(withArrayFormulasCleared(RANGES, area(0, 0, 0, 9)), RANGES);
  });

  it("finds nothing to refuse or keep on a sheet without readable array formulas", () => {
    [undefined, null, "B2:C3", [7]].forEach((arrayFormulas) => {
      assert.equal(arrayClearProblem(arrayFormulas, area(0, 0, 9, 9)), null);
      assert.deepEqual(withArrayFormulasCleared(arrayFormulas, area(0, 0, 9, 9)), []);
    });
  });
});
