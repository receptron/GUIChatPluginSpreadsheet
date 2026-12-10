// A tornado's rows ranked by swing, and an input's two ends under a relative change.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rankedRuns, relativeEnds, swingOf } from "../../src/core/tornadoRanking.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

const run = (input: string, atLow: unknown, atHigh: unknown) => ({ input, low: 0, high: 1, atLow, atHigh });

describe("a swing", () => {
  it("is the distance between the two outputs, whichever way the result moves", () => {
    assert.equal(swingOf(3500, 4500), 1000);
    assert.equal(swingOf(4100, 3900), 200);
    assert.equal(swingOf(-2, -2), 0);
  });

  it("is none when either output is not a finite number", () => {
    [
      ["x", 1],
      [1, true],
      [null, 1],
      [undefined, 1],
      [1, Number.NaN],
      [Number.POSITIVE_INFINITY, 1],
      [new SpreadsheetError("#DIV/0!"), 1],
    ].forEach(([low, high]) => assert.equal(swingOf(low, high), null));
  });
});

describe("the runs ranked", () => {
  it("put the largest swing first, ties in the order given, and runs with no swing last in the order given", () => {
    const ranked = rankedRuns([run("a", 0, 1), run("b", "x", 1), run("c", 0, 5), run("d", 5, 0), run("e", 1, "y")]);
    assert.deepEqual(
      ranked.map(({ input, swing }) => [input, swing]),
      [
        ["c", 5],
        ["d", 5],
        ["a", 1],
        ["b", null],
        ["e", null],
      ],
    );
  });

  it("are none for no runs", () => {
    assert.deepEqual(rankedRuns([]), []);
  });
});

describe("an input's ends under a relative change", () => {
  it("are its value less and plus the change of itself, round values kept round", () => {
    assert.deepEqual(relativeEnds(100, 0.1), { low: 90, high: 110 });
    assert.deepEqual(relativeEnds(50, 0.1), { low: 45, high: 55 });
    assert.deepEqual(relativeEnds(-100, 0.1), { low: -90, high: -110 });
    assert.deepEqual(relativeEnds(0, 0.1), { low: 0, high: 0 });
    assert.deepEqual(relativeEnds(7, 1), { low: 0, high: 14 });
  });
});
