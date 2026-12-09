// Fill series for text, as Excel's AutoFill continues it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { counterOf, nextPlaces, ordinalEnding, textSeriesCells } from "../../src/vue/textSeries.ts";
import type { StorableCell } from "../../src/core/types.ts";

const continued = (seed: StorableCell[], count: number, dayFirst = false) => textSeriesCells(seed, count, dayFirst);

describe("textSeriesCells: Excel's built-in lists", () => {
  it("goes round the day and month names, short and full", () => {
    assert.deepEqual(continued(["Fri"], 3), ["Sat", "Sun", "Mon"]);
    assert.deepEqual(continued(["Saturday"], 2), ["Sunday", "Monday"]);
    assert.deepEqual(continued(["Nov"], 3), ["Dec", "Jan", "Feb"]);
    assert.deepEqual(continued(["December"], 2), ["January", "February"]);
  });

  it("steps by the seed's step, round the list, up or down", () => {
    assert.deepEqual(continued(["Jan", "Apr"], 3), ["Jul", "Oct", "Jan"]);
    assert.deepEqual(continued(["Sun", "Tue"], 4), ["Thu", "Sat", "Mon", "Wed"]);
    assert.deepEqual(continued(["Wed", "Tue"], 3), ["Mon", "Sun", "Sat"]);
    assert.deepEqual(continued(["Mon", "Mon"], 2), ["Mon", "Mon"]);
  });

  it("keeps the case each seed cell was written in, and takes May as a short month name", () => {
    assert.deepEqual(continued(["MON"], 2), ["TUE", "WED"]);
    assert.deepEqual(continued(["january"], 1), ["february"]);
    assert.deepEqual(continued(["May"], 2), ["Jun", "Jul"]);
  });

  it("repeats a list seed that does not step evenly, or that mixes lists", () => {
    assert.equal(continued(["Jan", "Mar", "Apr"], 2), null);
    assert.deepEqual(continued(["Mon", "Jan"], 4), ["Tue", "Feb", "Wed", "Mar"]);
  });
});

describe("textSeriesCells: quarters", () => {
  it("goes round the four quarters in the seed's own spelling", () => {
    assert.deepEqual(continued(["Qtr3"], 3), ["Qtr4", "Qtr1", "Qtr2"]);
    assert.deepEqual(continued(["Q4"], 1), ["Q1"]);
    assert.deepEqual(continued(["Quarter 1"], 1), ["Quarter 2"]);
    assert.deepEqual(continued(["QTR2"], 1), ["QTR3"]);
  });

  it("does not read a fifth quarter as one", () => {
    assert.deepEqual(continued(["Q5"], 1), ["Q6"]);
  });
});

describe("textSeriesCells: text with a number", () => {
  it("counts on a number at the end or the start, by the seed's step", () => {
    assert.deepEqual(continued(["Product 1"], 2), ["Product 2", "Product 3"]);
    assert.deepEqual(continued(["Item 1", "Item 3"], 2), ["Item 5", "Item 7"]);
    assert.deepEqual(continued(["9 lives"], 2), ["10 lives", "11 lives"]);
    assert.deepEqual(continued(["x9"], 1), ["x10"]);
  });

  it("keeps leading zeros, and goes on past zero by the number's size", () => {
    assert.deepEqual(continued(["A001"], 1), ["A002"]);
    assert.deepEqual(continued(["A099"], 1), ["A100"]);
    assert.deepEqual(continued(["Item 2", "Item 1"], 3), ["Item 0", "Item 1", "Item 2"]);
  });

  it("writes an ordinal ending right as the number goes on", () => {
    assert.deepEqual(continued(["1st Period"], 3), ["2nd Period", "3rd Period", "4th Period"]);
    assert.deepEqual(continued(["1st"], 4), ["2nd", "3rd", "4th", "5th"]);
    assert.deepEqual(continued(["20th"], 3), ["21st", "22nd", "23rd"]);
    assert.deepEqual(continued(["10th"], 4), ["11th", "12th", "13th", "14th"]);
    assert.deepEqual(continued(["1stly"], 1), ["2stly"]);
    assert.deepEqual(continued(["20TH place"], 2), ["21ST place", "22ND place"]);
  });

  it("continues each kind of cell as one line, repeating the cells that do not count", () => {
    assert.deepEqual(continued(["text1", "textA"], 4), ["text2", undefined, "text3", undefined]);
    assert.deepEqual(continued(["a1", "b1", "a2"], 3), ["a3", "b2", "a4"]);
  });

  it("keeps the format and style of the seed cell it continues", () => {
    assert.deepEqual(continued([{ v: "Item 1", s: { b: true } }], 1), [{ v: "Item 2", s: { b: true } }]);
  });
});

describe("textSeriesCells: seeds that do not count", () => {
  it("is null when no seed cell counts: words, numbers, logicals, formulas, date text, empty", () => {
    [["hello"], [1], [true], ["=A1"], ["=SUM(A1:A2)"], ["1/15/2025"], ["Jan 2025"], [""], [null], []].forEach((seed: StorableCell[]) =>
      assert.equal(continued(seed, 2), null, JSON.stringify(seed)),
    );
  });

  it("never counts date text, whichever way round the card reads it", () => {
    [true, false].forEach((dayFirst) => assert.equal(continued(["1/2/2025"], 1, dayFirst), null));
  });

  it("leaves a number too large to count exactly as text that repeats", () => {
    assert.equal(continued(["Item 99999999999999999999"], 1), null);
  });
});

describe("counterOf", () => {
  it("reads lists before quarters before numbers", () => {
    assert.equal(counterOf("Mon", false)?.cycle, 7);
    assert.equal(counterOf("Q1", false)?.cycle, 4);
    assert.equal(counterOf("Item 1", false)?.cycle, null);
    assert.equal(counterOf({ v: "Item 1" }, false)?.place, 1);
  });
});

describe("nextPlaces", () => {
  it("steps one item by one round a list, and a number seed along its line", () => {
    assert.deepEqual(nextPlaces([6], 7, 2), [7, 8]);
    assert.deepEqual(nextPlaces([1, 3, 5], null, 2), [7, 9]);
    assert.deepEqual(nextPlaces([1, 2, 4], null, 1), [5]);
  });

  it("is null for a list seed that does not step evenly, and empty for no count", () => {
    assert.equal(nextPlaces([0, 2, 3], 12, 1), null);
    assert.deepEqual(nextPlaces([0], 12, 0), []);
  });
});

describe("ordinalEnding", () => {
  it("ends 1, 2, 3 with st, nd, rd except in the teens, and the rest with th", () => {
    const endings = [0, 1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinalEnding);
    assert.deepEqual(endings, ["th", "st", "nd", "rd", "th", "th", "th", "th", "st", "nd", "rd", "st", "th", "th"]);
  });
});
