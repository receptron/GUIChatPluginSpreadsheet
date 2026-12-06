// Numbers written as text, which the engine keeps as text and SUM skips without an error.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isTextNumber, textNumbers, textNumbersNote } from "../../src/core/textNumbers.js";
import { ERROR_SAMPLES } from "../../src/core/calculationErrors.js";
import { calculateSheet, normalizeData } from "../../src/engine/index.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";

const sheet = (rows: StorableCell[][], name = "S"): SpreadsheetSheet => ({ name, data: rows });

/** What the engine makes of a cell written alone: its calculated value. */
const calculated = (cell: StorableCell): unknown => {
  const data = normalizeData([[cell]]);
  return calculateSheet({ name: "S", data }, [{ name: "S", data }], { skipFormatting: true }).data[0]?.[0];
};

const FLAGGED = ["42", "1,200", "$5", "12%", " 7 ", "1e3", "-3.5", ".5", "+8"];
const NOT_FLAGGED = ["007", "0123", "$01", "abc", "12abc", "Tokyo, Japan", "01/15/2025", "TRUE", "", "1,20", "5% off", "2023-01"];

describe("isTextNumber", () => {
  it("reports text that reads as a number", () => {
    FLAGGED.forEach((text) => assert.equal(isTextNumber({ v: text }), true, text));
    assert.equal(isTextNumber("42"), true, "a cell written as a bare value");
  });

  it("leaves out numbers, formulas, codes with a leading zero, the Text format and other text", () => {
    NOT_FLAGGED.forEach((text) => assert.equal(isTextNumber({ v: text }), false, text));
    [{ v: 42 }, { v: '="42"' }, { v: "=1+1" }, { v: "42", f: "@" }, { v: true }, { v: null }, null, 42, undefined, { f: "0.00" }].forEach((cell) =>
      assert.equal(isTextNumber(cell), false, JSON.stringify(cell)),
    );
  });

  it("reports only cells the engine keeps as text, over generated strings", () => {
    const alphabet = "0123456789,.$%-+e ";
    let seed = 7;
    const next = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648);
    const texts = Array.from({ length: 3000 }, () => Array.from({ length: 1 + (next() % 6) }, () => alphabet[next() % alphabet.length]).join(""));
    const flagged = texts.filter((text) => isTextNumber({ v: text }));
    assert.ok(flagged.length > 100, `${flagged.length} generated texts were reported`);
    flagged.forEach((text) => assert.equal(typeof calculated({ v: text }), "string", text));
    FLAGGED.forEach((text) => assert.equal(typeof calculated({ v: text }), "string", text));
  });
});

describe("textNumbers", () => {
  it("is empty, with no note, for a workbook without any", () => {
    const found = textNumbers([sheet([[{ v: 1 }, { v: "a" }, { v: "=A1" }]])]);
    assert.deepEqual(found, { count: 0, samples: [] });
    assert.equal(textNumbersNote(found), "");
  });

  it("names the cells sheet by sheet in reading order", () => {
    const found = textNumbers([sheet([[{ v: 1 }, { v: "2" }], [{ v: "1,200" }]], "A"), sheet([[null, "3"]], "B")]);
    assert.deepEqual(found.samples, ['A!B1 "2"', 'A!A2 "1,200"', 'B!B1 "3"']);
    assert.match(textNumbersNote(found), /^ 3 cell\(s\) hold a number written as text, which SUM/);
  });

  it("names a few and counts the rest", () => {
    const found = textNumbers([sheet([Array.from({ length: ERROR_SAMPLES + 2 }, (_, index) => ({ v: String(index + 1) }))])]);
    assert.equal(found.count, ERROR_SAMPLES + 2);
    assert.equal(found.samples.length, ERROR_SAMPLES);
    assert.match(textNumbersNote(found), /, and 2 more\.$/);
  });

  it("reads rows with holes and empty sheets", () => {
    const sparse: StorableCell[] = [];
    sparse[3] = { v: "9" };
    assert.deepEqual(textNumbers([sheet([sparse, []])]).samples, ['S!D1 "9"']);
    assert.equal(textNumbers([sheet([])]).count, 0);
  });
});
