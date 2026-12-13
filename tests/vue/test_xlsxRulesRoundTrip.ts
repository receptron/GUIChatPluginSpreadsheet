// Over generated workbooks, downloading (excelDownload.ts) and opening the file again (xlsxImport.ts) gives back each
// sheet's notes, conditional formats and data validation as the sheet's own readers read them: the same rules over the
// same cells, colours compared as RGB. Rerun one run with XLSX_RULES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { readCellNotes } from "../../src/core/cellNotes.js";
import { readConditionalFormats } from "../../src/core/conditionalFormat.js";
import { readValidations } from "../../src/core/dataValidation.js";
import { colourHex, readColour } from "../../src/core/styleColour.js";
import { ICON_SET_NAMES, ICON_SETS } from "../../src/core/iconSets.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = Number(process.env["XLSX_RULES_SEED"] ?? "1530");
const WORKBOOKS = 30;
const ROWS = 12;
const COLUMNS = 8;
const MOST_RULES = 6;
const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const WORDS = ["Low", "Base", "High", "late", "Q1", "ok", "日本", "a<b", "x&y"];
const COLOURS = ["#ffeb9c", "#9c0006", "red", "blue", "#123456"];
const FORMULAS = ["=$A1>B$1", "=MOD(ROW(),2)=0", "=AND(A1>2,A1<9)", '=LEFT(A1,1)="Q"', "=$B$1<A1"];

const below = (random: Random, limit: number): number => Math.floor(random() * limit);
const cell = (random: Random): string => `${indexToColumn(below(random, COLUMNS))}${1 + below(random, ROWS)}`;

/** A range of at least one cell, its corners in order. */
function range(random: Random): string {
  const [top, left] = [1 + below(random, ROWS - 2), below(random, COLUMNS - 1)];
  return `${indexToColumn(left)}${top}:${indexToColumn(left + below(random, 2))}${top + below(random, 3)}`;
}

const look = (random: Random): Record<string, unknown> =>
  pick(random, [{ fill: pick(random, COLOURS) }, { color: pick(random, COLOURS), bold: true }, { italic: random() < 0.5, fill: pick(random, COLOURS) }]);

const value = (random: Random): number | string => pick(random, [below(random, 100), pick(random, WORDS), "=$B$1", "=SUM($A$1:$A$3)"]);

function iconRule(random: Random): Record<string, unknown> {
  const icons = pick(random, ICON_SET_NAMES);
  const count = ICON_SETS[icons].length;
  const stops = Array.from({ length: count - 1 }, (_, index) => ({ type: "percent", value: (index + 1) * 10, gte: random() < 0.5 }));
  return { type: "iconSet", icons, stops, reverse: random() < 0.5, showValue: random() < 0.5 };
}

/** One conditional format of a random kind. */
function format(random: Random): Record<string, unknown> {
  const kinds: (() => Record<string, unknown>)[] = [
    () => ({ type: "cellValue", operator: pick(random, [">", "<=", "=", "<>"]), value: value(random), style: look(random) }),
    () => ({ type: "cellValue", operator: pick(random, ["between", "notBetween"]), value: value(random), value2: value(random), style: look(random) }),
    () => ({ type: "formula", formula: pick(random, FORMULAS), style: look(random) }),
    () => ({ type: "containsText", text: pick(random, WORDS), style: look(random) }),
    () => ({ type: pick(random, ["top", "bottom"]), rank: 1 + below(random, 9), percent: random() < 0.5, style: look(random) }),
    () => ({ type: pick(random, ["aboveAverage", "belowAverage", "duplicate", "unique"]), style: look(random) }),
    () => ({ type: "colorScale", colors: COLOURS.slice(0, 2 + below(random, 2)) }),
    () => ({ type: "dataBar", color: pick(random, COLOURS), min: { type: "number", value: below(random, 5) } }),
    () => iconRule(random),
  ];
  return { range: range(random), ...pick(random, kinds)(), ...(random() < 0.3 ? { stopIfTrue: true } : {}) };
}

