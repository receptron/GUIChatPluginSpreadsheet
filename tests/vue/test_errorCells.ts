import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { SpreadsheetEngine, normalizeData, type SheetData } from "../../src/engine/index.js";
import "../../src/engine/functions/index.js";
import en from "../../src/lang/en.js";
import ja from "../../src/lang/ja.js";
import { errorMarks, withErrorMarks, ERROR_CELL_CLASS, type ErrorSheet } from "../../src/vue/errorCells.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { SPREADSHEET_ERRORS } from "../../src/engine/spreadsheet-errors.js";

type Stored = string | number | null | { v: string | number };

/** The sheet calculated as the View calculates it, with its error positions. */
function calculated(rows: Stored[][], name = "S", others: SheetData[] = []) {
  const sheet: SheetData = { name, data: normalizeData(rows) };
  const workbook = [sheet, ...others];
  const result = new SpreadsheetEngine().calculate(sheet, workbook);
  const errorSheet: ErrorSheet = { name, data: rows, workbookSheets: workbook.map((each) => each.name) };
  return { result, errorSheet };
}

describe("errorMarks", () => {
  it("names the cell an error comes from through a defined name, given the sheet's names written in", () => {
    const sheet: SheetData = { name: "S", data: normalizeData([["=NA()", "=Bad"]]), names: [{ name: "Bad", refersTo: "=A1" }] };
    const result = new SpreadsheetEngine().calculate(sheet, [sheet]);
    const errorSheet: ErrorSheet = { name: "S", data: sheet.data, workbookSheets: ["S"], namesWritten: (formula) => formula.replace("Bad", "(S!A1)") };
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, en);
    assert.equal(marks[1]?.title, `#N/A: ${en.errorMeanings["#N/A"]}\n=Bad\n${en.errorFrom("A1")}`);
  });

  it("gives each calculated error its meaning and formula, and names the cell it comes from", () => {
    const { result, errorSheet } = calculated([[0, "=1/A1", "=B1*2", { v: "=C1+1" }]]);
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, en);
    assert.deepEqual(
      marks.map((mark) => mark.coord),
      [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
        { row: 0, col: 3 },
      ],
    );
    assert.equal(marks[0]?.title, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=1/A1`);
    assert.equal(marks[1]?.title, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=B1*2\n${en.errorFrom("B1")}`);
    // The walk goes to where the error starts, past C1.
    assert.equal(marks[2]?.title, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=C1+1\n${en.errorFrom("B1")}`);
  });

  it("marks no text that merely spells an error", () => {
    const { result, errorSheet } = calculated([["#N/A", '="#DIV/0!"', "=NA()"]]);
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, en);
    assert.deepEqual(
      marks.map((mark) => mark.coord),
      [{ row: 0, col: 2 }],
    );
  });

  it("gives a spilled error cell its meaning alone", () => {
    const { result, errorSheet } = calculated([["=SEQUENCE(2)/0"]]);
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, en);
    assert.equal(marks.length, 2);
    assert.equal(marks[1]?.title, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}`);
  });

  it("names a cell on another sheet with its sheet when the error comes from there", () => {
    const data: SheetData = { name: "Data", data: normalizeData([["=1/0"]]) };
    const { result, errorSheet } = calculated([["=Data!A1"]], "S", [data]);
    // The walk only knows this sheet's error cells, so it stops at the reference: no wrong origin.
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, en);
    assert.equal(marks[0]?.title, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=Data!A1`);
  });

  it("reads the cells as the engine does, so a sheet stored as one flat row keeps its formulas and origins", () => {
    const flat: Stored[] = [{ v: "=1/0" }, { v: "=A1" }];
    const sheet: SheetData = { name: "S", data: normalizeData(flat) };
    const result = new SpreadsheetEngine().calculate(sheet, [sheet]);
    const marks = errorMarks(result.errorPositions ?? [], { name: "S", data: flat, workbookSheets: ["S"] }, en);
    assert.deepEqual(
      marks.map((mark) => mark.title),
      [`#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=1/0`, `#DIV/0!: ${en.errorMeanings["#DIV/0!"]}\n=A1\n${en.errorFrom("A1")}`],
    );
  });

  it("writes in the View's language", () => {
    const { result, errorSheet } = calculated([[0, "=1/A1", "=B1"]]);
    const marks = errorMarks(result.errorPositions ?? [], errorSheet, ja);
    assert.equal(marks[1]?.title, `#DIV/0!: ${ja.errorMeanings["#DIV/0!"]}\n=B1\n${ja.errorFrom("B1")}`);
  });

  it("answers nothing for a sheet with no errors, and copes with positions past the stored data", () => {
    assert.deepEqual(errorMarks([], { name: "S", data: [], workbookSheets: ["S"] }, en), []);
    const marks = errorMarks([{ row: 5, col: 5, code: "#N/A" }], { name: "S", data: [[1]], workbookSheets: ["S"] }, en);
    assert.deepEqual(marks, [{ coord: { row: 5, col: 5 }, title: `#N/A: ${en.errorMeanings["#N/A"]}` }]);
  });
});

describe("errorMeanings", () => {
  it("has a meaning for every error code in every language", async () => {
    const languages = await Promise.all(
      ["de", "en", "es", "fr", "ja", "ko", "ptBR", "zh"].map(async (code) => (await import(`../../src/lang/${code}.js`)).default),
    );
    languages.forEach((messages) =>
      SPREADSHEET_ERRORS.forEach((code) => {
        assert.equal(typeof messages.errorMeanings[code], "string");
        assert.ok(messages.errorMeanings[code].length > 0);
        assert.ok(messages.errorFrom("B4").includes("B4"));
      }),
    );
  });
});

describe("withErrorMarks", () => {
  const table = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet([["a", "#N/A", "b"]]), { id: TABLE_ID, editable: false }));

  it("puts the class and the escaped tooltip on the marked cell only", () => {
    const html = withErrorMarks(table, [{ coord: { row: 0, col: 1 }, title: '#N/A: x <y> & "z"\n=A1' }]);
    assert.ok(html.includes(`id="spreadsheet-table-B1" class="${ERROR_CELL_CLASS}" title="#N/A: x &lt;y&gt; &amp; &quot;z&quot;\n=A1"`));
    assert.equal(html.split(ERROR_CELL_CLASS).length, 2);
  });

  it("leaves the headings and other cells alone, and ignores a mark for a cell the table lacks", () => {
    assert.equal(withErrorMarks(table, []), table);
    assert.equal(withErrorMarks(table, [{ coord: { row: 9, col: 9 }, title: "x" }]), table);
    const html = withErrorMarks(table, [{ coord: { row: 0, col: 0 }, title: "x" }]);
    assert.ok(html.includes('id="spreadsheet-table-col-A">A</th>'));
    assert.ok(!html.includes('id="spreadsheet-table-A10"'));
  });
});
