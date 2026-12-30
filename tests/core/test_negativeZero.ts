// `holdsNegativeZero`: whether a JSON value holds -0 at any depth, found without recursion.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { holdsNegativeZero } from "../../src/core/dataDescription/negativeZero.js";
import { forTrials, pick, type Random } from "./seededRandom.js";

/** Deeper than a recursive walk or a `JSON.stringify` replacer can go, though `JSON.parse` reads it. */
const DEEP = 100_000;
const TRIALS = 2000;
const MAX_DEPTH = 6;
const MAX_ITEMS = 4;
const LEAF_CHANCE = 0.4;
const ARRAY_CHANCE = 0.7;
const LEAVES: readonly unknown[] = [0, -0, 1, -1, 0.5, "x", "-0", "", true, false, null, -1e-7];
const KEYS = ["a", "-0", "0", "__proto__x", ""];

const nested = (depth: number, inner: string): unknown => JSON.parse(`${"[".repeat(depth)}${inner}${"]".repeat(depth)}`);

/** The rule written plainly, recursing: usable at the depths the generator makes. */
const referenceHolds = (value: unknown): boolean =>
  Object.is(value, -0) || (typeof value === "object" && value !== null && Object.values(value).some(referenceHolds));

function generated(random: Random, depth: number): unknown {
  const roll = random();
  if (depth > MAX_DEPTH || roll < LEAF_CHANCE) return pick(random, LEAVES);
  const items = Array.from({ length: Math.floor(random() * MAX_ITEMS) }, () => generated(random, depth + 1));
  return roll < ARRAY_CHANCE ? items : Object.fromEntries(items.map((item, at) => [`${pick(random, KEYS)}${at}`, item]));
}

describe("holdsNegativeZero", () => {
  it("finds -0 alone, in an array or object, and not 0, the text -0, or nothing", () => {
    [-0, [-0], { a: [1, { b: -0 }] }, [0, -0]].forEach((value) => assert.equal(holdsNegativeZero(value), true, JSON.stringify(value)));
    [0, [0], { a: 0, "-0": "-0" }, "-0", null, true, [], {}, undefined].forEach((value) =>
      assert.equal(holdsNegativeZero(value), false, JSON.stringify(value)),
    );
  });

  it("walks data nested deeper than recursion can go", () => {
    assert.equal(holdsNegativeZero(nested(DEEP, "-0")), true);
    assert.equal(holdsNegativeZero(nested(DEEP, "0")), false);
  });

  it("agrees with the rule written recursively, over generated values", () => {
    const seed = Number(process.env["NEGATIVE_ZERO_SEED"] ?? Date.now() % 1_000_000);
    forTrials(seed, TRIALS, (random) => {
      const value = generated(random, 0);
      assert.equal(holdsNegativeZero(value), referenceHolds(value), `seed ${seed}: ${JSON.stringify(value)}`);
    });
  });
});
