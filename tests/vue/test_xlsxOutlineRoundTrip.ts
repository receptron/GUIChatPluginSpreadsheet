// Hidden sheets and outline levels through the Download and back: generated workbooks written by xlsxBytes and opened
// again keep each sheet's state and each row's and column's level, collapsed mark and hidden flag. The run prints its
// seed; rerun one with XLSX_OUTLINE_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { partsAt, type AxisSpan } from "../../src/core/axisSpans.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
import { readSheetVisibility } from "../../src/core/sheetVisibility.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = Number(process.env["XLSX_OUTLINE_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 40;
const LINES = 24;
const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const spanText = (random: Random, name: (index: number) => string): string => {
  const first = Math.floor(random() * LINES);
  const last = Math.min(LINES - 1, first + Math.floor(random() * 4));
  return first === last ? name(first) : `${name(first)}:${name(last)}`;
};

/** An entry setting some of level, collapsed and hidden over a short span. */
const entryOf = (random: Random, key: "row" | "column", name: (index: number) => string): Record<string, unknown> => ({
  [key]: spanText(random, name),
  ...(random() < 0.7 ? { level: Math.floor(random() * 8) } : {}),
  ...(random() < 0.2 ? { collapsed: true } : {}),
  ...(random() < 0.3 ? { hidden: random() < 0.8 } : {}),
});

const sheetOf = (random: Random, index: number): SpreadsheetSheet => ({
  name: `S${index}`,
  data: [[index]],
  rows: Array.from({ length: Math.floor(random() * 5) }, () => entryOf(random, "row", (line) => String(line + 1))),
  columns: Array.from({ length: Math.floor(random() * 5) }, () => entryOf(random, "column", indexToColumn)),
  ...pick<Record<string, unknown>>(random, [{}, {}, { hidden: true }, { hidden: "veryHidden" }]),
});

/** What a sheet's layout gives each of the first lines: level, collapsed and hidden. */
const outlineLines = (spans: readonly AxisSpan[]): unknown[] =>
  Array.from({ length: LINES }, (_, index) => {
    const { level, collapsed, hidden } = partsAt(spans, index);
    return [level ?? 0, collapsed === true, hidden === true];
  });

const outlineOf = (sheet: SpreadsheetSheet | undefined): unknown => {
  const { rows, columns } = readSheetLayout(sheet ?? {}).layout;
  return { rows: outlineLines(rows), columns: outlineLines(columns) };
};

/** Each sheet's state as written: the first shown when the workbook would show none. */
const writtenStates = (sheets: readonly SpreadsheetSheet[]): string[] => {
  const states = sheets.map((sheet) => readSheetVisibility(sheet.hidden).visibility);
  return states.includes("visible") ? states : states.map((state, index) => (index === 0 ? "visible" : state));
};

describe(`hidden sheets and outline through the Download and back (seed ${SEED})`, () => {
  it("open as written", async () => {
    console.log(`XLSX_OUTLINE_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const books = Array.from({ length: TRIALS }, () => Array.from({ length: 1 + Math.floor(random() * 3) }, (_, index) => sheetOf(random, index)));
    const reopened = await Promise.all(
      books.map(async (sheets) => (await openedWorkbook({ file: "artifacts/o.xlsx" }, bytesFiles({ "o.xlsx": xlsxBytes(sheets, OPTIONS) }))).sheets),
    );
    books.forEach((sheets, trial) => {
      const back = reopened[trial] ?? [];
      const context = `seed ${SEED}, trial ${trial}: ${JSON.stringify(sheets)}`;
      assert.deepEqual(
        back.map((sheet) => readSheetVisibility(sheet.hidden).visibility),
        writtenStates(sheets),
        context,
      );
      sheets.forEach((sheet, index) => assert.deepEqual(outlineOf(back[index]), outlineOf(sheet), `${context} sheet ${index}`));
    });
  });
});
