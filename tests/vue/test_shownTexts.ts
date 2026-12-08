import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shownTexts } from "../../src/core/shownTexts.js";
import { displayTexts } from "../../src/vue/copyRange.js";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

const VALUES: readonly unknown[] = [
  "",
  "text",
  "$1,234.50",
  "#N/A",
  true,
  false,
  null,
  undefined,
  0,
  -0,
  1.5,
  0.1 + 0.2,
  1e21,
  1e-7,
  12_345_678_901.25,
  -1.5e-300,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
];

// `pick` refuses an undefined item, and a value missing from a row is one of the cases.
const valueOf = (random: Random): unknown => VALUES[Math.floor(random() * VALUES.length)];

describe("shownTexts", () => {
  it("reads each displayed value as the card's worksheet shows it, for generated sheets", () => {
    const seed = 1108;
    const random = seededRandom(seed);
    Array.from({ length: 200 }).forEach(() => {
      const sheet = Array.from({ length: Math.floor(random() * 6) }, () =>
        Array.from({ length: Math.floor(random() * 5) }, () => (random() < 0.3 ? (random() - 0.5) * 10 ** Math.floor(random() * 30 - 15) : valueOf(random))),
      );
      assert.deepEqual(shownTexts(sheet), displayTexts(sheet), `seed ${seed}`);
    });
  });
});
