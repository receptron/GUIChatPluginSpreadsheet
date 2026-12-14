import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { sheetTableHtml, withoutNumberFormats } from "../../src/vue/sheetTable.js";
import { CELL_OPENING, tagAttributes } from "../../src/vue/cellTags.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withoutColumns } from "../../src/vue/sheetLayoutView.js";
import { shownWorksheet } from "../../src/vue/shownSheet.js";
import { pick, seededRandom, type Random } from "../core/seededRandom.js";

// Formats whose quoted text SheetJS writes into `data-z` unescaped: a `>`, and what reads as another attribute.
const UNREADABLE = ['">"0', '" Total="0.00', "[>10]0;0", '0 "kg"'];
const headingLetters = (html: string): string[] => [...html.matchAll(/<th scope="col" id="[^"]*">([A-Z]+)<\/th>/g)].map(([, letters = ""]) => letters);
const cellIds = (html: string): (string | undefined)[] => [...html.matchAll(CELL_OPENING)].map(([, attributes = ""]) => tagAttributes(attributes).get("id"));

const formattedSheet = (formats: readonly string[]): XLSX.WorkSheet => {
  const sheet = XLSX.utils.aoa_to_sheet([[...formats.map((_, index) => 12 + index), "b"]]);
  formats.forEach((format, col) => {
    const cell = sheet[XLSX.utils.encode_cell({ r: 0, c: col })];
    if (cell !== undefined) cell.z = format;
  });
  return sheet;
};

describe("sheetTableHtml", () => {
  it("draws a cell whose format SheetJS would write unescaped with its text and no data-z, so every pass reads it", () => {
    const sheet = formattedSheet(UNREADABLE);
    assert.ok(XLSX.utils.sheet_to_html(formattedSheet(UNREADABLE)).includes('data-z="">"0"'), "SheetJS writes the format unescaped");
    const html = sheetTableHtml(sheet);
    assert.ok(!html.includes("data-z"), html);
    const ids = UNREADABLE.map((_, col) => `${TABLE_ID}-${XLSX.utils.encode_col(col)}1`);
    assert.deepEqual(cellIds(html), [...ids, `${TABLE_ID}-E1`]);
    assert.deepEqual(headingLetters(withHeadings(html)), ["A", "B", "C", "D", "E"]);
    assert.deepEqual(cellIds(withoutColumns(withHeadings(html), (col) => col === 0)), [...ids.slice(1), `${TABLE_ID}-E1`]);
    assert.ok(html.includes(`id="${TABLE_ID}-A1">&gt;12</td>`) && html.includes(`id="${TABLE_ID}-B1" xml:space="preserve"> Total=13.00</td>`), html);
  });

  it("leaves the worksheet it draws as it was", () => {
    const sheet = formattedSheet(UNREADABLE);
    const before = structuredClone(sheet);
    sheetTableHtml(sheet);
    assert.deepEqual(sheet, before);
  });

  it("draws the card's own worksheet as SheetJS does", () => {
    const sheet = shownWorksheet([
      ["a", 1.5, "one\ntwo"],
      [null, true, 7],
    ]);
    assert.equal(sheetTableHtml(sheet), XLSX.utils.sheet_to_html(sheet, { id: TABLE_ID, editable: false }));
  });
});

// What SheetJS shows in each cell, read by id; a generated format holds no `id="`, so the id ends the tag's misreadable part.
const shownTexts = (html: string, addresses: readonly string[]): (string | undefined)[] =>
  addresses.map((address) => new RegExp(String.raw`id="${TABLE_ID}-${address}"(?: xml:space="preserve")?>([\s\S]*?)</td>`).exec(html)?.[1]);

const VALUES: readonly unknown[] = [12, -3.25, 0, 0.5, 43832, 1e7, "text", true, null, { t: "e", v: 7 }, { t: "e", v: 7, w: "#DIV/0!" }];
const FORMATS = [...UNREADABLE, "0.00", "0.0%", "#,##0", "m/d/yy", "General", "@", ";;;"];
const WIDTH = 4;
const isSheetCell = (value: unknown): value is XLSX.CellObject => typeof value === "object" && value !== null && "t" in value;

const randomSheet = (random: Random): XLSX.WorkSheet => {
  const dense = random() < 0.5;
  const sheet = XLSX.utils.aoa_to_sheet([Array.from({ length: WIDTH }, () => structuredClone(pick(random, VALUES)))], { dense });
  const cells: unknown[] = dense
    ? (sheet["!data"]?.flat() ?? [])
    : Object.entries(sheet).flatMap(([key, value]: [string, unknown]) => (key.startsWith("!") ? [] : [value]));
  cells.filter(isSheetCell).forEach((cell) => {
    if (random() < 0.7) cell.z = pick(random, FORMATS);
  });
  return sheet;
};

describe("generated: dropping formats keeps every cell's text", () => {
  it("draws each cell, dense or sparse, with the text SheetJS gives it, and with no data-z", () => {
    const seed = 1792;
    const random = seededRandom(seed);
    const addresses = Array.from({ length: WIDTH }, (_, col) => `${XLSX.utils.encode_col(col)}1`);
    Array.from({ length: 300 }).forEach((_, trial) => {
      const sheet = randomSheet(random);
      const message = `seed ${seed} trial ${trial}: ${JSON.stringify(sheet)}`;
      const before = structuredClone(sheet);
      const drawn = sheetTableHtml(sheet);
      assert.deepEqual(sheet, before, `worksheet untouched: ${message}`);
      assert.ok(!drawn.includes("data-z"), message);
      assert.deepEqual(
        shownTexts(drawn, addresses),
        shownTexts(XLSX.utils.sheet_to_html(structuredClone(sheet), { id: TABLE_ID, editable: false }), addresses),
        message,
      );
      assert.deepEqual(Object.keys(withoutNumberFormats(sheet)), Object.keys(sheet), message);
    });
  });
});
