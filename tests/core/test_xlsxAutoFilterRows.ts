// An opened AutoFilter as a filter view (#1321): the view shows every row the file shows, keeps what Excel's value
// lists keep, and the rows it hides leave the rows hidden by hand.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { autoFilterView } from "../../src/core/xlsxAutoFilterRows.js";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.js";
import { rowEntriesOf, withRowsShown } from "../../src/core/xlsxHiddenAxes.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
import type { AutoFilterColumn } from "../../src/core/xlsxAutoFilterMarkup.js";
import type { AxisSpan } from "../../src/core/axisSpans.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const TEXTS = [
  ["Region", "Item"],
  ["West", "a"],
  ["east", "b"],
  ["East", "a"],
  ["North", ""],
  ["West", "c"],
];
const hiddenAmong = (rows: readonly number[]) => (row: number) => rows.includes(row);

describe("autoFilterView", () => {
  it("keeps the texts of the rows the file shows and every text equal to a listed value ignoring case", () => {
    const columns: AutoFilterColumn[] = [{ col: 0, values: ["EAST", "West"] }];
    const { filters, hidden } = autoFilterView(TEXTS, [], columns, hiddenAmong([4]));
    assert.deepEqual(filters, [{ col: 0, shown: ["West", "east", "East"] }]);
    assert.deepEqual(hidden, [4]);
  });

  it("keeps a listed value hidden by another column's filter, so clearing that one shows its rows", () => {
    const columns: AutoFilterColumn[] = [
      { col: 0, values: ["West", "North"] },
      { col: 1, values: ["a"] },
    ];
    const { filters, hidden } = autoFilterView(TEXTS, [], columns, hiddenAmong([2, 3, 4, 5]));
    assert.deepEqual(filters, [
      { col: 0, shown: ["West", "North"] },
      { col: 1, shown: ["a"] },
    ]);
    assert.deepEqual(hidden, [2, 3, 4, 5]);
  });

  it("keeps a blank row when the file lists blanks, and a row too short to reach the column reads as blank", () => {
    const { filters, hidden } = autoFilterView([["H", "I"], ["x"], ["y", "z"]], [], [{ col: 1, values: [""] }], hiddenAmong([2]));
    assert.deepEqual(filters, [{ col: 1, shown: [""] }]);
    assert.deepEqual(hidden, [2]);
  });

  it("shows a row the file shows even when the file's list leaves its value out", () => {
    const { filters, hidden } = autoFilterView(TEXTS, [], [{ col: 0, values: ["2024/1/15"] }], hiddenAmong([2, 3]));
    assert.deepEqual(filters, [{ col: 0, shown: ["West", "North"] }]);
    assert.deepEqual(hidden, [2, 3]);
  });

  it("never hides the header or a row past the texts, and keeps nothing when the file hides every row and lists nothing there", () => {
    const { filters, hidden } = autoFilterView(TEXTS, [], [{ col: 0, values: [] }], () => true);
    assert.deepEqual(filters, [{ col: 0, shown: [] }]);
    assert.deepEqual(hidden, [1, 2, 3, 4, 5]);
    assert.deepEqual(
      autoFilterView([], [], [{ col: 0, values: ["x"] }], () => true),
      { filters: [{ col: 0, shown: [] }], hidden: [] },
    );
  });
});

const LETTERS = ["a", "A", "b", "B", "", "ab", "Ab"];

const randomTexts = (random: Random, rows: number, cols: number): string[][] =>
  Array.from({ length: rows }, (_, row) =>
    Array.from({ length: Math.floor(random() * (cols + 1)) }, (__, col) => (row === 0 ? `H${col}` : pick(random, LETTERS))),
  );

/** The rows Excel's value lists hide: a cell's text matched to a listed value ignoring case. */
const excelHides = (texts: readonly (readonly string[])[], columns: readonly AutoFilterColumn[]): Set<number> => {
  const lists = columns.map(({ col, values }) => ({ col, listed: new Set(values.map((value) => value.toLowerCase())) }));
  const rows = texts.map((_, row) => row).slice(1);
  return new Set(rows.filter((row) => lists.some(({ col, listed }) => !listed.has((texts[row]?.[col] ?? "").toLowerCase()))));
};

