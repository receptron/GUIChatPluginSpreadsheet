import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.js";

describe("rowsHiddenByFilters", () => {
  const texts = [["Region", "Sales"], ["West", "10"], ["East", "20"], ["West"], [], ["North", ""]];

  it("hides a data row whose text in a filtered column is not kept; the header always shows", () => {
    assert.deepEqual([...rowsHiddenByFilters(texts, [{ col: 0, shown: ["West"] }])], [2, 4, 5]);
    assert.deepEqual([...rowsHiddenByFilters(texts, [{ col: 0, shown: ["Region"] }])], [1, 2, 3, 4, 5]);
  });

  it("reads a short row as the empty text there, and keeps it only when the empty text is kept", () => {
    assert.deepEqual([...rowsHiddenByFilters(texts, [{ col: 1, shown: [""] }])], [1, 2]);
  });

  it("hides a row any filter hides, and nothing without filters", () => {
    assert.deepEqual(
      [
        ...rowsHiddenByFilters(texts, [
          { col: 0, shown: ["West", "East"] },
          { col: 1, shown: ["10"] },
        ]),
      ],
      [2, 3, 4, 5],
    );
    assert.deepEqual([...rowsHiddenByFilters(texts, [])], []);
    assert.deepEqual([...rowsHiddenByFilters([], [{ col: 0, shown: [] }])], []);
  });
});
