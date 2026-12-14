import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { sheetTableHtml, withoutNumberFormats } from "../../src/vue/sheetTable.js";
import { CELL_OPENING, tagAttributes } from "../../src/vue/cellTags.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withoutColumns } from "../../src/vue/sheetLayoutView.js";
import { shownWorksheet } from "../../src/vue/shownSheet.js";
import { pick, seededRandom } from "../core/seededRandom.js";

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
    assert.ok(XLSX.utils.sheet_to_html(sheet).includes('data-z="">"0"'), "SheetJS writes the format unescaped");
    const html = sheetTableHtml(sheet);
    assert.ok(!html.includes("data-z"), html);
    const ids = UNREADABLE.map((_, col) => `${TABLE_ID}-${XLSX.utils.encode_col(col)}1`);
    assert.deepEqual(cellIds(html), [...ids, `${TABLE_ID}-E1`]);
    assert.deepEqual(headingLetters(withHeadings(html)), ["A", "B", "C", "D", "E"]);
    assert.deepEqual(cellIds(withoutColumns(withHeadings(html), (col) => col === 0)), [...ids.slice(1), `${TABLE_ID}-E1`]);
    assert.ok(html.includes(`id="${TABLE_ID}-A1">&gt;12</td>`) && html.includes(`id="${TABLE_ID}-B1" xml:space="preserve"> Total=13.00</td>`), html);
  });

  it("draws the card's own worksheet as SheetJS does", () => {
    const sheet = shownWorksheet([
      ["a", 1.5, "one\ntwo"],
      [null, true, 7],
    ]);
    assert.equal(sheetTableHtml(sheet), XLSX.utils.sheet_to_html(sheet, { id: TABLE_ID, editable: false }));
  });
});

describe("generated: dropping formats keeps every cell's text", () => {
  it("gives each cell the text its format gave it, and keeps the sheet's other keys", () => {
    const seed = 1792;
    const random = seededRandom(seed);
    const formats = [...UNREADABLE, "0.00", "0.0%", "#,##0", "m/d/yy", "General", "@"];
    const values = [12, -3.25, 0, 0.5, 43832, 1e7, "text", true, null];
    Array.from({ length: 300 }).forEach((_, trial) => {
      const sheet = XLSX.utils.aoa_to_sheet([Array.from({ length: 4 }, () => pick(random, values))]);
      Object.keys(sheet)
        .filter((key) => !key.startsWith("!") && random() < 0.7)
        .forEach((key) => {
          const cell = sheet[key];
          if (cell !== undefined) cell.z = pick(random, formats);
        });
      const shown = Object.keys(sheet).map((key) => (key.startsWith("!") ? sheet[key] : XLSX.utils.format_cell(sheet[key])));
      const dropped = withoutNumberFormats(sheet);
      const message = `seed ${seed} trial ${trial}`;
      assert.deepEqual(Object.keys(dropped), Object.keys(sheet), message);
      assert.deepEqual(
        Object.keys(dropped).map((key) => (key.startsWith("!") ? dropped[key] : XLSX.utils.format_cell(dropped[key]))),
        shown,
        message,
      );
      assert.ok(!sheetTableHtml(sheet).includes("data-z"), message);
    });
  });
});
