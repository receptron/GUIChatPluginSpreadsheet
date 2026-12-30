// `surelyFreeOfNegativeZero`: whether a value surely holds no -0 that `JSON.stringify` writes, found without recursion.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { surelyFreeOfNegativeZero } from "../../src/core/dataDescription/negativeZero.js";
import { forTrials, pick, type Random } from "./seededRandom.js";

/** Deeper than a recursive walk or a `JSON.stringify` replacer can go, though `JSON.parse` reads it. */
const DEEP = 100_000;
const TRIALS = 2000;
const MAX_DEPTH = 6;
const MAX_ITEMS = 4;
const LEAF_CHANCE = 0.4;
const SELF_CHANCE = 0.45;
const SHARED_CHANCE = 0.5;
const TO_JSON_CHANCE = 0.55;
const ARRAY_CHANCE = 0.7;
/** Seeds are drawn from the clock below this, so a printed one is short. */
const SEED_RANGE = 1_000_000;
/** Shared halves this many levels deep: walked once each, so quickly; walked as a tree, 2 ** this many times. */
const SHARED_LEVELS = 60;
const LEAVES: readonly unknown[] = [0, -0, 1, -1, 0.5, "x", "-0", "", true, false, null, -1e-7];
const KEYS = ["a", "-0", "0", "__proto__x", ""];

const nested = (depth: number, inner: string): unknown => JSON.parse(`${"[".repeat(depth)}${inner}${"]".repeat(depth)}`);

/** What `JSON.stringify` itself is handed: whether its replacer meets -0. Usable at the depths the generator makes. */
function referenceHolds(value: unknown): boolean {
  const seen = { negativeZero: false };
  JSON.stringify(value, (_key, item: unknown) => {
    if (Object.is(item, -0)) seen.negativeZero = true;
    return item;
  });
  return seen.negativeZero;
}

/** Marks where `JSON.stringify` met a value with `toJSON`, which the walk declines to see through. */
const TO_JSON_SEEN = "toJSON-seen";

function withoutToJson(this: unknown, key: string, item: unknown): unknown {
  const holder: unknown = this;
  const raw = typeof holder === "object" && holder !== null ? Reflect.get(holder, key) : item;
  return typeof raw === "object" && raw !== null && "toJSON" in raw ? TO_JSON_SEEN : item;
}

/** An array carrying a property `JSON.stringify` leaves out, here pointing back at the array itself. */
function arrayWithSelf(items: unknown[]): unknown[] {
  const array = [...items];
  Object.assign(array, { extra: array, hidden: -0 });
  return array;
}

function generated(random: Random, depth: number): unknown {
  const roll = random();
  if (depth > MAX_DEPTH || roll < LEAF_CHANCE) return pick(random, LEAVES);
  const items = Array.from({ length: Math.floor(random() * MAX_ITEMS) }, () => generated(random, depth + 1));
  if (roll < SELF_CHANCE) return arrayWithSelf(items);
  if (roll < SHARED_CHANCE) return [items, items];
  if (roll < TO_JSON_CHANCE) return { toJSON: () => items };
  return roll < ARRAY_CHANCE ? items : Object.fromEntries(items.map((item, at) => [`${pick(random, KEYS)}${at}`, item]));
}

describe("surelyFreeOfNegativeZero", () => {
  it("is false for -0 alone or inside, and true for 0, the text -0, or nothing", () => {
    [-0, [-0], { a: [1, { b: -0 }] }, [0, -0], [-0, [1]]].forEach((value) => assert.equal(surelyFreeOfNegativeZero(value), false, JSON.stringify(value)));
    [0, [0], { a: 0, "-0": "-0" }, "-0", null, true, [], {}, undefined].forEach((value) =>
      assert.equal(surelyFreeOfNegativeZero(value), true, JSON.stringify(value)),
    );
  });

  it("cannot tell through toJSON, whose output it does not see", () => {
    [new Date(0), { toJSON: () => 1 }, [1, { toJSON: () => ({ x: -0 }) }]].forEach((value) => assert.equal(surelyFreeOfNegativeZero(value), false));
  });

  it("walks data nested deeper than recursion can go", () => {
    assert.equal(surelyFreeOfNegativeZero(nested(DEEP, "-0")), false);
    assert.equal(surelyFreeOfNegativeZero(nested(DEEP, "0")), true);
  });

  it("leaves out what JSON.stringify leaves out, and ends on values shared or reached again", () => {
    assert.equal(surelyFreeOfNegativeZero(arrayWithSelf([0])), true, "an array's other properties are not written");
    assert.equal(surelyFreeOfNegativeZero(arrayWithSelf([-0])), false);
    const shared = Array.from({ length: SHARED_LEVELS }).reduce<unknown>((inner) => [inner, inner], 0);
    assert.equal(surelyFreeOfNegativeZero(shared), true);
    assert.equal(surelyFreeOfNegativeZero([-0, shared]), false, "found after walking the shared halves");
  });

  it("is never true where JSON.stringify meets -0, and true wherever it does not and nothing has toJSON, over generated values", () => {
    const seed = Number(process.env["NEGATIVE_ZERO_SEED"] ?? Date.now() % SEED_RANGE);
    forTrials(seed, TRIALS, (random) => {
      const value = generated(random, 0);
      const free = surelyFreeOfNegativeZero(value);
      if (referenceHolds(value)) assert.equal(free, false, `seed ${seed}: ${String(JSON.stringify(value))}`);
      else if (!JSON.stringify(value, withoutToJson).includes(TO_JSON_SEEN)) assert.equal(free, true, `seed ${seed}: ${String(JSON.stringify(value))}`);
    });
  });
});
