import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { droppedFeatures } from "../../src/core/xlsxDropped.js";

describe("droppedFeatures: what a package holds that is not kept", () => {
  it("finds features by their parts, in a fixed order", () => {
    const parts = [
      "xl/workbook.xml",
      "xl/vbaProject.bin",
      "xl/media/image1.png",
      "xl/charts/chart1.xml",
      "xl/charts/style1.xml",
      "xl/pivotTables/pivotTable1.xml",
    ];
    assert.deepEqual(
      droppedFeatures(parts, () => ""),
      ["charts", "pivot tables", "images", "macros"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/charts/colors1.xml", "xl/comments1.xml", "xl/threadedComments/t1.xml"], () => ""),
      ["comments and notes"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/externalLinks/externalLink1.xml", "xl/tables/table1.xml", "xl/slicers/s.xml", "xl/connections.xml"], () => "").length,
      4,
    );
  });

  it("finds merged cells, conditional formats, validation and protection in worksheet markup only", () => {
    const texts: Record<string, string> = {
      "xl/worksheets/sheet1.xml":
        '<worksheet><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells><x:dataValidations><x:dataValidation/></x:dataValidations></worksheet>',
      "xl/worksheets/sheet2.xml": "<worksheet><conditionalFormatting sqref='A1'/><sheetProtection/></worksheet>",
      "xl/sharedStrings.xml": "<sst><si><t>&lt;mergeCell</t></si></sst><mergeCell/>",
    };
    assert.deepEqual(
      droppedFeatures(Object.keys(texts), (part) => texts[part] ?? ""),
      ["merged cells", "conditional formatting", "data validation", "sheet protection"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/sharedStrings.xml"], (part) => texts[part] ?? ""),
      [],
    );
    assert.deepEqual(
      droppedFeatures(["xl/worksheets/_rels/sheet1.xml.rels"], () => "<mergeCell/>"),
      [],
    );
  });

  it("finds nothing in an empty package", () => {
    assert.deepEqual(
      droppedFeatures([], () => ""),
      [],
    );
  });
});
