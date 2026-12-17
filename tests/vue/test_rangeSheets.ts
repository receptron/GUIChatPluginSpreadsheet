import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { holdsSheetSpanReading, isOneSheetRange, isSetApart, rangeBracket, readsAsSheetSpan, sheetOf } from "../../src/vue/rangeSheets.js";
import type { BinaryNode, FormulaNode, SheetPrefix } from "../../src/vue/excelFormulaAst.js";

const DATA: SheetPrefix = { first: "Data" };
const OTHER: SheetPrefix = { first: "Other" };
const SPAN: SheetPrefix = { first: "Jan", last: "Mar" };

const cell = (sheet?: SheetPrefix): FormulaNode => ({ kind: "cell", column: "B", row: 2, columnAbsolute: false, rowAbsolute: false, ...(sheet && { sheet }) });
const column = (sheet?: SheetPrefix): FormulaNode => ({ kind: "column", column: "B", absolute: false, ...(sheet && { sheet }) });
const row = (sheet?: SheetPrefix): FormulaNode => ({ kind: "row", row: 2, absolute: false, ...(sheet && { sheet }) });
const name = (sheet?: SheetPrefix): FormulaNode => ({ kind: "name", name: "rate", ...(sheet && { sheet }) });
const range = (left: FormulaNode, right: FormulaNode, apart = false): BinaryNode => ({
  kind: "binary",
  operator: ":",
  left,
  right,
  ...(apart && { apart: true as const }),
});
const call: FormulaNode = { kind: "call", name: "INDEX", args: [cell(DATA)] };
const number: FormulaNode = { kind: "number", text: "2" };
const intersection: FormulaNode = { kind: "binary", operator: " ", left: cell(DATA), right: cell() };

describe("sheetOf", () => {
  it("names the sheet of a cell, a column or a row, and of a range by its left end", () => {
    [cell, column, row].forEach((end) => {
      assert.deepEqual(sheetOf(end(DATA)), DATA);
      assert.deepEqual(sheetOf(end(SPAN)), SPAN);
      assert.equal(sheetOf(end()), undefined);
    });
    assert.deepEqual(sheetOf(range(cell(DATA), cell())), DATA);
    assert.equal(sheetOf(range(cell(), cell(DATA))), undefined);
    assert.deepEqual(sheetOf(range(range(cell(OTHER), cell()), cell(DATA))), OTHER);
  });

  it("names none for a name, a call, a constant, an intersection or a spill", () => {
    [name(DATA), call, number, intersection, { kind: "spill", operand: cell(DATA) } satisfies FormulaNode].forEach((node) =>
      assert.equal(sheetOf(node), undefined, JSON.stringify(node)),
    );
  });
});

describe("isSetApart", () => {
  it("sets apart a right end naming no sheet from a left end naming one, when a bracket stands between them", () => {
    [cell, column, row].forEach((end) => {
      assert.equal(isSetApart(cell(DATA), end(), true), true);
      assert.equal(isSetApart(end(DATA), end(), true), true);
    });
    assert.equal(isSetApart(cell(SPAN), cell(), true), true);
    assert.equal(isSetApart(range(cell(DATA), cell()), cell(), true), true);
    assert.equal(isSetApart(cell(DATA), range(cell(), cell()), true), true);
  });

  it("never sets apart without a bracket: written bare, the prefix covers both ends", () => {
    assert.equal(isSetApart(cell(DATA), cell(), false), false);
    assert.equal(isSetApart(range(cell(DATA), cell()), cell(), false), false);
  });

  it("does not set apart when the left end names no sheet, or the right end names one", () => {
    assert.equal(isSetApart(cell(), cell(), true), false);
    assert.equal(isSetApart(cell(DATA), cell(DATA), true), false);
    assert.equal(isSetApart(cell(DATA), cell(OTHER), true), false);
    assert.equal(isSetApart(cell(DATA), range(cell(OTHER), cell()), true), false);
    assert.equal(isSetApart(range(cell(), cell(DATA)), cell(), true), false);
  });

  it("does not set apart what no sheet prefix spreads to: a name, a call, a constant or an intersection, on either side", () => {
    [name(), call, number, intersection].forEach((node) => {
      assert.equal(isSetApart(cell(DATA), node, true), false, JSON.stringify(node));
      assert.equal(isSetApart(node, cell(), true), false, JSON.stringify(node));
    });
  });
});

