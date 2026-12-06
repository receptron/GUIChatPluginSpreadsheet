// One column's profile, from its data cells.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classOf, columnKind, columnProfile, PROFILE_TEXT_SAMPLES, type ProfiledCell } from "../../src/core/columnProfile.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

const cell = (value: unknown, extra: Partial<ProfiledCell> = {}): ProfiledCell => ({ value, blank: false, formula: false, date: false, ...extra });
const blank = (): ProfiledCell => cell(null, { blank: true });
const NA = new SpreadsheetError("#N/A");

describe("classOf and columnKind", () => {
  it("classes each kind of cell", () => {
    assert.equal(classOf(cell(1)), "number");
    assert.equal(classOf(cell(45000, { date: true })), "date");
    assert.equal(classOf(cell("a")), "text");
    assert.equal(classOf(cell(true)), "logical");
    assert.equal(classOf(cell(NA)), "error");
    assert.equal(classOf(blank()), "blank");
    assert.equal(classOf(cell("a", { date: true })), "text", "only a number is a date");
  });

  it("names one kind, mixed, error only, or empty", () => {
    const counts = { number: 0, date: 0, text: 0, logical: 0, error: 0, blank: 0 };
    assert.equal(columnKind(counts), "empty");
    assert.equal(columnKind({ ...counts, error: 2 }), "error");
    assert.equal(columnKind({ ...counts, number: 3, error: 1, blank: 4 }), "number");
    assert.equal(columnKind({ ...counts, number: 3, date: 1 }), "mixed");
    assert.equal(columnKind({ ...counts, text: 1, logical: 1 }), "mixed");
  });
});

describe("columnProfile", () => {
  it("is all zero for no cells, and for blanks only", () => {
    const none = columnProfile([]);
    assert.deepEqual(none, {
      counts: { number: 0, date: 0, text: 0, logical: 0, error: 0, blank: 0 },
      formulas: 0,
      distinct: 0,
      numbers: null,
      dates: null,
      texts: [],
    });
    assert.equal(columnProfile([blank(), blank()]).counts.blank, 2);
    assert.equal(columnProfile([blank()]).distinct, 0);
  });

  it("summarises numbers apart from dates", () => {
    const profile = columnProfile([cell(3), cell(-1), cell(10), cell(45000, { date: true }), cell(44000, { date: true })]);
    assert.deepEqual(profile.numbers, { min: -1, max: 10, mean: 4 });
    assert.deepEqual(profile.dates, { earliest: 44000, latest: 45000 });
  });

  it('counts distinct values by kind: 1 and "1" are two, a date and its serial one', () => {
    assert.equal(columnProfile([cell(1), cell("1"), cell(1), cell(true), cell("TRUE")]).distinct, 4);
    assert.equal(columnProfile([cell(45000), cell(45000, { date: true })]).distinct, 1);
    assert.equal(columnProfile([cell(NA), cell(new SpreadsheetError("#N/A")), cell(new SpreadsheetError("#REF!"))]).distinct, 2);
  });

  it("keeps the first distinct texts in the order they appear", () => {
    const profile = columnProfile(["b", "a", "b", "c", "d", "e"].map((text) => cell(text)));
    assert.deepEqual(profile.texts, ["b", "a", "c", "d", "e"].slice(0, PROFILE_TEXT_SAMPLES));
  });

  it("counts formulas, errors and blanks", () => {
    const profile = columnProfile([cell(1, { formula: true }), cell(NA, { formula: true }), blank(), cell(2)]);
    assert.equal(profile.formulas, 2);
    assert.equal(profile.counts.error, 1);
    assert.equal(profile.counts.blank, 1);
    assert.deepEqual(profile.numbers, { min: 1, max: 2, mean: 1.5 });
  });

  it("does not overflow on the largest doubles, and reads a long column", () => {
    assert.equal(columnProfile([cell(Number.MAX_VALUE), cell(Number.MAX_VALUE)]).numbers?.mean, Number.MAX_VALUE);
    const long = Array.from({ length: 200_000 }, (_, index) => cell(index));
    assert.deepEqual(columnProfile(long).numbers, { min: 0, max: 199_999, mean: columnProfile(long).numbers?.mean });
    assert.ok(Math.abs((columnProfile(long).numbers?.mean ?? 0) - 99_999.5) < 1e-6);
  });
});
