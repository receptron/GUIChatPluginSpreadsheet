// Over generated workbooks, downloading (excelDownload.ts) and opening the file again (xlsxImport.ts) gives back every
// cell's style as readCellStyle reads it, styled blank cells included, colours compared as RGB, and says nothing of
// styles not kept. Rerun one run with XLSX_STYLES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { BORDER_LINES, BORDER_SIDES, readCellStyle } from "../../src/core/cellStyle.js";
import { colourHex } from "../../src/core/styleColour.js";
import { isRecord } from "../../src/engine/guards.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { bytesFiles } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = Number(process.env["XLSX_STYLES_SEED"] ?? "1535");
const WORKBOOKS = 30;
const ROWS = 10;
const COLUMNS = 6;
const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const COLOURS = ["#FFF2CC", "#9c0006", "red", "blue", "#123", "white"];
const VALUES: (number | string | boolean)[] = [1, 2.5, "Rate", "日本", "a<b", true, "=1+1"];
const FORMATS = ["0.00", "#,##0", "0%"];
// Faces and sizes other than the Download's default font (Calibri 12): one equal to it reads back as the default's, none.
const FACES = ["Arial", "Times New Roman", "MS Pゴシック"];
const SIZES = [1, 8, 10.5, 14, 409];
const INDENTS = [1, 2, 250];
const ROTATIONS = [1, 45, 90, 91, 135, 180, 255];

const chance = (random: Random): boolean => random() < 0.4;

/** A border as a style writes it: one line all round, or some sides each with its own. */
function border(random: Random): unknown {
  if (chance(random)) return pick(random, BORDER_LINES);
  return Object.fromEntries(BORDER_SIDES.filter(() => chance(random)).map((side) => [side, pick(random, BORDER_LINES)]));
}

/** A style setting a random few of every part a style has. */
function style(random: Random): Record<string, unknown> {
  const parts: [string, () => unknown][] = [
    ["bold", () => true],
    ["italic", () => true],
    ["wrap", () => true],
    ["color", () => pick(random, COLOURS)],
    ["fill", () => pick(random, COLOURS)],
    ["align", () => pick(random, ["left", "center", "right", "justify"])],
    ["valign", () => pick(random, ["top", "middle", "bottom"])],
    ["border", () => border(random)],
    ["font", () => pick(random, FACES)],
    ["size", () => pick(random, SIZES)],
    ["underline", () => pick(random, ["single", "double"])],
    ["strike", () => true],
    ["indent", () => pick(random, INDENTS)],
    ["rotate", () => pick(random, ROTATIONS)],
  ];
  return Object.fromEntries(parts.filter(() => chance(random)).map(([key, make]) => [key, make()]));
}

function cell(random: Random): StorableCell {
  const v = chance(random) ? null : pick(random, VALUES);
  const f = chance(random) ? pick(random, FORMATS) : undefined;
  const s = chance(random) ? style(random) : undefined;
  return { v, ...(f === undefined ? {} : { f }), ...(s === undefined ? {} : { s }) };
}

const generatedSheet = (random: Random, index: number): SpreadsheetSheet => ({
  name: `S ${index}`,
  data: Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, () => cell(random))),
});

/** A style as readCellStyle reads it, colours as RGB; undefined for none. */
function readStyle(raw: unknown): unknown {
  const read = readCellStyle(raw).style;
  if (read === null) return undefined;
  const colour = (key: "color" | "fill") => (read[key] === undefined ? {} : { [key]: colourHex(read[key]) });
  return { ...read, ...colour("color"), ...colour("fill") };
}

/** Each cell's style by address. */
const stylesOf = (data: SpreadsheetSheet["data"]): Map<string, unknown> =>
  new Map(
    data.flatMap((row, r) =>
      row.flatMap((value, c) => {
        const read = isRecord(value) ? readStyle(value["s"]) : undefined;
        return read === undefined ? [] : [[`${r}:${c}`, read]];
      }),
    ),
  );

describe("styles through the Download and back", () => {
  it(`gives back every cell's style (XLSX_STYLES_SEED=${SEED})`, async () => {
    console.log(`XLSX_STYLES_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const books = Array.from({ length: WORKBOOKS }, () => [generatedSheet(random, 0), generatedSheet(random, 1)]);
    const opened = await Promise.all(
      books.map(async (sheets) => openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": xlsxBytes(sheets, OPTIONS) }))),
    );
    books.forEach((sheets, book) => {
      sheets.forEach((sheet, index) => {
        assert.deepEqual(stylesOf(opened[book]?.sheets[index]?.data ?? []), stylesOf(sheet.data), `workbook ${book}, ${sheet.name}`);
      });
      assert.doesNotMatch(opened[book]?.note ?? "", /Not kept from the cell styles|Styled blank cells/);
    });
  });
});
