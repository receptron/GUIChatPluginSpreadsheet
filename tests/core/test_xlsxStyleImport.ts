// The cell formats of styles.xml as styles here, their placing on opened sheets, and the reply's sentences.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cellFormats } from "../../src/core/xlsxStyleImport.js";
import { withImportedStyles } from "../../src/core/xlsxCellStyleImport.js";
import { xlsxStyleNote } from "../../src/core/xlsxStyleNote.js";
import { MAX_XLSX_CELLS } from "../../src/core/xlsxWorkbook.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const PLAIN_FONT = '<font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>';
const PLAIN_FILLS = '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>';
const PLAIN_BORDER = "<border><left/><right/><top/><bottom/><diagonal/></border>";

function styles(parts: { fonts?: string; fills?: string; borders?: string; xfs: string }): string {
  return [
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`,
    `<fonts>${PLAIN_FONT}${parts.fonts ?? ""}</fonts>`,
    `<fills>${PLAIN_FILLS}${parts.fills ?? ""}</fills>`,
    `<borders>${PLAIN_BORDER}${parts.borders ?? ""}</borders>`,
    `<cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>${parts.xfs}</cellXfs></styleSheet>`,
  ].join("");
}

describe("cellFormats", () => {
  it("reads bold, italic, RGB colours, solid fills, borders, alignment and wrapping", () => {
    const xml = styles({
      fonts: '<font><b/><i val="1"/><sz val="11"/><color rgb="FFFF0000"/><name val="Calibri"/></font><font><b val="0"/></font>',
      fills: '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>',
      borders: '<border><left style="thin"/><right style="double"/><top/><bottom style="thick"><color auto="1"/></bottom><diagonal/></border>',
      xfs: [
        '<xf fontId="1" fillId="2" borderId="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
        '<xf fontId="2" fillId="0" borderId="0"><alignment vertical="bottom"/></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml), [
      { style: null, lost: [] },
      {
        style: {
          bold: true,
          italic: true,
          color: "#ff0000",
          fill: "#fff2cc",
          border: { left: "thin", right: "double", bottom: "thick" },
          align: "center",
          valign: "middle",
          wrap: true,
        },
        lost: [],
      },
      { style: { valign: "bottom" }, lost: [] },
    ]);
  });

  it("names what a style here cannot hold, and keeps the rest of the format", () => {
    const xml = styles({
      fonts: '<font><b/><sz val="14"/><name val="Arial"/></font><font><color theme="4"/></font><font><color indexed="10"/></font>',
      fills:
        '<fill><patternFill patternType="darkGrid"><fgColor rgb="FF00FF00"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor theme="5"/></patternFill></fill>',
      borders: '<border><left style="dashed"/><right/><top style="thin"/><bottom/><diagonal style="thin"/></border>',
      xfs: [
        '<xf fontId="1"/>',
        '<xf fontId="2" fillId="2"/>',
        '<xf fontId="3" fillId="3" borderId="1"/>',
        '<xf><alignment horizontal="justify" indent="2"/></xf>',
        '<xf><alignment horizontal="left" textRotation="45"/></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { bold: true }, lost: ["font"] },
      { style: null, lost: ["colour"] },
      { style: { border: { top: "thin" } }, lost: ["colour", "border"] },
      { style: null, lost: ["alignment"] },
      { style: { align: "left" }, lost: ["alignment"] },
    ]);
  });

  it("reads nothing from empty, malformed or unrelated markup, and a format naming entries that are not there", () => {
    assert.deepEqual(cellFormats(""), []);
    assert.deepEqual(cellFormats("<styleSheet><cellXfs><xf"), []);
    assert.deepEqual(cellFormats("<<<>>> not xml"), []);
    assert.deepEqual(cellFormats(styles({ xfs: '<xf fontId="9" fillId="9" borderId="-1"/><xf fontId="x"/>' })).slice(1), [
      { style: null, lost: [] },
      { style: null, lost: [] },
    ]);
  });
});

const WORKBOOK = '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS =
  '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
const BOLD_STYLES = styles({ fonts: "<font><b/></font>", xfs: '<xf fontId="1"/>' });

function opened(sheetXml: string, data: SpreadsheetSheet["data"], cut = false) {
  const parts: Record<string, string> = {
    "xl/workbook.xml": WORKBOOK,
    "xl/_rels/workbook.xml.rels": RELS,
    "xl/styles.xml": BOLD_STYLES,
    "xl/worksheets/sheet1.xml": sheetXml,
  };
  return withImportedStyles([{ name: "S", data }], (part) => parts[part] ?? "", new Set(cut ? ["S"] : []));
}

const sheetXml = (rows: string, extra = ""): string => `<worksheet>${extra}<sheetData>${rows}</sheetData></worksheet>`;

describe("withImportedStyles", () => {
  it("puts a format's style on each cell written with it, blank cells added to the grid", () => {
    const { sheets, report } = opened(sheetXml('<row r="1"><c r="A1" s="1"><v>1</v></c><c r="C1" s="1"/></row><row r="3"><c r="B3" s="1"/></row>'), [
      [{ v: 1 }],
    ]);
    assert.deepEqual(sheets[0]?.data, [[{ v: 1, s: { bold: true } }, null, { v: null, s: { bold: true } }], [], [null, { v: null, s: { bold: true } }]]);
    assert.deepEqual(report, { lost: [], blanksLeftOut: [] });
  });

  it("wraps a bare value, and leaves a cell written with the plain format or none alone", () => {
    const { sheets } = opened(sheetXml('<row r="1"><c r="A1" s="1"/><c r="B1" s="0"/><c r="C1"/><c r="D1" s="7"/></row>'), [["x", "y", "z", "w"]]);
    assert.deepEqual(sheets[0]?.data, [[{ v: "x", s: { bold: true } }, "y", "z", "w"]]);
  });

  it("leaves out styled blanks past the cells a sheet loads, and past the rows a cut sheet kept", () => {
    const far = `<row r="${MAX_XLSX_CELLS}"><c r="B${MAX_XLSX_CELLS}" s="1"/></row>`;
    const wide = opened(sheetXml(`<row r="1"><c r="A1" s="1"/></row>${far}`), [["a"]]);
    assert.deepEqual(wide.sheets[0]?.data, [[{ v: "a", s: { bold: true } }]]);
    assert.deepEqual(wide.report.blanksLeftOut, ["S"]);
    const cut = opened(sheetXml('<row r="1"><c r="A1" s="1"/><c r="B1" s="1"/></row><row r="5"><c r="A5" s="1"/></row>'), [["a"]], true);
    assert.deepEqual(cut.sheets[0]?.data, [[{ v: "a", s: { bold: true } }]]);
    assert.deepEqual(cut.report.blanksLeftOut, ["S"]);
  });

  it("names a row's or column's own style", () => {
    const row = opened(sheetXml('<row r="2" customFormat="1" s="1"/>'), [["a"]]);
    assert.deepEqual(row.report.lost, [{ sheet: "S", parts: ["row or column"] }]);
    const col = opened(sheetXml("", '<cols><col min="1" max="3" style="1"/></cols>'), [["a"]]);
    assert.deepEqual(col.report.lost, [{ sheet: "S", parts: ["row or column"] }]);
    assert.deepEqual(opened(sheetXml("", '<cols><col min="1" max="3" style="0" width="9"/></cols>'), [["a"]]).report.lost, []);
  });

  it("leaves a sheet with no worksheet part, or unreadable markup, as it was", () => {
    const sheet: SpreadsheetSheet = { name: "Other", data: [["a"]] };
    assert.deepEqual(withImportedStyles([sheet], () => "", new Set()).sheets, [sheet]);
    assert.deepEqual(opened("<worksheet><sheetData><row", [["a"]]).sheets[0]?.data, [["a"]]);
  });
});

describe("xlsxStyleNote", () => {
  it("says nothing when every style was kept", () => {
    assert.equal(xlsxStyleNote({ lost: [], blanksLeftOut: [] }), "");
  });

  it("names each kind of loss with its sheets, and the sheets whose blanks were left out", () => {
    const note = xlsxStyleNote({
      lost: [
        { sheet: "A", parts: ["colour", "font"] },
        { sheet: "B", parts: ["colour"] },
      ],
      blanksLeftOut: ["C"],
    });
    assert.equal(
      note,
      ' Not kept from the cell styles: font faces and sizes ("A"); theme and indexed colours and patterned fills ("A", "B"). Styled blank cells past the cells loaded were left out: "C".',
    );
  });
});
