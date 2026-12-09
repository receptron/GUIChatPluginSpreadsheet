import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { odsTables } from "../../src/core/odsContent.js";
import { zipParts } from "../../src/core/zipParts.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = 7;
const CASES = 60;
const MAX_ROWS = 3;
const FIXTURE = new URL("./fixtures/ods/budget.ods", import.meta.url);
// Counts as files may spell them: SheetJS reads a row's with Number and a cell's with parseInt.
const ROW_COUNTS = ["1", "2", "0.5", "1.5", "2.0000001", "3e0", "-1", "0", "x", "1e1", "2.9"];
const COLUMN_COUNTS = ["1", "3", "-2", "0", "2.7", "4abc", "0x5", "x", "10"];

const rowsOf = (random: Random): string =>
  Array.from(
    { length: 1 + Math.floor(random() * MAX_ROWS) },
    () =>
      `<table:table-row table:number-rows-repeated="${pick(random, ROW_COUNTS)}"><table:table-cell table:number-columns-repeated="${pick(random, COLUMN_COUNTS)}"><text:p>x</text:p></table:table-cell></table:table-row>`,
  ).join("");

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

const builtBySheetJs = (bytes: Uint8Array): number =>
  Object.keys(XLSX.read(bytes, { type: "array", cellFormula: true }).Sheets["Budget"] ?? {}).filter((key) => !key.startsWith("!")).length;

const counted = (bytes: Uint8Array): number | undefined => odsTables(zipParts(XLSX.CFB.read(bytes, { type: "array" })).partText("content.xml"))[0]?.storedCells;

describe("odsTables counts at least the cells SheetJS builds", () => {
  it(`never undercounts generated repeat counts (seed ${SEED})`, () => {
    const fixture = new Uint8Array(readFileSync(FIXTURE));
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => rowsOf(random)).forEach((rows) => {
      const bytes = withRows(fixture, rows);
      assert.ok((counted(bytes) ?? -1) >= builtBySheetJs(bytes), rows);
    });
  });
});