const randomColumns = (random: Random, cols: number): AutoFilterColumn[] =>
  Array.from({ length: 1 + Math.floor(random() * cols) }, (_, col) => ({ col, values: LETTERS.filter(() => random() < 0.4) }));

describe("autoFilterView over generated sheets", () => {
  const SEED = 1321;
  const CASES = 400;
  const random = seededRandom(SEED);

  it(`hides only rows the file hides, shows every row it shows, and hides what Excel's lists hide (seed ${SEED})`, () => {
    Array.from({ length: CASES }).forEach((_, index) => {
      const texts = randomTexts(random, 1 + Math.floor(random() * 12), 3);
      const columns = randomColumns(random, 3);
      const byExcel = excelHides(texts, columns);
      const byHand = new Set(texts.map((__, row) => row).filter((row) => row > 0 && random() < 0.2));
      const fileHides = new Set([...byExcel, ...byHand]);
      const { filters, hidden } = autoFilterView(texts, [], columns, (row) => fileHides.has(row));
      const label = `case ${index}: ${JSON.stringify({ texts, columns, fileHides: [...fileHides] })}`;
      assert.ok(
        hidden.every((row) => fileHides.has(row)),
        label,
      );
      assert.deepEqual(
        hidden,
        [...rowsHiddenByFilters(texts, filters, [])].toSorted((a, b) => a - b),
        label,
      );
      [...byExcel].forEach((row) => assert.ok(byHand.has(row) || hidden.includes(row), label));
      if (byHand.size === 0) assert.deepEqual(new Set(hidden), byExcel, label);
    });
  });
});

const span = (first: number, last: number, parts: Partial<AxisSpan> = {}): AxisSpan => ({ first, last, ...parts });

describe("withRowsShown and rowEntriesOf", () => {
  it("takes rows out of the spans that hide them and leaves the rest", () => {
    const spans = [span(1, 5, { hidden: true }), span(7, 7, { hidden: true }), span(9, 12, { size: 30 })];
    assert.deepEqual(
      withRowsShown(spans, [1, 3, 7, 10]),
      [span(2, 2, { hidden: true }), span(3, 3), span(4, 5, { hidden: true }), span(1, 1), span(7, 7), span(9, 12, { size: 30 })].toSorted(
        (a, b) => a.first - b.first,
      ),
    );
  });

  it("keeps a row's height when it is shown", () => {
    assert.deepEqual(withRowsShown([span(2, 4, { hidden: true, size: 40 })], [4]), [span(2, 3, { hidden: true, size: 40 }), span(4, 4, { size: 40 })]);
  });

  it("writes entries the layout reads back as the same spans", () => {
    const spans = withRowsShown([span(0, 0, { hidden: true }), span(2, 9, { hidden: true }), span(20, 20, { size: 25, hidden: true })], [3, 4, 20]);
    const entries = rowEntriesOf(spans);
    assert.deepEqual(entries, [
      { row: "1", hidden: true },
      { row: "3", hidden: true },
      { row: "6:10", hidden: true },
      { row: "21", height: 25 },
    ]);
    const { layout, problems } = readSheetLayout({ rows: entries });
    assert.deepEqual(problems, []);
    assert.deepEqual(rowEntriesOf(layout.rows), entries);
  });

  it("matches a row-by-row reference over generated spans", () => {
    const random = seededRandom(7);
    Array.from({ length: 300 }).forEach((_, index) => {
      const hiddenRows = Array.from({ length: 30 }, (__, row) => row).filter(() => random() < 0.5);
      const shown = hiddenRows.filter(() => random() < 0.4).concat(random() < 0.5 ? [31] : []);
      const spans = readSheetLayout({ rows: hiddenRows.map((row) => ({ row: String(row + 1), hidden: true })) }).layout.rows;
      const result = withRowsShown(spans, shown).filter(({ hidden }) => hidden === true);
      const expected = hiddenRows.filter((row) => !shown.includes(row));
      const got = result.flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (__, offset) => first + offset));
      assert.deepEqual(got, expected, `case ${index}`);
    });
  });
});