/** One validation rule of a random kind, on column `column` alone so that no two overlap. */
function validation(random: Random, column: number): Record<string, unknown> {
  const top = 1 + below(random, ROWS - 3);
  const where = `${indexToColumn(column)}${top}:${indexToColumn(column)}${top + below(random, 3)}`;
  const kinds: (() => Record<string, unknown>)[] = [
    () => ({ type: "list", values: [pick(random, WORDS.slice(0, 6)), below(random, 50), "Other"] }),
    () => ({ type: "list", source: "$A$1:$A$4" }),
    () => ({ type: "checkbox" }),
    () => ({
      type: pick(random, ["wholeNumber", "decimal", "date", "textLength"]),
      operator: pick(random, [">", "<=", "<>"]),
      value: pick(random, [below(random, 9), "=$B$1"]),
    }),
    () => ({ type: "decimal", operator: "between", value: 0, value2: "=$C$1*2" }),
    () => ({ type: "custom", formula: `=${indexToColumn(column)}${top}<=$B$1` }),
  ];
  const extras = {
    reject: random() < 0.5,
    allowBlank: random() < 0.5,
    ...(random() < 0.4 ? { message: pick(random, WORDS) } : {}),
    ...(random() < 0.4 ? { error: pick(random, WORDS) } : {}),
  };
  return { range: where, ...pick(random, kinds)(), ...extras };
}

/** A note as a sheet's `notes` gives it: the cell, the text and, for some, the author. */
interface WrittenNote {
  cell: string;
  text: string;
  author?: string;
}

function generatedNote(random: Random, at: string): WrittenNote {
  const note: WrittenNote = { cell: at, text: `${pick(random, WORDS)}\n${pick(random, WORDS)}` };
  if (random() < 0.5) note.author = pick(random, ["Ann", "Bo"]);
  return note;
}

const numberedRow = (row: number): { v: number }[] => Array.from({ length: COLUMNS }, (_, col) => ({ v: row * COLUMNS + col }));

function generatedSheet(random: Random, index: number): SpreadsheetSheet {
  const data = Array.from({ length: ROWS }, (_, row) => numberedRow(row));
  const noted = [...new Set(Array.from({ length: below(random, 5) }, () => cell(random)))];
  const notes = noted.map((at) => generatedNote(random, at));
  const conditionalFormats = Array.from({ length: below(random, MOST_RULES) }, () => format(random));
  const validations = Array.from({ length: below(random, MOST_RULES) }, (_, column) => validation(random, column));
  return { name: `R ${index}`, data, notes, conditionalFormats, validations };
}

/** A read value with every colour as RGB, and without what a range's spelling or a rule's place adds. */
function comparable(read: unknown): unknown {
  if (Array.isArray(read)) return read.map(comparable);
  if (typeof read === "string") return readColour(read) === null || read.startsWith("=") ? read : colourHex(readColour(read) ?? "black");
  if (read === null || typeof read !== "object") return read;
  return Object.fromEntries(Object.entries(read).flatMap(([key, item]) => (key === "range" || key === "number" ? [] : [[key, comparable(item)]])));
}

const rulesOf = (sheet: SpreadsheetSheet): unknown =>
  comparable({
    // A file keeps one note per cell, in no order of its own.
    notes: readCellNotes(sheet.notes).notes.toSorted((a, b) => a.row - b.row || a.col - b.col),
    formats: readConditionalFormats(sheet.conditionalFormats, ROWS).formats,
    validations: readValidations(sheet.validations, ROWS).validations,
  });

describe("downloading a workbook and opening it again", () => {
  it(`gives back its notes, conditional formats and data validation (XLSX_RULES_SEED=${SEED})`, async () => {
    const random = seededRandom(SEED);
    const books = Array.from({ length: WORKBOOKS }, (_, book) => [generatedSheet(random, book * 2), generatedSheet(random, book * 2 + 1)]);
    await Promise.all(
      books.map(async (sheets) => {
        const bytes = xlsxBytes(sheets, OPTIONS);
        const reopened = (await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }))).sheets;
        sheets.forEach((sheet, index) =>
          assert.deepEqual(rulesOf(reopened[index] ?? { name: "", data: [] }), rulesOf(sheet), `XLSX_RULES_SEED=${SEED} ${sheet.name}`),
        );
      }),
    );
  });
});
