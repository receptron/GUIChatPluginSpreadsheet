// Ground truth from outside the plugin (tests/tools/generate_ods_export_fixtures.py): LibreOffice's own spelling of
// each kind of formula in an .ods, and what odfpy (through pandas) and LibreOffice, recalculating every formula, read
// from the .ods download of the hand-made workbook. The download must still write that file byte for byte; change the
// writer, and rerun the generator so the readers see the new file.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { odsTables } from "../../src/core/odsContent.js";
import { zipParts } from "../../src/core/zipParts.js";
import { odsCellFormula } from "../../src/core/odsFormulaWrite.js";
import { odsShortfall } from "../../src/core/odsShortfall.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { odsFile } from "../../src/vue/odsDownload.js";
import { workbookForExcel } from "../../src/vue/excelDownload.js";
import { calculateSheet, type SheetData } from "../../src/engine/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { isRecord } from "../../src/engine/guards.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import { handMadeWorkbook, SPELLED_FORMULAS, spellingWorkbook } from "./odsWorkbooks.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const fixture = (name: string): Buffer => readFileSync(new URL(`fixtures/ods/${name}`, import.meta.url));

type Grid = unknown[][];
interface Reference {
  libreoffice: string;
  odfpy: string;
  pandas: string;
  read: Record<string, Grid>;
  recalculated: Record<string, Grid>;
}

const isGrids = (value: unknown): value is Record<string, Grid> =>
  isRecord(value) && Object.values(value).every((grid) => Array.isArray(grid) && grid.every((row) => Array.isArray(row)));
const isReference = (value: unknown): value is Reference =>
  isRecord(value) && typeof value["libreoffice"] === "string" && isGrids(value["read"]) && isGrids(value["recalculated"]);

function reference(): Reference {
  const parsed: unknown = JSON.parse(fixture("export-workbook.json").toString("utf8"));
  assert.ok(isReference(parsed));
  return parsed;
}

const MS_PER_DAY = 86_400_000;
const EPOCH_MS = Date.UTC(1899, 11, 30);
const TIME_ONLY = /^\d{2}:\d{2}:\d{2}(\.\d+)?$/;
const CLOSE = 1e-9;

/** A date or time a reader gave as ISO text, as the serial a cell here holds. */
function serialOf(iso: string): number {
  const at = TIME_ONLY.test(iso) ? `1899-12-30T${iso}Z` : `${iso}Z`;
  return (Date.parse(at) - EPOCH_MS) / MS_PER_DAY;
}

/** A reader's value as the plugin holds values: a date as its serial. */
const asPlugin = (value: unknown): unknown => (isRecord(value) && typeof value["date"] === "string" ? serialOf(value["date"]) : value);

/** The plugin's value as a reader gives it back: an error as its code, a blank or "" as null. */
const asRead = (value: unknown): unknown => {
  if (value === "" || value === undefined) return null;
  return isSpreadsheetErrorValue(value) ? value.code : value;
};

function calculated(): Record<string, Grid> {
  const sheets: SheetData[] = handMadeWorkbook().map(toEngineSheet);
  return Object.fromEntries(
    handMadeWorkbook().map((sheet, index) => [sheet.name, calculateSheet(sheets[index] ?? { data: [] }, sheets, { skipFormatting: true }).data]),
  );
}

/** Checks every cell of `actual` against the plugin's, read through `expect` (which says what this reader makes of it). */
function assertGrids(actual: Record<string, Grid>, expected: Record<string, Grid>, expect: (value: unknown, where: string) => unknown): void {
  assert.deepEqual(Object.keys(actual), Object.keys(expected));
  Object.entries(expected).forEach(([name, grid]) => {
    const rows = Math.max(grid.length, actual[name]?.length ?? 0);
    Array.from({ length: rows }, (_, r) => {
      const width = Math.max(grid[r]?.length ?? 0, actual[name]?.[r]?.length ?? 0);
      return Array.from({ length: width }, (__, c) => {
        const where = `${name}!${XLSX.utils.encode_cell({ r, c })}`;
        const [got, want] = [asPlugin(actual[name]?.[r]?.[c] ?? null), expect(asRead(grid[r]?.[c]), where)];
        if (typeof got === "number" && typeof want === "number")
          assert.ok(Math.abs(got - want) <= CLOSE * Math.max(1, Math.abs(want)), `${where}: ${got} ≠ ${want}`);
        else assert.deepEqual(got, want, where);
      });
    });
  });
}

describe("the .ods download as LibreOffice and odfpy read it", () => {
  const { bytes, report } = odsFile(handMadeWorkbook(), OPTIONS);

  it("writes the hand-made workbook byte for byte as the readers were given it", () => {
    assert.deepEqual(Buffer.from(bytes), fixture("export-workbook.ods"));
  });

  it("is read by odfpy with every value the plugin shows (pandas reads #N/A as missing, and drops a tab)", () => {
    const { read, odfpy } = reference();
    assert.equal(odfpy, "1.4.1");
    assertGrids(read, calculated(), (value) => (value === "#N/A" ? null : typeof value === "string" ? value.replaceAll("\t", "") : value));
  });

  // The two cells C3# answers into: LibreOffice has no ANCHORARRAY, as the reply says.
  const WITHOUT_ANCHORARRAY = new Set(["Data!D5", "Data!D6"]);

  it(`is recalculated by LibreOffice to the plugin's values but where it lacks a function the reply names (${reference().libreoffice})`, () => {
    assertGrids(reference().recalculated, calculated(), (value, where) => (WITHOUT_ANCHORARRAY.has(where) ? "#NAME?" : value));
    assert.deepEqual(report.lacking, ["ANCHORARRAY"]);
    assert.match(odsShortfall(report), /^LibreOffice has no ANCHORARRAY, so it shows #NAME\? there when it recalculates/);
  });
});

describe("formulas spelled as LibreOffice spells them in an .ods", () => {
  it("writes each kind of formula as LibreOffice did converting the Excel download", () => {
    const parts = zipParts(XLSX.CFB.read(fixture("export-formulas.ods"), { type: "buffer" }));
    const data = odsTables(parts.partText("content.xml")).find((table) => table.name === "Data");
    const written = workbookForExcel(spellingWorkbook(), OPTIONS).Sheets["Data"] ?? {};
    const compared = SPELLED_FORMULAS.filter((formula, row) => {
      const stored: unknown = written[`A${row + 1}`]?.f;
      const libreOffice = data?.cells.find((cell) => cell.row === row && cell.col === 0)?.formula;
      if (typeof stored !== "string") return assert.equal(libreOffice, undefined, formula);
      assert.equal(odsCellFormula(stored, "Data")?.formula, libreOffice, formula);
      return true;
    });
    assert.ok(compared.length >= SPELLED_FORMULAS.length - 3, "the Excel download keeps only LAMBDA, LET and MAP as values");
  });
});
