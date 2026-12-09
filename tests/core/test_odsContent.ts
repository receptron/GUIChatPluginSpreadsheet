import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsTables } from "../../src/core/odsContent.js";

const STYLES = [
  "<office:automatic-styles>",
  '<style:style style:name="ta1" style:family="table"><style:table-properties table:display="true"/></style:style>',
  '<style:style style:name="taEmpty" style:family="table"/>',
  '<style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style>',
  '<style:style style:name="ce1" style:family="table-cell"><style:table-properties table:display="false"/></style:style>',
  "</office:automatic-styles>",
].join("");

const book = (tables: string): string =>
  `<office:document-content>${STYLES}<office:body><office:spreadsheet>${tables}</office:spreadsheet></office:body></office:document-content>`;

describe("odsTables: each table's name, hidden flag and stored cells", () => {
  it("places cells as SheetJS does: repeated rows and cells, covered cells, empty cells", () => {
    const content = book(
      [
        '<table:table table:name="Data" table:style-name="ta1">',
        '<table:table-column table:number-columns-repeated="3"/>',
        '<table:table-row><table:table-cell table:number-columns-repeated="2"/><table:table-cell table:formula="of:=[.A1]" office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell></table:table-row>',
        '<table:table-row table:number-rows-repeated="3"><table:table-cell/></table:table-row>',
        '<table:table-row><table:covered-table-cell table:number-columns-repeated="2"/><table:table-cell office:value-type="string"><text:p>x </text:p></table:table-cell></table:table-row>',
        "</table:table>",
      ].join(""),
    );
    const [table] = odsTables(content);
    assert.equal(table?.name, "Data");
    assert.equal(table?.hidden, false);
    assert.deepEqual(table?.cells, [
      { row: 0, col: 2, rows: 1, cols: 1, formula: "of:=[.A1]" },
      { row: 4, col: 2, rows: 1, cols: 1, text: "x " },
    ]);
  });

  it("covers a repeated formula or text cell with one block, and reads a text answer from its attribute", () => {
    const content = book(
      [
        '<table:table table:name="S">',
        '<table:table-row table:number-rows-repeated="2"><table:table-cell table:number-columns-repeated="3" office:value-type="string"><text:p>same</text:p></table:table-cell>',
        '<table:table-cell table:formula="of:=&quot;a&quot;&amp;&quot;b&quot;" office:value-type="string" office:string-value=" ab"><text:p>ab</text:p></table:table-cell></table:table-row>',
        "</table:table>",
      ].join(""),
    );
    assert.deepEqual(odsTables(content)[0]?.cells, [
      { row: 0, col: 0, rows: 2, cols: 3, text: "same" },
      { row: 0, col: 3, rows: 2, cols: 1, formula: 'of:="a"&"b"', text: " ab" },
    ]);
  });

  it("reads dates as serials and an array formula's span", () => {
    const content = book(
      [
        '<table:table table:name="S"><table:table-row>',
        '<table:table-cell office:value-type="date" office:date-value="1899-12-31"><text:p>x</text:p></table:table-cell>',
        '<table:table-cell table:formula="of:=[.A1:.A2]*2" table:number-matrix-columns-spanned="1" table:number-matrix-rows-spanned="2" office:value-type="float" office:value="2"/>',
        "</table:table-row></table:table>",
      ].join(""),
    );
    assert.deepEqual(odsTables(content)[0]?.cells, [
      { row: 0, col: 0, rows: 1, cols: 1, serial: 1 },
      { row: 0, col: 1, rows: 1, cols: 1, formula: "of:=[.A1:.A2]*2", matrix: { rows: 2, cols: 1 } },
    ]);
  });

  it("marks a table hidden by its style, decodes names, and leaves out an empty table, comments, CDATA and instructions", () => {
    const content = book(
      [
        '<table:table table:name="A &amp; B" table:style-name="ta2"><table:table-row><table:table-cell/></table:table-row></table:table>',
        '<table:table table:name="Empty"/>',
        '<!-- <table:table table:name="Commented"></table:table> -->',
        '<![CDATA[<table:table table:name="Data"></table:table>]]><?pi <table:table table:name="Instruction"></table:table> ?>',
        '<table:table table:name="C" table:style-name="ce1"></table:table>',
      ].join(""),
    );
    assert.deepEqual(
      odsTables(content).map(({ name, hidden }) => [name, hidden]),
      [
        ["A & B", true],
        ["C", false],
      ],
    );
  });

  it("counts the cells SheetJS makes: each cell holding anything, over the rows and columns it repeats", () => {
    const content = book(
      [
        '<table:table table:name="S">',
        '<table:table-row table:number-rows-repeated="1000"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>',
        '<table:table-row table:number-rows-repeated="3"><table:table-cell table:number-columns-repeated="4" office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell>',
        '<table:table-cell table:formula="of:=1"/><table:table-cell office:value-type="float" office:value="2"/><table:covered-table-cell table:number-columns-repeated="2"><text:p/></table:covered-table-cell></table:table-row>',
        '</table:table><table:table table:name="T"><table:table-row table:number-rows-repeated="2147483647"><table:table-cell table:number-columns-repeated="2147483647"><text:p>x</text:p></table:table-cell></table:table-row></table:table>',
      ].join(""),
    );
    const [first, second] = odsTables(content);
    assert.equal(first?.storedCells, 3 * (4 + 1 + 1 + 2));
    assert.equal(second?.storedCells, 2147483647 * 2147483647);
    const counted = (rows: string, cols: string): number | undefined =>
      odsTables(
        book(
          `<table:table table:name="C"><table:table-row table:number-rows-repeated="${rows}"><table:table-cell table:number-columns-repeated="${cols}"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`,
        ),
      )[0]?.storedCells;
    // Counts as SheetJS reads them: rows by Number (an exponent, past 2^53, Infinity), columns by parseInt.
    assert.equal(counted("1e9", "1"), 1e9);
    assert.equal(counted("9007199254740993", "1"), 9007199254740992);
    assert.equal(counted("Infinity", "1"), Infinity);
    assert.equal(counted("-5", "4"), 0);
    assert.equal(counted("1.00000001", "10"), 20);
    assert.equal(counted("0.5", "3"), 3);
    assert.equal(counted("2", "-3"), 2);
    assert.equal(counted("2", "1e9"), 2);
    assert.equal(counted("x", "3abc"), 3);
    const marked = (rows: string, cols: string): boolean | undefined =>
      odsTables(
        book(
          `<table:table table:name="M"><table:table-row table:number-rows-repeated="${rows}"><table:table-cell table:number-columns-repeated="${cols}"/></table:table-row></table:table>`,
        ),
      )[0]?.malformedRepeats;
    assert.equal(marked("2", "30"), undefined);
    [
      ["0", "1"],
      ["1.5", "1"],
      ["1", "0x5"],
      ["1", ""],
      ["1e1", "1"],
      ["1", "-2"],
    ].forEach(([rows = "", cols = ""]) => assert.equal(marked(rows, cols), true));
    const matrix = book(
      '<table:table table:name="M"><table:table-row><table:table-cell table:formula="of:=[.B1:.B9]" table:number-matrix-columns-spanned="2" table:number-matrix-rows-spanned="1000"/></table:table-row></table:table>',
    );
    assert.equal(odsTables(matrix)[0]?.storedCells, 1 + 2 * 1000);
  });

  it("reads `>` inside an attribute, malformed repeats as SheetJS does (a row's `x` as one, a cell's `-2` moving back), and nothing from text that is not a workbook", () => {
    const content = book(
      '<table:table table:name="S"><table:table-row table:number-rows-repeated="x"><table:table-cell table:number-columns-repeated="-2"/><table:table-cell table:formula="of:=[.A1]>0"/></table:table-row><table:table-row><table:table-cell table:formula="of:=1"/></table:table-row></table:table>',
    );
    assert.deepEqual(
      odsTables(content)[0]?.cells.map(({ row, col, formula }) => [row, col, formula]),
      [
        [0, -2, "of:=[.A1]>0"],
        [1, 0, "of:=1"],
      ],
    );
    assert.deepEqual(odsTables(""), []);
    const REPEATS = 100_000;
    assert.deepEqual(odsTables('<style:style style:family="table">'.repeat(REPEATS) + '<table:table table:name="S"/>'), []);
    const unclosed = book(
      '<table:table table:name="S"><table:table-row><table:table-cell table:formula="of:=1"/></table:table-row></table:table><!-- <table:table table:name="T">',
    );
    assert.deepEqual(
      odsTables(unclosed).map(({ name }) => name),
      ["S", "T"],
    );
    assert.deepEqual(odsTables("not xml at all <table:table-cell"), []);
  });
});