describe("isOneSheetRange", () => {
  it("is one sheet when the right end names none and takes the left end's, or names the same one sheet", () => {
    assert.equal(isOneSheetRange(range(cell(), cell())), true);
    assert.equal(isOneSheetRange(range(cell(DATA), cell())), true);
    assert.equal(isOneSheetRange(range(cell(SPAN), cell())), true);
    assert.equal(isOneSheetRange(range(column(DATA), column(DATA))), true);
    assert.equal(isOneSheetRange(range(range(cell(DATA), cell()), cell(DATA))), true);
  });

  it("is two sheets when the range is set apart, so its right end is on the formula's own sheet", () => {
    assert.equal(isOneSheetRange(range(cell(DATA), cell(), true)), false);
    assert.equal(isOneSheetRange(range(cell(SPAN), column(), true)), false);
    assert.equal(isOneSheetRange(range(range(cell(DATA), cell()), cell(), true)), false);
  });

  it("is two sheets when the ends name different sheets, or either a 3-D span", () => {
    assert.equal(isOneSheetRange(range(cell(DATA), cell(OTHER))), false);
    assert.equal(isOneSheetRange(range(cell(), cell(DATA))), false);
    assert.equal(isOneSheetRange(range(cell(SPAN), cell(SPAN))), false);
    assert.equal(isOneSheetRange(range(cell(DATA), cell(SPAN))), false);
    assert.equal(isOneSheetRange(range(cell(SPAN), cell({ first: "Jan" }))), false);
  });

  it("reads ends that are no reference as naming no sheet, as the allowlist's other checks refuse them", () => {
    assert.equal(isOneSheetRange(range(number, number)), true);
    assert.equal(isOneSheetRange(range(call, cell(DATA))), false);
    assert.equal(isOneSheetRange(range(cell(DATA), name())), true);
  });

  it("walks a long chain of ranges without overflowing the stack", () => {
    const long = Array.from({ length: 20000 }, () => cell()).reduce<FormulaNode>((left, right) => range(left, right), cell(DATA));
    assert.deepEqual(sheetOf(long), DATA);
    assert.equal(isSetApart(long, cell(), true), true);
  });
});

describe("rangeBracket", () => {
  it("brackets the right end of a range set apart, or the left before a whole column or row", () => {
    assert.equal(rangeBracket(range(cell(DATA), cell(), true)), "right");
    assert.equal(rangeBracket(range(cell(DATA), range(cell(), cell()), true)), "right");
    assert.equal(rangeBracket(range(range(column(DATA), column()), column(), true)), "left");
    assert.equal(rangeBracket(range(cell(DATA), row(), true)), "left");
  });

  it("adds no bracket to a range not set apart, whatever its ends", () => {
    [
      range(cell(DATA), cell()),
      range(cell(), cell(DATA)),
      range(range(column(DATA), column()), column()),
      range(name(), cell(DATA)),
      range(number, number),
    ].forEach((node) => assert.equal(rangeBracket(node), "none", JSON.stringify(node)));
  });
});

describe("readsAsSheetSpan", () => {
  it("is true where a left side ending in a column naming no sheet meets a right end naming one", () => {
    [
      range(range(column(DATA), column()), column(DATA)),
      range(range(column(DATA), column()), cell(DATA)),
      range(range(column(DATA), column()), row(DATA)),
      range(range(range(column(DATA), column()), column()), column(OTHER)),
      range(column(), column(DATA)),
      range(range(column(DATA), column()), column(SPAN)),
    ].forEach((node) => assert.equal(readsAsSheetSpan(node), true, JSON.stringify(node)));
  });

  it("is false for a left side ending otherwise, a right end naming no sheet, or a right side in brackets", () => {
    [
      range(range(column(DATA), column(DATA)), column(DATA)),
      range(range(column(DATA), { kind: "column", column: "B", absolute: true }), column(DATA)),
      range(range(column(DATA), column()), column()),
      range(range(row(DATA), row()), row(DATA)),
      range(range(cell(DATA), cell()), cell(DATA)),
      range(range(column(DATA), column()), range(column(DATA), column())),
      range(range(column(DATA), column()), name(DATA)),
      range(range(column(DATA), column()), call),
      range(name(), cell(DATA)),
      range(number, cell(DATA)),
      range(range(column(DATA), range(column(), column())), column(DATA)),
    ].forEach((node) => assert.equal(readsAsSheetSpan(node), false, JSON.stringify(node)));
  });
});

describe("holdsSheetSpanReading", () => {
  it("finds a range reading as a span anywhere in a formula, and none where there is none", () => {
    const span = range(range(column(DATA), column()), column(DATA));
    [span, { kind: "call", name: "SUM", args: [number, span] } satisfies FormulaNode, { kind: "spill", operand: span } satisfies FormulaNode].forEach((node) =>
      assert.equal(holdsSheetSpanReading(node), true, JSON.stringify(node)),
    );
    [
      range(range(column(DATA), column(DATA)), column(DATA)),
      call,
      number,
      cell(DATA),
      { kind: "call", name: "SUM", args: [range(column(DATA), column())] } satisfies FormulaNode,
    ].forEach((node) => assert.equal(holdsSheetSpanReading(node), false, JSON.stringify(node)));
  });
});
