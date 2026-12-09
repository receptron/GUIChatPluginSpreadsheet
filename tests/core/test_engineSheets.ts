import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { toEngineSheet } from "../../src/core/engineSheets.js";

describe("toEngineSheet", () => {
  it("is the sheet's name and cells in the engine's form, with no pivots key when it draws none", () => {
    assert.deepEqual(toEngineSheet({ name: "S", data: [[1, null]] }), { name: "S", data: [[1, null]] });
    assert.deepEqual(Object.keys(toEngineSheet({ name: "S", data: [], pivots: [{ at: "A1" }] })), ["name", "data"]);
  });

  it("carries the pivots that read", () => {
    const sheet = toEngineSheet({ name: "S", data: [], pivots: [{ source: "A1:B3", at: "D1", rows: ["k"], values: ["v"] }] });
    assert.equal(sheet.pivots?.length, 1);
    assert.equal(sheet.pivots?.[0]?.at, "D1");
  });

  it("carries the pivots and the hidden rows together when a sheet has both", () => {
    const sheet = toEngineSheet({
      name: "S",
      data: [],
      pivots: [{ source: "A1:B3", at: "D1", rows: ["k"], values: ["v"] }],
      rows: [{ row: "2:3", hidden: true }],
    });
    assert.deepEqual([sheet.pivots?.length, sheet.hiddenRows], [1, [{ first: 1, last: 2 }]]);
  });
});
