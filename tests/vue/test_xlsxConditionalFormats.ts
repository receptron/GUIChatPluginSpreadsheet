import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readConditionalFormats } from "../../src/core/conditionalFormat.js";
import { dxfXml, withConditionalFormatsXml } from "../../src/vue/xlsxConditionalFormats.js";

const STYLES = '<styleSheet><cellXfs count="1"><xf numFmtId="0"/></cellXfs><dxfs count="0"/><tableStyles count="0"/></styleSheet>';
const SHEET = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData><ignoredErrors><ignoredError sqref="A1"/></ignoredErrors></worksheet>';

const formatsOf = (raw: unknown[]) => readConditionalFormats(raw, 10).formats;
const written = (raw: unknown[]) => withConditionalFormatsXml(STYLES, [SHEET], [formatsOf(raw)]);

describe("withConditionalFormatsXml", () => {
  it("writes each rule type as Excel's cfRule, in priority order, before the parts CT_Worksheet puts after it", () => {
    const { sheetXmls } = written([
      { range: "B2:B9", type: "cellValue", operator: ">=", value: 5, style: { fill: "red" } },
      { range: "B2:B9", type: "cellValue", operator: "between", value: 1, value2: 'a"b', style: { fill: "red" } },
      { range: "A2:C9", type: "formula", formula: "=$C2<$B2", style: { bold: true }, stopIfTrue: true },
      { range: "A2:A9", type: "containsText", text: "R&D", style: { italic: true } },
      { range: "B2:B9", type: "bottom", rank: 20, percent: true, style: { fill: "red" } },
      { range: "B2:B9", type: "belowAverage", style: { fill: "red" } },
      { range: "B2:B9", type: "unique", style: { fill: "red" } },
      {
        range: "C2:C9",
        type: "colorScale",
        colors: ["#000", "#fff"],
        stops: [
          { type: "number", value: 0 },
          { type: "percent", value: 90 },
        ],
      },
      { range: "D2", type: "dataBar", color: "green" },
    ]);
    const sheet = sheetXmls[0] ?? "";
    const rules = sheet.match(/<cfRule\b[^>]*>/g) ?? [];
    assert.deepEqual(rules, [
      '<cfRule type="cellIs" operator="greaterThanOrEqual" dxfId="0" priority="1">',
      '<cfRule type="cellIs" operator="between" dxfId="0" priority="2">',
      '<cfRule type="expression" dxfId="1" priority="3" stopIfTrue="1">',
      '<cfRule type="containsText" operator="containsText" text="R&amp;D" dxfId="2" priority="4">',
      '<cfRule type="top10" rank="20" percent="1" bottom="1" dxfId="0" priority="5">',
      '<cfRule type="aboveAverage" aboveAverage="0" dxfId="0" priority="6">',
      '<cfRule type="uniqueValues" dxfId="0" priority="7">',
      '<cfRule type="colorScale" priority="8">',
      '<cfRule type="dataBar" priority="9">',
    ]);
    assert.match(sheet, /<formula>1<\/formula><formula>&quot;a&quot;&quot;b&quot;<\/formula>/);
    assert.match(sheet, /<formula>\$C2&lt;\$B2<\/formula>/);
    assert.match(sheet, /<formula>NOT\(ISERROR\(SEARCH\(&quot;R&amp;D&quot;,A2\)\)\)<\/formula>/);
    assert.match(
      sheet,
      /<colorScale><cfvo type="num" val="0"\/><cfvo type="percent" val="90"\/><color rgb="FF000000"\/><color rgb="FFFFFFFF"\/><\/colorScale>/,
    );
    assert.match(
      sheet,
      /<conditionalFormatting sqref="D2"><cfRule type="dataBar" priority="9"><dataBar><cfvo type="min"\/><cfvo type="max"\/><color rgb="FF00FF00"\/><\/dataBar>/,
    );
    assert.ok(
      sheet.indexOf("</sheetData>") < sheet.indexOf("<conditionalFormatting") &&
        sheet.lastIndexOf("</conditionalFormatting>") < sheet.indexOf("<ignoredErrors"),
    );
  });

  it("writes one differential format per distinct look, replacing SheetJS's empty list", () => {
    const { stylesXml } = written([
      { range: "A1", type: "unique", style: { fill: "#FFC7CE", color: "#9C0006" } },
      { range: "A1", type: "duplicate", style: { fill: "#FFC7CE", color: "#9C0006" } },
      { range: "A1", type: "top", style: { bold: true, italic: true } },
    ]);
    assert.match(
      stylesXml,
      /<dxfs count="2"><dxf><font><color rgb="FF9C0006"\/><\/font><fill><patternFill><bgColor rgb="FFFFC7CE"\/><\/patternFill><\/fill><\/dxf><dxf><font><b\/><i\/><\/font><\/dxf><\/dxfs><tableStyles/,
    );
    assert.equal(dxfXml({ bold: false, italic: false }), '<dxf><font><b val="0"/><i val="0"/></font></dxf>');
    assert.equal(dxfXml({ bold: true, italic: false }), '<dxf><font><b/><i val="0"/></font></dxf>');
    assert.equal(dxfXml({ fill: "yellow" }), '<dxf><fill><patternFill><bgColor rgb="FFFFFF00"/></patternFill></fill></dxf>');
  });

  it("leaves out a rule whose formula Excel could not read, keeping the priorities of the rest in order", () => {
    const { sheetXmls, stylesXml } = written([
      { range: "A1", type: "formula", formula: "=LAMBDA(x,x)(1)", style: { bold: true } },
      { range: "A1", type: "cellValue", operator: ">", value: "=SUM(", style: { bold: true } },
      { range: "A1", type: "unique", style: { bold: true } },
    ]);
    assert.deepEqual(sheetXmls[0]?.match(/<cfRule\b[^>]*>/g), ['<cfRule type="uniqueValues" dxfId="0" priority="3">']);
    assert.match(stylesXml, /<dxfs count="1">/);
  });

  it("changes nothing without rules, numbers priorities across sheets, and adds dxfs where SheetJS wrote none", () => {
    assert.deepEqual(withConditionalFormatsXml(STYLES, [SHEET], [[]]), { stylesXml: STYLES, sheetXmls: [SHEET] });
    const twoSheets = withConditionalFormatsXml(
      "<styleSheet></styleSheet>",
      ["<worksheet></worksheet>", "<worksheet></worksheet>"],
      [formatsOf([{ range: "A1", type: "unique", style: { bold: true } }]), formatsOf([{ range: "A1", type: "dataBar" }])],
    );
    assert.match(twoSheets.sheetXmls[1] ?? "", /priority="2"/);
    assert.equal(twoSheets.stylesXml, '<styleSheet><dxfs count="1"><dxf><font><b/></font></dxf></dxfs></styleSheet>');
  });
});
