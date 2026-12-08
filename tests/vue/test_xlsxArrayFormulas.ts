import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writtenArrayRanges } from "../../src/vue/xlsxArrayFormulas.js";
import type { SpillArea } from "../../src/engine/spillAreas.js";

const spill = (row: number, col: number, bottom: number, right: number): SpillArea => ({ anchor: { row, col }, area: { top: row, left: col, bottom, right } });

describe("writtenArrayRanges: the array formulas a download writes as Excel array formulas", () => {
  it("keys each range its formula filled by its top-left cell, as Excel writes its ref", () => {
    const stored = [[{ v: "=1" }, { v: "=SUM(A1)" }], [null]];
    const spills = [spill(0, 0, 2, 0), spill(0, 1, 1, 1)];
    assert.deepEqual(
      [...writtenArrayRanges(stored, ["a1:a3", "$B$1:$B$2"], spills)],
      [
        ["0,0", "A1:A3"],
        ["0,1", "B1:B2"],
      ],
    );
    assert.deepEqual([...writtenArrayRanges(stored, ["B1"], [])], [["0,1", "B1"]]);
  });

  it("leaves out a range whose top-left cell holds no formula, or that its formula did not fill exactly", () => {
    const stored = [[{ v: 3 }, { v: "=1" }], [null], [{ v: "=2" }]];
    assert.equal(writtenArrayRanges(stored, ["A1:A2"], [spill(0, 0, 1, 0)]).size, 0, "no formula");
    assert.equal(writtenArrayRanges(stored, ["B1:B2"], []).size, 0, "blocked: nothing spilled");
    assert.equal(writtenArrayRanges(stored, ["B1:B3"], [spill(0, 1, 1, 1)]).size, 0, "a different area");
    assert.equal(writtenArrayRanges(stored, ["A3:B3"], [spill(0, 1, 2, 1)]).size, 0, "another anchor's spill");
    assert.equal(writtenArrayRanges(stored, ["Z9"], []).size, 0, "a blank cell");
  });

  it("writes nothing for a missing or malformed list", () => {
    [undefined, null, "A1:A2", [7, "not a range"]].forEach((written) =>
      assert.equal(writtenArrayRanges([[{ v: "=1" }]], written, [spill(0, 0, 1, 0)]).size, 0),
    );
  });
});
