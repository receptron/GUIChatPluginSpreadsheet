import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writtenArrayRanges } from "../../src/vue/xlsxArrayFormulas.js";

describe("writtenArrayRanges: the array formulas a download writes as Excel array formulas", () => {
  it("keys each written range by its top-left cell, as Excel writes its ref", () => {
    const stored = [
      [{ v: "=1" }, { v: "=SUM(A1)" }],
      [null, { v: "" }],
    ];
    assert.deepEqual(
      [...writtenArrayRanges(stored, ["a1:a3", "$B$1:$B$2"])],
      [
        ["0,0", "A1:A3"],
        ["0,1", "B1:B2"],
      ],
    );
    assert.deepEqual([...writtenArrayRanges(stored, ["B1"])], [["0,1", "B1"]]);
  });

  it("leaves out a range whose top-left cell holds no formula, or another of whose cells holds a value", () => {
    const stored = [[{ v: 3 }, { v: "=1" }], [null, { v: 0 }], [{ v: "=2" }, null], [{ v: false }]];
    assert.equal(writtenArrayRanges(stored, ["A1:A2", "B1:B2", "A3:A4", "Z9"]).size, 0);
  });

  it("writes nothing for a missing or malformed list", () => {
    [undefined, null, "A1:A2", [7, "not a range"]].forEach((written) => assert.equal(writtenArrayRanges([[{ v: "=1" }]], written).size, 0));
  });
});
