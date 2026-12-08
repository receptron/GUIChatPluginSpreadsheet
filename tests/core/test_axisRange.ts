// The rows or columns an edit names, read as Excel's row and column selections.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { axisRangeOf } from "../../src/core/axisRange.ts";

describe("axisRangeOf", () => {
  it("reads rows and columns, with or without a sheet, one or several, either order", () => {
    assert.deepEqual(axisRangeOf("Data!5:7", "row"), { sheet: "Data", at: 5, count: 3 });
    assert.deepEqual(axisRangeOf(" 4 ", "row"), { sheet: null, at: 4, count: 1 });
    assert.deepEqual(axisRangeOf("'My data'!$9:$7", "row"), { sheet: "My data", at: 7, count: 3 });
    assert.deepEqual(axisRangeOf("B:C", "column"), { sheet: null, at: 2, count: 2 });
    assert.deepEqual(axisRangeOf("Data!aa", "column"), { sheet: "Data", at: 27, count: 1 });
    assert.deepEqual(axisRangeOf("Data!B:data!D", "column"), { sheet: "Data", at: 2, count: 3 });
  });

  it("refuses cells, the other axis, off-grid places, 3-D spans, two sheets and text that is not a range", () => {
    ["A1", "A1:B2", "B:C", "0", "1048577", "Jan:Mar!5", "Data!5:Other!6", "5:7+1", "", "rows", "5:"].forEach((written) =>
      assert.equal(typeof axisRangeOf(written, "row"), "string", written),
    );
    ["5:7", "A1", "XFE", "Data!B:Other!C"].forEach((written) => assert.equal(typeof axisRangeOf(written, "column"), "string", written));
  });
});
