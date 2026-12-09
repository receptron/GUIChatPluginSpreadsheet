// Generated sheets with a layout, for the tests that download a workbook and open it again: a few cells, column widths
// and hidden columns near the first and last column, row heights and hidden rows near the top and the sheet's end
// (spans to the end become the sheet's default row), and frozen panes. Sizes are whole pixels, as the card saves them.

import { EXCEL_COLUMNS, EXCEL_ROWS, readSheetLayout, TALLEST_ROW_PX, WIDEST_COLUMN_PX, type SheetLayout } from "../../src/core/sheetLayout.js";
import type { AxisSpan } from "../../src/core/axisSpans.js";
import { joinedSpans } from "../../src/core/xlsxAxisParts.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import type { Random } from "../engine/seededRandom.js";

const NEAR = 40;
const SHORT_SPAN = 8;
const MAX_ENTRIES = 4;
const MAX_FREEZE = 6;
const MAX_DATA = 6;

/** What a generated layout may set. */
export interface LayoutKinds {
  sizes: boolean;
  /** Spans reaching the sheet's end, written as its default row. */
  toEnd: boolean;
  freeze: boolean;
}

const below = (random: Random, count: number): number => Math.floor(random() * count);

/** A first index near the start or the end of `count`, and a last index a few after it or, when `toEnd`, maybe the end. */
function spanIndexes(random: Random, count: number, toEnd: boolean): [number, number] {
  const first = random() < 0.6 ? below(random, NEAR) : count - 1 - below(random, NEAR);
  const last = toEnd && random() < 0.5 ? count - 1 : Math.min(count - 1, first + below(random, SHORT_SPAN));
  return [first, last];
}

function entryParts(random: Random, kinds: LayoutKinds, size: string, largest: number): Record<string, unknown> {
  const sized = kinds.sizes && random() < 0.6;
  const hidden = !sized || random() < 0.3 ? { hidden: random() < 0.85 } : {};
  return { ...(sized ? { [size]: 1 + below(random, largest) } : {}), ...hidden };
}

function columnEntry(random: Random, kinds: LayoutKinds): Record<string, unknown> {
  const [first, last] = spanIndexes(random, EXCEL_COLUMNS, false);
  return { column: `${indexToColumn(first)}:${indexToColumn(last)}`, ...entryParts(random, kinds, "width", WIDEST_COLUMN_PX) };
}

function rowEntry(random: Random, kinds: LayoutKinds): Record<string, unknown> {
  const [first, last] = spanIndexes(random, EXCEL_ROWS, kinds.toEnd);
  return { row: `${first + 1}:${last + 1}`, ...entryParts(random, kinds, "height", TALLEST_ROW_PX) };
}

const entries = <T>(random: Random, make: () => T): T[] => Array.from({ length: below(random, MAX_ENTRIES + 1) }, make);

/** A generated sheet named `name` with a layout of `kinds`. */
export function layoutSheet(random: Random, name: string, kinds: LayoutKinds): SpreadsheetSheet {
  const data = Array.from({ length: 1 + below(random, MAX_DATA) }, (_, row) =>
    Array.from({ length: 1 + below(random, MAX_DATA) }, (__, col) => row * MAX_DATA + col),
  );
  const freeze = kinds.freeze && random() < 0.7 ? { freeze: { rows: below(random, MAX_FREEZE), columns: below(random, MAX_FREEZE) } } : {};
  return { name, data, columns: entries(random, () => columnEntry(random, kinds)), rows: entries(random, () => rowEntry(random, kinds)), ...freeze };
}

/** `spans` as what they lay out: a span shown at no size left out, neighbours setting the same joined. */
const laidOut = (spans: readonly AxisSpan[]): AxisSpan[] =>
  joinedSpans(
    spans.flatMap(({ first, last, size, hidden }): AxisSpan[] => {
      const parts = { ...(size === undefined ? {} : { size }), ...(hidden === true ? { hidden } : {}) };
      return Object.keys(parts).length === 0 ? [] : [{ first, last, ...parts }];
    }),
  );

/** The layout a sheet lays out, compared as the card draws it. */
export function shownLayout(sheet: SpreadsheetSheet): SheetLayout {
  const { columns, rows, freeze } = readSheetLayout(sheet).layout;
  return { columns: laidOut(columns), rows: laidOut(rows), freeze };
}
