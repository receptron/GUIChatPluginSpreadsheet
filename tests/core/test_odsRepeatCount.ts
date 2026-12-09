import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { odsTables } from "../../src/core/odsContent.js";
import { correctedOdsWorkbook } from "../../src/core/odsWorkbook.js";
import { zipParts } from "../../src/core/zipParts.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = 7;
const CASES = 60;
const MAX_ROWS = 3;
const MAX_CELLS = 3;
const FIXTURE = new URL("./fixtures/ods/budget.ods", import.meta.url);
// Counts as files may spell them: SheetJS reads a row's with Number and a cell's with parseInt.
const ROW_COUNTS = ["1", "2", "0.5", "1.5", "2.0000001", "3e0", "-1", "0", "x", "1e1", "2.9"];
const COLUMN_COUNTS = ["1", "3", "-2", "0", "2.7", "4abc", "0x5", "x", "10", ""];
const WHOLE_COUNTS = ["1", "2", "3"];

/** Rows of text cells, each cell's text its own, with repeat counts picked from `rowCounts` and `columnCounts`. */
function rowsOf(random: Random, rowCounts: readonly string[], columnCounts: readonly string[]): string {
  const serial = { next: 0 };
  const cell = (): string => {
    serial.next += 1;
    return `<table:table-cell table:number-columns-repeated="${pick(random, columnCounts)}" office:value-type="string"><text:p>c${serial.next}</text:p></table:table-cell>`;
  };
  const row = (): string =>
    `<table:table-row table:number-rows-repeated="${pick(random, rowCounts)}">${Array.from({ length: 1 + Math.floor(random() * MAX_CELLS) }, cell).join("")}</table:table-row>`;
  return Array.from({ length: 1 + Math.floor(random() * MAX_ROWS) }, row).join("");
}

/** The fixture with its first sheet's rows replaced by `rows`. */
function withRows(fixture: Uint8Array, rows: string): Uint8Array {
  const container = XLSX.CFB.read(fixture, { type: "array" });
  const entry = XLSX.CFB.find(container, "content.xml");
  assert.ok(entry);
  const text = new TextDecoder().decode(Uint8Array.from(entry.content));
  entry.content = new TextEncoder().encode(text.slice(0, text.indexOf("<table:table-row")) + rows + text.slice(text.indexOf("</table:table>")));
  entry.size = entry.content.length;
  return new Uint8Array(XLSX.CFB.write(container, { fileType: "zip", type: "array" }));
}

const cellsOf = (sheet: Record<string, unknown>): [string, unknown][] => Object.entries(sheet).filter(([address]) => !address.startsWith("!"));
const valueOf = (cell: unknown): unknown => (typeof cell === "object" && cell !== null && "v" in cell ? cell.v : undefined);

/** Checks, for one file, that the count covers SheetJS's cells and that each cell keeps the text SheetJS read. */
function checkFollowsSheetJs(fixture: Uint8Array, rows: string): void {
  const bytes = withRows(fixture, rows);
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const sheet = workbook.Sheets["Budget"] ?? {};
  const tables = odsTables(zipParts(XLSX.CFB.read(bytes, { type: "array" })).partText("content.xml"));
  assert.ok((tables[0]?.storedCells ?? -1) >= cellsOf(sheet).length, rows);
  const corrected = correctedOdsWorkbook(workbook, tables).workbook.Sheets["Budget"] ?? {};
  cellsOf(sheet).forEach(([address, cell]) => assert.equal(valueOf(corrected[address]), valueOf(cell), `${address} in ${rows}`));
}

describe("odsTables follows SheetJS over generated repeat counts", () => {
  const fixture = new Uint8Array(readFileSync(FIXTURE));
  it(`counts at least the cells SheetJS builds, whatever the counts hold (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => rowsOf(random, ROW_COUNTS, COLUMN_COUNTS)).forEach((rows) => checkFollowsSheetJs(fixture, rows));
  });

  it(`corrects each cell from the block at its place when the counts are whole numbers (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => rowsOf(random, WHOLE_COUNTS, WHOLE_COUNTS)).forEach((rows) => checkFollowsSheetJs(fixture, rows));
  });
});
