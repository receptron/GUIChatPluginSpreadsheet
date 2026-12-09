import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculatedShownTexts, shownTexts } from "../../src/core/shownTexts.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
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

describe("calculatedShownTexts", () => {
  const dated = (settings?: SpreadsheetSheet["settings"]): SpreadsheetSheet => ({
    name: "Dated",
    data: [[{ v: "Date" }], [{ v: "=DATE(2025,3,4)" }]],
    ...(settings === undefined ? {} : { settings }),
  });

  it("shows dates month-first without settings, and in the workbook's own order with them", () => {
    assert.deepEqual(calculatedShownTexts([dated()], 0, NO_CUSTOM_FUNCTIONS), [["Date"], ["03/04/2025"]]);
    assert.deepEqual(calculatedShownTexts([dated({ dateOrder: "DMY" })], 0, NO_CUSTOM_FUNCTIONS), [["Date"], ["04/03/2025"]]);
    assert.deepEqual(calculatedShownTexts([dated({ locale: "en-GB" })], 0, NO_CUSTOM_FUNCTIONS), [["Date"], ["04/03/2025"]]);
    assert.deepEqual(calculatedShownTexts([dated({ locale: "en-GB", dateOrder: "MDY" })], 0, NO_CUSTOM_FUNCTIONS), [["Date"], ["03/04/2025"]]);
  });
});
