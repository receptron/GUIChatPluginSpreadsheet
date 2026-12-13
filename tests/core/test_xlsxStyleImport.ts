// The cell formats of styles.xml as styles here, their placing on opened sheets, and the reply's sentences.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cellFormats, changesDefaultFont, MAX_STYLE_ENTRIES } from "../../src/core/xlsxStyleImport.js";
import { withImportedStyles } from "../../src/core/xlsxCellStyleImport.js";
import { xlsxStyleNote } from "../../src/core/xlsxStyleNote.js";
import { MAX_IMPORTED_CELLS, MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const PLAIN_FONT = '<font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>';
const PLAIN_FILLS = '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>';
const PLAIN_BORDER = "<border><left/><right/><top/><bottom/><diagonal/></border>";

function styles(parts: { fonts?: string; fills?: string; borders?: string; parents?: string; xfs: string }): string {
  return [
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`,
    `<fonts>${PLAIN_FONT}${parts.fonts ?? ""}</fonts>`,
    `<fills>${PLAIN_FILLS}${parts.fills ?? ""}</fills>`,
    `<borders>${PLAIN_BORDER}${parts.borders ?? ""}</borders>`,
    parts.parents === undefined ? "" : `<cellStyleXfs>${parts.parents}</cellStyleXfs>`,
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
      fonts: '<font><b/><sz val="14"/><name val="Bad;Name"/></font><font><color theme="4"/></font><font><color indexed="10"/></font>',
      fills:
        '<fill><patternFill patternType="darkGrid"><fgColor rgb="FF00FF00"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor theme="5"/></patternFill></fill>',
      borders: '<border><left style="dashed"/><right/><top style="thin"/><bottom/><diagonal style="thin"/></border>',
      xfs: [
        '<xf fontId="1"/>',
        '<xf fontId="2" fillId="2"/>',
        '<xf fontId="3" fillId="3" borderId="1"/>',
        '<xf><alignment horizontal="fill" indent="2"/></xf>',
        '<xf><alignment horizontal="left" textRotation="200"/></xf>',
        '<xf><alignment horizontal="right" indent="300" textRotation="90"/></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { bold: true, size: 14 }, lost: ["font"] },
      { style: null, lost: ["colour"] },
      { style: { border: { top: "thin" } }, lost: ["colour", "border"] },
      { style: { indent: 2 }, lost: ["alignment"] },
      { style: { align: "left" }, lost: ["alignment"] },
      { style: { align: "right", rotate: 90 }, lost: ["alignment"] },
    ]);
  });

  it("keeps a font's face and size where they differ from the default font's, and its underline and strike-through", () => {
    const xml = styles({
      fonts: [
        '<font><sz val="14"/><name val="Arial"/></font>',
        '<font><sz val="11"/><name val="CALIBRI"/></font>',
        '<font><sz val="10.5"/></font>',
        '<font><name val="MS Pゴシック"/><u val="double"/><strike/></font>',
        '<font><sz val="500"/></font>',
        '<font><u val="singleAccounting"/></font>',
      ].join(""),
      xfs: [1, 2, 3, 4, 5, 6].map((id) => `<xf fontId="${id}"/>`).join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { font: "Arial", size: 14 }, lost: [] },
      { style: null, lost: [] },
      { style: { size: 10.5 }, lost: [] },
      { style: { underline: "double", strike: true, font: "MS Pゴシック" }, lost: [] },
      { style: null, lost: ["font"] },
      { style: null, lost: ["font"] },
    ]);
  });

  it("keeps an alignment's justify, indent and rotation, none for 0", () => {
    const xml = styles({
      xfs: [
        '<xf><alignment horizontal="justify" indent="2"/></xf>',
        '<xf><alignment horizontal="left" textRotation="45"/></xf>',
        '<xf><alignment textRotation="255" indent="0"/></xf>',
        '<xf><alignment textRotation="0" indent="250"/></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { align: "justify", indent: 2 }, lost: [] },
      { style: { align: "left", rotate: 45 }, lost: [] },
      { style: { rotate: 255 }, lost: [] },
      { style: { indent: 250 }, lost: [] },
    ]);
  });

  it("names a font drawn in the theme's heading font as a font part not kept, and the body or no theme font as kept", () => {
    const xml = styles({
      fonts: ['<font><b/><scheme val="major"/></font>', '<font><b/><scheme val="minor"/></font>', '<font><b/><scheme val="none"/></font>'].join(""),
      xfs: '<xf fontId="1"/><xf fontId="2"/><xf fontId="3"/>',
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { bold: true }, lost: ["font"] },
      { style: { bold: true }, lost: [] },
      { style: { bold: true }, lost: [] },
    ]);
  });

  it("names every font, fill, border or alignment part it does not draw, and keeps parts turned off", () => {
    const xml = styles({
      fonts: [
        "<font><u/></font>",
        '<font><strike val="1"/><b/></font>',
        '<font><vertAlign val="superscript"/></font>',
        '<font><u val="none"/><strike val="0"/><vertAlign val="baseline"/><family val="2"/><scheme val="minor"/><i/></font>',
      ].join(""),
      fills:
        '<fill><gradientFill degree="90"><stop position="0"><color rgb="FFFF0000"/></stop></gradientFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00FF00" tint="0.5"/></patternFill></fill>',
      borders: [
        '<border><start style="thin"/></border>',
        '<border><vertical style="thin"/><left style="thin"/></border>',
        '<border><left style="thin"><color rgb="FFFF0000"/></left></border>',
        '<border><left style="thin"><color indexed="64"/></left><top style="thin"><color rgb="FF000000"/></top><right><color rgb="FFFF0000"/></right></border>',
      ].join(""),
      xfs: [
        '<xf fontId="1"/>',
        '<xf fontId="2"/>',
        '<xf fontId="3"/>',
        '<xf fontId="4"/>',
        '<xf fillId="2"/>',
        '<xf fillId="3"/>',
        '<xf borderId="1"/>',
        '<xf borderId="2"/>',
        '<xf borderId="3"/>',
        '<xf borderId="4"/>',
        '<xf><alignment readingOrder="2"/></xf>',
        '<xf><alignment relativeIndent="1" justifyLastLine="1"/></xf>',
        '<xf><alignment horizontal="right" readingOrder="0" indent="0" shrinkToFit="false"/></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { underline: "single" }, lost: [] },
      { style: { bold: true, strike: true }, lost: [] },
      { style: null, lost: ["font"] },
      { style: { italic: true }, lost: [] },
      { style: null, lost: ["colour"] },
      { style: null, lost: ["colour"] },
      { style: null, lost: ["border"] },
      { style: { border: { left: "thin" } }, lost: ["border"] },
      { style: { border: { left: "thin" } }, lost: ["border"] },
      { style: { border: { left: "thin", top: "thin" } }, lost: [] },
      { style: null, lost: ["alignment"] },
      { style: null, lost: ["alignment"] },
      { style: { align: "right" }, lost: [] },
    ]);
  });

  it("names a part turned off that differs from its cell style's, and reads one turned on or matching it", () => {
    const xml = styles({
      fonts: "<font><b/></font>",
      fills: '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill>',
      borders: '<border><left style="thin"/></border>',
      parents: '<xf fontId="0" fillId="0" borderId="0"/><xf fontId="1" fillId="0" borderId="0"><alignment horizontal="left"/></xf>',
      xfs: [
        '<xf fontId="1" fillId="2" borderId="1" applyFont="0" applyFill="false" applyBorder="0"><alignment horizontal="center"/></xf>',
        '<xf fontId="1" xfId="1" applyFont="0" applyAlignment="0"><alignment horizontal="left"/></xf>',
        '<xf fontId="1" fillId="2" applyFont="1" applyFill="true"/>',
        '<xf xfId="1" applyAlignment="0"><alignment horizontal="right"/></xf>',
        '<xf fontId="1" xfId="9" applyFont="0"/>',
        '<xf fontId="01" xfId="1" applyFont="0" applyAlignment="0"><alignment  horizontal="left" /></xf>',
      ].join(""),
    });
    assert.deepEqual(cellFormats(xml).slice(1), [
      { style: { align: "center" }, lost: ["font", "colour", "border"] },
      { style: { bold: true, align: "left" }, lost: [] },
      { style: { bold: true, fill: "#ffff00" }, lost: [] },
      { style: null, lost: ["alignment"] },
      { style: null, lost: ["font"] },
      { style: { bold: true, align: "left" }, lost: [] },
    ]);
    const parents = '<xf/><xf fontId="1"><alignment horizontal="left" vertical="top"/></xf>';
    const reordered = styles({
      fonts: "<font><b/></font>",
      parents,
      xfs: '<xf fontId="1" xfId="1" applyAlignment="0"><alignment vertical="top" horizontal="left"/></xf>',
    });
    assert.deepEqual(cellFormats(reordered).slice(1), [{ style: { bold: true, align: "left", valign: "top" }, lost: [] }]);
  });

  it("reads nothing from empty, malformed or unrelated markup, and names a format's entries that are not there", () => {
    assert.deepEqual(cellFormats(""), []);
    assert.deepEqual(cellFormats("<styleSheet><cellXfs><xf"), []);
    assert.deepEqual(cellFormats("<<<>>> not xml"), []);
    assert.deepEqual(cellFormats(styles({ xfs: '<xf fontId="9" fillId="9" borderId="-1"/><xf fontId="x"/>' })).slice(1), [
      { style: null, lost: ["font", "colour"] },
      { style: null, lost: [] },
    ]);
  });
});

const WORKBOOK = '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS =
  '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
const BOLD_STYLES = styles({ fonts: "<font><b/></font>", xfs: '<xf fontId="1"/>' });

function opened(sheetXml: string, data: SpreadsheetSheet["data"], cut = false, stylesXml = BOLD_STYLES) {
  const parts: Record<string, string> = {
    "xl/workbook.xml": WORKBOOK,
    "xl/_rels/workbook.xml.rels": RELS,
    "xl/styles.xml": stylesXml,
    "xl/worksheets/sheet1.xml": sheetXml,
  };
  return withImportedStyles([{ name: "S", data }], (part) => parts[part] ?? "", new Set(cut ? ["S"] : []));
}

const sheetXml = (rows: string, extra = ""): string => `<worksheet>${extra}<sheetData>${rows}</sheetData></worksheet>`;

const withFont = (font: string): string => `<styleSheet><fonts>${font}</fonts></styleSheet>`;

describe("changesDefaultFont", () => {
  it("is false for the Download's own default font, or none", () => {
    assert.equal(
      changesDefaultFont(withFont('<font><sz val="12"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>')),
      false,
    );
    assert.equal(changesDefaultFont(withFont("<font/>")), false);
    assert.equal(changesDefaultFont(withFont('<font><sz val="12"/><color theme="1"/><name val="Calibri"/><scheme val="none"/></font>')), false);
    assert.equal(changesDefaultFont(""), false);
  });

  it("is true for another face, size, colour, weight or drawn part", () => {
    const fonts = [
      '<font><sz val="11"/><name val="Calibri"/></font>',
      '<font><name val="Arial"/></font>',
      '<font><color theme="4"/></font>',
      '<font><color rgb="FFFF0000"/></font>',
      "<font><b/></font>",
      "<font><u/></font>",
      '<font><sz val="12"/><color theme="1"/><name val="Calibri"/><scheme val="major"/></font>',
    ];
    fonts.forEach((font) => assert.equal(changesDefaultFont(withFont(font)), true, font));
  });
});

describe("withImportedStyles", () => {
  it("puts a format's style on each cell written with it, blank cells added to the grid", () => {
    const { sheets, report } = opened(sheetXml('<row r="1"><c r="A1" s="1"><v>1</v></c><c r="C1" s="1"/></row><row r="3"><c r="B3" s="1"/></row>'), [
      [{ v: 1 }],
    ]);
    assert.deepEqual(sheets[0]?.data, [[{ v: 1, s: { bold: true } }, null, { v: null, s: { bold: true } }], [], [null, { v: null, s: { bold: true } }]]);
    assert.deepEqual(report, { lost: [], blanksLeftOut: [], defaultFont: true });
  });

  it("wraps a bare value, and leaves a cell written with the plain format or none alone", () => {
    const { sheets } = opened(sheetXml('<row r="1"><c r="A1" s="1"/><c r="B1" s="0"/><c r="C1"/><c r="D1" s="7"/></row>'), [["x", "y", "z", "w"]]);
    assert.deepEqual(sheets[0]?.data, [[{ v: "x", s: { bold: true } }, "y", "z", "w"]]);
  });

  it("reads a cell written without a format as one written with format 0, as OOXML defines it", () => {
    const boldDefault = `<styleSheet><fonts>${PLAIN_FONT}<font><b/></font></fonts><fills>${PLAIN_FILLS}</fills><borders>${PLAIN_BORDER}</borders><cellXfs><xf fontId="1"/></cellXfs></styleSheet>`;
    const { sheets } = opened(sheetXml('<row r="1"><c r="A1"><v>1</v></c><c r="B1" s="0"/></row>'), [["x", "y"]], false, boldDefault);
    assert.deepEqual(sheets[0]?.data, [
      [
        { v: "x", s: { bold: true } },
        { v: "y", s: { bold: true } },
      ],
    ]);
  });

  it("leaves out styled blanks past the cells a sheet loads, and past the rows a cut sheet kept", () => {
    const far = `<row r="${MAX_IMPORTED_CELLS}"><c r="B${MAX_IMPORTED_CELLS}" s="1"/></row>`;
    const wide = opened(sheetXml(`<row r="1"><c r="A1" s="1"/></row>${far}`), [["a"]]);
    assert.deepEqual(wide.sheets[0]?.data, [[{ v: "a", s: { bold: true } }]]);
    assert.deepEqual(wide.report.blanksLeftOut, ["S"]);
    const long = opened(sheetXml(`<row r="1"><c r="A1" s="1"/></row><row r="${MAX_IMPORTED_ROWS + 1}"><c r="A${MAX_IMPORTED_ROWS + 1}" s="1"/></row>`), [
      ["a"],
    ]);
    assert.deepEqual(long.sheets[0]?.data, [[{ v: "a", s: { bold: true } }]]);
    assert.deepEqual(long.report.blanksLeftOut, ["S"]);
    const last = opened(sheetXml(`<row r="${MAX_IMPORTED_ROWS}"><c r="A${MAX_IMPORTED_ROWS}" s="1"/></row>`), [["a"]]);
    assert.equal(last.sheets[0]?.data.length, MAX_IMPORTED_ROWS);
    assert.deepEqual(last.report.blanksLeftOut, []);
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

  it("names a format's font, fill or border that the styles part does not list, and leaves the listed ones alone", () => {
    const formats = cellFormats(
      styles({
        fonts: "<font><b/></font>",
        xfs: '<xf fontId="999" fillId="999" borderId="999"/><xf fontId="1" fillId="1" borderId="0"/><xf fontId="2"/><xf fillId="2"/><xf borderId="1"/><xf fontId="x"/>',
      }),
    );
    assert.deepEqual(
      formats.slice(1).map(({ lost }) => lost),
      [["font", "colour", "border"], [], ["font"], ["colour"], ["border"], []],
    );
  });

  it("names a cell whose format the styles part does not list, and leaves one it lists or none alone", () => {
    const listed = opened(sheetXml('<row r="1"><c r="A1" s="1"/><c r="B1" s="0"/><c r="C1" s="x"/></row>'), [["a", "b", "c"]]);
    assert.deepEqual(listed.report.lost, []);
    const unlisted = opened(sheetXml('<row r="1"><c r="A1" s="1"/><c r="B1" s="7"/></row>'), [["a", "b"]]);
    assert.deepEqual(unlisted.sheets[0]?.data, [[{ v: "a", s: { bold: true } }, "b"]]);
    assert.deepEqual(unlisted.report.lost, [{ sheet: "S", parts: ["unread format"] }]);
  });

  it("names a cell whose format lies past the cell formats read", () => {
    const many = styles({ fonts: "<font><b/></font>", xfs: '<xf fontId="1"/>'.repeat(MAX_STYLE_ENTRIES) });
    assert.equal(cellFormats(many).length, MAX_STYLE_ENTRIES);
    const last = opened(sheetXml(`<row r="1"><c r="A1" s="${MAX_STYLE_ENTRIES - 1}"/></row>`), [["a"]], false, many);
    assert.deepEqual(last.report.lost, []);
    const past = opened(sheetXml(`<row r="1"><c r="A1" s="${MAX_STYLE_ENTRIES}"/></row>`), [["a"]], false, many);
    assert.deepEqual(past.report.lost, [{ sheet: "S", parts: ["unread format"] }]);
    assert.match(xlsxStyleNote(past.report), new RegExp(`cell formats past the first ${MAX_STYLE_ENTRIES} .*\\("S"\\)`));
  });

  it("names rich text a loaded cell could not keep, as a hyperlink's formula, and not a cell past those loaded", () => {
    const linked =
      '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><r><rPr><b/></rPr><t>Li</t></r><r><t>nk</t></r></is></c><c r="B1" t="inlineStr"><is><r><rPr><b/></rPr><t>x</t></r></is></c></row></sheetData></worksheet>';
    const report = opened(linked, [[{ v: '=HYPERLINK("https://example.com","Link")' }, { v: "x" }]]).report;
    assert.deepEqual(report.lost, [{ sheet: "S", parts: ["rich text"] }]);
    assert.match(
      xlsxStyleNote(report),
      /rich text in a cell whose text is read otherwise, such as a hyperlink's, or past the first \d+ runs of the workbook; those cells keep their plain text \("S"\)/,
    );
    assert.deepEqual(opened(linked, [[{ v: "Link" }]]).report.lost, []);
    assert.deepEqual(opened(linked, [[{ v: "Link" }, { v: "y" }]]).report.lost, [{ sheet: "S", parts: ["rich text"] }]);
  });

  it("leaves a sheet with no worksheet part, or unreadable markup, as it was", () => {
    const sheet: SpreadsheetSheet = { name: "Other", data: [["a"]] };
    assert.deepEqual(withImportedStyles([sheet], () => "", new Set()).sheets, [sheet]);
    assert.deepEqual(opened("<worksheet><sheetData><row", [["a"]]).sheets[0]?.data, [["a"]]);
  });
});

describe("xlsxStyleNote", () => {
  it("says nothing when every style was kept", () => {
    assert.equal(xlsxStyleNote({ lost: [], blanksLeftOut: [], defaultFont: false }), "");
  });

  it("names each kind of loss with its sheets, and the sheets whose blanks were left out", () => {
    const note = xlsxStyleNote({
      lost: [
        { sheet: "A", parts: ["colour", "font"] },
        { sheet: "B", parts: ["colour"] },
      ],
      blanksLeftOut: ["C"],
      defaultFont: true,
    });
    assert.equal(
      note,
      ' Not kept from the cell styles: heading (theme) fonts, a face or size a style cannot hold, and font parts such as accounting underlines, superscript and outline ("A"); theme, indexed and tinted colours, and patterned and gradient fills ("A", "B"). The workbook\'s default font (its face, size, colour, weight or parts such as underline) is not kept: its cells take the font the Download writes. Styled blank cells past the cells loaded were left out: "C".',
    );
  });
});
