import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { barShare, blended, duplicateKey, isRanked, keyCounts, meanOf, numbersOf, rankCutoff, scaleColour, thresholdValue } from "../../src/core/rangeRules.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

describe("range rules over mixed values", () => {
  const mixed: unknown[] = [5, "text", true, null, undefined, "", { code: "#DIV/0!" }, Number.NaN, 3, 9];

  it("count only finite numbers", () => {
    assert.deepEqual(numbersOf(mixed), [5, 3, 9]);
    assert.equal(meanOf(numbersOf(mixed)), 17 / 3);
    assert.equal(meanOf([]), null);
  });

  it("rank ties with the Nth value in, take a percentage of the count rounded down but at least one", () => {
    assert.equal(rankCutoff([1, 5, 5, 3], 2, false, true), 5);
    assert.equal(rankCutoff([1, 5, 5, 3], 3, false, true), 3);
    assert.equal(rankCutoff([1, 5, 5, 3], 10, false, true), 1);
    assert.equal(rankCutoff([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 25, true, true), 9);
    assert.equal(rankCutoff([1, 2, 3], 10, true, false), 1);
    assert.equal(rankCutoff([], 3, false, true), null);
    assert.equal(isRanked("9", 5, true), false);
    assert.equal(isRanked(5, null, true), false);
  });

  it("match duplicates without case, skipping blanks and errors, numbers apart from text", () => {
    assert.equal(duplicateKey("Apple"), duplicateKey("APPLE"));
    assert.notEqual(duplicateKey(1), duplicateKey("1"));
    assert.notEqual(duplicateKey(true), duplicateKey("TRUE"));
    [null, undefined, "", { code: "#N/A" }, Number.NaN].forEach((value) => assert.equal(duplicateKey(value), null));
    assert.deepEqual(
      [...keyCounts(["a", "A", 1, "", null, 1, 2])],
      [
        ["s:a", 2],
        ["n:1", 2],
        ["n:2", 1],
      ],
    );
  });

  it("read thresholds: lowest, highest, a number, a percent of the way, a percentile as PERCENTILE.INC", () => {
    const numbers = [10, 20, 30, 40, 50];
    assert.equal(thresholdValue({ type: "min" }, numbers), 10);
    assert.equal(thresholdValue({ type: "max" }, numbers), 50);
    assert.equal(thresholdValue({ type: "number", value: -7 }, numbers), -7);
    assert.equal(thresholdValue({ type: "percent", value: 25 }, numbers), 20);
    assert.equal(thresholdValue({ type: "percentile", value: 50 }, numbers), 30);
    assert.equal(thresholdValue({ type: "percentile", value: 10 }, numbers), 14);
  });

  it("blend colours channel by channel and place a value on the scale", () => {
    assert.equal(blended("#000000", "#ffffff", 0.5), "#808080");
    assert.equal(blended("red", "blue", 0), "#ff0000");
    assert.equal(scaleColour(0, [0, 10], ["#000000", "#ffffff"]), "#000000");
    assert.equal(scaleColour(-5, [0, 10], ["#000000", "#ffffff"]), "#000000");
    assert.equal(scaleColour(15, [0, 10], ["#000000", "#ffffff"]), "#ffffff");
    assert.equal(scaleColour(7.5, [0, 5, 10], ["#000000", "#ff0000", "#ffffff"]), "#ff8080");
    assert.equal(scaleColour(5, [5, 5, 5], ["#000000", "#ff0000", "#ffffff"]), "#000000");
    assert.equal(scaleColour(5, [0, 10], []), null);
  });

  it("fill a bar between its thresholds, all or nothing when they meet", () => {
    assert.equal(barShare(5, 0, 10), 0.5);
    assert.equal(barShare(-1, 0, 10), 0);
    assert.equal(barShare(11, 0, 10), 1);
    assert.equal(barShare(3, 3, 3), 1);
    assert.equal(barShare(2, 3, 3), 0);
  });
});

const seed = Number(process.env["RANGE_RULES_SEED"] ?? Date.now() % 1_000_000);
const CASES = 500;

/** PERCENTILE.INC as Excel documents it: rank p·(n−1) into the sorted values, interpolated. */
function percentileInc(numbers: readonly number[], share: number): number {
  const sorted = numbers.toSorted((a, b) => a - b);
  const rank = share * (sorted.length - 1);
  const low = Math.floor(rank);
  const [below = 0, above = below] = [sorted[low], sorted[low + 1]];
  return below + (above - below) * (rank - low);
}

describe(`generated ranges (seed ${seed})`, () => {
  it("a top/bottom N rule picks each value fewer than N others beat, ties in", () => {
    const random = seededRandom(seed);
    Array.from({ length: CASES }).forEach(() => {
      const numbers = Array.from({ length: 1 + Math.floor(random() * 12) }, () => Math.floor(random() * 8) - 2);
      const rank = 1 + Math.floor(random() * 14);
      const largest = random() < 0.5;
      const cutoff = rankCutoff(numbers, rank, false, largest);
      numbers.forEach((value) => {
        const beaten = numbers.filter((other) => (largest ? other > value : other < value)).length;
        assert.equal(isRanked(value, cutoff, largest), beaten < rank, `seed ${seed}: ${numbers} top=${largest} rank ${rank} value ${value}`);
      });
    });
  });

  it("a percentile threshold is PERCENTILE.INC, and every threshold lies within reach of the values", () => {
    const random = seededRandom(seed + 1);
    Array.from({ length: CASES }).forEach(() => {
      const numbers = Array.from({ length: 1 + Math.floor(random() * 10) }, () => Math.round((random() * 200 - 100) * 100) / 100);
      const value = Math.floor(random() * 101);
      const found = thresholdValue({ type: "percentile", value }, numbers);
      assert.ok(Math.abs(found - percentileInc(numbers, value / 100)) < 1e-9, `seed ${seed}: ${numbers} p${value}`);
      const percent = thresholdValue({ type: pick(random, ["percent", "percentile"] as const), value }, numbers);
      assert.ok(percent >= Math.min(...numbers) - 1e-9 && percent <= Math.max(...numbers) + 1e-9, `seed ${seed}`);
    });
  });

  it("a colour scale's colour moves monotonically with the value on each channel of a two-colour scale", () => {
    const random = seededRandom(seed + 2);
    Array.from({ length: CASES }).forEach(() => {
      const [a, b] = [random() * 100, random() * 100].toSorted((x, y) => x - y);
      const [low = 0, high = 0] = [a, b];
      const [v1, v2] = [random() * 120 - 10, random() * 120 - 10].toSorted((x, y) => x - y);
      const red = (value: number): number => Number.parseInt((scaleColour(value, [low, high], ["#000000", "#ff0000"]) ?? "#000000").slice(1, 3), 16);
      assert.ok(red(v1 ?? 0) <= red(v2 ?? 0), `seed ${seed}: ${low}..${high} ${v1} ${v2}`);
    });
  });
});
