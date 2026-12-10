// The problem lines for a column's dirt: each kind named once, at its cells; a clean column, none.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { columnDirt, type ColumnCell } from "../../src/core/columnDirt.ts";
import type { ProfiledCell } from "../../src/core/columnProfile.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const cell = (value: unknown, formula = false): ProfiledCell => ({ value, blank: value === null, formula, date: false });
const column = (values: unknown[], firstRow = 1): ColumnCell[] => values.map((value, index) => ({ row: firstRow + index, cell: cell(value) }));

describe("columnDirt", () => {
  it("names the issue's example cells", () => {
    assert.deepEqual(columnDirt(0, column(["NY", "ny ", " New York", "LA", "LA", "Boston"])), [
      "stray spaces in column A: A3 (trailing), A4 (leading)",
      'texts that differ only in case or spaces (one value each?) in column A: "NY" (A2) / "ny " (A3)',
    ]);
    assert.deepEqual(columnDirt(1, column([10, 12, 11, 13, 9000, 14])), ["outliers (the IQR rule, as OUTLIERS) in column B: B6 (9000)"]);
  });

  it("names numbers and dates written as text only among numbers or dates, and only typed ones", () => {
    assert.deepEqual(columnDirt(3, column([1, "2", "2025-01-03", 3])), [
      'numbers or dates written as text among numbers or dates in column D: D3 "2", D4 "2025-01-03"',
    ]);
    assert.deepEqual(columnDirt(3, column(["001", "002"])), []);
    const formulaText: ColumnCell[] = [...column([1, 3]), { row: 3, cell: cell("4", true) }];
    assert.deepEqual(columnDirt(3, formulaText), []);
  });

  it("leaves out stray spaces a formula wrote, blanks, errors and logicals", () => {
    const cells: ColumnCell[] = [
      { row: 1, cell: cell(" padded", true) },
      { row: 2, cell: cell(null) },
      { row: 3, cell: cell({ type: "error", code: "#N/A" }) },
      { row: 4, cell: cell(true) },
    ];
    assert.deepEqual(columnDirt(0, cells), []);
  });

  it("names the first few cells of a long list and counts the rest", () => {
    const [spaces] = columnDirt(0, column(Array.from({ length: 8 }, (_, index) => `x${index} `)));
    assert.equal(spaces, "stray spaces in column A: A2 (trailing), A3 (trailing), A4 (trailing), A5 (trailing), A6 (trailing), and 3 more");
  });

  it("names spellings apart only by surrounding spaces once, as stray spaces", () => {
    assert.deepEqual(columnDirt(0, column(["NY", "NY ", "LA"])), ["stray spaces in column A: A3 (trailing)"]);
  });

  it("leaves numbers a formula works out, such as a total row, out of the outliers", () => {
    const withTotal: ColumnCell[] = [...column([10, 12, 11, 13, 14]), { row: 6, cell: cell(60, true) }];
    assert.deepEqual(columnDirt(1, withTotal), []);
  });

  it("is quiet on an empty column", () => assert.deepEqual(columnDirt(0, []), []));
});

describe("columnDirt line length", () => {
  const LONG = "x".repeat(200);
  const LINE_BOUND = 1000;
  const MANY = 64;
  const spellings = Array.from({ length: MANY }, (_, index) => `${index % 2 ? "A" : "a"}${LONG}${" ".repeat(index % 3)}`);

  it("keeps each line short however many cells and spellings it finds, counting the rest", () => {
    const lines = columnDirt(0, column(["Name", ...spellings]));
    assert.ok(lines.length > 0);
    lines.forEach((each) => assert.ok(each.length < LINE_BOUND, each));
    assert.match(lines.join(" "), /more/);
  });

  it("still names one group of spellings when that group alone is past the line's length", () => {
    const variants = columnDirt(0, column(["Name", `a${LONG}`, `A${LONG}`])).find((each) => each.startsWith("texts that differ"));
    assert.match(variants ?? "", /\(A3\) \/ .*\(A4\)/);
  });
});

const SEED = 1399;
const ROUNDS = 300;
const MIN_ROWS = 4;
const MAX_EXTRA_ROWS = 12;
const WORDS = ["North", "South", "East", "West", "Central"];
const OUTLIER = 1e6;

/** A clean text column (one spelling per word, no stray spaces) and a clean number column (consecutive whole numbers, shuffled). */
function cleanColumns(random: Random, rows: number): { texts: string[]; numbers: number[] } {
  const texts = Array.from({ length: rows }, () => pick(random, WORDS));
  const numbers = Array.from({ length: rows }, (_, index) => index + 1).toSorted(() => random() - 0.5);
  return { texts, numbers };
}

type Injection = "space" | "case" | "outlier" | "numberText";

/** The column with one defect in row `at` (A2 is row 0), and the one line that should name it. */
function injected(kind: Injection, base: { texts: string[]; numbers: number[] }, at: number): { values: unknown[]; line: string } {
  const [word, number, cellName] = [base.texts[at] ?? "", base.numbers[at] ?? 0, `A${at + 2}`];
  const replaced = <T>(values: T[], value: T): T[] => values.map((each, index) => (index === at ? value : each));
  if (kind === "space") return { values: replaced(base.texts, `${word} `), line: `stray spaces in column A: ${cellName} (trailing)` };
  if (kind === "case") {
    const [first, ...rest] = base.texts;
    const values = [first ?? "", ...rest, (first ?? "").toUpperCase()];
    const upperCell = `A${values.length + 1}`;
    return {
      values,
      line: `texts that differ only in case or spaces (one value each?) in column A: "${first ?? ""}" (A2) / "${(first ?? "").toUpperCase()}" (${upperCell})`,
    };
  }
  if (kind === "outlier")
    return { values: replaced<unknown>(base.numbers, OUTLIER), line: `outliers (the IQR rule, as OUTLIERS) in column A: ${cellName} (${OUTLIER})` };
  return {
    values: replaced<unknown>(base.numbers, String(number)),
    line: `numbers or dates written as text among numbers or dates in column A: ${cellName} "${number}"`,
  };
}

describe(`a clean column reports nothing; one injected defect is named once, at its cell (seed ${SEED})`, () => {
  it("holds over generated columns", () => {
    const random = seededRandom(SEED);
    Array.from({ length: ROUNDS }).forEach((_, round) => {
      const base = cleanColumns(random, MIN_ROWS + Math.floor(random() * MAX_EXTRA_ROWS));
      assert.deepEqual(columnDirt(0, column(base.texts)), [], `round ${round}: clean texts`);
      assert.deepEqual(columnDirt(0, column(base.numbers)), [], `round ${round}: clean numbers`);
      const kind = pick<Injection>(random, ["space", "case", "outlier", "numberText"]);
      const { values, line } = injected(kind, base, Math.floor(random() * base.texts.length));
      assert.deepEqual(columnDirt(0, column(values)), [line], `round ${round} ${kind}`);
    });
  });
});
