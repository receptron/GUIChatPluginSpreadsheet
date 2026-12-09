// The CSV formula-injection guard: text a spreadsheet would run gets an apostrophe on export, and the import
// takes exactly that apostrophe back off. A failing property replays with CSV_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { guardedCsvText, unguardedCsvText } from "../../src/core/csvGuard.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

describe("guardedCsvText", () => {
  it("puts an apostrophe before text starting with = + - @ tab or CR", () => {
    ["=1+1", "+81 3", "-x", "@SUM(A1)", "\tcmd", "\rcmd", "=", "-"].forEach((text) => assert.equal(guardedCsvText(text), `'${text}`, JSON.stringify(text)));
  });
  it("adds one more apostrophe to text whose apostrophes come before such a character", () => {
    assert.equal(guardedCsvText("'=x"), "''=x");
    assert.equal(guardedCsvText("''-"), "'''-");
  });
  it("leaves other text alone", () => {
    ["", "abc", " =x", "x=1", "'abc", "'", "#DIV/0!", "2025-01-15", "\nx", "5-3"].forEach((text) =>
      assert.equal(guardedCsvText(text), text, JSON.stringify(text)),
    );
  });
});

describe("unguardedCsvText", () => {
  it("takes one apostrophe off a guarded field", () => {
    assert.equal(unguardedCsvText("'=SUM(A1)"), "=SUM(A1)");
    assert.equal(unguardedCsvText("'-5"), "-5");
    assert.equal(unguardedCsvText("''=x"), "'=x");
  });
  it("is null for a field that is not guarded", () => {
    ["", "'", "'abc", "=x", "-5", "' =x", "x'=y"].forEach((field) => assert.equal(unguardedCsvText(field), null, JSON.stringify(field)));
  });
});

const PIECES = ["'", "=", "+", "-", "@", "\t", "\r", "a", " ", "1", "\n"];
const baseSeed = Number(process.env["CSV_SEED"] ?? Date.now() % 1_000_000);

describe(`guarded text reads back as itself (seed ${baseSeed})`, () => {
  it("for generated texts", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: 5_000 }).forEach(() => {
      const text = Array.from({ length: Math.floor(random() * 5) }, () => pick(random, PIECES)).join("");
      const written = guardedCsvText(text);
      assert.equal(unguardedCsvText(written) ?? written, text, JSON.stringify(text));
    });
  });
});
