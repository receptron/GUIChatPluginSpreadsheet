import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { joinedLinks, leftEndOf, rangeChain } from "../../src/vue/rangeChain.js";
import type { BinaryNode, FormulaNode, SheetPrefix } from "../../src/vue/excelFormulaAst.js";

const DATA: SheetPrefix = { first: "Data" };

const cell = (sheet?: SheetPrefix): FormulaNode => ({ kind: "cell", column: "B", row: 2, columnAbsolute: false, rowAbsolute: false, ...(sheet && { sheet }) });
const column = (sheet?: SheetPrefix): FormulaNode => ({ kind: "column", column: "B", absolute: false, ...(sheet && { sheet }) });
const row = (sheet?: SheetPrefix): FormulaNode => ({ kind: "row", row: 2, absolute: false, ...(sheet && { sheet }) });
const name: FormulaNode = { kind: "name", name: "rate" };
const number: FormulaNode = { kind: "number", text: "2" };
const call: FormulaNode = { kind: "call", name: "INDEX", args: [cell()] };
const link = (left: FormulaNode, right: FormulaNode, apart = false): BinaryNode => ({
  kind: "binary",
  operator: ":",
  left,
  right,
  ...(apart && { apart: true as const }),
});
/** The chain `ends[0]:ends[1]:…`, built as the parser builds it, leaning left. */
const chain = (...ends: FormulaNode[]): BinaryNode => {
  const [first = cell(), second = cell(), ...rest] = ends;
  return rest.reduce<BinaryNode>((left, right) => link(left, right), link(first, second));
};
const joinsOf = (...ends: FormulaNode[]): boolean[] => joinedLinks(rangeChain(chain(...ends)));

describe("rangeChain", () => {
  it("gives a chain's first end and its links, left to right", () => {
    const top = chain(row(), cell(), column());
    const { leftmost, links } = rangeChain(top);
    assert.deepEqual(leftmost, row());
    assert.deepEqual(
      links.map((each) => each.right),
      [cell(), column()],
    );
    assert.equal(links.at(-1), top);
    assert.deepEqual(leftEndOf(rangeChain(top), 0), row());
    assert.deepEqual(leftEndOf(rangeChain(top), 1), cell());
  });

  it("keeps a range in brackets on the right as one end", () => {
    const inner = link(row(), row());
    const { leftmost, links } = rangeChain(link(row(), inner));
    assert.deepEqual(leftmost, row());
    assert.deepEqual(links[0]?.right, inner);
  });

  it("walks a long chain without overflowing the stack", () => {
    const LINKS = 20000;
    const top = chain(...Array.from({ length: LINKS + 1 }, () => row()));
    const joins = joinedLinks(rangeChain(top));
    assert.equal(joins.length, LINKS);
    assert.deepEqual(joins.slice(0, 4), [true, false, true, false]);
  });
});

describe("joinedLinks", () => {
  it("joins a whole row or column with the next of its kind, pairing from the left as LibreOffice splits a chain", () => {
    assert.deepEqual(joinsOf(row(), row()), [true]);
    assert.deepEqual(joinsOf(row(), row(), row()), [true, false]);
    assert.deepEqual(joinsOf(row(), row(), row(), row()), [true, false, true]);
    assert.deepEqual(joinsOf(row(), row(), row(), row(), row()), [true, false, true, false]);
    assert.deepEqual(joinsOf(column(), column(), column()), [true, false]);
    assert.deepEqual(joinsOf(cell(), row(), row()), [false, true]);
    assert.deepEqual(joinsOf(row(DATA), row(), row(DATA)), [true, false]);
  });

  it("leaves cells, mixed kinds and ends that are not references unjoined", () => {
    assert.deepEqual(joinsOf(cell(), cell(), cell()), [false, false]);
    assert.deepEqual(joinsOf(row(), cell()), [false]);
    assert.deepEqual(joinsOf(row(), column()), [false]);
    assert.deepEqual(joinsOf(column(), row(), row()), [false, true]);
    assert.deepEqual(joinsOf(row(), number), [false]);
    assert.deepEqual(joinsOf(column(), name), [false]);
    assert.deepEqual(joinsOf(name, column()), [false]);
    assert.deepEqual(joinsOf(call, row(), row()), [false, true]);
    assert.deepEqual(joinsOf(row(), link(row(), row())), [false]);
  });

  it("joins only ends written on one sheet: the first link's on its left end's sheet, a later link's naming none", () => {
    const OTHER: SheetPrefix = { first: "Other" };
    const SPAN: SheetPrefix = { first: "Jan", last: "Mar" };
    assert.deepEqual(joinsOf(row(DATA), row(DATA)), [true]);
    assert.deepEqual(joinsOf(row(DATA), row(OTHER)), [false]);
    assert.deepEqual(joinsOf(row(), row(DATA)), [false]);
    assert.deepEqual(joinsOf(row(SPAN), row()), [true]);
    assert.deepEqual(joinsOf(row(SPAN), row(SPAN)), [false]);
    assert.deepEqual(joinsOf(row(DATA), row(), row(), row(DATA)), [true, false, false]);
    assert.deepEqual(joinsOf(row(DATA), row(), row(DATA), row()), [true, false, false]);
    assert.deepEqual(joinsOf(cell(), row(DATA), row(DATA)), [false, false]);
  });

  it("does not join across a bracket that sets an end apart", () => {
    assert.deepEqual(joinedLinks(rangeChain(link(row(DATA), row(), true))), [false]);
    assert.deepEqual(joinedLinks(rangeChain(link(link(row(DATA), row(), true), row()))), [false, true]);
  });
});
